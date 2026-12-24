import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const { rpc, upsert } = vi.hoisted(() => ({ rpc: vi.fn(), upsert: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({ rpc, from: () => ({ upsert }) }) }));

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
  rpc.mockResolvedValue({ error: null });
  upsert.mockResolvedValue({ error: null });
});
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

it("fails closed before persistence", async () => {
  expect((await post("", "bad")).status).toBe(401);
  expect((await post("a".repeat(65537))).status).toBe(413);
  expect((await post(JSON.stringify({ event: { ...event, environment: "PRODUCTION" } }))).status).toBe(400);
  vi.stubEnv("PLAY_BILLING_ENABLED", undefined);
  expect((await post()).status).toBe(404);
  vi.stubEnv("PLAY_BILLING_ENABLED", "true");
  vi.stubEnv("REVENUECAT_WEBHOOK_AUTH_TOKEN", undefined);
  expect((await post()).status).toBe(404);
  expect(rpc).not.toHaveBeenCalled();
  expect(upsert).not.toHaveBeenCalled();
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

it.each([{ type: "TEST" }, { type: "TRANSFER" }, { store: "APP_STORE" }])("records ignored events %#", async fields => {
  expect((await post(JSON.stringify({ event: { ...event, ...fields, receipt: "private" } }))).status).toBe(200);
  expect(rpc).not.toHaveBeenCalled();
  expect(upsert.mock.calls[0][0]).toEqual({
    provider: "revenuecat", environment: "SANDBOX", event_id: "event1", state: "ignored",
  });
});
