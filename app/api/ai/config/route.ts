import { NextResponse } from "next/server";
import { getEngineConfig, requireAiPilotAccess } from "@/lib/theme/server/aiEngineProxy";
import { createAdminClient } from "@/lib/supabase/server";
import { findGeneration } from "@/lib/billing/generationCredits";
import { isValidJobId } from "@/lib/theme/server/aiEngineProxy";

export const dynamic = "force-dynamic";

export async function GET(request?: Request) {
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
      const jobId = request ? new URL(request.url).searchParams.get("jobId") : null;
      let freeRevisionsRemaining: number | null = null;
      if (jobId) {
        if (!isValidJobId(jobId)) return NextResponse.json({ error: "올바르지 않은 작업 ID입니다." }, { status: 400 });
        const parent = await findGeneration(access.ownerRef, jobId);
        if (!parent || parent.kind !== "generate") return NextResponse.json({ error: "작업을 찾을 수 없습니다." }, { status: 404 });
        const revisions = await admin.from("generation_jobs").select("id", { count: "exact", head: true }).eq("user_id", access.ownerRef).eq("parent_job_id", parent.id).eq("is_free_revision", true).neq("status", "refunded");
        if (revisions.error || revisions.count === null) throw new Error("billing_unavailable");
        freeRevisionsRemaining = Math.max(0, settings.data.free_revisions_per_job - revisions.count);
      }
      billing = { generateCost: settings.data.generate_cost, revisionCost: settings.data.revision_cost, freeRevisionsPerJob: settings.data.free_revisions_per_job, freeRevisionsRemaining, credits: balance.data?.balance ?? 0 };
    } catch {
      return NextResponse.json({ error: "AI 크레딧 정보를 불러오지 못했습니다." }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
    }
  }
  return NextResponse.json(
    {
      engineConfigured: Boolean(baseUrl),
      engineHost: host,
      billing,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
