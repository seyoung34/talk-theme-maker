import { getEngineConfig, fetchEngine, getEngineHeaders, readEngineJson } from "@/lib/theme/server/aiEngineProxy";
import { historyBestEffort, saveHistoryManifest } from "@/lib/theme/server/aiGenerationHistory";
import { createAdminClient } from "@/lib/supabase/server";
import { createOpsEvent } from "@/lib/ops/events";
import { scheduleOpsEvent } from "@/lib/ops/dispatcher";
import { notifyEngineLimit } from "@/lib/ops/engineEvents";

import { revisionBilling } from "@/lib/theme/engineResult/revisionBilling";

function notify(type: "generation.failed" | "generation.limit_reached" | "generation.reconcile_needed", id: string) {
  scheduleOpsEvent(createOpsEvent({ eventId: `${type}:${id}`, type, severity: "P2", source: "billing", summary: type === "generation.failed" ? "AI 생성 실패" : type === "generation.reconcile_needed" ? "AI 생성 정산 확인 필요" : "AI 생성 한도 도달", details: { generationJobId: id }, adminPath: "/admin/ai" }));
}

export type GenerationJob = {
  id: string; user_id: string; kind: "generate" | "revision"; parent_job_id: string | null;
  engine_job_id: string | null; status: string; credit_cost: number;
  created_at?: string; cleanup_state?: string;
};

// Existing clients use non-UUID keys. Hash the whole key, including its owner and
// operation, into a stable UUID; never truncate client keys or trust engine IDs.
export async function generationRequestId(userId: string, key: string, kind: string, parent: string | null = null) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([userId, kind, parent, key]))));
  bytes[6] = (bytes[6] & 15) | 80;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes.slice(0, 16), b => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function rpc(name: string, args: Record<string, unknown>): Promise<GenerationJob> {
  const { data, error } = await createAdminClient().rpc(name, args);
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.id) throw new Error("generation_result_invalid");
  return row as GenerationJob;
}

export async function reserveGeneration(userId: string, key: string, kind: "generate" | "revision", parent: string | null = null, references = false, consentVersion: string | null = null) {
  const id = await generationRequestId(userId, key, kind, parent);
  try {
    return await rpc("reserve_generation_credit", { p_user_id: userId, p_request_id: id, p_kind: kind, p_parent_job_id: parent, p_has_references: references, p_consent_version: consentVersion });
  } catch (error) {
    if (generationError(error)?.status === 429) {
      const message = String((error as { message?: string }).message);
      const scope = message.match(/generation_limit_(global|user)_(daily|active)/)?.[0] ?? "generation_limit_global_unknown";
      if (message.includes("generation_limit_global_daily") || message.includes("generation_limit_cost")) notifyEngineLimit(message.includes("generation_limit_cost") ? "daily_cost" : "global_daily");
      const subject = scope.includes("_global_") ? "global" : await generationRequestId(userId, "limits", "notification");
      scheduleOpsEvent(createOpsEvent({ type: "generation.limit_reached", severity: "P2", source: "billing", summary: "AI 생성 한도 도달", details: { limitScope: scope, limitSubject: subject }, adminPath: "/admin/ai" }));
    }
    throw error;
  }
}
export const attachGeneration = (job: GenerationJob, engineId: string) => rpc("attach_generation_engine_job", { p_user_id: job.user_id, p_id: job.id, p_engine_job_id: engineId });
export async function refundGeneration(job: GenerationJob, code: string) {
  const result = await rpc("refund_generation_job", { p_user_id: job.user_id, p_id: job.id, p_error_code: code });
  // Intake pauses are expected, self-healing refusals: refund without paging the P2 failure channel.
  if (result.status === "refunded" && code !== "revision_target_refund" && code !== "base_revision_not_found" && code !== "intake_paused" && code !== "revision_not_queued" && !code.startsWith("revision_not_queued:")) notify("generation.failed", job.id);
  return result;
}
export const settleGeneration = (job: GenerationJob, cost: number | null = null, unpriced: number | null = null) => rpc("settle_generation_job", { p_user_id: job.user_id, p_id: job.id, p_cost_usd: cost, p_unpriced_calls: unpriced });
export async function findGeneration(userId: string, engineId: string): Promise<GenerationJob | null> {
  const { data, error } = await createAdminClient().from("generation_jobs").select("*").eq("user_id", userId).eq("engine_job_id", engineId).maybeSingle();
  if (error) throw error;
  return data as GenerationJob | null;
}
export async function reconcileGeneration(job: GenerationJob) {
  const { error } = await createAdminClient().from("generation_jobs").update({ status: "reconciling", updated_at: new Date().toISOString() }).eq("id", job.id).eq("user_id", job.user_id).in("status", ["reserved", "running"]);
  if (error) throw error;
  notify("generation.reconcile_needed", job.id);
}

