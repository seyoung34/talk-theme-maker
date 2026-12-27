import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultBubbleAdjustment, type AdminAssetCandidate } from "@/lib/theme/adminAssets";
import { toAdminAssetListItem } from "@/lib/theme/adminAssetList";
import AdminAssetsClient from "./AdminAssetsClient";
import * as inspector from "./AdminAssetInspector";
import { AdminNavigationGuardProvider, useAdminNavigationGuardCheck } from "@/components/admin/shell/AdminNavigationGuard";
import { fetchAdminAssetUsageIndex } from "@/lib/theme/adminAssetUsage";
import { useImperativeHandle, type ComponentProps } from "react";
import type { MobileBubbleEditor } from "@/components/editor/MobileBubbleEditor";
import { bubbleGeometryToLegacyEdit, centeredBubbleGeometry } from "@/lib/theme/bubbleGeometry";
import { defaultImageEditState } from "@/lib/theme/imageEdit";
import type { BubbleBuilderEditor } from "@/components/editor/BubbleBuilderDialog";
import { createBubbleFamilyDesignSpec, type GeneratedBubbleDesign } from "@/lib/theme/bubbleBuilder";

const mocks = vi.hoisted(() => ({ invalidate: vi.fn(), publish: vi.fn(), builderSave: vi.fn(), get: vi.fn(), update: vi.fn(), save: vi.fn(), source: vi.fn(), generate: vi.fn(), bubbleProps: null as ComponentProps<typeof MobileBubbleEditor> | null, builderProps: null as ComponentProps<typeof BubbleBuilderEditor> | null, builderDirty: false, builderBusy: false, builderRequestClose: vi.fn() }));
vi.mock("@/lib/theme/bubbleBuilder", async (original) => ({ ...await original<typeof import("@/lib/theme/bubbleBuilder")>(), generateBubbleAsset: mocks.generate }));
vi.mock("@/lib/theme/adminAssets", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/theme/adminAssets")>(),
  getAdminAssetCandidate: mocks.get,
  updateAdminAssetCandidate: mocks.update,
  saveAdminAssetCandidate: mocks.save,
  saveAdminBubbleBuilderCandidate: mocks.builderSave,
  adminAssetToFile: mocks.source,
}));
vi.mock("@/lib/theme/assetCatalog/shadowPublishClient", () => ({
  shadowPublishThemeAsset: mocks.publish, whenShadowPublishesSettle: vi.fn(async () => undefined),
}));
vi.mock("@/lib/theme/adminAssetUsage", async (original) => ({ ...await original<typeof import("@/lib/theme/adminAssetUsage")>(), fetchAdminAssetUsageIndex: vi.fn(async () => ({ byAssetId: {}, complete: true, unknownReferences: 0, checkedAt: new Date().toISOString() })) }));
let listUpdatedAt = 1;
vi.mock("@/components/admin/hooks/useAdminAssetLibrary", () => ({
  useAdminAssetLibrary: () => ({
    currentItem: toAdminAssetListItem(asset, { catalogRegistered: false, missingPlatforms: ["ios"] }), visibleAssets: [toAdminAssetListItem({ ...asset, updatedAt: listUpdatedAt })],
    invalidate: mocks.invalidate, setAssets: vi.fn(), truncated: false, isLoading: false,
    search: "", setSearch: vi.fn(), sort: "created", setSort: vi.fn(),
    sortDirection: "desc", setSortDirection: vi.fn(), refresh: vi.fn(),
  }),
}));
vi.mock("@/components/image-editor/ImageEditDialog", () => ({ ImageEditDialog: () => null }));
vi.mock("@/components/editor/MobileBubbleEditor", () => ({ MobileBubbleEditor: (props: ComponentProps<typeof MobileBubbleEditor>) => { mocks.bubbleProps = props; return null; } }));
vi.mock("@/components/editor/InlineBubbleAdjuster", () => ({ default: () => null }));
vi.mock("@/components/admin/AdminBubbleTextPreview", () => ({ default: () => null }));
vi.mock("@/components/editor/BubbleBuilderDialog", () => ({ BubbleBuilderEditor: (props: ComponentProps<typeof BubbleBuilderEditor>) => {
  mocks.builderProps = props;
  useImperativeHandle(props.ref, () => ({ requestClose: mocks.builderRequestClose, hasUnsavedChanges: () => mocks.builderDirty, isBusy: () => mocks.builderBusy }));
  return <div data-testid="bubble-builder" />;
} }));

const asset: AdminAssetCandidate = {
  id: "11111111-2222-4333-8444-555555555555", title: "Existing bubble",
  assetKind: "bubble", slotRole: "bubble_me_1", platform: "all", tags: [],
  fileName: "old.png", mimeType: "image/png", storagePath: "admin-assets/a/old.png",
  createdAt: 1, updatedAt: 1, enabled: true, analysis: { width: 80, height: 60 },
  bubbleAdjustment: { markers: { top: { start: 10, end: 20 }, left: { start: 10, end: 20 }, bottom: { start: 10, end: 30 }, right: { start: 10, end: 30 } } },
};

function paste(files: File[]) {
  fireEvent.paste(window, { clipboardData: { files } });
}
function image(name: string) { return new File(["image"], name, { type: "image/png" }); }

