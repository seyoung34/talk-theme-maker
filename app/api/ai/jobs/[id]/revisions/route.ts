import { historyBestEffort, appendHistoryThread } from "@/lib/theme/server/aiGenerationHistory";
import { withoutArtStyle } from "@/lib/theme/server/aiStyle";
import { isAdminUser } from "@/lib/supabase/auth";
import { NextResponse } from "next/server";
import { fetchEngine, readEngineJson, engineStatus, readEngineErrorCode, AI_INTAKE_PAUSED_CODE, engineFetchError, getEngineHeaders, engineNotConfiguredResponse, getEngineConfig, isValidJobId, requireAiPilotAccess } from "@/lib/theme/server/aiEngineProxy";
import { readRevisionBody } from "@/lib/theme/server/aiRevisionBody";
import { revisionEngineKey, revisionLocalId, findGeneration, reserveGeneration, attachGeneration, refundGeneration, reconcileGeneration, beginGenerationDispatch, generationError, type GenerationJob } from "@/lib/billing/generationCredits";

import { allowRevisionDryRun } from "@/lib/theme/server/revisionRateLimit";

export const dynamic = "force-dynamic";
const json = (body: unknown, status: number) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await requireAiPilotAccess();
  if (!access.ok) return access.response;
  if (!(await isAdminUser(access.ownerRef))) return json({ code: "ai_revision_admin_only", error: "AI 수정 요청은 현재 관리자만 사용할 수 있습니다." }, 403);
  const { baseUrl } = getEngineConfig();
  if (!baseUrl) return engineNotConfiguredResponse();
  const { id } = await params;
  if (!isValidJobId(id)) return json({ error: "올바르지 않은 작업 ID입니다." }, 400);
  const body = readRevisionBody(await request.json().catch(() => null));
  if (!body.ok) return json({ error: body.error }, 400);
  if (body.value.dryRun && !allowRevisionDryRun(access.ownerRef)) return json({ error: "확인 요청이 많아요. 잠시 후 다시 시도해 주세요." }, 429);
  let reservation: GenerationJob | undefined;
  try {
    const parent = await findGeneration(access.ownerRef, id);
    if (!parent) return json({ error: "원본 작업을 찾을 수 없습니다." }, 404);
    if (!body.value.dryRun) {
      reservation = await reserveGeneration(access.ownerRef, body.value.idempotencyKey!, "revision", parent.id);
      if (reservation.status === "refunded") return json({ error: "종료된 요청입니다. 새 요청으로 다시 시도해 주세요." }, 409);
      if (reservation.engine_job_id) return json({ status: "queued", chargedCredits: reservation.credit_cost, revision: {
        id: revisionLocalId(id, reservation.engine_job_id), state: reservation.status === "settled" ? "succeeded" : "running",
        targets: [], preserved: [], createdAt: reservation.created_at,
        imageCalls: 0, failures: [], noticesKo: [], baseManifestRevision: 0,
      } }, 202);
      body.value.idempotencyKey = reservation.id;
      if (!reservation.engine_job_id) await beginGenerationDispatch(reservation);
    }
    const upstream = await fetchEngine(`${baseUrl}/api/engine/jobs/${encodeURIComponent(id)}/revisions`, {
      signal: body.value.dryRun ? request.signal : undefined,
      method: "POST", headers: { ...await getEngineHeaders(access.ownerRef), "Content-Type": "application/json" },
      body: JSON.stringify(body.value), cache: "no-store",
    });
    if (!upstream.ok) {
      if (upstream.status === 404) {
        const error = await upstream.clone().json().catch(() => ({}));
        if (error.reason === "base_revision_not_found") {
          if (reservation) await refundGeneration(reservation, "base_revision_not_found");
          return json({ error: "이 버전은 서버에 없어요. 최신 결과를 다시 확인한 뒤 수정해 주세요.", code: "BASE_REVISION_NOT_FOUND" }, 409);
        }
      }
      if (upstream.status === 503 && (await readEngineErrorCode(upstream)) === "intake_paused") {
        if (reservation) await refundGeneration(reservation, "intake_paused");
        return json({ error: "지금은 테마 수정을 잠시 쉬고 있어요. 잠시 후 다시 시도해 주세요. 크레딧은 차감되지 않았어요.", code: AI_INTAKE_PAUSED_CODE }, 503);
      }
      if (reservation) {
        if (upstream.status >= 500) await reconcileGeneration(reservation);
        else await refundGeneration(reservation, "engine_rejected");
      }
      await upstream.body?.cancel(); return json({ error: "수정 요청을 보내지 못했습니다." }, engineStatus(upstream.status));
    }
    const payload = await readEngineJson(upstream) as Record<string, unknown>;
    if (reservation) {
      const revision = payload.revision as { id?: string } | undefined;
      if (payload.status === "queued" && revision?.id) {
        await attachGeneration(reservation, revisionEngineKey(id, revision.id));
        await historyBestEffort(() => appendHistoryThread(parent, reservation!.id, body.value.instruction || body.value.confirmedKinds?.join(", ") || body.value.selectedKind || "수정 요청"));
        payload.chargedCredits = reservation.credit_cost;
      }
      else if (["ready", "confirm", "unsupported", "nothing", "busy"].includes(String(payload.status))) await refundGeneration(reservation, `revision_not_queued:${payload.status}`);
      else throw new Error("invalid_revision_response");
    }
    return json(withoutArtStyle(payload), upstream.status);
  } catch (error) {
    const billing = generationError(error);
    if (billing) return json({ error: billing.error }, billing.status);
    if (reservation) await reconcileGeneration(reservation);
    return engineFetchError(error);
  }
}
