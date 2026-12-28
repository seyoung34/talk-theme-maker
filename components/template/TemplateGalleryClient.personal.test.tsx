import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiHistoryDto } from "@/lib/theme/server/aiGenerationHistory";

/** 내 테마 탭: 모든 카드가 미리보기 모달을 먼저 열고, 거기서 이어서 편집한다. */
const search = vi.hoisted(() => ({ value: "tab=personal" }));
const push = vi.hoisted(() => vi.fn());
const router = vi.hoisted(() => ({ push, prefetch: vi.fn() }));
const openAiHistoryRecord = vi.hoisted(() => vi.fn());
const bakeAiThumbnail = vi.hoisted(() => vi.fn());
const bakeUserTemplateThumbnail = vi.hoisted(() => vi.fn());
const beginPhoneTransition = vi.hoisted(() => vi.fn((options: { frame: HTMLElement | null; screenId?: string }) => Boolean(options.frame)));
const preloadAiResume = vi.hoisted(() => vi.fn());
const discardAiResumePreload = vi.hoisted(() => vi.fn());
vi.mock("./phoneTransition", async (original) => ({ ...(await original<typeof import("./phoneTransition")>()), beginPhoneTransition }));
vi.mock("@/components/project/aiResumeLoader", () => ({ preloadAiResume, discardAiResumePreload }));
vi.mock("next/navigation", () => ({ useRouter: () => router, useSearchParams: () => new URLSearchParams(search.value), usePathname: () => "/template" }));
vi.mock("@/components/layout/SiteHeader", () => ({ default: () => null }));
vi.mock("@/components/common/InAppBrowserNotice", () => ({ default: () => null }));
vi.mock("./useAiTemplates", () => ({ useAiTemplates: () => ({ cards: [], loading: false }) }));
vi.mock("@/lib/analytics/ga4", async (original) => ({ ...(await original<typeof import("@/lib/analytics/ga4")>()), trackAnalyticsEvent: vi.fn() }));
vi.mock("@/lib/theme/systemTemplates", () => ({ systemTemplateRepository: { listPage: async () => ({ items: [] }) } }));
vi.mock("./userTemplateCardThumbnail", async () => {
  const { openThumbnail } = await import("@/lib/theme/preview/thumbnailStore");
  return { bakeUserTemplateThumbnail, openUserTemplateThumbnail: (record: { id: string; updatedAt: number }) => openThumbnail({ scope: "local", ownerId: record.id, revision: record.updatedAt }) };
});
vi.mock("./aiHistoryRecord", () => ({ openAiHistoryRecord, getAiHistoryThumbnailSource: (item: AiHistoryDto) => ({ read: async () => undefined, bake: () => bakeAiThumbnail(item) }) }));

import { templateStartStorageKey } from "@/lib/theme/templates";
import { createInitialThemeDraft } from "@/lib/theme/project/draft";
import { writeAutosaveDraft } from "@/lib/theme/project/autosaveDraft";
import { deleteLocalUserThemeData } from "@/lib/theme/project/deleteLocalUserData";
import { openThumbnail } from "@/lib/theme/preview/thumbnailStore";
import { deleteUserTemplate, saveUserTemplate } from "@/lib/theme/userTemplates";
import TemplateGalleryClient, { dialogDepartureDelayMs } from "./TemplateGalleryClient";
import * as userTemplateVisual from "./userTemplateVisual";

const item = (id: string, status = "settled") => ({ jobId: id, engineJobId: `engine-${id}`, status, cleanupState: null, concept: "고양이", titleKo: `테마 ${id}`, summaryKo: null, thumbnailUrl: `/files/${id}.png`, latestRevision: 1, createdAt: "2026-12-20T00:00:00Z", updatedAt: "2026-12-20T00:00:00Z" }) as AiHistoryDto;
const emptyRecord = { id: "r", name: "r", templateId: "basic", platform: "ios", createdAt: 1, updatedAt: 1, colors: {}, uploads: {}, candidateSelections: {}, bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {} } };
let intersect: Array<{ element: Element; show: () => void }> = [];

async function saveRecentWork() {
  await writeAutosaveDraft({ mode: "user", source: { templateId: "basic", platform: "android", templateName: "하던 작업" }, editor: { activeSection: "main", activeGroup: "background" }, draft: createInitialThemeDraft("android", "basic") }, null);
}
const startPayload = () => JSON.parse(localStorage.getItem(templateStartStorageKey) ?? "null");

