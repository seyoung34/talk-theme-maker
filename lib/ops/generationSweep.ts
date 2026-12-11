import { createAdminClient } from "@/lib/supabase/server";
import { refundGeneration, settleGenerationStatus, revisionEngineKey, type GenerationJob } from "@/lib/billing/generationCredits";
import { fetchEngine, getEngineConfig, getEngineHeaders, readEngineJson } from "@/lib/theme/server/aiEngineProxy";

// Two engine reads per tick. Unknown dispatches get a 15 minute grace period;
// after that the app releases credits/capacity even if engine work was accepted.
export async function sweepGenerations() {
  const admin = createAdminClient();
  const { data, error } = await admin.from("generation_jobs").select("*")
    .in("status", ["reserved", "running", "reconciling", "failed"])
    .lt("updated_at", new Date(Date.now() - 10 * 60_000).toISOString())
    .order("updated_at").limit(2);
  if (error) throw error;
  const { baseUrl } = getEngineConfig();
  let failures = 0;
  for (const job of (data ?? []) as GenerationJob[]) {
    try {
      if (job.status === "reconciling" && !job.engine_job_id) {
        const claimed = await admin.from("generation_jobs").update({ status: "failed" })
          .eq("id", job.id).eq("status", "reconciling").is("engine_job_id", null)
          .lt("updated_at", new Date(Date.now() - 15 * 60_000).toISOString()).select("id").maybeSingle();
        if (claimed.error) throw claimed.error;
        if (claimed.data) await refundGeneration(job, "dispatch_timeout_refund");
        // Do not rotate updated_at: doing so would indefinitely renew the grace period.
        continue;
      }
      if (job.status === "reserved" || job.status === "failed") {
        // Claim only undispatched reservations. Dispatch uses the inverse
        // conditional transition, so a stale snapshot cannot refund running work.
        const claimed = await admin.from("generation_jobs").update({ status: "failed" })
          .eq("id", job.id).in("status", ["reserved", "failed"])
          .lt("updated_at", new Date(Date.now() - 10 * 60_000).toISOString()).select("id").maybeSingle();
        if (claimed.error) throw claimed.error;
        if (claimed.data) await refundGeneration(job, "reservation_expired");
        continue;
      }
      const rotation = await admin.from("generation_jobs").update({ updated_at: new Date().toISOString() })
        .eq("id", job.id).in("status", ["reserved", "running", "reconciling", "failed"]);
      if (rotation.error) throw rotation.error;
      if (!baseUrl || !job.engine_job_id) { failures++; continue; }
      let engineId = job.engine_job_id;
      if (job.kind === "revision") {
        const parent = await admin.from("generation_jobs").select("engine_job_id").eq("id", job.parent_job_id!).eq("user_id", job.user_id).single();
        if (parent.error || !parent.data?.engine_job_id) throw new Error("generation_parent_not_found");
        engineId = parent.data.engine_job_id;
      }
      const response = await fetchEngine(`${baseUrl}/api/engine/jobs/${encodeURIComponent(engineId)}`, { method: "GET", headers: await getEngineHeaders(job.user_id), cache: "no-store" });
      if (!response.ok) { await response.body?.cancel(); failures++; continue; }
      const payload = await readEngineJson(response) as Record<string, unknown>;
      if (job.kind === "revision") {
        const revisions = payload.revisions as { id: string; state: string }[] | undefined;
        const revision = revisions?.find(r => revisionEngineKey(engineId, r.id) === job.engine_job_id);
        if (revision) await settleGenerationStatus(job, { status: revision.state === "failed" ? "failed" : revision.state, done: ["succeeded", "partial"].includes(revision.state) });
      } else await settleGenerationStatus(job, payload);
    } catch { failures++; }
  }
  return { scanned: data?.length ?? 0, failures };
}
