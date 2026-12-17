import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";
const mocks = vi.hoisted(() => ({ read: vi.fn(), select: vi.fn(), upsert: vi.fn() }));
vi.mock("@/lib/analytics/ga4DataApi", async (original) => ({
  ...await original<typeof import("@/lib/analytics/ga4DataApi")>(), readGa4SnapshotReports: mocks.read,
}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({ from: () => ({
    select: () => ({ eq: mocks.select }), upsert: mocks.upsert,
  }) }),
}));
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-18T00:00:00Z"));
  vi.stubEnv("OPS_NOTIFICATIONS_DRAIN_TOKEN", "token");
  mocks.select.mockReset().mockResolvedValue({ data: [], error: null });
  mocks.upsert.mockReset().mockResolvedValue({ error: null });
  mocks.read.mockReset().mockResolvedValue([{ kind: "overview", ok: true, payload: { rows: [] } }]);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });
const request = (query = "", token = "token") => new Request("https://internal/api/internal/ops/ga4-snapshots" + query, {
  method: "POST", headers: { "x-ops-notifications-token": token },
});
it("rejects unauthorized requests before any query", async () => {
  expect((await POST(request("", "wrong"))).status).toBe(401);
  expect(mocks.select).not.toHaveBeenCalled();
});
it("stores D-1 provisional and D-3 final", async () => {
  expect((await POST(request())).status).toBe(200);
  expect(mocks.upsert.mock.calls[0][0][0]).toMatchObject({ snapshot_date: "2026-12-17", status: "provisional" });
  expect(mocks.upsert.mock.calls[1][0][0]).toMatchObject({ snapshot_date: "2026-12-15", status: "final" });
});
it("skips final reports and permits an explicit force refresh", async () => {
  const kinds = ["overview", "events", "acquisition", "active_users", "export_failures"];
  mocks.select.mockResolvedValue({ data: kinds.map((report_kind) => ({ report_kind, status: "final" })) });
  await POST(request());
  expect(mocks.read).not.toHaveBeenCalled();
  await POST(request("?force=1"));
  expect(mocks.read).toHaveBeenCalledTimes(2);
});
it("rejects an invalid date", async () => {
  expect((await POST(request("?date=2026-02-30"))).status).toBe(400);
});
it("isolates failed reports from successful reports", async () => {
  mocks.read.mockResolvedValue([
    { kind: "overview", ok: true, payload: { rows: [] } },
    { kind: "export_failures", ok: false, payload: { error: "custom_dimension_unavailable" } },
  ]);
  await POST(request());
  expect(mocks.upsert.mock.calls[1][0].map((r: { status: string }) => r.status)).toEqual(["final", "failed"]);
});
