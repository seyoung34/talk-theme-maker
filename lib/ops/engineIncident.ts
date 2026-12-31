import { createOpsEvent, type OpsEvent } from "./events";

/**
 * AI 생성 접수 중단의 사건(incident) 상태 전이. 입출력 없는 순수 함수라 저장은 `engineQueue.ts`가 맡는다.
 * 재알림 간격은 독립 감시기와 같다: 30 → 60 → 120 → 이후 240분.
 */
const minute = 60_000;
const repeatMinutes = [30, 60, 120, 240];
// 5분 cron이 몇 초 일찍 돌아도 재알림이 한 주기 밀리지 않게 한다.
const tickToleranceMs = minute;
/** 복귀 예정 없이 배포·점검이 이 시간을 넘기면 P1로 올린다. */
const plannedLimitMs = 20 * minute;
/** 두 번째 정상 관측은 첫 번째와 이만큼 떨어져야 센다. 겹친 실행 두 개가 "2회 연속"이 되지 않게 한다. */
const healthyGapMs = minute;
const plannedReasons = new Set(["deploy", "maintenance"]);
const failureReasons = new Set(["manual", "error", "unknown", "auth", "usage_limit"]);

export type PauseSource = { reason?: unknown; resumeAt?: unknown };

export type EngineObservation =
  | { kind: "paused"; sources: PauseSource[] }
  | { kind: "healthy" }
  /** health를 읽지 못했거나 해석할 수 없다. 정상으로 세지 않는다. */
  | { kind: "unobserved" }
  /** 엔진은 정상이지만 관리자 스위치가 꺼져 있다. */
  | { kind: "blocked" };

export type EngineIncident = {
  startedAt: string;
  level: "planned" | "p1";
  reason: string;
  resumeAt: string | null;
  /** 계획 중단이 이 시각을 넘기면 P1. */
  deadline: string | null;
  lastAlertAt: string;
  repeat: number;
  healthy: number;
  healthySince: string | null;
  alertIds: string[];
  /** 일시정지 알림이 한 번이라도 전송됐는지. `alertIds`에서 밀려나도 남는다. */
  confirmedSent: boolean;
};

type Classification = Pick<EngineIncident, "level" | "reason" | "resumeAt" | "deadline">;

function classifySource(source: PauseSource, startedAt: number, now: number): Classification {
  const reason = typeof source.reason === "string" ? source.reason : "unknown";
  const resumeMs = typeof source.resumeAt === "string" ? Date.parse(source.resumeAt) : Number.NaN;
  const resumeAt = Number.isFinite(resumeMs) ? new Date(resumeMs).toISOString() : null;
  const failure = (failureReason: string): Classification => ({ level: "p1", reason: failureReason, resumeAt, deadline: null });

  if (!plannedReasons.has(reason)) return failure(failureReasons.has(reason) ? reason : "unknown");
  const hasResumeAt = source.resumeAt !== undefined && source.resumeAt !== null;
  // 읽을 수 없는 예정 시각은 만료로 본다.
  if (hasResumeAt && !(resumeMs > now)) return failure("expired");
  const deadline = hasResumeAt ? resumeMs : startedAt + plannedLimitMs;
  if (now >= deadline) return failure("overdue");
  return { level: "planned", reason, resumeAt, deadline: new Date(deadline).toISOString() };
}

function classify(sources: PauseSource[], startedAt: number, now: number): Classification {
  const results = sources.map((source) => classifySource(source, startedAt, now));
  const failed = results.find((result) => result.level === "p1");
  if (failed) return failed;
  return results.sort((a, b) => Date.parse(a.deadline!) - Date.parse(b.deadline!))[0]
    ?? { level: "p1", reason: "unknown", resumeAt: null, deadline: null };
}