beforeEach(() => {
  listUpdatedAt = asset.updatedAt;
  vi.clearAllMocks();
  mocks.builderDirty = false; mocks.builderBusy = false;
  localStorage.clear();
  vi.mocked(fetchAdminAssetUsageIndex).mockReset().mockResolvedValue({ byAssetId: {}, complete: true, unknownReferences: 0, checkedAt: "2026-10-02" });
  mocks.get.mockResolvedValue(asset);
  mocks.source.mockResolvedValue(image("old.png"));
  mocks.save.mockResolvedValue({ ...asset, id: "new-asset", title: "New bubble" });
  vi.stubGlobal("Image", class {
    naturalWidth = 80; naturalHeight = 60; onload?: () => void;
    set src(_value: string) { queueMicrotask(() => this.onload?.()); }
  });
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function applyGeneratedBubble() {
  const generated: GeneratedBubbleDesign = { spec: createBubbleFamilyDesignSpec("me"), asset: { platform: "android", role: "bubble_me_1", variant: "first", file: image("generated.png"), ...createDefaultBubbleAdjustment({ width: 80, height: 60 }) }, warnings: [] };
  mocks.generate.mockImplementation(async ({ platform }) => ({ ...generated, asset: { ...generated.asset, platform } }));
  await act(async () => { await mocks.builderProps!.onApply!(generated, {}); });
}

async function reopenDetail() {
  const close = screen.queryByRole("button", { name: "패널 닫기" });
  if (close) fireEvent.click(close);
  fireEvent.click(screen.getByRole("button", { name: /에셋 상세 보기/ }));
  await waitFor(() => expect(screen.getByLabelText("후보 이름")).toBeEnabled());
}

it("opens an isolated cached detail until five minutes or a list version change", async () => {
  const now = vi.spyOn(Date, "now").mockReturnValue(100);
  const inspect = vi.spyOn(inspector, "AdminAssetInspector");
  mocks.get.mockResolvedValue({ ...asset });
  render(<AdminAssetsClient />);
  await reopenDetail();
  const original = inspect.mock.calls.at(-1)![0].asset;
  now.mockReturnValue(300_099);
  await reopenDetail();
  const cached = inspect.mock.calls.at(-1)![0].asset;
  expect(cached).toEqual(original);
  expect(cached).not.toBe(original);
  expect(mocks.get).toHaveBeenCalledOnce();
  now.mockReturnValue(300_100);
  await reopenDetail();
  expect(mocks.get).toHaveBeenCalledTimes(2);
  listUpdatedAt++;
  await reopenDetail();
  expect(mocks.get).toHaveBeenCalledTimes(3);
});

it("skips sparse zero usage and replaces cached detail on explicit source refresh", async () => {
  vi.mocked(fetchAdminAssetUsageIndex).mockResolvedValue({ counts: {}, byAssetId: {}, complete: true, unknownReferences: 0, checkedAt: "now" });
  await act(async () => { render(<AdminAssetsClient />); });
  await reopenDetail();
  expect(fetchAdminAssetUsageIndex).toHaveBeenCalledOnce();
  mocks.get.mockResolvedValueOnce({ ...asset, title: "Refreshed" });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "원본 다시 조회" })); });
  await reopenDetail();
  expect(screen.getByLabelText("후보 이름")).toHaveValue("Refreshed");
  expect(mocks.get).toHaveBeenCalledTimes(2);
});

