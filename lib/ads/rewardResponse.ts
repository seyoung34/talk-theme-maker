import { requestEnvironment } from "@/lib/cloudflare/workerRequestEnvironment";

export function rewardedUnit() {
  const env = requestEnvironment();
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
