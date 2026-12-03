import { NextResponse } from "next/server";
import {
  buildEngineHeaders,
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
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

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
    const upstream = await fetch(`${baseUrl}/api/jobs/${encodeURIComponent(id)}/files/${encodedPath}`, {
      method: "GET",
      headers: buildEngineHeaders(access.ownerRef, token),
      cache: "no-store",
    });
    if (!upstream.ok) {
      const payload = (await upstream.json().catch(() => ({}))) as Record<string, unknown>;
      return NextResponse.json(
        { error: typeof payload.error === "string" ? payload.error : "검토 파일을 가져오지 못했습니다." },
        { status: upstream.status, headers: { "Cache-Control": "no-store" } },
      );
    }

    const contentType = upstream.headers.get("content-type") ?? "application/octet-stream";
    const buffer = await upstream.arrayBuffer();
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "엔진 서버에 연결하지 못했습니다." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