export async function beginGenerationDispatch(job: GenerationJob) {
  const { data, error } = await createAdminClient().from("generation_jobs")
    .update({ status: "reconciling", updated_at: new Date().toISOString() })
    .eq("id", job.id).eq("user_id", job.user_id).in("status", ["reserved", "reconciling"])
    .select("id").maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("generation_request_conflict");
}

export function generationError(error: unknown): { status: number; error: string } | null {
  const message = typeof error === "object" && error !== null && "message" in error ? String(error.message) : "";
  if (message.includes("insufficient_credits")) return { status: 402, error: "크레딧이 부족합니다." };
  if (message.includes("generation_disabled")) return { status: 503, error: "AI 생성을 잠시 중단했습니다." };
  if (message.includes("generation_not_allowlisted")) return { status: 403, error: "AI 생성 초대 대상이 아닙니다." };
  if (message.includes("generation_limit_user_active")) return { status: 409, error: "진행 중인 AI 생성이 끝난 뒤 다시 시도해 주세요." };
  if (message.includes("generation_limit_")) return { status: 429, error: "AI 생성 한도에 도달했습니다. 잠시 후 다시 시도해 주세요." };
  if (message.includes("billing_hold") || message.includes("account_deletion_pending") || message.includes("generation_request_conflict")) return { status: 409, error: "현재 계정 상태에서는 AI 생성을 시작할 수 없습니다." };
  if (message.includes("generation_parent_not_found")) return { status: 404, error: "원본 작업을 찾을 수 없습니다." };
  return null;
}

export async function settleGenerationStatus(job: GenerationJob, payload: Record<string, unknown>) {
  if (payload.status === "failed") {
    const issue = Array.isArray(payload.issues) ? payload.issues.find((entry) => typeof entry?.kind === "string") : undefined;
    await refundGeneration(job, typeof payload.errorCode === "string" ? payload.errorCode : issue?.kind ?? "failed");
  } else if (payload.done === true || payload.status === "done") {
    const usage = payload.usage as { costUsd?: number; unpricedCalls?: number } | undefined;
    await settleGeneration(job, usage?.costUsd ?? null, usage?.unpricedCalls ?? null);
    if (job.kind === "generate" && job.engine_job_id) await historyBestEffort(async () => {
      const { baseUrl } = getEngineConfig();
      if (!baseUrl) return;
      const response = await fetchEngine(`${baseUrl}/api/engine/jobs/${encodeURIComponent(job.engine_job_id!)}/manifest`, { headers: await getEngineHeaders(job.user_id), cache: "no-store" });
      if (!response.ok) { await response.body?.cancel(); throw new Error("history_manifest_unavailable"); }
      await saveHistoryManifest(job, await readEngineJson(response));
    });
  }
  if (job.kind === "generate" && Array.isArray(payload.revisions)) {
    for (const revision of payload.revisions as { id: string; state: string; perTarget?: unknown }[]) {
      if (!job.engine_job_id) continue;
      const child = await findGeneration(job.user_id, revisionEngineKey(job.engine_job_id, revision.id));
      if (!child || child.parent_job_id !== job.id) continue;
      if (["succeeded", "partial", "failed"].includes(revision.state)) await settleRevisionGeneration(child, revision);
    }
  }
}

/** Revision IDs are local to their engine parent. */
export const revisionEngineKey = (parent: string, revision: string) => `${parent}:${revision}`;
export const revisionLocalId = (parent: string, key: string) => key.startsWith(`${parent}:`) ? key.slice(parent.length + 1) : key;

export async function settleRevisionGeneration(job: GenerationJob, revision: { state: string; perTarget?: unknown }) {
  const billing = revisionBilling(revision.perTarget);
  if (billing.refund || revision.state === "failed") {
    if (billing.costUsd !== null) {
      const { error } = await createAdminClient().from("generation_jobs").update({ cost_usd: billing.costUsd }).eq("id", job.id).eq("user_id", job.user_id).is("cost_usd", null);
      if (error) throw error;
    }
    await refundGeneration(job, billing.refund ? "revision_target_refund" : "revision_failed");
  } else await settleGeneration(job, billing.costUsd);
}
