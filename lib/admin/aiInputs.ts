import { createAdminClient } from "@/lib/supabase/server";
import { uuidPattern } from "./aiContracts";
import { reply } from "./aiOperations";

export async function readInputs(actor: string, id: string) {
  if (!uuidPattern.test(id)) return reply({ error: "올바르지 않은 작업 ID입니다." }, 400);
  const db = createAdminClient();
  const job = await db.from("generation_jobs")
    .select("user_id,status,error_code,cost_usd,has_references,kind,cleanup_state")
    .eq("id", id).maybeSingle();
  if (job.error) return reply({ error: "작업을 조회하지 못했습니다." }, 503);
  if (!job.data?.user_id || job.data.kind !== "generate" || job.data.cleanup_state === "deleted")
    return reply({ error: "작업을 찾을 수 없습니다." }, 404);
  const history = await db.from("ai_generation_history")
    .select("concept,title_ko,summary_ko,platform,latest_revision,thread")
    .eq("generation_job_id", id).eq("user_id", job.data.user_id).maybeSingle();
  if (history.error) return reply({ error: "입력 기록을 조회하지 못했습니다." }, 503);
  const revisions = await db.from("generation_jobs")
    .select("id,status,error_code,cost_usd")
    .eq("parent_job_id", id).eq("kind", "revision");
  if (revisions.error) return reply({ error: "수정 기록을 조회하지 못했습니다." }, 503);
  const byId = new Map((revisions.data ?? []).map((row) => [row.id, row]));
  const thread = Array.isArray(history.data?.thread) ? history.data.thread : [];
  const audit = await db.from("ai_admin_audit")
    .insert({ actor_id: actor, operation: "inputs.viewed", job_id: id });
  if (audit.error) return reply({ error: "열람 기록을 남기지 못했습니다." }, 503);
  return reply({
    concept: history.data?.concept || null,
    title_ko: history.data?.title_ko ?? null,
    summary_ko: history.data?.summary_ko ?? null,
    platform: history.data?.platform ?? null,
    latest_revision: history.data?.latest_revision ?? null,
    has_references: job.data.has_references,
    status: job.data.status,
    error_code: job.data.error_code,
    cost_usd: job.data.cost_usd,
    thread: thread.map((entry: { id: string }) => ({ ...entry, job: byId.get(entry.id) ?? null })),
  });
}
