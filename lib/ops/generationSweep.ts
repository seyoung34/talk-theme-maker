import { createAdminClient } from "@/lib/supabase/server";
import { refundGeneration, settleRevisionGeneration, settleGenerationStatus, revisionEngineKey, type GenerationJob } from "@/lib/billing/generationCredits";
import { fetchEngine, getEngineConfig, getEngineHeaders, readEngineJson } from "@/lib/theme/server/aiEngineProxy";

// At most ten stale rows per tick. Unknown generations retain fifteen minutes; revisions get three;
// after that the app releases credits/capacity even if engine work was accepted.
export async function sweepGenerations() {
  const admin = createAdminClient();
  const { data, error } = await admin.from("generation_jobs").select("*")
    .in("status", ["reserved", "running", "reconciling", "failed"])
    .lt("updated_at", new Date(Date.now() - 3 * 60_000).toISOString())
    .order("updated_at").limit(10);
  if (error) throw error;
  const { baseUrl } = getEngineConfig();
  let failures = 0;
  for (const job of (data ?? []) as GenerationJob[]) {
    try {
      if (job.status === "reconciling" && !job.engine_job_id) {
        // Revision dispatches can recheck their known parent. No engine API exposes
        // an idempotency-key lookup for an unattached initial generation.
        if (job.kind === "revision" && job.parent_job_id) {
          if (!baseUrl) { failures++; continue; }
          const parent = await admin.from("generation_jobs").select("engine_job_id").eq("id", job.parent_job_id).eq("user_id", job.user_id).single();
          if (parent.error || !parent.data?.engine_job_id) { failures++; continue; }
          const response = await fetchEngine(`${baseUrl}/api/engine/jobs/${encodeURIComponent(parent.data.engine_job_id)}`, { headers: await getEngineHeaders(job.user_id), cache: "no-store" });
          if (!response.ok && response.status !== 404) { await response.body?.cancel(); failures++; continue; }
          if (response.ok) {
            const payload = await readEngineJson(response) as { revisions?: { state: string; createdAt?: string }[] };
            // The engine does not expose request keys. Never refund a potentially
            // matching completed result; older, dated revisions do not block cleanup.
            if (payload.revisions?.some(r => ["queued", "running"].includes(r.state) ||
              (["succeeded", "partial"].includes(r.state) && (!r.createdAt || !job.created_at || !Number.isFinite(Date.parse(r.createdAt)) || Date.parse(r.createdAt) >= Date.parse(job.created_at))))) continue;
          } else await response.body?.cancel();
        }
        const claimed = await admin.from("generation_jobs").update({ status: "failed" })
          .eq("id", job.id).eq("status", "reconciling").is("engine_job_id", null)
          .lt("updated_at", new Date(Date.now() - (job.kind === "revision" ? 3 : 15) * 60_000).toISOString()).select("id").maybeSingle();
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
        if (revision && ["succeeded", "partial", "failed"].includes(revision.state)) await settleRevisionGeneration(job, revision);
      } else await settleGenerationStatus(job, payload);
    } catch { failures++; }
  }
  return { scanned: data?.length ?? 0, failures };
}
