import { createAdminClient } from "@/lib/supabase/server";
import type { GenerationJob } from "@/lib/billing/generationCredits";
import { parseEngineResultManifest } from "@/lib/theme/engineResult/manifest";

export type HistoryRow = {
  generation_job_id: string; engine_job_id: string | null; concept: string;
  title_ko: string | null; summary_ko: string | null; thumbnail_path: string | null;
  latest_revision: number; created_at: string; updated_at: string; thread?: unknown;
};
function safeThumbnailPath(path: string | null | undefined): path is string {
  return !!path && path.length <= 500 && /^[A-Za-z0-9_-][A-Za-z0-9_./-]*$/.test(path)
    && path.split("/").every(segment => segment !== "" && segment !== "." && segment !== "..");
}
export function historyDto(row: HistoryRow, job: { status: string; cleanup_state?: string | null }) {
  const path = row.thumbnail_path;
  return {
    jobId: row.generation_job_id, engineJobId: row.engine_job_id, status: job.status,
    cleanupState: job.cleanup_state ?? null, concept: row.concept,
    titleKo: row.title_ko, summaryKo: row.summary_ko,
    thumbnailUrl: safeThumbnailPath(path) && row.engine_job_id && job.cleanup_state !== "deleted" ? `/api/ai/jobs/${encodeURIComponent(row.engine_job_id)}/files/${path.split("/").map(encodeURIComponent).join("/")}` : null,
    latestRevision: row.latest_revision, createdAt: row.created_at, updatedAt: row.updated_at,
  };
}
export type AiHistoryDto = ReturnType<typeof historyDto>;
export function historyThread(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(-60).flatMap(e => e && typeof e.id === "string" && typeof e.at === "string" && e.kind === "user" && typeof e.text === "string" ? [{ id: e.id.slice(0,100), at: e.at, kind: "user" as const, text: e.text.slice(0,1000) }] : []);
}
export async function historyBestEffort(action: () => PromiseLike<unknown>) {
  try { await action(); } catch { console.error("AI history metadata persistence failed"); }
}
export async function saveGenerationHistory(job: GenerationJob, concept: string, platform: unknown, engineId?: string) {
  const { error } = await createAdminClient().from("ai_generation_history").upsert({ generation_job_id: job.id, user_id: job.user_id, concept, platform: platform === "ios" || platform === "android" ? platform : null, engine_job_id: engineId ?? job.engine_job_id }, { onConflict: "generation_job_id", ignoreDuplicates: true });
  if (error) throw error;
  if (engineId) {
    const { error } = await createAdminClient().from("ai_generation_history").update({ engine_job_id: engineId, updated_at: new Date().toISOString() }).eq("generation_job_id",job.id).eq("user_id",job.user_id);
    if (error) throw error;
  }
}
export async function saveHistoryManifest(job: GenerationJob, raw: unknown) {
  const parsed = parseEngineResultManifest(raw);
  if (!parsed.ok) return;
  const m = parsed.manifest;
  const representative = [...m.slots.ios, ...m.slots.android].find(slot => /profile|background/.test(slot.role) && "assetPath" in slot && m.assets.some(asset => asset.path === slot.assetPath && asset.mediaType === "image/png"));
  const path = representative && "assetPath" in representative ? representative.assetPath : m.assets.find(a => a.mediaType === "image/png")?.path;
  const { error } = await createAdminClient().from("ai_generation_history").update({ title_ko: m.plan.titleKo?.slice(0,200) ?? null, summary_ko: m.plan.summaryKo?.slice(0,2000) ?? null, thumbnail_path: safeThumbnailPath(path) ? path : null, latest_revision: m.revision, updated_at: new Date().toISOString() }).eq("generation_job_id",job.id).eq("user_id",job.user_id).lte("latest_revision",m.revision);
  if (error) throw error;
}
/** Fill only an empty prompt, with owner and empty-value predicates on the write. */
export async function hydrateHistoryConcept(job: GenerationJob, raw: unknown) {
  if (!raw || typeof raw !== "object") return;
  const payload = raw as Record<string, unknown>;
  const concept = typeof payload.concept === "string" ? payload.concept.trim().slice(0, 500) : "";
  if (!concept || job.cleanup_state === "deleted") return;
  const { error } = await createAdminClient().from("ai_generation_history")
    .update({ concept }).eq("generation_job_id", job.id).eq("user_id", job.user_id).eq("concept", "");
  if (error) throw error;
}
export async function appendHistoryThread(parent: GenerationJob, id: string, instruction: string) {
  const { error } = await createAdminClient().rpc("append_ai_generation_thread", { p_id: parent.id, p_user_id: parent.user_id, p_entry: { id, at: new Date().toISOString(), kind: "user", text: instruction.slice(0,1000) } });
  if (error) throw error;
}
