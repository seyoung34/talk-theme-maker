import { NextResponse } from "next/server";
import {
  buildEngineHeaders,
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

  const { baseUrl, token } = getEngineConfig();
  if (!baseUrl) return engineNotConfiguredResponse();

  const { id } = await params;
  if (!isValidJobId(id)) {
    return NextResponse.json({ error: "올바르지 않은 작업 ID입니다." }, { status: 400 });
  }

  const since = new URL(request.url).searchParams.get("since");
  const query = since && /^[1-9]\d{0,5}$/.test(since) ? `?since=${since}` : "";
  try {
    const upstream = await fetchEngine(`${baseUrl}/api/engine/jobs/${encodeURIComponent(id)}/manifest${query}`, {
      signal: request.signal,
      method: "GET",
      headers: buildEngineHeaders(access.ownerRef, token),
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
    return NextResponse.json(payload, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return engineFetchError(error);
  }
}
