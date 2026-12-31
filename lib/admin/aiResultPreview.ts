/**
 * 관리자의 AI 생성 결과 열람(읽기 전용). 사용자용 라우트와 달리 이력 저장 같은 부작용이 없고,
 * 소유자 ref는 요청이 아니라 DB `generation_jobs.user_id`에서 읽는다.
 */
import { uuidPattern } from "./aiContracts";
import { reply } from "./aiOperations";
import { createAdminClient } from "@/lib/supabase/server";
import {
  listResultAssetPaths,
  parseEngineResultManifest,
  type EngineResultManifest,
} from "@/lib/theme/engineResult/manifest";
import {
  engineFetchError,
  engineNotConfiguredResponse,
  engineStatus,
  fetchEngine,
  getEngineConfig,
  getEngineHeaders,
  isValidJobId,
  readEngineJson,
  safeEngineFile,
  sanitizeFileSegments,
} from "@/lib/theme/server/aiEngineProxy";

const viewOperation = "result.viewed";
/** 파일 요청을 허용하는, 마지막 열람 기록의 유효 시간. */
export const viewWindowMs = 15 * 60 * 1000;

/**
 * 사용자가 올린 원본 사진이 놓일 만한 경로는 결과 파일 라우트에서 manifest가 가리켜도 내주지 않는다.
 * 참고 사진은 별도 라우트와 별도 열람 기록(`aiReferences.ts`)으로만 연다.
 * 파일 이름은 `reference`로 시작할 때만 막는다. `input…`은 채팅 입력창 이미지 이름일 수 있다.
 */
function isUserSourcePath(segments: string[]) {
  return (
    segments.slice(0, -1).some((segment) => /^(references?|refs|inputs?|uploads?)$/i.test(segment)) ||
    /^reference/i.test(segments.at(-1) ?? "")
  );
}

type ViewableJob = { engineJobId: string; ownerRef: string; baseUrl: string; status: string };

export async function findViewableJob(id: string): Promise<ViewableJob | Response> {
  if (!uuidPattern.test(id))
    return reply({ error: "올바르지 않은 작업 ID입니다." }, 400);
  const { baseUrl } = getEngineConfig();
  if (!baseUrl) return engineNotConfiguredResponse();
  const { data, error } = await createAdminClient()
    .from("generation_jobs")
    .select("user_id,engine_job_id,kind,cleanup_state,status")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("job_unavailable");
  if (
    !data?.user_id ||
    data.kind !== "generate" ||
    data.cleanup_state === "deleted" ||
    !isValidJobId(data.engine_job_id ?? "")
  )
    return reply({ error: "볼 수 있는 생성 결과가 없습니다." }, 404);
  return { engineJobId: data.engine_job_id, ownerRef: data.user_id, baseUrl, status: data.status };
}

export async function fetchFromEngine(job: ViewableJob, path: string, signal: AbortSignal) {
  return fetchEngine(
    `${job.baseUrl}/api/engine/jobs/${encodeURIComponent(job.engineJobId)}/${path}`,
    { method: "GET", headers: await getEngineHeaders(job.ownerRef), cache: "no-store", signal },
  );
}

async function readManifest(
  job: ViewableJob,
  signal: AbortSignal,
): Promise<EngineResultManifest | Response> {
  const upstream = await fetchFromEngine(job, "manifest", signal);
  if (!upstream.ok) {
    await upstream.body?.cancel();
    return reply(
      { error: "결과 매니페스트를 가져오지 못했습니다." },
      engineStatus(upstream.status),
    );
  }
  const parsed = parseEngineResultManifest(await readEngineJson(upstream));
  if (!parsed.ok || parsed.manifest.jobId !== job.engineJobId)
    return reply({ error: "결과 형식이 올바르지 않습니다." }, 502);
  return parsed.manifest;
}

/** 열람 기록을 남기지 못하면 결과를 내주지 않는다. */
export async function readResultManifest(actor: string, id: string, signal: AbortSignal) {
  try {
    const job = await findViewableJob(id);
    if (job instanceof Response) return job;
    const manifest = await readManifest(job, signal);
    if (manifest instanceof Response) return manifest;
    const { error } = await createAdminClient()
      .from("ai_admin_audit")
      // 파일 요청은 이 목록만 허용한다. 파일마다 manifest를 다시 읽지 않으려고 열람 기록에 함께 둔다.
      .insert({ actor_id: actor, operation: viewOperation, job_id: id, details: { allowedPaths: listResultAssetPaths(manifest) } });
    if (error) return reply({ error: "열람 기록을 남기지 못했습니다." }, 503);
    // 서명 URL은 내보내지 않는다. 파일은 이 관리자 프록시로만 받는다.
    const assets = manifest.assets.map((asset) => {
      const clean = { ...asset };
      delete clean.signedUrl;
      delete clean.signedUrlExpiresAt;
      return clean;
    });
    return reply({ ...manifest, assets });
  } catch (error) {
    return engineFetchError(error);
  }
}

export async function readResultFile(
  actor: string,
  id: string,
  rawSegments: string[],
  signal: AbortSignal,
) {
  try {
    const segments = sanitizeFileSegments(rawSegments);
    if (!segments) return reply({ error: "올바르지 않은 파일 경로입니다." }, 400);
    if (isUserSourcePath(segments))
      return reply({ error: "열람할 수 없는 파일입니다." }, 403);
    const job = await findViewableJob(id);
    if (job instanceof Response) return job;
    if (job.status !== "settled") return reply({ error: "완료된 결과만 볼 수 있습니다." }, 409);
    const viewed = await createAdminClient()
      .from("ai_admin_audit")
      .select("details")
      .eq("actor_id", actor)
      .eq("job_id", id)
      .eq("operation", viewOperation)
      .gte("created_at", new Date(Date.now() - viewWindowMs).toISOString())
      .order("created_at", { ascending: false })
      .limit(1);
    if (viewed.error) return reply({ error: "열람 기록을 확인하지 못했습니다." }, 503);
    if (!viewed.data?.length)
      return reply({ error: "결과 보기를 다시 열어 주세요." }, 403);
    const allowed: unknown = viewed.data[0].details?.allowedPaths;
    if (!Array.isArray(allowed) || !allowed.includes(segments.join("/")))
      return reply({ error: "결과에 없는 파일입니다." }, 403);
    const upstream = await fetchFromEngine(
      job,
      `assets/${segments.map(encodeURIComponent).join("/")}`,
      signal,
    );
    if (!upstream.ok) {
      await upstream.body?.cancel();
      return reply({ error: "결과 파일을 가져오지 못했습니다." }, engineStatus(upstream.status));
    }
    return safeEngineFile(upstream);
  } catch (error) {
    return engineFetchError(error);
  }
}
