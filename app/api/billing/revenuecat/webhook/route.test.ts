import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({ rpc }) }));

const event = {
  id: "event1", environment: "SANDBOX", app_id: "app", store: "PLAY_STORE",
  type: "NON_RENEWING_PURCHASE", product_id: "talktheme_credit_1", transaction_id: "GPA.1",
  app_user_id: "11111111-1111-4111-8111-111111111111", price_in_purchased_currency: 990, currency: "KRW",
};
function post(body = JSON.stringify({ event }), authorization = "secret") {
  return POST(new Request("https://example.org", { method: "POST", headers: { authorization }, body }));
}

beforeEach(() => {
  vi.stubEnv("PLAY_BILLING_ENABLED", "true");
  vi.stubEnv("REVENUECAT_APP_ID", "app");
  vi.stubEnv("REVENUECAT_ENVIRONMENT", "SANDBOX");
  vi.stubEnv("REVENUECAT_WEBHOOK_AUTH_TOKEN", "secret");
  rpc.mockResolvedValue({ data: "processed" });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); vi.restoreAllMocks(); });

it("fails closed before persistence", async () => {
  expect((await post("", "bad")).status).toBe(401);
  expect((await post("a".repeat(65537))).status).toBe(413);
  expect((await post(JSON.stringify({ event: { ...event, environment: "PRODUCTION" } }))).status).toBe(200);
  expect((await post(JSON.stringify({ event: { ...event, app_id: "other" } }))).status).toBe(200);
  expect((await post("{}")).status).toBe(400);
  vi.stubEnv("PLAY_BILLING_ENABLED", undefined);
  expect((await post()).status).toBe(404);
  vi.stubEnv("PLAY_BILLING_ENABLED", "true");
  vi.stubEnv("REVENUECAT_WEBHOOK_AUTH_TOKEN", undefined);
  expect((await post()).status).toBe(404);
  expect(rpc).not.toHaveBeenCalled();
});

it("acknowledges settlement and duplicates, retries DB failures", async () => {
  expect((await post()).status).toBe(200);
  expect(rpc).toHaveBeenCalledWith("apply_play_purchase", expect.objectContaining({
    p_event_id: event.id, p_transaction_id: event.transaction_id, p_effect: "purchase",
  }));
  rpc.mockResolvedValueOnce({ data: "duplicate" }).mockResolvedValueOnce({ error: {} });
  expect((await post()).status).toBe(200);
  expect((await post()).status).toBe(500);
});

it.each([
  [{ type: "TEST" }, "test"], [{ type: "TRANSFER" }, "transfer"], [{ store: "APP_STORE" }, "other_store"],
] as const)("records ignored events %#", async (fields, reason) => {
  rpc.mockResolvedValueOnce({ data: "ignored" });
  expect((await post(JSON.stringify({ event: { ...event, ...fields, receipt: "private" } }))).status).toBe(200);
  expect(rpc.mock.calls[0][1]).toMatchObject({ p_effect: null, p_reason_code: reason });
  expect(JSON.stringify(rpc.mock.calls)).not.toContain("private");
});

it("records safe review metadata and accepts corrected redelivery", async () => {
  const refund = { ...event, type: "CANCELLATION", price_in_purchased_currency: -990, receipt: "private" };
  rpc.mockResolvedValueOnce({ data: "review" });
  expect((await post(JSON.stringify({ event: { ...refund, cancel_reason: "private" } }))).status).toBe(200);
  expect(rpc.mock.calls[0][1]).toMatchObject({
    p_effect: null, p_reason_code: "unverified_cancel_reason", p_transaction_id: event.transaction_id,
    p_app_user_id: event.app_user_id, p_sku: event.product_id, p_event_id: event.id,
  });
  expect(console.warn).toHaveBeenCalledWith(expect.objectContaining({
    event: "webhook_review", operation: "billing.webhook", stage: "settlement",
  }));
  expect((await post(JSON.stringify({ event: { ...refund, cancel_reason: "CUSTOMER_SUPPORT" } }))).status).toBe(200);
  expect(rpc.mock.calls[1][1]).toMatchObject({ p_event_id: event.id, p_effect: "refund" });
  expect(JSON.stringify([rpc.mock.calls, vi.mocked(console.warn).mock.calls])).not.toMatch(/secret|private/);
});

it("logs only safe diagnostics on database failures", async () => {
  rpc.mockResolvedValueOnce({ data: "error" }).mockRejectedValueOnce(new Error("private"));
  expect((await post()).status).toBe(500);
  expect((await post()).status).toBe(500);
  expect(console.error).toHaveBeenCalledWith(expect.objectContaining({
    event: "operation_failed", dependency: "database", httpStatus: 500,
  }));
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(/secret|private|GPA|11111111/);
});
