import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ download: vi.fn(), build: vi.fn(), panel: vi.fn() }));
vi.mock("@/lib/theme/engineResult/client", () => ({ downloadAiJobResult: m.download }));
vi.mock("@/components/template/aiHistoryRecord", () => ({ buildAiResultRecord: m.build }));
vi.mock("@/components/template/userTemplateVisual", () => ({ withEditorColors: async (record: unknown) => record }));
vi.mock("@/components/project/ProjectPreviewPanel", () => ({
  ProjectPreviewPanel: (props: { activeSection: string; readOnly: boolean; analysis: { summary: { platform: string } } }) => {
    m.panel(props);
    return <div data-testid="panel">{props.analysis.summary.platform}:{props.activeSection}:{String(props.readOnly)}</div>;
  },
}));
vi.mock("@/components/project/MobileScaledPreview", () => ({ MobileScaledPreview: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

import AiResultModal from "./AiResultModal";

const job = { id: "row-1", engine_job_id: "engine-1", user_id: "u", kind: "generate", status: "settled", error_code: null, cost_usd: 0, created_at: "2026-12-01T00:00:00Z", cleanup_state: null };
const record = { colors: {}, candidateSelections: {}, uploads: {}, bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {} } };

const assetResult = {
  manifest: {
    assets: [
      { path: "a.png", mediaType: "image/png", sha256: "a", width: 10, height: 20 },
      { path: "b.png", mediaType: "image/png", sha256: "b", width: 30, height: 40 },
    ],
    bubbles: { characterPath: "a.png", partnerPath: "b.png" },
    slots: { android: [], ios: [] },
  },
  files: new Map([["a.png", new Blob(["a"])], ["b.png", new Blob(["bb"])]]),
};

beforeAll(() => { HTMLDialogElement.prototype.showModal ??= function () { this.open = true; }; });
beforeEach(() => {
  vi.clearAllMocks();
  m.download.mockResolvedValue({ manifest: { assets: [], bubbles: {}, slots: { android: [], ios: [] } }, files: new Map() });
  m.build.mockResolvedValue(record);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ concept: "테스트 컨셉", thread: [] })));
});

it("shows a read-only preview from the admin proxy and switches screens and platform", async () => {
  render(<AiResultModal job={job} close={() => {}} />);
  expect(screen.getByText("AI 원본 결과 — 사용자가 편집한 내용은 포함되지 않음")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByTestId("panel")).toHaveTextContent("android:main:true"));
  expect(m.download).toHaveBeenCalledWith("row-1", expect.objectContaining({ baseUrl: "/api/admin/ai/jobs", cache: false, proxyOnly: true }));
  for (const name of ["친구", "채팅", "채팅방", "잠금화면", "더보기"]) expect(screen.getByRole("button", { name })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "채팅방" }));
  expect(screen.getByTestId("panel")).toHaveTextContent("android:chatroom:true");
  fireEvent.click(screen.getByRole("button", { name: "iOS" }));
  await waitFor(() => expect(screen.getByTestId("panel")).toHaveTextContent("ios:chatroom:true"));
  expect(m.download).toHaveBeenCalledTimes(1);
});

it("does not request a reference-photo result until the admin reveals it", async () => {
  render(<AiResultModal job={{ ...job, has_references: true }} close={() => {}} />);
  expect(m.download).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "결과 표시" }));
  await waitFor(() => expect(screen.getByTestId("panel")).toBeInTheDocument());
});

it("reports a failed load", async () => {
  m.download.mockRejectedValue(new Error("볼 수 있는 생성 결과가 없습니다."));
  render(<AiResultModal job={job} close={() => {}} />);
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("볼 수 있는 생성 결과가 없습니다."));
});

