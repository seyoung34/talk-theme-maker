import { NextResponse } from "next/server";
import {
  buildEngineHeaders,
  fetchEngine,
  engineFetchError,
  engineNotConfiguredResponse,
  getEngineConfig,
  isValidJobId,
  requireAiPilotAccess,
  sanitizeFileSegments,
} from "@/lib/theme/server/aiEngineProxy";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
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
      method: "GET",
      headers: buildEngineHeaders(access.ownerRef, token),
      cache: "no-store",
    });
    if (!upstream.ok) {
      return NextResponse.json(
        { error: "결과 파일을 가져오지 못했습니다." },
        { status: upstream.status, headers: { "Cache-Control": "no-store" } },
      );
    }

    const contentType = upstream.headers.get("content-type") ?? "application/octet-stream";
    return new NextResponse(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return engineFetchError(error);
  }
}
