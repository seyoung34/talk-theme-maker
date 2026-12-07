import { beforeEach, expect, it, vi } from "vitest";
const { rpc, from } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({ rpc, from }) }));
import { getExportQuota, isExportDailyLimitError, prepareExportJobIdentity } from "./credits";
beforeEach(() => rpc.mockReset());
it("maps quota from the service RPC", async () => {
  rpc.mockResolvedValue({ data: [{ used: 1, limit: 3, remaining: 2, resets_at: "2026-12-07T15:00:00Z", overflow_mode: "credit" }], error: null });
  expect(await getExportQuota("user")).toEqual({ used: 1, limit: 3, remaining: 2, resetsAt: "2026-12-07T15:00:00Z", overflowMode: "credit" });
  expect(rpc).toHaveBeenCalledWith("get_export_quota", { p_user_id: "user" });
});
it("propagates unavailable quota instead of inventing free entitlements", async () => {
  const error = { message: "database unavailable" };
  rpc.mockResolvedValue({ data: null, error });
  await expect(getExportQuota("user")).rejects.toBe(error);
  rpc.mockResolvedValue({ data: [], error: null });
  await expect(getExportQuota("user")).rejects.toThrow("export_quota_invalid");
});
it("recognizes daily limits separately from insufficient credits", () => {
  expect(isExportDailyLimitError(new Error("export_daily_limit"))).toBe(true);
  expect(isExportDailyLimitError({ message: "export_daily_limit" })).toBe(true);
  expect(isExportDailyLimitError({ message: "insufficient_credits" })).toBe(false);
});
it.each([0, 1])("reads actual reservation cost %s rather than inferring it from balance", async (cost) => {
  const chain = { update: vi.fn(), eq: vi.fn(), select: vi.fn(), single: vi.fn() };
  chain.update.mockReturnValue(chain);
  chain.eq.mockReturnValue(chain);
  chain.select.mockReturnValue(chain);
  chain.single.mockResolvedValue({ data: { export_number: 1, credit_cost: cost }, error: null });
  from.mockReturnValue(chain);
  expect((await prepareExportJobIdentity({ userId: "user", exportJobId: "job", exportName: "theme" })).creditCost).toBe(cost);
  expect(chain.select).toHaveBeenCalledWith(expect.stringContaining("credit_cost"));
});
