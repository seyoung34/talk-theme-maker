import { NextResponse } from "next/server";
import {
  buildEngineHeaders,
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

  const { baseUrl, token } = getEngineConfig();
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
    const upstream = await fetchEngine(`${baseUrl}/api/engine/jobs/${encodeURIComponent(id)}/assets/${encodedPath}`, {
      signal: request.signal,
      method: "GET",
      headers: buildEngineHeaders(access.ownerRef, token),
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
