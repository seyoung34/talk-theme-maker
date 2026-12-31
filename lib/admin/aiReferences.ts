/**
 * 관리자의 참고 사진 열람. 결과 파일 라우트와 분리하고 별도의 열람 기록(`reference.viewed`)으로만 연다.
 * 소유자 ref는 DB `generation_jobs.user_id`에서 읽는다.
 */
import { reply } from "./aiOperations";
import { fetchFromEngine, findViewableJob, viewWindowMs } from "./aiResultPreview";
import type { AiReferenceList } from "./aiContracts";
import { createAdminClient } from "@/lib/supabase/server";
import { engineFetchError, engineStatus, readEngineJson, safeEngineFile } from "@/lib/theme/server/aiEngineProxy";

const viewOperation = "reference.viewed";
const imageTypes = ["image/png", "image/jpeg", "image/webp"];
/** 목록과 파일 라우트가 같은 범위를 쓴다. */
const maxIndex = 9999;

const text = (value: unknown) => (typeof value === "string" ? value : null);
const count = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;

/** 엔진 응답에서 계약에 있는 필드만 옮긴다. 형식이 다르면 null. */
function parseReferences(value: unknown, jobId: string): AiReferenceList | null {
  const body = value as { jobId?: unknown; brief?: Record<string, unknown>; references?: unknown } | null;
  if (body?.jobId !== jobId || !Array.isArray(body.references) || body.references.length > 16) return null;
  const references: AiReferenceList["references"] = [];
  for (const item of body.references as Array<Record<string, unknown> | null>) {
    if (!item || !count(item.index) || item.index > maxIndex || !count(item.bytes) || !imageTypes.includes(item.mediaType as string)) return null;
    references.push({ index: item.index, use: text(item.use), mediaType: item.mediaType as string, bytes: item.bytes });
  }
  return {
    jobId,
    brief: {
      styleTemplateId: text(body.brief?.styleTemplateId),
      quality: typeof body.brief?.quality === "number" ? body.brief.quality : null,
      bubbleStructure: text(body.brief?.bubbleStructure),
    },
    references,
  };
}

/** 열람 기록을 남기지 못하면 목록을 내주지 않는다. */
export async function readReferences(actor: string, id: string, signal: AbortSignal) {
  try {
    const job = await findViewableJob(id);
    if (job instanceof Response) return job;
    const upstream = await fetchFromEngine(job, "references", signal);
    if (!upstream.ok) {
      await upstream.body?.cancel();
      // 엔진에 아직 이 경로가 배포되지 않았으면 404/501이 온다.
      if (upstream.status === 404 || upstream.status === 501)
        return reply({
          error: "참고 사진을 가져올 수 없습니다. 엔진이 아직 이 기능을 지원하지 않거나 작업 파일이 없습니다.",
          code: "REFERENCES_UNAVAILABLE",
        }, upstream.status);
      return reply({ error: "참고 사진 목록을 가져오지 못했습니다." }, engineStatus(upstream.status));
    }
    const list = parseReferences(await readEngineJson(upstream), job.engineJobId);
    if (!list) return reply({ error: "참고 사진 목록 형식이 올바르지 않습니다." }, 502);
    const { error } = await createAdminClient().from("ai_admin_audit").insert({
      actor_id: actor,
      operation: viewOperation,
      job_id: id,
      details: { ownerRef: job.ownerRef, allowedIndices: list.references.map((item) => item.index) },
    });
    if (error) return reply({ error: "열람 기록을 남기지 못했습니다." }, 503);
    return reply(list);
  } catch (error) {
    return engineFetchError(error);
  }
}

export async function readReferenceFile(actor: string, id: string, rawIndex: string, signal: AbortSignal) {
  try {
    if (!/^(0|[1-9]\d*)$/.test(rawIndex) || Number(rawIndex) > maxIndex) return reply({ error: "올바르지 않은 사진 번호입니다." }, 400);
    const index = Number(rawIndex);
    const job = await findViewableJob(id);
    if (job instanceof Response) return job;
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
    const allowed: unknown = viewed.data?.[0]?.details?.allowedIndices;
    if (!Array.isArray(allowed) || !allowed.includes(index))
      return reply({ error: "참고 사진 보기를 다시 열어 주세요." }, 403);
    const upstream = await fetchFromEngine(job, `references/${index}`, signal);
    const type = (upstream.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!upstream.ok || !imageTypes.includes(type)) {
      await upstream.body?.cancel();
      return reply({ error: "참고 사진을 가져오지 못했습니다." }, upstream.ok ? 502 : engineStatus(upstream.status));
    }
    // safeEngineFile은 엔진의 캐시 헤더를 옮기지 않고 private, no-store와 nosniff를 붙인다.
    return safeEngineFile(upstream);
  } catch (error) {
    return engineFetchError(error);
  }
}
