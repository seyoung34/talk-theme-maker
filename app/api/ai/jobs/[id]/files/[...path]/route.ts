import { findGeneration } from "@/lib/billing/generationCredits";
import { NextResponse } from "next/server";
import {
  getEngineHeaders,
  fetchEngine,
  engineStatus,
  safeEngineFile,
  engineFetchError,
  engineNotConfiguredResponse,
  getEngineConfig,
  isValidJobId,
  requireAiPilotAccess,
  sanitizeFileSegments,
} from "@/lib/theme/server/aiEngineProxy";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; path: string[] }> },
) {
  const access = await requireAiPilotAccess();
  if (!access.ok) return access.response;

  const { baseUrl } = getEngineConfig();
  if (!baseUrl) return engineNotConfiguredResponse();

  const { id, path: rawSegments } = await params;
  if (!isValidJobId(id)) {
    return NextResponse.json({ error: "올바르지 않은 작업 ID입니다." }, { status: 400 });
  }

  const segments = sanitizeFileSegments(rawSegments);
  if (!segments) {
    return NextResponse.json({ error: "올바르지 않은 파일 경로입니다." }, { status: 400 });
  }

  const encodedPath = segments.map((segment) => encodeURIComponent(segment)).join("/");

  try {
    const ownedJob = await findGeneration(access.ownerRef, id);
    if (!ownedJob || ownedJob.cleanup_state === "deleted") return NextResponse.json({ error: "작업을 찾을 수 없습니다." }, { status: 404 });
    const upstream = await fetchEngine(`${baseUrl}/api/engine/jobs/${encodeURIComponent(id)}/assets/${encodedPath}`, {
      signal: request.signal,
      method: "GET",
      headers: await getEngineHeaders(access.ownerRef),
      cache: "no-store",
    });
    if (!upstream.ok) {
      await upstream.body?.cancel();
      return NextResponse.json(
        { error: "결과 파일을 가져오지 못했습니다." },
        { status: engineStatus(upstream.status), headers: { "Cache-Control": "no-store" } },
      );
    }

    return safeEngineFile(upstream);
  } catch (error) {
    return engineFetchError(error);
  }
}
