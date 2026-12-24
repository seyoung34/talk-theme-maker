import { requestEnvironment } from "@/lib/cloudflare/workerRequestEnvironment";
import { createAdminClient } from "@/lib/supabase/server";
import { getCurrentUserOrNull } from "@/lib/billing/credits";
import { attemptIdPattern } from "./admobSsv";

export function rewardedUnit() {
  const env = requestEnvironment() as Record<string, unknown>;
  const unit = env.ADMOB_REWARDED_AD_UNIT_ID;
  return env.ADMOB_SSV_ENABLED === "true" && typeof unit === "string"
    ? unit.trim().split("/").pop()
    : undefined;
}

export function reply(status: number, data: unknown = null) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function mobileReward(id?: string) {
  const unit = rewardedUnit();
  if (!unit || (id !== undefined && !attemptIdPattern.test(id)))
    return reply(404);
  const user = await getCurrentUserOrNull();
  if (!user) return reply(401);
  const table = createAdminClient().from("reward_attempts");
  const fields = "id,state,expires_at";
  const { data, error } = id
    ? await table
        .select(fields)
        .eq("id", id)
        .eq("user_id", user.id)
        .maybeSingle()
    : await table
        .insert({ user_id: user.id, ad_unit: unit })
        .select(fields)
        .single();
  if (error)
    return reply(
      ["billing_hold", "account_deleting"].includes(error.message) ? 403 : 500,
    );
  if (!data) return reply(404);
  if (
    ["pending", "earned"].includes(data.state) &&
    Date.parse(data.expires_at) <= Date.now()
  )
    data.state = "expired";
  return reply(id ? 200 : 201, data);
}
