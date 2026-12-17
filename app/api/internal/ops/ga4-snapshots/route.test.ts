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
  expect(mocks.upsert.mock.calls.slice(1).map(([rows]) => rows[0].snapshot_date))
    .toEqual(["2026-12-15", "2026-12-14", "2026-12-13", "2026-12-12", "2026-12-11"]);
});
it("skips final reports and permits an explicit force refresh", async () => {
  const kinds = ["overview", "events", "acquisition", "active_users", "export_failures"];
  mocks.select.mockResolvedValue({ data: kinds.map((report_kind) => ({ report_kind, status: "final" })) });
  await POST(request());
  expect(mocks.read).not.toHaveBeenCalled();
  await POST(request("?force=1"));
  expect(mocks.read).toHaveBeenCalledTimes(6);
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

it("preserves a successful provisional report on a failed refresh", async () => {
  mocks.select.mockResolvedValue({ data: [{ report_kind: "overview", status: "provisional" }] });
  mocks.read.mockResolvedValue([
    { kind: "overview", ok: false, payload: { error: "unavailable" } },
    { kind: "events", ok: false, payload: { error: "unavailable" } },
  ]);
  await POST(request());
  expect(mocks.upsert.mock.calls[0][0]).toEqual([
    expect.objectContaining({ report_kind: "events", status: "failed" }),
  ]);
});

it("retains failed status for an already failed report and skips empty writes", async () => {
  mocks.select.mockResolvedValue({ data: [{ report_kind: "overview", status: "failed" }] });
  mocks.read.mockResolvedValue([{ kind: "overview", ok: false, payload: { error: "unavailable" } }]);
  await POST(request());
  expect(mocks.upsert.mock.calls[0][0][0]).toMatchObject({ report_kind: "overview", status: "failed" });
  mocks.upsert.mockClear();
  mocks.select.mockResolvedValue({ data: [{ report_kind: "overview", status: "provisional" }] });
  await POST(request());
  expect(mocks.upsert).not.toHaveBeenCalled();
});

it("recovers yesterday's failed D-3 report in today's D-4 retry window", async () => {
  const kinds = ["overview", "events", "acquisition", "active_users", "export_failures"];
  mocks.select.mockImplementation(async (_field: string, date: string) => ({
    data: kinds.map((report_kind) => ({
      report_kind, status: date === "2026-12-14" && report_kind === "overview" ? "failed" : "final",
    })),
  }));
  await POST(request());
  expect(mocks.read).toHaveBeenCalledExactlyOnceWith("2026-12-14", { kinds: ["overview"] });
  expect(mocks.upsert.mock.calls[0][0][0]).toMatchObject({ snapshot_date: "2026-12-14", status: "final" });
});