/**
 * 카드를 화면에 들어온 것으로 알린다. 카드는 DOM에 먼저 보이고 IntersectionObserver는 그 뒤 passive effect에서 붙는다.
 * 붙기를 기다리지 않으면 알림이 아무에게도 가지 않아, 부하에 따라 썸네일 요청이 통째로 빠진다.
 */
async function enterViewport(...cards: Element[]) {
  const observersIn = (card: Element) => intersect.filter(({ element }) => card.contains(element));
  await waitFor(() => cards.forEach((card) => expect(observersIn(card).length).toBeGreaterThan(0)));
  await act(async () => cards.flatMap(observersIn).forEach((entry) => entry.show()));
}

beforeEach(async () => {
  search.value = "tab=personal";
  localStorage.clear();
  await deleteLocalUserThemeData();
  intersect = [];
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private callback: (entries: Array<{ isIntersecting: boolean }>) => void) {}
    observe(element: Element) { intersect.push({ element, show: () => this.callback([{ isIntersecting: true }]) }); }
    disconnect() {}
  });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => String(url).startsWith("/api/ai/jobs")
    ? Response.json({ items: [item("a"), item("b"), item("making", "running"), item("failed", "refunded")], nextCursor: null })
    : Response.json({ user: null })));
  openAiHistoryRecord.mockResolvedValue(emptyRecord);
  bakeAiThumbnail.mockResolvedValue(new Blob(["baked"]));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("서버 AI 이력 카드", () => {
  it("완료된 작업만 보이고, 누르면 이동하지 않고 모달이 준비 화면부터 열린다", async () => {
    let finish!: (record: unknown) => void;
    openAiHistoryRecord.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    render(<TemplateGalleryClient />);
    fireEvent.click(await screen.findByRole("button", { name: "테마 a 미리보기" }));
    expect(screen.queryByRole("button", { name: /테마 (making|failed)/ })).toBeNull();
    const dialog = screen.getByRole("dialog", { name: "테마 a 미리보기" });
    expect(dialog.querySelector(".skeleton-shimmer")).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
    await act(async () => finish(emptyRecord));
    await waitFor(() => expect(dialog.querySelector(".skeleton-shimmer")).toBeNull());

    fireEvent.click(within(dialog).getByRole("button", { name: "이어서 편집" }));
    expect(push).toHaveBeenCalledWith("/edit?aiJob=engine-a");
    expect(startPayload()).toMatchObject({ templateId: "basic", aiJobId: "engine-a" });
    expect(startPayload()).not.toHaveProperty("autosaveAction");
  });

  it("최근 작업이 있으면 갤러리에서 한 번 묻고, 닫으면 보던 미리보기로 돌아간다", async () => {
    await saveRecentWork();
    render(<TemplateGalleryClient />);
    fireEvent.click(await screen.findByRole("button", { name: "테마 a 미리보기" }));
    const start = () => fireEvent.click(within(screen.getByLabelText("테마 a 미리보기", { selector: "[role=dialog]" })).getByText("이어서 편집"));
    start();
    fireEvent.keyDown(screen.getByRole("dialog", { name: "어떤 작업을 열까요?" }), { key: "Escape" });
    expect(screen.queryByText("어떤 작업을 열까요?")).toBeNull();
    expect(screen.getByRole("dialog", { name: "테마 a 미리보기" })).toBeTruthy();
    expect(push).not.toHaveBeenCalled();

    start();
    fireEvent.click(screen.getByRole("button", { name: "선택한 AI 테마 열기" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/edit?aiJob=engine-a"));
    expect(startPayload()).toMatchObject({ aiJobId: "engine-a", autosaveAction: "replace" });
  });

  it("확인창에서 이어서 편집을 고르면 AI 작업 없이 최근 작업을 연다", async () => {
    await saveRecentWork();
    render(<TemplateGalleryClient />);
    fireEvent.click(await screen.findByRole("button", { name: "테마 a 미리보기" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "테마 a 미리보기" })).getByRole("button", { name: "이어서 편집" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "어떤 작업을 열까요?" })).getByRole("button", { name: "최근 작업 이어서 편집" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/edit"));
    // 고르지 않은 AI 테마를 받던 것은 멈춘다.
    expect(discardAiResumePreload).toHaveBeenCalled();
    expect(startPayload()).toMatchObject({ autosaveAction: "resume" });
    expect(startPayload()).not.toHaveProperty("aiJobId");
  });

  it("미리보기를 받지 못하면 모달을 닫고 알린다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    openAiHistoryRecord.mockRejectedValue(new Error("offline"));
    render(<TemplateGalleryClient />);
    fireEvent.click(await screen.findByRole("button", { name: "테마 a 미리보기" }));
    expect(await screen.findByText("AI 테마를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("화면에 들어온 카드만 하나씩 합성 썸네일을 굽는다", async () => {
    const finish: Array<(blob: Blob | null) => void> = [];
    bakeAiThumbnail.mockImplementation(() => new Promise((resolve) => finish.push(resolve)));
    render(<TemplateGalleryClient />);
    const cardOf = (name: string) => screen.getByRole("button", { name }).closest("article")!;
    await screen.findByRole("button", { name: "테마 b 미리보기" });
    expect(bakeAiThumbnail).not.toHaveBeenCalled();
    await enterViewport(cardOf("테마 a 미리보기"), cardOf("테마 b 미리보기"));
    expect(bakeAiThumbnail.mock.calls.map(([target]) => target.jobId)).toEqual(["a"]);
    await act(async () => finish[0](new Blob(["baked"])));
    expect(cardOf("테마 a 미리보기").querySelector("img")?.getAttribute("src")).toMatch(/^blob:/);
    // 굽지 못한 카드는 빈 칸 대신 서버의 대표 이미지를 보인다.
    expect(bakeAiThumbnail).toHaveBeenCalledTimes(2);
    await act(async () => finish[1](null));
    expect(cardOf("테마 b 미리보기").querySelector("img")?.getAttribute("src")).toBe("/files/b.png");
  });
});

it("최근 작업 카드도 모달을 먼저 열고, 이어서 편집하면 다시 묻지 않는다", async () => {
  await saveRecentWork();
  render(<TemplateGalleryClient />);
  fireEvent.click(await screen.findByRole("button", { name: "최근 작업 미리보기" }));
  expect(push).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole("dialog", { name: "최근 작업 미리보기" })).getByRole("button", { name: "이어서 편집" }));
  expect(push).toHaveBeenCalledWith("/edit");
  expect(startPayload()).toMatchObject({ autosaveAction: "resume" });
  expect(screen.queryByText("어떤 작업을 열까요?")).toBeNull();
});

/** 시작 버튼에서 편집기까지: 폰 전환, 확인창 뒤의 멈춤, 미리 받기. */
describe("편집기로 떠나기", () => {
  const openAi = async () => {
    fireEvent.click(await screen.findByRole("button", { name: "테마 a 미리보기" }));
    const dialog = screen.getByRole("dialog", { name: "테마 a 미리보기" });
    await waitFor(() => expect(dialog.querySelector(".skeleton-shimmer")).toBeNull());
    return dialog;
  };
  const frameOf = (dialog: HTMLElement) => dialog.querySelector("[data-preview-frame]");

  it("AI 이력도 보던 화면의 폰으로 떠나고 누른 즉시 결과를 미리 받는다", async () => {
    render(<TemplateGalleryClient />);
    const dialog = await openAi();
    fireEvent.click(within(dialog).getByRole("button", { name: "다음 화면" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "이어서 편집" }));
    expect(beginPhoneTransition).toHaveBeenCalledWith({ frame: frameOf(dialog), screenId: "chats" });
    expect(preloadAiResume).toHaveBeenCalledWith("engine-a", expect.any(String));
    expect(router.prefetch).toHaveBeenCalledWith("/edit?aiJob=engine-a");
    expect(startPayload()).toHaveProperty("handoffId");
  });

  it("최근 작업도 보던 폰으로 떠난다", async () => {
    await saveRecentWork();
    render(<TemplateGalleryClient />);
    fireEvent.click(await screen.findByRole("button", { name: "최근 작업 미리보기" }));
    const dialog = screen.getByRole("dialog", { name: "최근 작업 미리보기" });
    await waitFor(() => expect(dialog.querySelector(".skeleton-shimmer")).toBeNull());
    fireEvent.click(within(dialog).getByRole("button", { name: "이어서 편집" }));
    expect(beginPhoneTransition).toHaveBeenCalledWith({ frame: frameOf(dialog), screenId: "friends" });
  });

  it.each(["선택한 AI 테마 열기", "최근 작업 이어서 편집"])("확인창에서 %s을 고르면 모달의 폰을 잠깐 보인 뒤 떠나고, 받기는 먼저 시작한다", async (answer) => {
    await saveRecentWork();
    render(<TemplateGalleryClient />);
    const dialog = await openAi();
    fireEvent.click(within(dialog).getByRole("button", { name: "이어서 편집" }));
    expect(preloadAiResume).toHaveBeenCalledTimes(1);
    const conflict = screen.getByRole("dialog", { name: "어떤 작업을 열까요?" });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      fireEvent.click(within(conflict).getByRole("button", { name: answer }));
      expect(screen.queryByText("어떤 작업을 열까요?")).toBeNull();
      act(() => { vi.advanceTimersByTime(dialogDepartureDelayMs - 1); });
      expect(frameOf(dialog)?.isConnected).toBe(true);
      expect(beginPhoneTransition).not.toHaveBeenCalled();
      expect(push).not.toHaveBeenCalled();
      // 기다리는 동안 다시 눌러도 확인창이 또 열리거나 두 번 떠나지 않는다.
      fireEvent.click(within(dialog).getByText("이어서 편집"));
      expect(screen.queryByText("어떤 작업을 열까요?")).toBeNull();
      act(() => { vi.advanceTimersByTime(1); });
      // 최근 작업은 보던 AI 테마와 다른 장면이라 화면을 넘기지 않는다.
      expect(beginPhoneTransition).toHaveBeenCalledWith({ frame: frameOf(dialog), screenId: answer === "선택한 AI 테마 열기" ? "friends" : undefined });
      expect(push).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("떠나기를 기다리는 사이에 모달을 닫으면 이동하지 않는다", async () => {
    await saveRecentWork();
    render(<TemplateGalleryClient />);
    fireEvent.click(within(await openAi()).getByRole("button", { name: "이어서 편집" }));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      fireEvent.click(screen.getByRole("button", { name: "선택한 AI 테마 열기" }));
      await act(async () => { await vi.advanceTimersByTimeAsync(dialogDepartureDelayMs - 1); });
      expect(push).not.toHaveBeenCalled();
      fireEvent.keyDown(window, { key: "Escape" });
      expect(screen.queryByRole("dialog")).toBeNull();
      await act(async () => { await vi.advanceTimersByTimeAsync(1); });
      expect(beginPhoneTransition).not.toHaveBeenCalled();
      expect(push).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("움직임 줄이기에서는 확인창이 닫히는 즉시 떠난다", async () => {
    vi.spyOn(window, "matchMedia").mockImplementation((query) => ({ matches: query.includes("reduced-motion"), addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList);
    await saveRecentWork();
    render(<TemplateGalleryClient />);
    fireEvent.click(within(await openAi()).getByRole("button", { name: "이어서 편집" }));
    fireEvent.click(screen.getByRole("button", { name: "선택한 AI 테마 열기" }));
    expect(push).toHaveBeenCalledTimes(1);
    vi.mocked(window.matchMedia).mockRestore();
  });
});

describe("내 템플릿 카드", () => {
  const save = (name = "내 고양이") => saveUserTemplate({ name, templateId: "basic", platform: "android", colors: {}, uploads: {}, candidateSelections: {}, bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {} } });
  const cardOf = (name: string) => screen.getByRole("button", { name: `${name} 템플릿 확인` }).closest("article")!;

  it("저장된 썸네일이 있으면 굽지 않고 바로 보인다", async () => {
    const saved = await save();
    await openThumbnail({ scope: "local", ownerId: saved.id, revision: saved.updatedAt }).write(new Blob(["stored"], { type: "image/webp" }));
    render(<TemplateGalleryClient />);
    await screen.findByRole("button", { name: "내 고양이 템플릿 확인" });
    await enterViewport(cardOf("내 고양이"));
    await waitFor(() => expect(cardOf("내 고양이").querySelector("img")?.getAttribute("src")).toMatch(/^blob:/));
    expect(bakeUserTemplateThumbnail).not.toHaveBeenCalled();
  });

  it("없으면 화면에 들어온 뒤에만 굽고, 그동안 목업 대신 같은 비율의 스켈레톤을 둔다", async () => {
    let finish!: (blob: Blob) => void;
    bakeUserTemplateThumbnail.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    await save();
    render(<TemplateGalleryClient />);
    await screen.findByRole("button", { name: "내 고양이 템플릿 확인" });
    expect(bakeUserTemplateThumbnail).not.toHaveBeenCalled();
    await enterViewport(cardOf("내 고양이"));
    await waitFor(() => expect(bakeUserTemplateThumbnail).toHaveBeenCalledTimes(1));
    const visual = cardOf("내 고양이").querySelector("[data-card-thumbnail]")!;
    expect(visual.className).toContain("aspect-[16/15]");
    expect(visual.className).toContain("skeleton-shimmer");
    expect(visual.childElementCount).toBe(0);

    await act(async () => finish(new Blob(["baked"])));
    const image = visual.querySelector("img")!;
    expect(image.className).toContain("opacity-0");
    fireEvent.load(image);
    expect(image.className).toContain("opacity-100");
    expect(visual.className).not.toContain("skeleton-shimmer");
  });

  it("모달을 먼저 열고 저장본을 읽을 때까지 폰 안에 스켈레톤을 보이며 시작을 막는다", async () => {
    await save();
    render(<TemplateGalleryClient />);
    fireEvent.click(await screen.findByRole("button", { name: "내 고양이 템플릿 확인" }));
    const dialog = screen.getByRole("dialog", { name: "내 고양이 미리보기" });
    expect(dialog.querySelector(".skeleton-shimmer")).toBeTruthy();
    const startButton = within(dialog).getByRole<HTMLButtonElement>("button", { name: "Android 편집 계속하기" });
    expect(startButton.disabled).toBe(true);
    await waitFor(() => expect(startButton.disabled).toBe(false));
    expect(dialog.querySelector(".skeleton-shimmer")).toBeNull();
  });

  it("읽는 사이에 닫으면 늦게 온 저장본이 모달을 다시 열지 않는다", async () => {
    const saved = await save();
    render(<TemplateGalleryClient />);
    const card = await screen.findByRole("button", { name: "내 고양이 템플릿 확인" });
    let finish!: () => void;
    const pending = new Promise<typeof saved>((resolve) => { finish = () => resolve(saved); });
    const prepare = vi.spyOn(userTemplateVisual, "withEditorColors").mockReturnValueOnce(pending);
    try {
      fireEvent.click(card);
      await waitFor(() => expect(prepare).toHaveBeenCalledOnce());
      expect(screen.getByRole("dialog").querySelector(".skeleton-shimmer")).toBeTruthy();
      fireEvent.keyDown(window, { key: "Escape" });
      expect(screen.queryByRole("dialog")).toBeNull();
      await act(async () => { finish(); await pending; });
      expect(screen.queryByRole("dialog")).toBeNull();
    } finally {
      prepare.mockRestore();
    }
  });

  it("다른 곳에서 지운 템플릿이면 모달을 닫고 알린다", async () => {
    const saved = await save();
    render(<TemplateGalleryClient />);
    const card = await screen.findByRole("button", { name: "내 고양이 템플릿 확인" });
    await deleteUserTemplate(saved.id);
    fireEvent.click(card);
    expect(await screen.findByText("내 템플릿을 찾지 못했습니다.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("삭제는 되돌릴 수 없다고 알리고, 확인했을 때만 지운다", async () => {
    await save();
    render(<TemplateGalleryClient />);
    fireEvent.click(await screen.findByRole("button", { name: "내 고양이 템플릿 확인" }));
    const preview = screen.getByRole("dialog", { name: "내 고양이 미리보기" });
    const openConfirm = async () => {
      fireEvent.click(within(preview).getByRole("button", { name: /삭제/ }));
      return screen.findByRole("alertdialog", { name: "템플릿을 삭제할까요?" });
    };

    const confirm = await openConfirm();
    expect(confirm.textContent).toContain("되돌릴 수 없어요");
    // Esc는 확인창만 닫고 미리보기는 남긴다.
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(preview.isConnected).toBe(true);

    fireEvent.click(within(await openConfirm()).getByRole("button", { name: "삭제" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "내 고양이 템플릿 확인" })).toBeNull());
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

it.each(["", "tab=ai", "tab=basic", "tab=theme", "tab=mine", "tab=personal"])("shows the composer only on the AI tab (%s)", async (query) => {
  search.value = query;
  render(<TemplateGalleryClient />);
  const input = screen.getByLabelText("테마 컨셉");
  if (!query) expect(screen.getByRole("tab", { name: "테마 템플릿" })).toHaveAttribute("aria-selected", "true");
  if (query === "tab=ai") expect(input).toBeVisible();
  else expect(input).not.toBeVisible();
});