it("opens the asset detail, moves with arrow keys, closes with Escape, and revokes URLs", async () => {
  let id = 0;
  const create = vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:${++id}`);
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const close = vi.fn();
  m.download.mockResolvedValue(assetResult);
  const view = render(<AiResultModal job={job} close={close} />);
  const tile = await screen.findByRole("button", { name: "캐릭터" });
  fireEvent.click(tile);
  const detail = screen.getByRole("dialog", { name: "에셋 상세" });
  expect(detail).toHaveTextContent("10 × 20 px");
  fireEvent.keyDown(detail, { key: "ArrowRight" });
  expect(detail).toHaveTextContent("30 × 40 px");
  fireEvent.keyDown(detail, { key: "ArrowRight" });
  expect(detail).toHaveTextContent("10 × 20 px");
  fireEvent.keyDown(detail, { key: "ArrowLeft" });
  expect(detail).toHaveTextContent("30 × 40 px");
  fireEvent.click(screen.getByRole("button", { name: "배경 어둡게" }));
  expect(screen.getByRole("button", { name: "배경 밝게" })).toBeInTheDocument();
  fireEvent.keyDown(detail, { key: "Escape" });
  expect(screen.queryByRole("dialog", { name: "에셋 상세" })).toBeNull();
  expect(tile).toHaveFocus();
  expect(close).not.toHaveBeenCalled();
  view.unmount();
  expect(create).toHaveBeenCalledTimes(2);
  expect(revoke.mock.calls.flat().sort()).toEqual(["blob:1", "blob:2"]);
  create.mockRestore();
  revoke.mockRestore();
});

it("keeps the inputs when the result fails, and retries only the result", async () => {
  m.download.mockRejectedValueOnce(new Error("엔진 오류"));
  render(<AiResultModal job={job} close={() => {}} />);
  expect(await screen.findByText("테스트 컨셉")).toBeInTheDocument();
  expect(await screen.findByRole("alert")).toHaveTextContent("엔진 오류");
  fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
  await waitFor(() => expect(screen.getByTestId("panel")).toBeInTheDocument());
  expect(m.download).toHaveBeenCalledTimes(2);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("shows the result while inputs fail, and retries only the inputs", async () => {
  vi.mocked(fetch).mockResolvedValueOnce(new Response("{}", { status: 503 }));
  render(<AiResultModal job={job} close={() => {}} />);
  await waitFor(() => expect(screen.getByTestId("panel")).toBeInTheDocument());
  fireEvent.click(await screen.findByRole("button", { name: "입력 기록 다시 시도" }));
  expect(await screen.findByText("테스트 컨셉")).toBeInTheDocument();
  expect(m.download).toHaveBeenCalledTimes(1);
});

it("tells the admin when bubbles could not be assembled", async () => {
  m.build.mockImplementation(async (_result, _item, _platform, onFallback) => { onFallback(["x"]); return record; });
  render(<AiResultModal job={job} close={() => {}} />);
  expect(await screen.findByText(/말풍선을 조립하지 못했습니다/)).toBeInTheDocument();
});

it("drops the previous platform's tiles and bubble warning as soon as the platform changes", async () => {
  const slot = (platform: string) => ({ slotId: platform, role: "theme_icon", section: "common", label: `${platform} 아이콘`, status: "kit", assetPath: "a.png" });
  m.download.mockResolvedValue({ ...assetResult, manifest: { ...assetResult.manifest, bubbles: {}, slots: { android: [slot("android")], ios: [slot("ios")] } } });
  // iOS 조립은 콜백을 부르지 않아도 Android의 경고가 남으면 안 된다.
  m.build.mockImplementation(async (_result, _item, platform, onFallback) => { if (platform === "android") onFallback(["x"]); return record; });
  render(<AiResultModal job={job} close={() => {}} />);
  expect(await screen.findByText("android 아이콘")).toBeInTheDocument();
  expect(await screen.findByText(/말풍선을 조립하지 못했습니다/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "iOS" }));
  expect(screen.queryByText("android 아이콘")).toBeNull();
  expect(screen.queryByText(/말풍선을 조립하지 못했습니다/)).toBeNull();
  expect(await screen.findByText("ios 아이콘")).toBeInTheDocument();
});

it("loads reference photos only on demand, blurred, with a lightbox, and revokes URLs on close", async () => {
  const create = vi.spyOn(URL, "createObjectURL").mockImplementation(() => "blob:ref");
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.mocked(fetch).mockImplementation(async (url) =>
    String(url).endsWith("/inputs") ? Response.json({ concept: "테스트 컨셉", thread: [] })
      : String(url).endsWith("/references") ? Response.json({ jobId: "engine-1", brief: { styleTemplateId: "crayon", quality: 2 }, references: [{ index: 0, use: "character", mediaType: "image/png", bytes: 3 }] })
        : new Response("png"));
  const close = vi.fn();
  const view = render(<AiResultModal job={{ ...job, has_references: true }} close={close} />);
  await screen.findByText("테스트 컨셉");
  const urls = () => vi.mocked(fetch).mock.calls.map((call) => String(call[0]));
  expect(urls().some((url) => url.includes("/references"))).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "참고 사진 보기" }));
  const image = await screen.findByRole("img", { name: "참고 사진 1" });
  expect(urls()).toContain("/api/admin/ai/jobs/row-1/references/0");
  expect(image.className).toContain("blur-xl");
  expect(screen.getByText("crayon")).toBeInTheDocument();
  expect(document.querySelector("a[href], a[download]")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "선명하게 보기" }));
  expect(image.className).not.toContain("blur");
  const opener = screen.getByRole("button", { name: "참고 사진 1 확대" });
  fireEvent.click(opener);
  const detail = screen.getByRole("dialog", { name: "참고 사진 상세" });
  fireEvent.keyDown(detail, { key: "Escape" });
  expect(screen.queryByRole("dialog", { name: "참고 사진 상세" })).toBeNull();
  expect(opener).toHaveFocus();
  expect(close).not.toHaveBeenCalled();
  expect(revoke).not.toHaveBeenCalled();
  view.unmount();
  expect(revoke).toHaveBeenCalledWith("blob:ref");
  create.mockRestore();
  revoke.mockRestore();
});

it("explains an unavailable references API", async () => {
  vi.mocked(fetch).mockImplementation(async (url) =>
    String(url).endsWith("/inputs") ? Response.json({ concept: null, thread: [] })
      : Response.json({ error: "엔진이 아직 이 기능을 지원하지 않습니다." }, { status: 404 }));
  render(<AiResultModal job={{ ...job, has_references: true }} close={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "참고 사진 보기" }));
  expect(await screen.findByText("엔진이 아직 이 기능을 지원하지 않습니다.")).toBeInTheDocument();
});
