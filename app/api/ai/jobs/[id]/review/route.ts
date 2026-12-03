import { NextResponse } from "next/server";
import {
  buildEngineHeaders,
  engineNotConfiguredResponse,
  getEngineConfig,
  isValidJobId,
  requireAiPilotAccess,
} from "@/lib/theme/server/aiEngineProxy";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const access = await requireAiPilotAccess();
  if (!access.ok) return access.response;

  const { baseUrl, token } = getEngineConfig();
  if (!baseUrl) return engineNotConfiguredResponse();

  const { id } = await params;
  if (!isValidJobId(id)) {
    return NextResponse.json({ error: "올바르지 않은 작업 ID입니다." }, { status: 400 });
  }

  try {
    const upstream = await fetch(`${baseUrl}/api/jobs/${encodeURIComponent(id)}/review`, {
      method: "GET",
      headers: buildEngineHeaders(access.ownerRef, token),
      cache: "no-store",
    });
    const payload = (await upstream.json().catch(() => ({}))) as Record<string, unknown>;
    if (!upstream.ok) {
      return NextResponse.json(
        { error: typeof payload.error === "string" ? payload.error : "검토 정보를 조회하지 못했습니다." },
        { status: upstream.status, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(payload, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json(
      { error: "엔진 서버에 연결하지 못했습니다." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