describe("admin asset paste", () => {
  it("reuses the committed builder id after the first detail read fails", async () => {
    mocks.builderSave.mockImplementationOnce(async (_, committed) => {
      committed("builder-id");
      throw new Error("detail read failed");
    }).mockResolvedValueOnce({ ...asset, id: "builder-id" });
    render(<AdminAssetsClient />);
    fireEvent.click(screen.getByRole("button", { name: "말풍선" }));
    fireEvent.click(screen.getByRole("button", { name: "+ 에셋 등록" }));
    fireEvent.click(screen.getByRole("button", { name: "말풍선 빌더 열기" }));
    await applyGeneratedBubble();
    fireEvent.click(screen.getByRole("button", { name: "빌더 후보 저장" }));
    fireEvent.click(await screen.findByRole("button", { name: "저장하기" }));
    const retry = await screen.findByRole("button", { name: "빌더 후보 재시도" });
    expect(mocks.invalidate).toHaveBeenCalledWith("bubble");
    fireEvent.click(retry);
    fireEvent.click(await screen.findByRole("button", { name: "저장하기" }));
    await screen.findByText("관리 후보를 추가했습니다.");
    expect(mocks.builderSave.mock.calls.map(([input]) => input.id)).toEqual([undefined, "builder-id"]);
  });

  it("locks adjustment and builder entry for a committed upload awaiting verification", async () => {
    mocks.save.mockImplementationOnce(async (_, committed) => {
      committed("saved-bubble", Promise.resolve({ status: "disabled" }));
      throw new Error("상세 조회 오류");
    });
    render(<AdminAssetsClient />);
    fireEvent.click(screen.getByRole("button", { name: "말풍선" }));
    paste([image("bubble.png")]);
    fireEvent.click(screen.getByRole("button", { name: "중앙에서 조정" }));
    fireEvent.click(screen.getByRole("button", { name: "관리 후보 저장" }));
    fireEvent.click(await screen.findByRole("button", { name: "저장하기" }));
    await screen.findByText("상세 조회 오류");
    expect(screen.getByRole("button", { name: "말풍선 빌더 열기" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "중앙에서 조정" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "말풍선 편집 화면 보기" })).toBeNull();
    expect(screen.getByRole("button", { name: "남은 항목 재시도" })).toBeEnabled();
  });

  it("moves focus into the drawer and restores each trigger on close", async () => {
    render(<AdminAssetsClient />);
    const add = screen.getByRole("button", { name: "+ 에셋 등록" });
    add.focus();
    fireEvent.click(add);
    expect(screen.getByRole("complementary", { name: "에셋 등록 패널" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "패널 닫기" })).toHaveFocus();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(add).toHaveFocus();
    const card = screen.getByRole("button", { name: /에셋 상세 보기/ });
    card.focus();
    fireEvent.click(card);
    await screen.findByRole("complementary", { name: "에셋 상세 및 수정" });
    const close = screen.getByRole("button", { name: "패널 닫기" });
    expect(close).toHaveFocus();
    fireEvent.click(close);
    expect(card).toHaveFocus();
  });

  it("keeps the file rejection reason visible beyond the normal notice timeout", () => {
    vi.useFakeTimers();
    try {
      const { container } = render(<AdminAssetsClient />);
      fireEvent.click(screen.getByRole("button", { name: "+ 에셋 등록" }));
      const oversized = image("large.png");
      Object.defineProperty(oversized, "size", { value: 20 * 1024 * 1024 + 1 });
      fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [oversized] } });
      act(() => { vi.advanceTimersByTime(4000); });
      expect(screen.getByText(/large.png.*20 MiB/)).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("rechecks a committed id without uploading successful or uncertain files again", async () => {
    const { container } = render(<AdminAssetsClient />);
    expect(container.querySelector("aside")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "+ 에셋 등록" }));
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [image("one.png"), image("two.png")] } });
    fireEvent.change(screen.getByLabelText("two.png 후보 이름"), { target: { value: "second" } });
    mocks.save.mockImplementationOnce(async (_, committed) => {
      committed("existing", Promise.resolve({ status: "disabled" }));
      throw new Error("detail failed");
    });
    fireEvent.click(screen.getByRole("button", { name: "2개 후보 저장" }));
    fireEvent.click(await screen.findByRole("button", { name: "2개 저장하기" }));
    fireEvent.click(await screen.findByRole("button", { name: "남은 항목 재시도" }));
    fireEvent.click(await screen.findByRole("button", { name: "저장하기" }));
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith("existing"));
    expect(mocks.save.mock.calls.map(([input]) => input.title)).toEqual(["one", "second"]);
  });

  it("invalidates a regenerated bubble when the post-save detail read fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("confirm", () => true);
    mocks.builderSave.mockRejectedValueOnce(new Error("detail read failed"));
    render(<AdminAssetsClient />);
    fireEvent.click(screen.getByRole("button", { name: "말풍선" }));
    await reopenDetail();
    fireEvent.click(screen.getByRole("button", { name: "말풍선 빌더 열기" }));
    await applyGeneratedBubble();
    fireEvent.click(screen.getByRole("button", { name: "변경 저장" }));
    fireEvent.click(await screen.findByRole("button", { name: "저장하기" }));
    await waitFor(() => expect(mocks.invalidate).toHaveBeenCalledWith("bubble"));
    fireEvent.click(screen.getByRole("button", { name: "패널 닫기" }));
    fireEvent.click(await screen.findByRole("button", { name: "변경 폐기" }));
    await reopenDetail();
    expect(mocks.get).toHaveBeenCalledTimes(2);
  });

  it("preserves the exact role, OS and priority when regenerating a bubble", async () => {
    const targets = [{ platform: "ios", slotRole: "bubble_me_2", targetKind: "exact_role", priority: 17, enabled: true }];
    const original = { ...asset, slotRole: "bubble_me_2", platform: "ios", targets };
    mocks.get.mockResolvedValue(original);
    mocks.builderSave.mockResolvedValue(original);
    vi.stubGlobal("confirm", () => true);
    render(<AdminAssetsClient />);
    fireEvent.click(screen.getByRole("button", { name: "말풍선" }));
    fireEvent.click(screen.getByRole("button", { name: /에셋 상세 보기/ }));
    await waitFor(() => expect(screen.getByLabelText("후보 이름")).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "말풍선 빌더 열기" }));
    await applyGeneratedBubble();
    fireEvent.click(screen.getByRole("button", { name: "변경 저장" }));
    fireEvent.click(await screen.findByRole("button", { name: "저장하기" }));
    expect(mocks.builderSave).toHaveBeenCalledWith(expect.objectContaining({ targets, slotRole: original.slotRole }));
  });

  it("shows the seeded library while usage loads through its separate API", () => {
    vi.mocked(fetchAdminAssetUsageIndex).mockImplementation(() => new Promise(() => {}));
    render(<AdminAssetsClient initialData={{ ok: true, value: { items: [toAdminAssetListItem(asset)], truncated: false } }} />);
    expect(screen.getByText("Existing bubble")).toBeTruthy();
    expect(fetchAdminAssetUsageIndex).toHaveBeenCalledTimes(1);
    expect(fetchAdminAssetUsageIndex).toHaveBeenCalledWith(expect.any(AbortSignal), "summary");
  });
  it.each(["select", "drop"] as const)("protects a new adjusted bubble before replacing it via %s", async (method) => {
    const { container } = render(<AdminAssetsClient />);
    fireEvent.click(screen.getByRole("button", { name: "말풍선" }));
    fireEvent.click(screen.getByRole("button", { name: "+ 에셋 등록" }));
    const input = container.querySelector('input[type="file"]')!;
    const first = image("first.png");
    const second = image("second.png");
    fireEvent.change(input, { target: { files: [first] } });
    fireEvent.click(screen.getByRole("button", { name: "중앙에서 조정" }));
    const geometry = centeredBubbleGeometry(80, 60);
    const adjusted = { ...geometry, contentInsets: { ...geometry.contentInsets, left: geometry.contentInsets.left + 2 } };
    act(() => mocks.bubbleProps!.onApply({ ...bubbleGeometryToLegacyEdit(adjusted, 80, 60), editedFile: undefined, sourceFile: first, imageState: defaultImageEditState }));
    const replace = () => method === "select"
      ? fireEvent.change(input, { target: { files: [second] } })
      : fireEvent.drop(screen.getByRole("button", { name: "이미지 파일 여러 개 선택 또는 끌어놓기" }), { dataTransfer: { files: [second] } });
    replace();
    expect(await screen.findByRole("dialog", { name: "저장하지 않은 변경이 있습니다" })).toBeInTheDocument();
    expect(mocks.bubbleProps!.sourceFile).toBe(first);
    expect(mocks.bubbleProps!.geometry).toEqual(adjusted);
    fireEvent.click(screen.getByRole("button", { name: "계속 편집" }));
    expect(mocks.bubbleProps!.sourceFile).toBe(first);
    expect(mocks.bubbleProps!.geometry).toEqual(adjusted);
    replace();
    fireEvent.click(await screen.findByRole("button", { name: "변경 폐기" }));
    expect(mocks.bubbleProps!.sourceFile).toBe(second);
    expect(mocks.bubbleProps!.geometry).not.toEqual(adjusted);
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("defers central adjustment until the dirty builder close is confirmed", () => {
    render(<AdminAssetsClient />);
    fireEvent.click(screen.getByRole("button", { name: "말풍선" }));
    fireEvent.click(screen.getByRole("button", { name: "+ 에셋 등록" }));
    fireEvent.click(screen.getByRole("button", { name: "말풍선 빌더 열기" }));
    mocks.builderDirty = true;
    fireEvent.click(screen.getByRole("button", { name: "중앙에서 조정" }));
    expect(mocks.builderRequestClose).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("bubble-builder")).toBeInTheDocument();
    expect(screen.queryByText("이미지 크기 기준으로 말풍선 조정값을 다시 맞췄습니다.")).not.toBeInTheDocument();
    act(() => mocks.builderProps!.onCloseCancelled?.());
    expect(screen.getByTestId("bubble-builder")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "중앙에서 조정" }));
    act(() => mocks.builderProps!.onClose?.());
    expect(screen.queryByTestId("bubble-builder")).not.toBeInTheDocument();
    expect(screen.getByText("이미지 크기 기준으로 말풍선 조정값을 다시 맞췄습니다.")).toBeInTheDocument();
  });
  it("uses the newly applied builder dimensions for deferred central adjustment", async () => {
    const { container } = render(<AdminAssetsClient />);
    fireEvent.click(screen.getByRole("button", { name: "말풍선" }));
    fireEvent.click(screen.getByRole("button", { name: "+ 에셋 등록" }));
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [image("old.png")] } });
    await screen.findByText("자동 분석: 80x60");
    fireEvent.click(screen.getByRole("button", { name: "말풍선 빌더 열기" }));
    mocks.builderDirty = true;
    fireEvent.click(screen.getByRole("button", { name: "중앙에서 조정" }));
    expect(mocks.builderRequestClose).toHaveBeenCalledTimes(1);
    const adjustment = createDefaultBubbleAdjustment({ width: 240, height: 120 });
    const generated: GeneratedBubbleDesign = { spec: createBubbleFamilyDesignSpec("me"), asset: { platform: "android", role: "bubble_me_1", variant: "first", file: image("generated.png"), ...adjustment }, warnings: [] };
    mocks.generate.mockImplementation(async ({ platform }: { platform: "android" | "ios" }) => ({ ...generated, asset: { ...generated.asset, platform } }));
    vi.stubGlobal("Image", class {
      naturalWidth = 240; naturalHeight = 120; onload?: () => void;
      set src(_value: string) { queueMicrotask(() => this.onload?.()); }
    });
    await act(async () => { await mocks.builderProps!.onApply!(generated, {}); });
    await screen.findByText("자동 분석: 240x120");
    act(() => mocks.builderProps!.onClose?.());
    fireEvent.click(await screen.findByRole("button", { name: "변경 폐기" }));
    expect(mocks.bubbleProps!.markers).toEqual(adjustment.markers);
    expect(mocks.bubbleProps!.insets).toEqual(adjustment.insets);
    expect(mocks.bubbleProps!.stretch).toEqual(adjustment.stretch);
    expect(mocks.bubbleProps!.markers).not.toEqual(createDefaultBubbleAdjustment({ width: 80, height: 60 }).markers);
  });
  it("delegates paste to the decoration builder instead of replacing the candidate", () => {
    render(<AdminAssetsClient />);
    fireEvent.click(screen.getByRole("button", { name: "말풍선" }));
    fireEvent.click(screen.getByRole("button", { name: "+ 에셋 등록" }));
    fireEvent.click(screen.getByRole("button", { name: "말풍선 빌더 열기" }));
    paste([image("decoration.png")]);
    expect(screen.queryByRole("button", { name: "decoration.png 제거" })).not.toBeInTheDocument();
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("does not revive an external transition after builder close was cancelled", () => {
    render(<AdminAssetsClient />);
    fireEvent.click(screen.getByRole("button", { name: "말풍선" }));
    fireEvent.click(screen.getByRole("button", { name: "+ 에셋 등록" }));
    fireEvent.click(screen.getByRole("button", { name: "말풍선 빌더 열기" }));
    mocks.builderDirty = true;
    fireEvent.click(screen.getByRole("button", { name: "아이콘", hidden: true }));
    expect(mocks.builderRequestClose).toHaveBeenCalledTimes(1);
    act(() => mocks.builderProps!.onCloseCancelled?.());
    act(() => mocks.builderProps!.onClose?.());
    expect(screen.getByRole("button", { name: "말풍선", hidden: true })).toHaveAttribute("aria-pressed", "true");
  });
  it("blocks source transitions and saving while builder work is pending", () => {
    render(<AdminAssetsClient />);
    fireEvent.click(screen.getByRole("button", { name: "말풍선" }));
    fireEvent.click(screen.getByRole("button", { name: "+ 에셋 등록" }));
    fireEvent.click(screen.getByRole("button", { name: "말풍선 빌더 열기" }));
    mocks.builderBusy = true;
    fireEvent.click(screen.getByRole("button", { name: "아이콘", hidden: true }));
    expect(screen.getByRole("button", { name: "말풍선", hidden: true })).toHaveAttribute("aria-pressed", "true");
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("does not count passive preview initialization as dirty or rebase edits on remount", async () => {
    render(<AdminAssetsClient />);
    fireEvent.click(screen.getByRole("button", { name: "말풍선" }));
    fireEvent.click(screen.getByRole("button", { name: /에셋 상세 보기/ }));
    await waitFor(() => expect(screen.getByLabelText("후보 이름")).toBeEnabled());
    const geometry = centeredBubbleGeometry(80, 60);
    act(() => mocks.bubbleProps!.onPreviewChange?.({ ...bubbleGeometryToLegacyEdit(geometry, 80, 60), flipX: false, isInitial: true }));
    const clean = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);
    expect(screen.getByRole("button", { name: "변경 저장" })).toBeDisabled();
    const changed = { ...geometry, contentInsets: { ...geometry.contentInsets, left: geometry.contentInsets.left + 1 } };
    act(() => mocks.bubbleProps!.onPreviewChange?.({ ...bubbleGeometryToLegacyEdit(changed, 80, 60), flipX: false, isInitial: false }));
    expect(screen.getByRole("button", { name: "변경 저장" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "말풍선 후보 라이브러리 보기" }));
    fireEvent.click(screen.getByRole("button", { name: "중앙에서 조정" }));
    act(() => mocks.bubbleProps!.onPreviewChange?.({ ...bubbleGeometryToLegacyEdit(changed, 80, 60), flipX: false, isInitial: true }));
    fireEvent.click(screen.getAllByRole("button", { name: "새 후보" })[0]);
    expect(await screen.findByRole("button", { name: "계속 편집" })).toBeInTheDocument();
  });
  it("stores transformed artwork as a new candidate instead of losing its bytes in metadata update", async () => {
    render(<AdminAssetsClient />);
    fireEvent.click(screen.getByRole("button", { name: "말풍선" }));
    fireEvent.click(screen.getByRole("button", { name: /에셋 상세 보기/ }));
    await waitFor(() => expect(screen.getByLabelText("후보 이름")).toBeEnabled());
    const geometry = centeredBubbleGeometry(80, 60);
    act(() => mocks.bubbleProps!.onApply({ ...bubbleGeometryToLegacyEdit(geometry, 80, 60), editedFile: image("edited.png"), sourceFile: image("old.png"), imageState: defaultImageEditState }));
    expect(screen.queryByText("편집 중 · Existing bubble")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "관리 후보 저장" }));
    fireEvent.click(await screen.findByRole("button", { name: "저장하기" }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
    expect(mocks.save.mock.calls[0][0].fileName).toBe("edited.png");
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("activates change saving only while the title differs from the saved value", async () => {
    render(<AdminAssetsClient />);
    fireEvent.click(screen.getByRole("button", { name: /에셋 상세 보기/ }));
    await waitFor(() => expect(screen.getByLabelText("후보 이름")).toBeEnabled());
    expect(screen.getByRole("button", { name: "변경 저장" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("후보 이름"), { target: { value: "Changed" } });
    expect(screen.getByRole("button", { name: "변경 저장" })).toBeEnabled();
    fireEvent.change(screen.getByLabelText("후보 이름"), { target: { value: asset.title } });
    expect(screen.getByRole("button", { name: "변경 저장" })).toBeDisabled();
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("saves only the changed title without a second confirmation", async () => {
    mocks.update.mockResolvedValue({ ...asset, title: "New" });
    render(<AdminAssetsClient />);
    fireEvent.click(screen.getByRole("button", { name: /에셋 상세 보기/ }));
    await waitFor(() => expect(screen.getByLabelText("후보 이름")).toBeEnabled());
    const input = screen.getByLabelText("후보 이름");
    expect(input).toHaveAttribute("maxlength", "100");
    expect(fetchAdminAssetUsageIndex).toHaveBeenLastCalledWith(expect.any(AbortSignal), "detail", asset.id);
    fireEvent.change(input, { target: { value: "New" } });
    fireEvent.click(screen.getByRole("button", { name: "변경 저장" }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith(asset.id, { title: "New" }));
    expect(mocks.invalidate).toHaveBeenCalledWith("background");
    expect(fetchAdminAssetUsageIndex).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("republishes only the missing iOS source even if its signed URL is unavailable", async () => {
    mocks.get.mockResolvedValue({ ...asset, previewUrl: "/parent.png", variants: [
      { platform: "ios", fileName: "ios.png", mimeType: "image/png", storagePath: "ios.png" },
    ] });
    mocks.publish.mockResolvedValue({ status: "disabled" });
    render(<AdminAssetsClient />);
    fireEvent.click(screen.getByRole("button", { name: /에셋 상세 보기/ }));
    const retry = await screen.findByRole("button", { name: "누락 미리보기 재게시" });
    await waitFor(() => expect(retry).toBeEnabled());
    fireEvent.click(retry);
    await screen.findByText(/게시 비활성/);
    expect(mocks.source).toHaveBeenLastCalledWith(expect.objectContaining({ storagePath: "ios.png", previewUrl: undefined }));
    expect(mocks.publish).toHaveBeenCalledTimes(1);
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ sourceId: asset.id, variantKey: "ios" }));
    mocks.publish.mockResolvedValueOnce({ status: "skipped", reason: "HTTP 503" });
    fireEvent.click(retry);
    await screen.findByText(/게시 실패.*HTTP 503/);
    await reopenDetail();
    expect(mocks.get).toHaveBeenCalledTimes(2);
  });

  it("opens linked information from the full card without extra actions", async () => {
    vi.mocked(fetchAdminAssetUsageIndex).mockResolvedValue({ byAssetId: { [asset.id]: [{ id: "bundle", title: "Linked", status: "draft", visibility: "private", variants: [{ id: "variant", platform: "ios", slots: ["slot"], appliedSlots: [] }] }] }, complete: true, unknownReferences: 0, checkedAt: "2026-10-02" });
    render(<AdminAssetsClient />);
    fireEvent.click(screen.getByRole("button", { name: `${asset.title} 에셋 상세 보기` }));
    await waitFor(() => expect(screen.getByLabelText("후보 이름")).toBeEnabled());
    expect(await screen.findByText("Linked")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: `${asset.title} 에셋 상세 보기` })).toHaveAccessibleDescription("템플릿 1개");
    expect(screen.queryByRole("button", { name: /템플릿 열기/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "이 이미지로 새 후보 만들기" })).not.toBeInTheDocument();
  });
  it("disables edits until the source baseline is ready, then protects changes", async () => {
    let resolveSource!: (value: File) => void;
    mocks.source.mockReturnValue(new Promise<File>((resolve) => { resolveSource = resolve; }));
    render(<AdminAssetsClient />);
    fireEvent.click(screen.getByRole("button", { name: "말풍선" }));
    fireEvent.click(screen.getByRole("button", { name: /에셋 상세 보기/ }));
    await screen.findByRole("button", { name: "원본 다시 조회" });
    expect(screen.getByLabelText("후보 이름")).toBeDisabled();
    expect(screen.getByRole("button", { name: "원본 다시 조회" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "변경 저장" })).toBeDisabled();
    resolveSource(image("old.png"));
    await waitFor(() => expect(screen.getByLabelText("후보 이름")).toBeEnabled());
    fireEvent.change(screen.getByLabelText("후보 이름"), { target: { value: "Unsaved title" } });
    fireEvent.click(screen.getAllByRole("button", { name: "새 후보" })[0]);
    expect(await screen.findByRole("button", { name: "계속 편집" })).toBeInTheDocument();
  });
  it("keeps unsaved edits when a pasted replacement is cancelled", async () => {
    render(<AdminAssetsClient />);
    fireEvent.click(screen.getAllByRole("button", { name: /에셋 상세 보기/ })[0]);
    await screen.findByRole("button", { name: "원본 다시 조회" });
    await waitFor(() => expect(screen.queryByText("원본 불러오는 중")).not.toBeInTheDocument());
    fireEvent.change(screen.getByLabelText("후보 이름"), { target: { value: "Changed title" } });
    paste([image("replacement.png")]);
    fireEvent.click(await screen.findByRole("button", { name: "계속 편집" }));
    expect(screen.getByLabelText("후보 이름")).toHaveValue("Changed title");
    expect(screen.queryByRole("button", { name: "replacement.png 제거" })).not.toBeInTheDocument();
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("keeps the transition pending and edits intact if saving fails", async () => {
    render(<AdminAssetsClient />);
    fireEvent.click(screen.getAllByRole("button", { name: /에셋 상세 보기/ })[0]);
    await screen.findByRole("button", { name: "원본 다시 조회" });
    await waitFor(() => expect(screen.queryByText("원본 불러오는 중")).not.toBeInTheDocument());
    fireEvent.change(screen.getByLabelText("후보 이름"), { target: { value: "Changed title" } });
    mocks.update.mockRejectedValueOnce(new Error("offline"));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    paste([image("replacement.png")]);
    fireEvent.click(await screen.findByRole("button", { name: "저장 후 이동" }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: "계속 편집" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "계속 편집" }));
    expect(screen.getByLabelText("후보 이름")).toHaveValue("Changed title");
    expect(mocks.invalidate).toHaveBeenCalledWith("background");
    fireEvent.click(screen.getByRole("button", { name: "패널 닫기" }));
    fireEvent.click(await screen.findByRole("button", { name: "변경 폐기" }));
    await reopenDetail();
    expect(mocks.get).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });
  it("holds deletion while a stored system template reference exists", async () => {
    const usage = { byAssetId: { [asset.id]: [{ id: "bundle", title: "Linked", status: "draft", visibility: "private", variants: [] }] }, complete: true, unknownReferences: 0, checkedAt: "2026-10-02" };
    vi.mocked(fetchAdminAssetUsageIndex).mockResolvedValue(usage);
    render(<AdminAssetsClient />);
    await waitFor(() => expect(screen.getByLabelText("시스템 템플릿 연결 필터")).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /에셋 상세 보기/ }));
    await waitFor(() => expect(screen.getByLabelText("후보 이름")).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "에셋 삭제" }));
    await screen.findByText(/미리보기와 내보내기에 필요한 원본/);
    expect(screen.getByRole("button", { name: "삭제" })).toBeDisabled();
  });
  it("preserves usage on a title-only save without another scan", async () => {
    vi.mocked(fetchAdminAssetUsageIndex)
      .mockResolvedValueOnce({ byAssetId: { [asset.id]: [{ id: "bundle", title: "Linked", status: "draft", visibility: "private", variants: [] }] }, complete: true, unknownReferences: 0, checkedAt: "2026-10-02" })
      .mockReturnValue(new Promise(() => {}));
    mocks.update.mockResolvedValue({ ...asset, title: "Changed title" });
    render(<AdminAssetsClient />);
    fireEvent.click(screen.getAllByRole("button", { name: /에셋 상세 보기/ })[0]);
    await screen.findByRole("button", { name: "원본 다시 조회" });
    await waitFor(() => expect(screen.queryByText("원본 불러오는 중")).not.toBeInTheDocument());
    fireEvent.change(screen.getByLabelText("후보 이름"), { target: { value: "Changed title" } });
    paste([image("replacement.png")]);
    fireEvent.click(await screen.findByRole("button", { name: "저장 후 이동" }));
    await waitFor(() => expect(fetchAdminAssetUsageIndex).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("button", { name: /에셋 상세 보기/ })).toHaveAccessibleDescription("템플릿 1개");
    expect(screen.queryByText("연결 조회 중 · 전체 후보 표시 중")).not.toBeInTheDocument();
  });
  it("forces a usage refresh right after deleting", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 })));
    render(<AdminAssetsClient />);
    await waitFor(() => expect(screen.getByLabelText("시스템 템플릿 연결 필터")).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /에셋 상세 보기/ }));
    await waitFor(() => expect(screen.getByLabelText("후보 이름")).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "에셋 삭제" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "삭제" })).toBeEnabled());
    expect(fetchAdminAssetUsageIndex).toHaveBeenCalledTimes(3);
    fireEvent.click(screen.getByRole("button", { name: "삭제" }));
    await waitFor(() => expect(fetchAdminAssetUsageIndex).toHaveBeenCalledTimes(4));
    expect(mocks.invalidate).toHaveBeenCalledWith("background");
    await reopenDetail();
    expect(mocks.get).toHaveBeenCalledTimes(2);
  });
  it("keeps all candidates accessible when a linked-filter refresh fails", async () => {
    vi.mocked(fetchAdminAssetUsageIndex).mockResolvedValueOnce({ byAssetId: { [asset.id]: [{ id: "bundle", title: "Linked", status: "draft", visibility: "private", variants: [] }] }, complete: true, unknownReferences: 0, checkedAt: "2026-10-02" });
    render(<AdminAssetsClient />);
    fireEvent.click(screen.getAllByRole("button", { name: /에셋 상세 보기/ })[0]);
    await screen.findByRole("button", { name: "연결 다시 조회" });
    fireEvent.change(screen.getByLabelText("시스템 템플릿 연결 필터"), { target: { value: "linked" } });
    vi.mocked(fetchAdminAssetUsageIndex).mockRejectedValueOnce(new Error("offline"));
    fireEvent.click(screen.getByRole("button", { name: "연결 다시 조회" }));
    await screen.findByText(/연결 정보를 불러오지 못했습니다/);
    expect(screen.queryByText("연결 조회 실패 · 전체 후보 표시 중")).not.toBeInTheDocument();
    const filter = screen.getByLabelText("시스템 템플릿 연결 필터");
    expect(filter).not.toBeDisabled();
    fireEvent.change(filter, { target: { value: "all" } });
    expect(screen.getByRole("article", { name: "Existing bubble · 수정 중" })).toBeInTheDocument();
  });
  it("ignores an old detail response after accepting a pasted image", async () => {
    let resolveDetail!: (value: AdminAssetCandidate) => void;
    mocks.get.mockReturnValue(new Promise<AdminAssetCandidate>((resolve) => { resolveDetail = resolve; }));
    render(<AdminAssetsClient />);
    fireEvent.click(screen.getByRole("button", { name: "말풍선" }));
    fireEvent.click(screen.getByRole("button", { name: "+ 에셋 등록" }));
    fireEvent.click(screen.getAllByRole("button", { name: /에셋 상세 보기/ })[0]);
    await waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(1));
    paste([image("pasted.png")]);
    resolveDetail(asset);
    await waitFor(() => expect(screen.getByRole("button", { name: "pasted.png 제거" })).toBeInTheDocument());
    expect(screen.queryByText("편집 중 · Existing bubble")).not.toBeInTheDocument();
    expect(mocks.source).not.toHaveBeenCalled();
  });

  it("ignores old platform files that finish loading after paste", async () => {
    let resolveSource!: (value: File) => void;
    mocks.source.mockReturnValue(new Promise<File>((resolve) => { resolveSource = resolve; }));
    render(<AdminAssetsClient />);
    fireEvent.click(screen.getByRole("button", { name: "말풍선" }));
    fireEvent.click(screen.getByRole("button", { name: "+ 에셋 등록" }));
    fireEvent.click(screen.getAllByRole("button", { name: /에셋 상세 보기/ })[0]);
    await waitFor(() => expect(mocks.source).toHaveBeenCalledTimes(2));
    paste([image("pasted.png")]);
    resolveSource(image("old.png"));
    await waitFor(() => expect(screen.queryByText("편집 중 · Existing bubble")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "pasted.png 제거" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "변경 저장" })).not.toBeInTheDocument();
  });

  it("saves a pasted image as a new candidate rather than clearing the edited bubble", async () => {
    render(<AdminAssetsClient />);
    fireEvent.click(screen.getByRole("button", { name: "말풍선" }));
    fireEvent.click(screen.getByRole("button", { name: "+ 에셋 등록" }));
    fireEvent.click(screen.getAllByRole("button", { name: /에셋 상세 보기/ })[0]);
    await waitFor(() => expect(screen.getAllByText("편집 중 · Existing bubble").length).toBeGreaterThan(0));
    await waitFor(() => expect(mocks.source).toHaveBeenCalledTimes(2));
    paste([image("pasted.png")]);
    await waitFor(() => expect(screen.queryByText("편집 중 · Existing bubble")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getAllByRole("button", { name: "관리 후보 저장" })[0]).toBeEnabled());
    fireEvent.click(screen.getAllByRole("button", { name: "관리 후보 저장" })[0]);
    fireEvent.click(await screen.findByRole("button", { name: "저장하기" }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
    expect(mocks.save.mock.calls[0][0].fileName).toBe("pasted.png");
    expect(mocks.save.mock.calls[0][0].id).toBeUndefined();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("replaces the new candidate queue with the first valid clipboard image", async () => {
    const { container } = render(<AdminAssetsClient />);
    fireEvent.click(screen.getByRole("button", { name: "+ 에셋 등록" }));
    const input = container.querySelector('input[type="file"]')!;
    fireEvent.change(input, { target: { files: [image("first.png")] } });
    fireEvent.change(input, { target: { files: [image("second.png")] } });
    expect(screen.getByRole("button", { name: "first.png 제거" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "second.png 제거" })).toBeInTheDocument();
    paste([image("pasted.png"), image("ignored.png")]);
    fireEvent.click(await screen.findByRole("button", { name: "변경 폐기" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "pasted.png 제거" })).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "first.png 제거" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "second.png 제거" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "ignored.png 제거" })).not.toBeInTheDocument();
  });
});

