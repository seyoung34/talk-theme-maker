import { createOpsEvent } from "./events";
import { scheduleOpsEvent } from "./dispatcher";

/** 상한 알림. 접수 중단은 사건 단위로 `engineIncident.ts`가 만든다. */
export function engineAlert(
  type: "engine.cost_limit",
  reason: string,
  now = new Date(),
) {
  return createOpsEvent({
    type,
    severity: "P1",
    source: "runtime",
    adminPath: "/admin/ai",
    eventId: `${type}:${reason}:${Math.floor(now.getTime() / 900000)}`,
    occurredAt: now.toISOString(),
    summary: "AI 일일·비용 상한에 도달했습니다",
    details: { reason },
  });
}
export function notifyEngineLimit(reason: string) {
  scheduleOpsEvent(engineAlert("engine.cost_limit", reason));
}
