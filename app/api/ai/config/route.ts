import { isAdminUser } from "@/lib/supabase/auth";
import { NextResponse } from "next/server";
import { getEngineConfig, requireAiPilotAccess } from "@/lib/theme/server/aiEngineProxy";
import { createAdminClient } from "@/lib/supabase/server";
import { findGeneration } from "@/lib/billing/generationCredits";
import { isValidJobId } from "@/lib/theme/server/aiEngineProxy";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const access = await requireAiPilotAccess();
  if (!access.ok) return access.response;

  const { baseUrl, host } = getEngineConfig();
  let billing = null;
  if (access.ownerRef !== "dev-preview") {
    try {
      const admin = createAdminClient();
      const [settings, balance] = await Promise.all([
        admin.from("generation_limits").select("generate_cost,revision_cost,free_revisions_per_job").eq("id", true).single(),
        admin.from("credit_balances").select("balance").eq("user_id", access.ownerRef).maybeSingle(),
      ]);
      if (settings.error || balance.error || !settings.data) throw new Error("billing_unavailable");
      const jobId = new URL(request.url).searchParams.get("jobId");
      let freeRevisionsRemaining: number | null = null;
      if (jobId) {
        if (!isValidJobId(jobId)) throw new Error("invalid_job_id");
        const parent = await findGeneration(access.ownerRef, jobId);
        if (!parent || parent.kind !== "generate") throw new Error("generation_not_found");
        const revisions = await admin.from("generation_jobs").select("id", { count: "exact", head: true }).eq("user_id", access.ownerRef).eq("parent_job_id", parent.id).eq("is_free_revision", true).neq("status", "refunded");
        if (revisions.error || revisions.count === null) throw new Error("billing_unavailable");
        freeRevisionsRemaining = Math.max(0, settings.data.free_revisions_per_job - revisions.count);
      }
      billing = { generateCost: settings.data.generate_cost, revisionCost: settings.data.revision_cost, freeRevisionsPerJob: settings.data.free_revisions_per_job, freeRevisionsRemaining, credits: balance.data?.balance ?? 0 };
    } catch {
      billing = null;
    }
  }
  return NextResponse.json(
    {
      canRevise: await isAdminUser(access.ownerRef),
      engineConfigured: Boolean(baseUrl),
      engineHost: host,
      billing,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
