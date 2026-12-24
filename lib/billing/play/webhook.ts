import { createAdminClient, createClient } from "@/lib/supabase/server";
import { playUnits } from "./products";

export async function getPlayAppUserId() {
  const { data: { user }, error } = await (await createClient()).auth.getUser();
  if (error || !user || user.is_anonymous) throw new Error("login_required");
  const admin = createAdminClient();
  const inserted = await admin.from("play_users").upsert({ user_id: user.id }, {
    onConflict: "user_id", ignoreDuplicates: true,
  });
  if (inserted.error) throw new Error("play_identity_failed");
  const { data } = await admin.from("play_users").select("app_user_id").eq("user_id", user.id).single();
  if (!data) throw new Error("play_identity_failed");
  return data.app_user_id as string;
}

type Event = Record<string, unknown>;
const identifier = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9._:-]{1,200}$/.test(value);

const opaqueUser = (value: unknown): value is string =>
  identifier(value) && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
const anonymousAlias = (value: unknown) =>
  typeof value === "string" && /^\$RCAnonymousID:[a-zA-Z0-9_-]+$/.test(value);

function classify(event: Event) {
  const { app_user_id: user, aliases, product_id: sku, transaction_id: transaction,
    currency, price_in_purchased_currency: price } = event;
  if (event.type === "TEST") return "test";
  if (event.type === "TRANSFER") return "transfer";
  if (event.store !== "PLAY_STORE") return "other_store";
  const refund = event.type === "CANCELLATION";
  if (!refund && event.type !== "NON_RENEWING_PURCHASE") return "unknown_event";
  if (!opaqueUser(user)) return "invalid_user";
  const conflicts = (id: unknown) => id !== user && !anonymousAlias(id);
  if ((event.original_app_user_id !== undefined && conflicts(event.original_app_user_id))
    || (aliases !== undefined && (!Array.isArray(aliases) || aliases.some(conflicts)))) return "alias_conflict";
  if (!identifier(sku) || !playUnits(sku)) return "unknown_product";
  if (!identifier(transaction)
    || (event.original_transaction_id !== undefined && event.original_transaction_id !== transaction)) return "invalid_transaction";
  // A cancellation alone does not establish a refund. Never persist arbitrary reason strings.
  if (refund && event.cancel_reason !== "CUSTOMER_SUPPORT") {
    if (event.cancel_reason === "BILLING_ERROR") return "cancel_billing_error";
    if (event.cancel_reason === "DEVELOPER_INITIATED") return "cancel_developer_initiated";
    return event.cancel_reason == null ? "missing_cancel_reason" : "unverified_cancel_reason";
  }
  if (event.is_partial_refund || event.partial_refund || event.refund_amount != null) return "partial_refund";
  if (event.quantity !== undefined && event.quantity !== 1) return "invalid_quantity";
  if (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)
    || typeof price !== "number" || !Number.isFinite(price) || (refund ? price >= 0 : price <= 0)) return "invalid_amount";
  return { p_app_user_id: user, p_sku: sku, p_transaction_id: transaction,
    p_currency: currency, p_price: Math.abs(price), p_effect: refund ? "refund" : "purchase" };
}

export function candidate(event: Event) {
  const decision = classify(event);
  return typeof decision === "string" ? null : decision;
}

export async function recordDelivery(payload: unknown, appId: string, environment: string) {
  if (!payload || typeof payload !== "object" || !("event" in payload)) return "invalid";
  const event = payload.event as Event;
  if (!identifier(event?.id)) return "invalid";
  // Foreign deliveries must not reserve an event ID in this environment.
  if (event.app_id !== appId || event.environment !== environment) return "ignored";
  const decision = classify(event);
  const args = typeof decision === "string" ? {
    p_app_user_id: opaqueUser(event.app_user_id) ? event.app_user_id : null,
    p_transaction_id: identifier(event.transaction_id) ? event.transaction_id : null,
    p_sku: identifier(event.product_id) ? event.product_id : null,
    p_currency: null, p_price: null, p_effect: null, p_reason_code: decision,
  } : decision;
  const { data, error } = await createAdminClient().rpc("apply_play_purchase", {
    ...args, p_environment: environment, p_event_id: event.id, p_app_id: appId,
  });
  if (error || !["processed", "duplicate", "ignored", "review"].includes(data)) return "error";
  return data as "processed" | "duplicate" | "ignored" | "review";
}
