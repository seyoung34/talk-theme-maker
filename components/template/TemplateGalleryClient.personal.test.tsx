import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiHistoryDto } from "@/lib/theme/server/aiGenerationHistory";

/** 내 테마 탭: 모든 카드가 미리보기 모달을 먼저 열고, 거기서 이어서 편집한다. */
const push = vi.hoisted(() => vi.fn());
const router = vi.hoisted(() => ({ push, prefetch: vi.fn() }));
const loadAiHistoryRecord = vi.hoisted(() => vi.fn());
const getAiHistoryThumbnail = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => router, useSearchParams: () => new URLSearchParams("tab=personal"), usePathname: () => "/template" }));
vi.mock("@/components/layout/SiteHeader", () => ({ default: () => null }));
vi.mock("@/components/common/InAppBrowserNotice", () => ({ default: () => null }));
vi.mock("./useAiTemplates", () => ({ useAiTemplates: () => [] }));
vi.mock("@/lib/analytics/ga4", async (original) => ({ ...(await original<typeof import("@/lib/analytics/ga4")>()), trackAnalyticsEvent: vi.fn() }));
vi.mock("@/lib/theme/systemTemplates", () => ({ systemTemplateRepository: { listPage: async () => ({ items: [] }) } }));
vi.mock("./userTemplateCardThumbnail", () => ({ bakeUserTemplateCardThumbnail: async () => undefined }));
vi.mock("./aiHistoryRecord", () => ({ loadAiHistoryRecord, getAiHistoryThumbnail }));

import { templateStartStorageKey } from "@/lib/theme/templates";
import { createInitialThemeDraft } from "@/lib/theme/project/draft";
import { clearAutosaveDraft, writeAutosaveDraft } from "@/lib/theme/project/autosaveDraft";
import TemplateGalleryClient from "./TemplateGalleryClient";

const item = (id: string, status = "settled") => ({ jobId: id, engineJobId: `engine-${id}`, status, cleanupState: null, concept: "고양이", titleKo: `테마 ${id}`, summaryKo: null, thumbnailUrl: `/files/${id}.png`, latestRevision: 1, createdAt: "2026-12-20T00:00:00Z", updatedAt: "2026-12-20T00:00:00Z" }) as AiHistoryDto;
const emptyRecord = { id: "r", name: "r", templateId: "basic", platform: "ios", createdAt: 1, updatedAt: 1, colors: {}, uploads: {}, candidateSelections: {}, bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {} } };
let intersect: Array<{ element: Element; show: () => void }> = [];

async function saveRecentWork() {
  await writeAutosaveDraft({ mode: "user", source: { templateId: "basic", platform: "android", templateName: "하던 작업" }, editor: { activeSection: "main", activeGroup: "background" }, draft: createInitialThemeDraft("android", "basic") }, null);
}
const startPayload = () => JSON.parse(localStorage.getItem(templateStartStorageKey) ?? "null");

beforeEach(async () => {
  localStorage.clear();
  await clearAutosaveDraft("user");
  intersect = [];
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private callback: (entries: Array<{ isIntersecting: boolean }>) => void) {}
    observe(element: Element) { intersect.push({ element, show: () => this.callback([{ isIntersecting: true }]) }); }
    disconnect() {}
  });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => String(url).startsWith("/api/ai/jobs")
    ? Response.json({ items: [item("a"), item("b"), item("making", "running"), item("failed", "refunded")], nextCursor: null })
    : Response.json({ user: null })));
  loadAiHistoryRecord.mockResolvedValue(emptyRecord);
  getAiHistoryThumbnail.mockResolvedValue(new Blob(["baked"]));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("서버 AI 이력 카드", () => {
  it("완료된 작업만 보이고, 누르면 이동하지 않고 모달이 준비 화면부터 열린다", async () => {
    let finish!: (record: unknown) => void;
    loadAiHistoryRecord.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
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
    fireEvent.keyDown(screen.getByRole("dialog", { name: "편집하던 테마가 있어요" }), { key: "Escape" });
    expect(screen.queryByText("편집하던 테마가 있어요")).toBeNull();
    expect(screen.getByRole("dialog", { name: "테마 a 미리보기" })).toBeTruthy();
    expect(push).not.toHaveBeenCalled();

    start();
    fireEvent.click(screen.getByRole("button", { name: "새 테마로 시작" }));
    expect(push).toHaveBeenCalledWith("/edit?aiJob=engine-a");
    expect(startPayload()).toMatchObject({ aiJobId: "engine-a", autosaveAction: "replace" });
  });

  it("확인창에서 이어서 편집을 고르면 AI 작업 없이 최근 작업을 연다", async () => {
    await saveRecentWork();
    render(<TemplateGalleryClient />);
    fireEvent.click(await screen.findByRole("button", { name: "테마 a 미리보기" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "테마 a 미리보기" })).getByRole("button", { name: "이어서 편집" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "편집하던 테마가 있어요" })).getByRole("button", { name: "이어서 편집" }));
    expect(push).toHaveBeenCalledWith("/edit");
    expect(startPayload()).toMatchObject({ autosaveAction: "resume" });
    expect(startPayload()).not.toHaveProperty("aiJobId");
  });

  it("미리보기를 받지 못하면 모달을 닫고 알린다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    loadAiHistoryRecord.mockRejectedValue(new Error("offline"));
    render(<TemplateGalleryClient />);
    fireEvent.click(await screen.findByRole("button", { name: "테마 a 미리보기" }));
    expect(await screen.findByText("AI 테마를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("화면에 들어온 카드만 하나씩 합성 썸네일을 굽는다", async () => {
    const finish: Array<(blob: Blob | null) => void> = [];
    getAiHistoryThumbnail.mockImplementation(() => new Promise((resolve) => finish.push(resolve)));
    render(<TemplateGalleryClient />);
    const cardOf = (name: string) => screen.getByRole("button", { name }).closest("article")!;
    await screen.findByRole("button", { name: "테마 b 미리보기" });
    expect(getAiHistoryThumbnail).not.toHaveBeenCalled();
    await waitFor(() => expect(intersect.filter(({ element }) => cardOf("테마 b 미리보기").contains(element)).length).toBeGreaterThan(0));
    const show = (name: string) => intersect.filter(({ element }) => cardOf(name).contains(element)).forEach((entry) => entry.show());
    await act(async () => { show("테마 a 미리보기"); show("테마 b 미리보기"); });
    expect(getAiHistoryThumbnail.mock.calls.map(([target]) => target.jobId)).toEqual(["a"]);
    await act(async () => finish[0](new Blob(["baked"])));
    expect(cardOf("테마 a 미리보기").querySelector("img")?.getAttribute("src")).toMatch(/^blob:/);
    // 굽지 못한 카드는 빈 칸 대신 서버의 대표 이미지를 보인다.
    expect(getAiHistoryThumbnail).toHaveBeenCalledTimes(2);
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
  expect(screen.queryByText("편집하던 테마가 있어요")).toBeNull();
});