describe("admin console sidebar navigation from the asset workspace", () => {
  function renderInShell() {
    const guard: { check: (href: string) => boolean } = { check: () => false };
    function Probe() {
      guard.check = useAdminNavigationGuardCheck();
      return null;
    }
    render(
      <AdminNavigationGuardProvider>
        <AdminAssetsClient />
        <Probe />
      </AdminNavigationGuardProvider>,
    );
    return guard;
  }

  it("lets the sidebar leave a clean workspace", () => {
    const guard = renderInShell();
    expect(guard.check("/admin")).toBe(false);
  });

  it("asks before the sidebar discards unsaved edits, like the header link", async () => {
    const guard = renderInShell();
    fireEvent.click(screen.getAllByRole("button", { name: /에셋 상세 보기/ })[0]);
    await waitFor(() => expect(screen.getByLabelText("후보 이름")).toBeEnabled());
    fireEvent.change(screen.getByLabelText("후보 이름"), { target: { value: "Changed title" } });

    let blocked = false;
    act(() => { blocked = guard.check("/admin/templates"); });
    expect(blocked).toBe(true);
    expect(await screen.findByRole("dialog", { name: "저장하지 않은 변경이 있습니다" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "계속 편집" }));
    expect(screen.getByLabelText("후보 이름")).toHaveValue("Changed title");
  });

  it("blocks the sidebar while builder work is pending", () => {
    const guard = renderInShell();
    fireEvent.click(screen.getByRole("button", { name: "말풍선" }));
    fireEvent.click(screen.getByRole("button", { name: "+ 에셋 등록" }));
    fireEvent.click(screen.getByRole("button", { name: "말풍선 빌더 열기" }));
    mocks.builderBusy = true;
    let blocked = false;
    act(() => { blocked = guard.check("/admin"); });
    expect(blocked).toBe(true);
    expect(screen.queryByRole("dialog", { name: "저장하지 않은 변경이 있습니다" })).not.toBeInTheDocument();
  });
});