function alertFor(incident: EngineIncident, now: Date, observed = true) {
  const eventId = `engine.queue_paused:${Date.parse(incident.startedAt)}:${incident.level}:${incident.repeat}`;
  const event = createOpsEvent({
    eventId,
    type: "engine.queue_paused",
    severity: incident.level === "p1" ? "P1" : "P3",
    source: "runtime",
    adminPath: "/admin/ai",
    occurredAt: now.toISOString(),
    summary: incident.level === "p1" ? "AI 생성 접수가 중단되었습니다" : "AI 생성 접수가 계획에 따라 중지되었습니다",
    details: {
      phase: incident.level === "p1" ? "failure" : "planned",
      reason: incident.reason,
      resumeAt: incident.resumeAt,
      ...(observed ? {} : { observed: false }),
      elapsedMinutes: Math.round((now.getTime() - Date.parse(incident.startedAt)) / minute),
    },
  });
  return {
    incident: { ...incident, lastAlertAt: now.toISOString(), alertIds: [...incident.alertIds, event.eventId].slice(-10) },
    alert: event,
  };
}

function recoveryFor(incident: EngineIncident): OpsEvent {
  const recoveredAt = incident.healthySince!;
  return createOpsEvent({
    eventId: `engine.queue_paused:${Date.parse(incident.startedAt)}:recovered`,
    type: "engine.queue_paused",
    severity: "P3",
    source: "runtime",
    adminPath: "/admin/ai",
    occurredAt: recoveredAt,
    summary: "AI 생성 접수가 복구되었습니다",
    details: {
      phase: "recovered",
      elapsedMinutes: Math.round((Date.parse(recoveredAt) - Date.parse(incident.startedAt)) / minute),
    },
  });
}

export function advanceIncident(
  incident: EngineIncident | null,
  observation: EngineObservation,
  now = new Date(),
): { incident: EngineIncident | null; alert?: OpsEvent; recovery?: OpsEvent } {
  const nowMs = now.getTime();

  if (observation.kind === "paused") {
    // 복구 전송을 기다리던 사건 뒤의 중단은 새 사건이다. 첫 알림이 다시 나가야 한다.
    if (incident && incident.healthy >= 2) incident = null;
    const next = classify(observation.sources, incident ? Date.parse(incident.startedAt) : nowMs, nowMs);
    if (!incident) {
      return alertFor({
        ...next, startedAt: now.toISOString(), lastAlertAt: now.toISOString(),
        repeat: 0, healthy: 0, healthySince: null, alertIds: [], confirmedSent: false,
      }, now);
    }
    const current = { ...incident, healthy: 0, healthySince: null };
    if (current.level === "planned" && next.level === "p1") return alertFor({ ...current, ...next, repeat: 0 }, now);
    // 한 번 P1이 된 사건은 복구될 때까지 내리지 않는다.
    const updated = current.level === next.level ? { ...current, ...next } : current;
    return repeatIfDue(updated, now);
  }

  if (!incident) return { incident: null };

  if (observation.kind === "healthy") {
    if (incident.healthy === 1 && nowMs - Date.parse(incident.healthySince!) < healthyGapMs) return { incident };
    const current = { ...incident, healthy: incident.healthy + 1, healthySince: incident.healthySince ?? now.toISOString() };
    return current.healthy >= 2 ? { incident: current, recovery: recoveryFor(current) } : { incident: current };
  }

  const current = { ...incident, healthy: 0, healthySince: null };
  if (observation.kind === "unobserved" && current.level === "planned" && current.deadline && nowMs >= Date.parse(current.deadline)) {
    // 계획 중단 중에 엔진이 응답하지 않는 채 예정을 넘긴 경우.
    const reason = current.resumeAt ? "expired" : "overdue";
    return alertFor({ ...current, level: "p1", reason, repeat: 0 }, now, false);
  }
  // health를 못 읽어도 이미 P1인 사건의 재알림 시계는 계속 간다.
  if (observation.kind === "unobserved" && current.level === "p1") return repeatIfDue(current, now, false);
  return { incident: current };
}

function repeatIfDue(incident: EngineIncident, now: Date, observed = true) {
  const waitMs = repeatMinutes[Math.min(incident.repeat, repeatMinutes.length - 1)] * minute;
  if (now.getTime() - Date.parse(incident.lastAlertAt) < waitMs - tickToleranceMs) return { incident };
  return alertFor({ ...incident, repeat: incident.repeat + 1 }, now, observed);
}
