import { verifyAdmobSsv } from "@/lib/ads/admobSsv";
import { reply, rewardedUnit } from "@/lib/ads/rewards";
import { createAdminClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const unit = rewardedUnit();
  if (!unit) return reply(404);
  try {
    const result = await verifyAdmobSsv(
      request.url.slice(request.url.indexOf("?") + 1),
      unit,
    );
    if (!result) return reply(400);
    const { data, error } = await createAdminClient().rpc(
      "mark_reward_attempt_earned",
      {
        p_attempt_id: result.attemptId,
        p_transaction_id: result.transactionId,
        p_ad_unit: unit,
        p_now: new Date().toISOString(),
      },
    );
    return reply(error ? 500 : data ? 200 : 400);
  } catch {
    return reply(500);
  }
}
