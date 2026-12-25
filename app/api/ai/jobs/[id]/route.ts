import { NextResponse } from "next/server";
import { historyBestEffort, hydrateHistoryConcept } from "@/lib/theme/server/aiGenerationHistory";
import { withoutArtStyle } from "@/lib/theme/server/aiStyle";
import { findGeneration, settleGenerationStatus } from "@/lib/billing/generationCredits";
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

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await requireAiPilotAccess();
  if (!access.ok) return access.response;

  const { baseUrl } = getEngineConfig();
  if (!baseUrl) return engineNotConfiguredResponse();

  const { id } = await params;
  if (!isValidJobId(id)) {
    return NextResponse.json({ error: "올바르지 않은 작업 ID입니다." }, { status: 400 });
  }

  try {
    const job = await findGeneration(access.ownerRef, id);
    if (!job) return NextResponse.json({ error: "작업을 찾을 수 없습니다." }, { status: 404 });
    // Opt-in partial results for a running job; old engines ignore the query.
    const progressQuery = new URL(request.url).searchParams.get("progress") === "1" ? "?progress=1" : "";
    const upstream = await fetchEngine(`${baseUrl}/api/engine/jobs/${encodeURIComponent(id)}${progressQuery}`, {
      signal: request.signal,
      method: "GET",
      headers: await getEngineHeaders(access.ownerRef),
      cache: "no-store",
    });
    if (!upstream.ok) {
      await upstream.body?.cancel();
      return NextResponse.json(
        { error: "작업 상태를 조회하지 못했습니다." },
        { status: engineStatus(upstream.status), headers: { "Cache-Control": "no-store" } },
      );
    }
    const payload = (await readEngineJson(upstream)) as Record<string, unknown>;
    await settleGenerationStatus(job, payload);
    await historyBestEffort(() => hydrateHistoryConcept(job, payload));
    return NextResponse.json(withoutArtStyle(payload), { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return engineFetchError(error);
  }
}
