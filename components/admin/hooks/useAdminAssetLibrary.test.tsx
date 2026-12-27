import { StrictMode, type ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useAdminAssetLibrary } from "./useAdminAssetLibrary";
import { listAdminAssetLibrary } from "@/lib/theme/adminAssets";
import type { AdminAssetKind } from "@/lib/theme/adminAssets";

vi.mock("@/lib/theme/adminAssets", () => ({ listAdminAssetLibrary: vi.fn(async () => ({ items: [], truncated: false })) }));
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });

it("skips fresh tabs, revalidates at 60 seconds and bypasses TTL after invalidation or refresh", async () => {
  const now = vi.spyOn(Date, "now").mockReturnValue(100);
  const initialData = { ok: true as const, value: { items: [], truncated: true } };
  const onError = vi.fn();
  const { result, rerender } = renderHook(({ assetKind }: { assetKind: AdminAssetKind }) => useAdminAssetLibrary({ assetKind, onError, initialData }), {
    initialProps: { assetKind: "background" }, wrapper: ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>,
  });
  expect(result.current.truncated).toBe(true);
  expect(listAdminAssetLibrary).not.toHaveBeenCalled();
  rerender({ assetKind: "icon" });
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  expect(listAdminAssetLibrary).toHaveBeenCalledWith(expect.objectContaining({ assetKind: "icon" }));
  now.mockReturnValue(60_099);
  rerender({ assetKind: "background" });
  expect(result.current.truncated).toBe(true);
  rerender({ assetKind: "icon" });
  expect(listAdminAssetLibrary).toHaveBeenCalledTimes(1);
  now.mockReturnValue(60_100);
  rerender({ assetKind: "background" });
  expect(result.current.truncated).toBe(true);
  expect(result.current.isLoading).toBe(true);
  await waitFor(() => expect(result.current.truncated).toBe(false));
  expect(listAdminAssetLibrary).toHaveBeenCalledTimes(2);
  await act(() => result.current.refresh());
  expect(listAdminAssetLibrary).toHaveBeenCalledTimes(3);
  await act(async () => rerender({ assetKind: "icon" }));
  act(() => result.current.invalidate("background"));
  await act(async () => rerender({ assetKind: "background" }));
  expect(listAdminAssetLibrary).toHaveBeenCalledTimes(5);
});

it("appends a cursor page and resets on search", async () => {
  const initialData = { ok: true as const, value: { items: [], total: 61, truncated: true, nextCursor: "last" } };
  const { result } = renderHook(() => useAdminAssetLibrary({ assetKind: "legacy", initialData, onError: vi.fn() }));
  await act(() => result.current.loadMore!());
  expect(listAdminAssetLibrary).toHaveBeenCalledWith(expect.objectContaining({ cursor: "last", assetKind: "legacy" }));
  expect(result.current.total).toBe(61);
  act(() => result.current.setSearch("tail"));
  await waitFor(() => expect(listAdminAssetLibrary).toHaveBeenLastCalledWith({
    assetKind: "legacy", search: "tail", sort: "created", direction: "desc", filter: "all",
  }));
});
