import { historyBestEffort, saveGenerationHistory } from "@/lib/theme/server/aiGenerationHistory";
import { NextResponse } from "next/server";
import { reserveGeneration, attachGeneration, refundGeneration, reconcileGeneration, beginGenerationDispatch, generationError, type GenerationJob } from "@/lib/billing/generationCredits";
import {
  getEngineHeaders,
  fetchEngine,
  readEngineJson,
  engineStatus,
  readEngineErrorCode,
  readEngineErrorReason,
  AI_INTAKE_PAUSED_CODE,
  engineFetchError,
  engineNotConfiguredResponse,
  getEngineConfig,
  requireAiPilotAccess,
} from "@/lib/theme/server/aiEngineProxy";
import { requireAiConsent } from "@/lib/theme/server/aiConsentGate";

import { isEngineStyleTemplateId } from "@/lib/theme/engineResult/styleTemplates";
import { loadPublicStyle, withoutArtStyle } from "@/lib/theme/server/aiStyle";

export const dynamic = "force-dynamic";

function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `edit-${crypto.randomUUID()}`;
  }
  return `edit-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function POST(request: Request) {
  const access = await requireAiPilotAccess();
  if (!access.ok) return access.response;

  const { baseUrl } = getEngineConfig();
  if (!baseUrl) return engineNotConfiguredResponse();

  const consentBlock = await requireAiConsent(access.ownerRef);
  if (consentBlock) return consentBlock;

  const contentLength = request.headers.get("content-length");
  if (contentLength && (!/^\d+$/.test(contentLength) || Number(contentLength) > 41 * 1024 * 1024)) {
    return NextResponse.json({ error: "요청 크기가 너무 큽니다." }, { status: 413 });
  }
  const incoming = await request.formData().catch(() => null);
  if (!incoming) {
    return NextResponse.json({ error: "요청 형식을 읽을 수 없습니다." }, { status: 400 });
  }

  const concept = typeof incoming.get("concept") === "string" ? (incoming.get("concept") as string).trim() : "";
  if (!concept) {
    return NextResponse.json({ error: "컨셉을 입력해 주세요." }, { status: 400 });
  }
  if (concept.length > 500) {
    return NextResponse.json({ error: "컨셉은 500자 이하로 입력해 주세요." }, { status: 400 });
  }

  const styleTemplateId = incoming.get("styleTemplateId");
  if (styleTemplateId !== null && !isEngineStyleTemplateId(styleTemplateId)) {
    return NextResponse.json({ error: "올바르지 않은 그림체 템플릿입니다." }, { status: 400 });
  }
  const outbound = new FormData();
  outbound.set("concept", concept);
  outbound.set("ownerRef", access.ownerRef);

  const rawIdempotency = incoming.get("idempotencyKey");
  const idempotencyKey =
    typeof rawIdempotency === "string" && rawIdempotency.trim().length >= 8
      ? rawIdempotency.trim()
      : generateIdempotencyKey();
  outbound.set("idempotencyKey", idempotencyKey);

  const quality = incoming.get("quality");
  if (typeof quality === "string" && quality.trim() !== "") {
    outbound.set("quality", quality.trim());
  }

  const bubbleStructure = incoming.get("bubbleStructure");
  if (typeof bubbleStructure === "string" && bubbleStructure.trim() !== "" && bubbleStructure !== "auto") {
    outbound.set("bubbleStructure", bubbleStructure.trim());
  }

  const references = incoming.getAll("references");
  const maxSize = 10 * 1024 * 1024;
  if (references.length > 4 || references.some((item) => typeof item === "string" || item.size === 0 || item.size > maxSize) ||
      references.reduce((total, item) => total + (typeof item === "string" ? 0 : item.size), 0) > 4 * maxSize) {
    return NextResponse.json({ error: "참고 사진의 개수 또는 크기가 허용 범위를 초과했습니다." }, { status: 400 });
  }
  for (const item of references) {
    if (typeof item === "string" || !["image/png", "image/jpeg", "image/webp"].includes(item.type)) {
      return NextResponse.json({ error: "지원하지 않는 참고 사진 형식입니다." }, { status: 400 });
    }
    const bytes = new Uint8Array(await item.slice(0, 12).arrayBuffer());
    const png = bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
    const jpeg = bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    const webp = bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
    if ((item.type === "image/png" && !png) || (item.type === "image/jpeg" && !jpeg) || (item.type === "image/webp" && !webp)) {
      return NextResponse.json({ error: "올바르지 않은 참고 사진입니다." }, { status: 400 });
    }
    outbound.append("references", item, item.name || "reference.png");
  }

  // The wording comes only from the database; a `style` field from the browser is never read. Runs before any credit is reserved.
  if (styleTemplateId) {
    const published = await loadPublicStyle(styleTemplateId);
    if (!published.ok) return NextResponse.json({ error: published.error }, { status: published.status, headers: { "Cache-Control": "no-store" } });
    outbound.set("styleTemplateId", styleTemplateId);
    outbound.set("style", published.style);
  }

  let reservation: GenerationJob | undefined;
  try {
    reservation = await reserveGeneration(access.ownerRef, idempotencyKey, "generate", null, references.length > 0);
    await historyBestEffort(() => saveGenerationHistory(reservation!, concept, incoming.get("platform")));
    if (reservation.engine_job_id) return NextResponse.json({ jobId: reservation.engine_job_id, created: false });
    if (reservation.status === "refunded") return NextResponse.json({ error: "종료된 요청입니다. 새 요청으로 다시 시도해 주세요.", code: "AI_REQUEST_CLOSED" }, { status: 409 });
    outbound.set("idempotencyKey", reservation.id);
    await beginGenerationDispatch(reservation);
    const upstream = await fetchEngine(`${baseUrl}/api/engine/jobs`, {
      signal: request.signal,
      method: "POST",
      headers: await getEngineHeaders(access.ownerRef),
      body: outbound,
    });
    if (!upstream.ok) {
      // A deliberate intake pause never accepted work: refund at once. Other 5xx may follow accepted work.
      if (upstream.status === 503 && (await readEngineErrorCode(upstream)) === "intake_paused") {
        const refund = await refundGeneration(reservation, "intake_paused");
        return NextResponse.json(
          { error: "지금은 테마 생성을 잠시 쉬고 있어요. 잠시 후 다시 시도해 주세요. 크레딧은 차감되지 않았어요.", ...(refund.status === "refunded" ? { code: AI_INTAKE_PAUSED_CODE } : {}) },
          { status: 503, headers: { "Cache-Control": "no-store" } },
        );
      }
      const reason = styleTemplateId && upstream.status === 400 ? await readEngineErrorReason(upstream) : null;
      if (reason) console.error("AI engine rejected the style.", { reason, styleTemplateId });
      let closed = false;
      if (upstream.status >= 500) await reconcileGeneration(reservation);
      else closed = (await refundGeneration(reservation, "engine_rejected")).status === "refunded";
      await upstream.body?.cancel();
      return NextResponse.json(
        { error: "엔진 작업 생성에 실패했습니다.", ...(closed ? { code: "AI_REQUEST_CLOSED" } : {}) },
        { status: engineStatus(upstream.status), headers: { "Cache-Control": "no-store" } },
      );
    }
    const payload = (await readEngineJson(upstream)) as Record<string, unknown>;
    if (typeof payload.jobId !== "string" || !payload.jobId) throw new Error("invalid_engine_response");
    await attachGeneration(reservation, payload.jobId);
    await historyBestEffort(() => saveGenerationHistory(reservation!, concept, incoming.get("platform"), payload.jobId as string));
    return NextResponse.json(withoutArtStyle(payload), { status: engineStatus(upstream.status), headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const billing = generationError(error);
    if (billing) return NextResponse.json({ error: billing.error }, { status: billing.status });
    if (reservation) await reconcileGeneration(reservation);
    return engineFetchError(error);
  }
}

export { listAiHistory as GET } from "@/lib/theme/server/aiHistoryRoutes";
