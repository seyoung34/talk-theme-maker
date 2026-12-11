import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ user: vi.fn(), quota: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/billing/credits", () => ({ getCurrentUserOrNull: mocks.user, getExportQuota: mocks.quota, signupBonusCampaignKey: "signup_bonus_v1" }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({ from: mocks.from }) }));
import { GET } from "./route";
beforeEach(() => {
  vi.resetAllMocks();
  const chain = { select: vi.fn(), eq: vi.fn(), order: vi.fn(), limit: vi.fn(), maybeSingle: vi.fn(), upsert: vi.fn() };
  for (const key of ["select", "eq", "order"] as const) chain[key].mockReturnValue(chain);
  for (const key of ["limit", "maybeSingle", "upsert"] as const) chain[key].mockResolvedValue({ data: null, error: null });
  mocks.from.mockReturnValue(chain);
});
it("does not expose quota for anonymous callers", async () => {
  mocks.user.mockResolvedValue(null);
  expect((await (await GET()).json()).exportQuota).toBeNull();
  expect(mocks.quota).not.toHaveBeenCalled();
});
it("returns quota for the authenticated user", async () => {
  mocks.user.mockResolvedValue({ id: "user" });
  const quota = { used: 0, limit: 1, remaining: 1, resetsAt: "2026-12-07T15:00:00Z", overflowMode: "credit" };
  mocks.quota.mockResolvedValue(quota);
  expect((await (await GET()).json()).exportQuota).toEqual(quota);
  expect(mocks.quota).toHaveBeenCalledWith("user");
});
it("returns a controlled failure when quota lookup fails", async () => {
  mocks.user.mockResolvedValue({ id: "user" });
  mocks.quota.mockRejectedValue(new Error("offline"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect((await GET()).status).toBe(500);
  vi.restoreAllMocks();
});
