import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchAdminAssetUsageIndex, type AdminAssetUsageIndex } from "@/lib/theme/adminAssetUsage";
import { adminAssetUsageRefreshTtlMs, useAdminAssetUsage } from "./useAdminAssetUsage";

vi.mock("@/lib/theme/adminAssetUsage", () => ({ fetchAdminAssetUsageIndex: vi.fn() }));
const fetchUsage = vi.mocked(fetchAdminAssetUsageIndex);
const usage = (checkedAt: string): AdminAssetUsageIndex => ({ byAssetId: {}, complete: true, unknownReferences: 0, checkedAt });
let now = 0;

beforeEach(() => {
  now = 1_000_000;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  fetchUsage.mockReset().mockResolvedValue(usage("first"));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const comeBack = () => act(async () => {
  window.dispatchEvent(new Event("focus"));
  document.dispatchEvent(new Event("visibilitychange"));
});
const mount = () => act(async () => renderHook(() => useAdminAssetUsage()));

describe("useAdminAssetUsage", () => {
  it("refetches on return only after the TTL, once per return", async () => {
    await mount();
    now += adminAssetUsageRefreshTtlMs - 1;
    await comeBack();
    expect(fetchUsage).toHaveBeenCalledTimes(1);
    now += 1;
    await comeBack();
    expect(fetchUsage).toHaveBeenCalledTimes(2);
  });

  it("forces a refetch within the TTL and keeps the previous value until it answers", async () => {
    const { result } = await mount();
    let answer!: (value: AdminAssetUsageIndex) => void;
    fetchUsage.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    await act(async () => result.current.refreshUsage());
    expect(fetchUsage).toHaveBeenCalledTimes(2);
    expect(result.current.usageIndex?.checkedAt).toBe("first");
    await act(async () => answer(usage("second")));
    expect(result.current.usageIndex?.checkedAt).toBe("second");
  });

  it("drops the previous value when the refetch fails", async () => {
    const { result } = await mount();
    fetchUsage.mockRejectedValueOnce(new Error("offline"));
    await act(async () => result.current.refreshUsage());
    expect(result.current.usageIndex).toBeNull();
    expect(result.current.usageError).toBeTruthy();
  });
});

it("never replays a forced summary request on drawer close", async () => {
  const { result, rerender } = await act(async () => renderHook(({ id }: { id?: string }) =>
    useAdminAssetUsage(id), { initialProps: {} }));
  await act(async () => result.current.refreshUsage());
  expect(fetchUsage).toHaveBeenLastCalledWith(expect.any(AbortSignal), "fresh");
  await act(async () => rerender({ id: "second" }));
  await act(async () => result.current.refreshUsage());
  expect(fetchUsage).toHaveBeenLastCalledWith(expect.any(AbortSignal), "detail", "second");
  await act(async () => rerender({}));
  expect(fetchUsage).toHaveBeenCalledTimes(4);
  expect(result.current.detailUsage).toBeNull();
  expect(result.current.usageIndex).toBeTruthy();
});
