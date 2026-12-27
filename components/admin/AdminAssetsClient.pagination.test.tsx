import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { toAdminAssetListItem } from "@/lib/theme/adminAssetList";
import { fetchAdminAssetUsageIndex } from "@/lib/theme/adminAssetUsage";
import { getAdminAssetCandidate, listAdminAssetLibrary, updateAdminAssetCandidate, type AdminAssetCandidate } from "@/lib/theme/adminAssets";
import { useAdminAssetLibrary } from "./hooks/useAdminAssetLibrary";
import AdminAssetsClient from "./AdminAssetsClient";

vi.mock("@/lib/theme/adminAssets", async original => ({
  ...await original<typeof import("@/lib/theme/adminAssets")>(),
  getAdminAssetCandidate: vi.fn(), listAdminAssetLibrary: vi.fn(), updateAdminAssetCandidate: vi.fn(),
}));
vi.mock("@/lib/theme/adminAssetUsage", async original => ({
  ...await original<typeof import("@/lib/theme/adminAssetUsage")>(), fetchAdminAssetUsageIndex: vi.fn(),
}));
vi.mock("@/lib/theme/assetCatalog/shadowPublishClient", () => ({ whenShadowPublishesSettle: async () => {} }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

const asset: AdminAssetCandidate = {
  id: "second", title: "Second", assetKind: "background", slotRole: "main_background",
  platform: "all", tags: [], fileName: "2.png", mimeType: "image/png", storagePath: "2.png",
  createdAt: 1, updatedAt: 1, enabled: true,
};
const first = toAdminAssetListItem({ ...asset, id: "first", title: "First" });
const second = toAdminAssetListItem(asset, { catalogRegistered: false });
const page = { items: [first], total: 2, nextCursor: "more", truncated: true };

it("retains the linked second page and drawer across detail reads and a rename", async () => {
  const summary = { complete: true, unknownReferences: 0, counts: { first: 1, second: 1 }, byAssetId: {}, checkedAt: "before" };
  vi.mocked(fetchAdminAssetUsageIndex).mockResolvedValueOnce(summary).mockResolvedValue({
    ...summary, checkedAt: "after", counts: { second: 1, first: 1 },
    byAssetId: { second: [{ id: "bundle", title: "Connected", status: "draft", visibility: "private", variants: [] }] },
  });
  vi.mocked(getAdminAssetCandidate).mockResolvedValue(asset);
  vi.mocked(updateAdminAssetCandidate).mockResolvedValue({ ...asset, title: "Renamed" });
  const list = vi.mocked(listAdminAssetLibrary);
  list.mockResolvedValueOnce(page).mockResolvedValueOnce({ items: [second], truncated: false });
  render(<AdminAssetsClient initialData={{ ok: true, value: { items: [], truncated: false } }} />);
  await waitFor(() => expect(screen.getByRole("option", { name: "템플릿 연결" })).toBeEnabled());
  fireEvent.change(screen.getByLabelText("시스템 템플릿 연결 필터"), { target: { value: "linked" } });
  fireEvent.click(await screen.findByRole("button", { name: "더 보기" }));
  fireEvent.click(await screen.findByRole("button", { name: "Second 에셋 상세 보기" }));
  await screen.findByText("Connected");
  expect(list).toHaveBeenCalledTimes(2);
  expect(screen.getByText("표시 2 / 전체 2")).toBeInTheDocument();
  expect(screen.getByText(/미리보기 미게시/, { selector: "p" })).toBeInTheDocument();

  list.mockResolvedValueOnce({ ...page, nextCursor: "new" })
    .mockResolvedValueOnce({ items: [{ ...second, title: "Renamed" }], truncated: false });
  fireEvent.change(screen.getByLabelText("후보 이름"), { target: { value: "Renamed" } });
  fireEvent.click(screen.getByRole("button", { name: "변경 저장" }));
  await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: "new", filter: "linked" })));
  expect(screen.getByRole("article", { name: "Renamed · 수정 중" })).toBeInTheDocument();
  expect(screen.getByText("표시 2 / 전체 2")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "패널 닫기" }));
  expect(fetchAdminAssetUsageIndex).toHaveBeenCalledTimes(2);
  expect(list).toHaveBeenCalledTimes(4);
});

it("keeps later pages after removal and resolves a republished item outside the missing filter", async () => {
  const list = vi.mocked(listAdminAssetLibrary);
  const third = { ...second, id: "third" };
  list.mockResolvedValueOnce({ items: [second, third], truncated: false });
  const { result, rerender } = renderHook(({ editingId }: { editingId?: string }) => useAdminAssetLibrary({
    initialData: { ok: true, value: { ...page, total: 3 } }, assetKind: "background", filter: "missing", editingId, onError: vi.fn(),
  }), { initialProps: {} });
  await act(async () => result.current.loadMore!());
  rerender({ editingId: second.id });
  expect(result.current.currentItem?.catalogRegistered).toBe(false);
  list.mockResolvedValueOnce(page).mockResolvedValueOnce({ items: [third], truncated: false })
    .mockResolvedValueOnce({ items: [{ ...second, catalogRegistered: true }], truncated: false });
  await act(async () => result.current.refresh());
  expect(result.current.assets.map(item => item.id)).toEqual(["first", "third"]);
  expect(result.current.total).toBe(2);
  expect(result.current.currentItem?.catalogRegistered).toBe(true);
  expect(list).toHaveBeenLastCalledWith({ assetId: "second", assetKind: "background" });

  rerender({});
  list.mockResolvedValueOnce({ items: [third], total: 1, truncated: false });
  await act(async () => result.current.refresh());
  expect(result.current.assets).toEqual([third]);
  expect(result.current.total).toBe(1);
});

it("filters hidden cards and saves recommendation visibility through metadata", async () => {
  const hidden = { ...asset, enabled: false };
  const items = [toAdminAssetListItem(hidden)];
  vi.mocked(fetchAdminAssetUsageIndex).mockResolvedValue({ complete: true, unknownReferences: 0, byAssetId: {}, checkedAt: "now" });
  vi.mocked(getAdminAssetCandidate).mockResolvedValue(hidden);
  vi.mocked(updateAdminAssetCandidate).mockResolvedValue(asset);
  const list = vi.mocked(listAdminAssetLibrary).mockResolvedValue({ items, truncated: false });
  render(<AdminAssetsClient initialData={{ ok: true, value: { items: [first, ...items], truncated: false } }} />);
  expect(screen.getByRole("article", { name: "First" })).not.toHaveTextContent("비공개");
  expect(screen.getByRole("article", { name: "Second" })).toHaveTextContent("비공개");
  fireEvent.change(screen.getByLabelText("시스템 템플릿 연결 필터"), { target: { value: "hidden" } });
  await waitFor(() => expect(list).toHaveBeenCalledWith(expect.objectContaining({ filter: "hidden" })));
  fireEvent.click(await screen.findByRole("button", { name: "Second 에셋 상세 보기" }));
  const toggle = await screen.findByRole("switch", { name: "추천 목록 공개" });
  expect(toggle).toHaveAttribute("aria-checked", "false");
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-checked", "true");
  fireEvent.click(screen.getByRole("button", { name: "변경 저장" }));
  await waitFor(() => expect(updateAdminAssetCandidate).toHaveBeenCalledWith(asset.id, { title: asset.title, enabled: true }));
});