it("renders a locked detail immediately and starts usage before detail resolves", async () => {
  mocks.get.mockReturnValueOnce(new Promise(() => {}));
  render(<AdminAssetsClient />);
  fireEvent.click(screen.getByRole("button", { name: /에셋 상세 보기/ }));
  expect(screen.queryByText("에셋 등록")).toBeNull();
  expect(screen.getByLabelText("후보 이름")).toHaveValue(asset.title);
  expect(screen.getByLabelText("후보 이름")).toBeDisabled();
  expect(screen.getByRole("button", { name: "변경 저장" })).toBeDisabled();
  expect(fetchAdminAssetUsageIndex).toHaveBeenCalledWith(expect.any(AbortSignal), "detail", asset.id);
});

it("uses the selected tab for portrait layout even for a bubble fixture", async () => {
  render(<AdminAssetsClient />);
  for (const tab of ["배경 이미지", "잠금화면 배경", "아이콘", "미분류"]) {
    fireEvent.click(screen.getByRole("button", { name: tab }));
    expect(screen.getByRole("article").firstElementChild).toHaveClass(tab.includes("배경") ? "aspect-[9/16]" : "h-36");
  }
  await act(async () => {});
});

it("invalidates the tab when hiding an asset", async () => {
  mocks.update.mockResolvedValue({ ...asset, enabled: false });
  render(<AdminAssetsClient />);
  fireEvent.click(screen.getByRole("button", { name: /에셋 상세 보기/ }));
  await waitFor(() => expect(screen.getByLabelText("후보 이름")).toBeEnabled());
  fireEvent.click(screen.getByRole("switch", { name: "추천 목록 공개" }));
  fireEvent.click(screen.getByRole("button", { name: "변경 저장" }));
  await waitFor(() => expect(mocks.invalidate).toHaveBeenCalledWith("background"));
  await reopenDetail();
  expect(mocks.get).toHaveBeenCalledTimes(2);
});
