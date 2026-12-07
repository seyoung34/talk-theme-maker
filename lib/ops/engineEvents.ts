import { createOpsEvent } from "./events";
import { scheduleOpsEvent } from "./dispatcher";

export function engineAlert(
  type: "engine.queue_paused" | "engine.cost_limit",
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
    summary:
      type === "engine.queue_paused"
        ? "AI 이미지 생성이 중단되었습니다"
        : "AI 일일·비용 상한에 도달했습니다",
    details: { reason },
  });
}
export function notifyEngineLimit(reason: string) {
  scheduleOpsEvent(engineAlert("engine.cost_limit", reason));
}
