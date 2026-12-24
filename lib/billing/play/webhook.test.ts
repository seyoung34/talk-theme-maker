import { describe, expect, it } from "vitest";
import { candidate } from "./webhook";
import { playUnits } from "./products";

const purchase = {
  type: "NON_RENEWING_PURCHASE", store: "PLAY_STORE", transaction_id: "GPA.123",
  product_id: "talktheme_credit_5", app_user_id: "11111111-1111-4111-8111-111111111111",
  currency: "KRW", price_in_purchased_currency: 5000,
};
const refund = { ...purchase, type: "CANCELLATION", cancel_reason: "CUSTOMER_SUPPORT", price_in_purchased_currency: -5000 };

describe("Play candidates", () => {
  it("accepts only listed consumables and explicit refunds", () => {
    expect([1,2,5,10].map(n => playUnits(`talktheme_credit_${n}`))).toEqual([1,2,5,undefined]);
    expect(candidate(purchase)?.p_effect).toBe("purchase");
    expect(candidate(refund)).toMatchObject({ p_effect: "refund", p_price: 5000 });
  });
  it("allows anonymous history only alongside a verified primary identity", () => {
    const anon = "$RCAnonymousID:abc123";
    const linked = { ...purchase, aliases: [anon, purchase.app_user_id], original_app_user_id: anon };
    expect(candidate(linked)?.p_effect).toBe("purchase");
    expect(candidate({ ...linked, aliases: [anon, "other"] })).toBeNull();
    expect(candidate({ ...linked, app_user_id: anon })).toBeNull();
  });
  it.each([
    { ...refund, cancel_reason: undefined }, { ...refund, cancel_reason: "DEVELOPER_INITIATED" },
    { ...purchase, app_user_id: "$RCAnonymousID:abc" }, { ...purchase, aliases: ["other"] },
    { ...purchase, product_id: "other" }, { ...purchase, transaction_id: "" },
    { ...refund, is_partial_refund: true }, { ...refund, cancel_reason: "BILLING_ERROR" },
    { ...refund, price_in_purchased_currency: 0 },
  ])("rejects ambiguous event %#", event => expect(candidate(event)).toBeNull());
});
