import { NextResponse } from "next/server";
import { getCurrentAdmin } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/server";
import {
  validAiSettings,
  uuidPattern,
  aiJobFilters,
  type AiSettings,
} from "./aiContracts";
import {
  fetchEngine,
  getEngineConfig,
  getEngineHeaders,
  isValidJobId,
} from "@/lib/theme/server/aiEngineProxy";

export async function adminAiAccess() {
  const admin = await getCurrentAdmin();
  if (!admin.configured || !admin.user)
    return { denied: reply({ error: "로그인이 필요합니다." }, 401) };
  if (!admin.profile || admin.profile.role !== "admin")
    return { denied: reply({ error: "관리자 권한이 필요합니다." }, 403) };
  return { actor: admin.user.id };
}
export function reply(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
export function mutationRequestError(request: Request) {
  const origin = request.headers.get("origin");
  if (
    (origin && origin !== new URL(request.url).origin) ||
    !request.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("application/json")
  )
    return reply({ error: "요청 출처 또는 형식이 올바르지 않습니다." }, 403);
  return null;
}
export function operationError(error: unknown) {
  const message =
    error && typeof error === "object" && "message" in error
      ? String(error.message)
      : "";
  return reply(
    { error: "요청을 처리하지 못했습니다. 상태를 다시 조회해 주세요." },
    /conflict/.test(message) ? 409 : 503,
  );
}
export async function readSettings() {
  const { data, error } = await createAdminClient()
    .from("generation_limits")
    .select("*")
    .eq("id", true)
    .single();
  if (error || !data) throw new Error("settings_unavailable");
  const { id: _id, ...settings } = data;
  void _id;
  if (!validAiSettings(settings)) throw new Error("settings_invalid");
  return settings;
}
export async function saveSettings(
  actor: string,
  settings: unknown,
  expected: unknown,
) {
  if (!validAiSettings(settings) || !validAiSettings(expected))
    return reply({ error: "설정 형식이 올바르지 않습니다." }, 400);
  const { data, error } = await createAdminClient().rpc(
    "admin_update_ai_settings",
    { p_actor: actor, p_settings: settings, p_expected: expected },
  );
  if (error) throw error;
  // The RPC is the single outbox producer; the scheduled drain delivers it.
  return reply({ settings: data as AiSettings });
}
export async function listJobs(url: URL) {
  const filter = url.searchParams.get("status") ?? "all";
  const q = (url.searchParams.get("q") ?? "").trim();
  if (
    !(aiJobFilters as readonly string[]).includes(filter) ||
    (q && !/^[A-Za-z0-9_-]{1,100}$/.test(q))
  )
    return reply({ error: "검색 조건이 올바르지 않습니다." }, 400);
  let query = createAdminClient()
    .from("generation_jobs")
    .select(
      "id,engine_job_id,user_id,kind,status,error_code,cost_usd,created_at,cleanup_state",
    )
    .order("created_at", { ascending: false })
    .limit(100);
  if (filter === "problems")
    query = query.or(
      "status.in.(failed,reconciling,refunded),error_code.not.is.null,cleanup_state.eq.failed",
    );
  else if (filter === "moderation_blocked")
    query = query.eq("error_code", filter);
  else if (filter === "timeout") query = query.ilike("error_code", "%timeout%");
  else if (filter === "deleted") query = query.eq("cleanup_state", "deleted");
  else if (filter !== "all") query = query.eq("status", filter);
  if (q)
    query = uuidPattern.test(q)
      ? query.or(`id.eq.${q},user_id.eq.${q},engine_job_id.eq.${q}`)
      : query.eq("engine_job_id", q);
  const { data, error } = await query;
  if (error) throw error;
  return reply({ jobs: data, limit: 100 });
}
export async function deleteJob(actor: string, id: string, body: unknown) {
  const b = body as {
    confirmJobId?: unknown;
    confirmOwnerRef?: unknown;
    confirmed?: unknown;
  } | null;
  if (
    !uuidPattern.test(id) ||
    !b ||
    b.confirmJobId !== id ||
    typeof b.confirmOwnerRef !== "string" ||
    !uuidPattern.test(b.confirmOwnerRef) ||
    b.confirmed !== true
  )
    return reply({ error: "작업 ID와 소유자를 확인해 주세요." }, 400);
  const admin = createAdminClient();
  // Verify the owner from the database before claiming or contacting the engine.
  const read = await admin
    .from("generation_jobs")
    .select("user_id,cleanup_state")
    .eq("id", id)
    .maybeSingle();
  if (read.error) throw new Error("job_unavailable");
  if (!read.data) return reply({ error: "작업을 찾을 수 없습니다." }, 404);
  if (read.data.user_id !== b.confirmOwnerRef)
    return reply({ error: "소유자 확인이 일치하지 않습니다." }, 409);
  const { baseUrl } = getEngineConfig();
  if (!baseUrl)
    return reply({ error: "엔진 삭제 경로를 사용할 수 없습니다." }, 503);
  const claim = await admin.rpc("admin_claim_ai_cleanup", {
    p_actor: actor,
    p_job: id,
  });
  if (claim.error) throw claim.error;
  const job = Array.isArray(claim.data) ? claim.data[0] : claim.data;
  if (
    !job ||
    job.user_id !== b.confirmOwnerRef ||
    !isValidJobId(job.engine_job_id ?? "")
  )
    throw new Error("cleanup_invalid");
  if (job.cleanup_state === "deleted") return reply({ deleted: true });
  let succeeded = false;
  try {
    const response = await fetchEngine(
      `${baseUrl}/api/engine/jobs/${encodeURIComponent(job.engine_job_id)}`,
      {
        method: "DELETE",
        headers: await getEngineHeaders(job.user_id),
        cache: "no-store",
      },
    );
    await response.body?.cancel();
    // A stale pending claim can mean the engine deletion succeeded before the
    // completion write failed. Only that reclaim may acknowledge absence;
    // an initial 404 could instead be an unsupported deletion endpoint.
    succeeded =
      response.status === 200 ||
      response.status === 204 ||
      (response.status === 404 && read.data.cleanup_state === "pending");
  } catch {
    /* Fail closed. Do not expose upstream bodies or credentials. */
  }
  const finished = await admin.rpc("admin_finish_ai_cleanup", {
    p_actor: actor,
    p_job: id,
    p_success: succeeded,
  });
  if (finished.error) throw finished.error;
  return succeeded
    ? reply({ deleted: true })
    : reply(
        { error: "엔진 삭제를 확인하지 못했습니다. 다시 시도해 주세요." },
        502,
      );
}
