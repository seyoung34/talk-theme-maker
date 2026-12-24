import { createHash, timingSafeEqual } from "node:crypto";
import { recordDelivery } from "@/lib/billing/play/webhook";
import { requestEnvironment } from "@/lib/cloudflare/workerRequestEnvironment";

import {
  observationDetails, recordOperationFailure, safeTelemetry, setObservationStage, withRequestObservation,
} from "@/lib/ops/requestObservation";

const limit = 64 * 1024;
const digest = (value: string) => createHash("sha256").update(value).digest();
function reply(status: number) {
  if (status === 500) recordOperationFailure("webhook_processing_failed", status);
  else if (status === 400 || status === 413 || status === 401) recordOperationFailure("webhook_rejected", status);
  return new Response(null, { status });
}

export async function POST(request: Request) {
  return withRequestObservation(request, "/api/billing/revenuecat/webhook", "billing.webhook", () => handleRequest(request));
}

async function handleRequest(request: Request) {
  const { PLAY_BILLING_ENABLED, REVENUECAT_WEBHOOK_AUTH_TOKEN: token,
    REVENUECAT_APP_ID: appId, REVENUECAT_ENVIRONMENT: environment } = requestEnvironment();
  if (PLAY_BILLING_ENABLED !== "true" || !token?.trim() || !appId?.trim()
    || (environment !== "PRODUCTION" && environment !== "SANDBOX")) return reply(404);
  // The secret is the full Authorization value configured in RevenueCat.
  if (!timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(token))) return reply(401);
  setObservationStage("validation", "application");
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
    setObservationStage("settlement", "database");
    const result = await recordDelivery(payload, appId, environment);
    if (result === "invalid") {
      setObservationStage("validation", "application");
      return reply(400);
    }
    if (result === "review") {
      safeTelemetry(() => console.warn({ event: "webhook_review", ...observationDetails(), httpStatus: 200 }));
    }
    return reply(result === "error" ? 500 : 200);
  } catch {
    return reply(500);
  }
}
