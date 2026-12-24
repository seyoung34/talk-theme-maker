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

export function candidate(event: Event) {
  const { app_user_id: user, aliases, product_id: sku, transaction_id: transaction,
    currency, price_in_purchased_currency: price } = event;
  const refund = event.type === "CANCELLATION";
  if (event.store !== "PLAY_STORE" || (!refund && event.type !== "NON_RENEWING_PURCHASE")
    || !identifier(user) || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(user)
    || (event.original_app_user_id !== undefined && event.original_app_user_id !== user)
    || (aliases !== undefined && (!Array.isArray(aliases) || aliases.some(id => id !== user)))
    || !identifier(sku) || !playUnits(sku) || !identifier(transaction)
    || (event.original_transaction_id !== undefined && event.original_transaction_id !== transaction)
    || typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)
    || typeof price !== "number" || !Number.isFinite(price) || (refund ? price >= 0 : price <= 0)
    || (refund && event.cancel_reason !== "CUSTOMER_SUPPORT")
    || event.is_partial_refund || event.partial_refund || event.refund_amount != null
    || (event.quantity !== undefined && event.quantity !== 1)) return null;
  return { p_app_user_id: user, p_sku: sku, p_transaction_id: transaction,
    p_currency: currency, p_price: Math.abs(price), p_effect: refund ? "refund" : "purchase" };
}

export async function recordDelivery(payload: unknown, appId: string, environment: string) {
  if (!payload || typeof payload !== "object" || !("event" in payload)) return 400;
  const event = payload.event as Event;
  if (!identifier(event?.id) || event.app_id !== appId || event.environment !== environment) return 400;
  const args = candidate(event);
  const admin = createAdminClient();
  const { error } = args
    ? await admin.rpc("apply_play_purchase", {
      ...args, p_environment: environment, p_event_id: event.id, p_app_id: appId,
    })
    : await admin.from("billing_provider_events").upsert({
      provider: "revenuecat", environment, event_id: event.id,
      state: event.type === "TEST" || event.type === "TRANSFER" || event.store !== "PLAY_STORE" ? "ignored" : "review",
    }, { onConflict: "provider,environment,event_id", ignoreDuplicates: true });
  return error ? 500 : 200;
}
