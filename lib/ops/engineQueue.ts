import {
  fetchEngine,
  getEngineConfig,
  getEngineHeaders,
  readEngineJson,
} from "@/lib/theme/server/aiEngineProxy";
import { advanceIncident, type EngineObservation, type PauseSource } from "./engineIncident";
import {
  enqueueOpsEvent,
  getOpsDeliveries,
  isAiGenerationEnabled,
  loadEngineIncident,
  saveEngineIncident,
} from "./repository";
import { scheduleOpsEvent } from "./dispatcher";
import type { OpsEvent } from "./events";

/** 최초 시도와 충돌 뒤 재시도 2회. */
const maxSaveAttempts = 3;

/** Read-only health observation, including when no generation jobs are active. */
export async function observeEngineQueue() {
  const { baseUrl } = getEngineConfig();
  if (!baseUrl) return "unavailable";
  const { status, observation } = await probeEngine(baseUrl);
  try {
    await trackIncident(observation);
  } catch (error) {
    console.error("[ops-notification] engine_incident_failed", {
      errorClass: error instanceof Error ? error.name : "unknown",
    });
  }
  return status;
}

async function probeEngine(baseUrl: string): Promise<{
  status: "paused" | "available" | "unknown" | "unavailable";
  observation: EngineObservation;
}> {
  const unavailable = { status: "unavailable" as const, observation: { kind: "unobserved" as const } };
  try {
    const response = await fetchEngine(`${baseUrl}/api/engine/health`, {
      method: "GET",
      headers: await getEngineHeaders("ops-monitor"),
      cache: "no-store",
    });
    if (!response.ok && response.status !== 503) {
      await response.body?.cancel();
      return unavailable;
    }
    // `pauseReason`/`resumeAt`은 선택 필드다. 접수 것은 최상위, 큐 것은 `queue` 아래에 온다.
    const payload = (await readEngineJson(response)) as {
      queue?: { paused?: unknown; status?: unknown; pauseReason?: unknown; resumeAt?: unknown };
      intake?: unknown;
      pauseReason?: unknown;
      resumeAt?: unknown;
    };
    const queue = payload?.queue;
    const sources: PauseSource[] = [];
    if (payload?.intake === "paused") sources.push({ reason: payload.pauseReason, resumeAt: payload.resumeAt });
    if (typeof queue?.paused === "boolean" ? queue.paused : queue?.status === "paused") {
      sources.push({ reason: queue?.pauseReason, resumeAt: queue?.resumeAt });
    }
    if (sources.length) return { status: "paused", observation: { kind: "paused", sources } };
    if (!response.ok) return unavailable;
    // 정상 계약 값만 정상이다. 엔진의 intake는 "open" 아니면 "paused"다.
    const queueRunning = typeof queue?.paused === "boolean" ? !queue.paused : queue?.status === "running" || queue?.status === "idle";
    return payload?.intake === "open" && queueRunning
      ? { status: "available", observation: { kind: "healthy" } }
      : { status: "unknown", observation: { kind: "unobserved" } };
  } catch {
    return unavailable;
  }
}

/**
 * 상태를 먼저 낙관적 잠금으로 저장하고, 성공한 관측만 알림을 낸다. 저장한 알림은 상태의 `outbox`에도
 * 남겨, 발행이 실패하면 다음 관측이 다시 넣는다(event_id가 같아 중복되지 않는다).
 */
async function trackIncident(observed: EngineObservation) {
  for (let attempt = 0; attempt < maxSaveAttempts; attempt += 1) {
    const { incident, outbox, version } = await loadEngineIncident();
    for (const event of outbox) await publish(event);
    if (!incident && !outbox.length && observed.kind !== "paused") return;
    const observation: EngineObservation = observed.kind === "healthy" && incident && !(await isAiGenerationEnabled())
      ? { kind: "blocked" }
      : observed;

    // 알림 ID가 목록에서 밀려나기 전에 전송 여부를 사건에 남긴다.
    const deliveries = incident && !incident.confirmedSent ? await getOpsDeliveries(incident.alertIds) : [];
    const current = incident && deliveries.some(({ status }) => status === "sent")
      ? { ...incident, confirmedSent: true }
      : incident;

    const result = advanceIncident(current, observation);
    let next = result.incident;
    const events = result.alert ? [result.alert] : [];
    if (result.recovery && next) {
      // 실제로 전송된 일시정지 알림이 있을 때만 복구를 알린다.
      if (next.confirmedSent) {
        events.push(result.recovery);
        next = null;
      } else if (next.alertIds.every((id) => deliveries.some((row) => row.eventId === id && row.status === "dead_letter"))) {
        next = null;
      }
    }
    if (!(await saveEngineIncident(next, events, version))) continue;
    for (const event of events) await publish(event);
    return;
  }
  console.warn("[ops-notification] engine_incident_conflict");
}

async function publish(event: OpsEvent) {
  await enqueueOpsEvent(event);
  scheduleOpsEvent(event);
}
