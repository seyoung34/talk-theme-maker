import { historyBestEffort, saveHistoryManifest, hydrateHistoryConcept } from "@/lib/theme/server/aiGenerationHistory";
import { parseEngineResultManifest, readManifestChanges } from "@/lib/theme/engineResult/manifest";
import { findGeneration } from "@/lib/billing/generationCredits";
import { NextResponse } from "next/server";
import {
  getEngineHeaders,
  fetchEngine,
  readEngineJson,
  engineStatus,
  engineFetchError,
  engineNotConfiguredResponse,
  getEngineConfig,
  isValidJobId,
  requireAiPilotAccess,
} from "@/lib/theme/server/aiEngineProxy";

export const dynamic = "force-dynamic";

async function getManifest(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await requireAiPilotAccess();
  if (!access.ok) return access.response;

  const { baseUrl } = getEngineConfig();
  if (!baseUrl) return engineNotConfiguredResponse();

  const { id } = await params;
  if (!isValidJobId(id)) {
    return NextResponse.json({ error: "올바르지 않은 작업 ID입니다." }, { status: 400 });
  }

  const since = new URL(request.url).searchParams.get("since");
  const query = since && /^[1-9]\d{0,5}$/.test(since) ? `?since=${since}` : "";
  try {
    const ownedJob = await findGeneration(access.ownerRef, id);
    if (!ownedJob || ownedJob.cleanup_state === "deleted") return NextResponse.json({ error: "작업을 찾을 수 없습니다." }, { status: 404 });
    const upstream = await fetchEngine(`${baseUrl}/api/engine/jobs/${encodeURIComponent(id)}/manifest${query}`, {
      signal: request.signal,
      method: "GET",
      headers: await getEngineHeaders(access.ownerRef),
      cache: "no-store",
    });
    if (!upstream.ok) {
      await upstream.body?.cancel();
      return NextResponse.json(
        { error: "결과 매니페스트를 가져오지 못했습니다." },
        { status: engineStatus(upstream.status), headers: { "Cache-Control": "no-store" } },
      );
    }
    const payload = (await readEngineJson(upstream)) as Record<string, unknown>;
    const parsed = parseEngineResultManifest(payload);
    if (!parsed.ok || parsed.manifest.jobId !== id) return NextResponse.json({ error: "결과 형식이 올바르지 않습니다." }, { status: 502 });
    await historyBestEffort(() => saveHistoryManifest(ownedJob, parsed.manifest));
    await historyBestEffort(() => hydrateHistoryConcept(ownedJob, payload));
    const changes = readManifestChanges(payload);
    return NextResponse.json({ ...parsed.manifest, ...(changes ? { changedSince: changes.since, changedSlotIds: changes.slotIds } : {}) }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return engineFetchError(error);
  }
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const response = await getManifest(request, context);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
