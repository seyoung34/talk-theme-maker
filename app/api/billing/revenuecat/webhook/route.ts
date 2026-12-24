import { createHash, timingSafeEqual } from "node:crypto";
import { recordDelivery } from "@/lib/billing/play/webhook";
import { requestEnvironment } from "@/lib/cloudflare/workerRequestEnvironment";

const limit = 64 * 1024;
const digest = (value: string) => createHash("sha256").update(value).digest();
const reply = (status: number) => new Response(null, { status });

export async function POST(request: Request) {
  const { PLAY_BILLING_ENABLED, REVENUECAT_WEBHOOK_AUTH_TOKEN: token,
    REVENUECAT_APP_ID: appId, REVENUECAT_ENVIRONMENT: environment } = requestEnvironment();
  if (PLAY_BILLING_ENABLED !== "true" || !token?.trim() || !appId?.trim()
    || (environment !== "PRODUCTION" && environment !== "SANDBOX")) return reply(404);
  // The secret is the full Authorization value configured in RevenueCat.
  if (!timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(token))) return reply(401);
  if (Number(request.headers.get("content-length")) > limit) return reply(413);
  if (!request.body) return reply(400);

  let payload: unknown;
  try {
    const reader = request.body.getReader();
    const bytes = new Uint8Array(limit);
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.length > limit) {
        void reader.cancel().catch(() => {});
        return reply(413);
      }
      bytes.set(value, size);
      size += value.length;
    }
    payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size)));
  } catch {
    return reply(400);
  }
  try {
    return reply(await recordDelivery(payload, appId, environment));
  } catch {
    return reply(500);
  }
}
