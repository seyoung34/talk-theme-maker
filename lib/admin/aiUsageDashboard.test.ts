import { afterEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/admin/ai/usage/route";
import { aggregate, range } from "./aiUsageDashboard";
import { billing, monitoring, optionalSource } from "./aiUsageCloud";
const auth = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/auth", () => ({ getCurrentAdmin: auth }));
vi.mock("@/lib/theme/export/buildJobClient", () => ({
  getImpersonatedAccessToken: async () => "test",
  readGcpOidcConfig: () => ({}),
}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it.each([
  [null, 401],
  [{ id: "user" }, 403],
] as const)("guards usage for %j", async (user, status) => {
  auth.mockResolvedValue({ configured: true, user, profile: null });
  expect(
    (await GET(new Request("https://test/api/admin/ai/usage"))).status,
  ).toBe(status);
});
const window = range("month", Date.parse("2026-12-01T16:00Z"));
it("separates KST days and nets only AI refunds", () => {
  expect(window.dates).toEqual(["2026-12-01", "2026-12-02"]);
  const a = aggregate(window.dates);
  expect(a.result(0).unit).toBeNull();
  a.job({
    created_at: window.start,
    kind: "generate",
    status: "settled",
    cost_usd: 1,
    error_code: null,
  });
  a.job({
    created_at: window.todayStart,
    kind: "revision",
    status: "refunded",
    cost_usd: 2,
    error_code: "moderation_blocked",
  });
  a.entry({ type: "generation", amount: -10 });
  a.entry({ type: "generation", amount: 4 });
  a.entry({ type: "export", amount: 3 });
  a.entry({ type: "purchase", amount: 20 });
  a.balance({ balance: 12 });
  expect(a.result(4)).toMatchObject({
    total: 2,
    refused: 1,
    usd: 3,
    today: 2,
    capRatio: 0.5,
    net: 6,
    unit: 0.5,
    credits: { purchase: 20, balance: 12, exportRefund: 3 },
    rates: { settled: 0.5 },
    daily: { "2026-12-02": { revision: 1 } },
  });
});
it("tracks classes and 429 across midnight", async () => {
  const page = (code: string, n: number, endTime: string) =>
    Response.json({
      timeSeries: [
        {
          metric: {
            labels: {
              response_code_class: code[0] + "xx",
              response_code: code,
            },
          },
          points: [{ interval: { endTime }, value: { int64Value: String(n) } }],
        },
      ],
    });
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(page("429", 2, window.todayStart))
      .mockResolvedValueOnce(page("503", 3, window.end)),
  );
  expect(await optionalSource(monitoring, window)).toMatchObject({
    available: true,
    data: {
      total: 5,
      limited: 2,
      clientRate: 0.4,
      serverRate: 0.6,
      daily: { "2026-12-01": 2, "2026-12-02": 3 },
    },
  });
});
it("keeps invoice costs separate and aggregates net Gemini spend", async () => {
  const row = (service: string) => ({
    f: [window.dates[0], service, "SKU", "KRW", "10", "7"].map((v) => ({ v })),
  });
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        Response.json({
          jobComplete: true,
          rows: [row("Gemini API"), row("Invoice"), row("Gemini API")],
        }),
      ),
  );
  expect(await optionalSource(billing, window)).toMatchObject({
    available: true,
    data: {
      total: 21,
      gemini: 14,
      items: [{ gross: 20, net: 14 }, { service: "Invoice" }],
    },
  });
});
it("fails closed on invalid table names and isolates provider failures", async () => {
  const fetch = vi.fn().mockRejectedValue(Error("sensitive"));
  vi.stubGlobal("fetch", fetch);
  vi.stubEnv("GCP_BILLING_EXPORT_TABLE", "x.y.z; SELECT 1");
  expect((await optionalSource(billing, window)).available).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
  vi.unstubAllEnvs();
  for (const result of await Promise.all([
    optionalSource(billing, window),
    optionalSource(monitoring, window),
  ])) {
    expect(result.available).toBe(false);
    expect(JSON.stringify(result)).not.toContain("sensitive");
  }
});
