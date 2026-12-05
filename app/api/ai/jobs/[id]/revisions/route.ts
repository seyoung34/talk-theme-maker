import { NextResponse } from "next/server";
import { fetchEngine, readEngineJson, engineStatus, engineFetchError, buildEngineHeaders, engineNotConfiguredResponse, getEngineConfig, isValidJobId, requireAiPilotAccess } from "@/lib/theme/server/aiEngineProxy";
import { readRevisionBody } from "@/lib/theme/server/aiRevisionBody";

export const dynamic = "force-dynamic";
const json = (body: unknown, status: number) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await requireAiPilotAccess();
  if (!access.ok) return access.response;
  const { baseUrl, token } = getEngineConfig();
  if (!baseUrl) return engineNotConfiguredResponse();
  const { id } = await params;
  if (!isValidJobId(id)) return json({ error: "올바르지 않은 작업 ID입니다." }, 400);
  const body = readRevisionBody(await request.json().catch(() => null));
  if (!body.ok) return json({ error: body.error }, 400);
  // 파일럿은 무과금. 크레딧 정책 확정 후 dryRun이 아닌 요청에 예약 훅을 연결한다.
  try {
    const upstream = await fetchEngine(`${baseUrl}/api/engine/jobs/${encodeURIComponent(id)}/revisions`, {
      signal: request.signal,
      method: "POST", headers: { ...buildEngineHeaders(access.ownerRef, token), "Content-Type": "application/json" },
      body: JSON.stringify(body.value), cache: "no-store",
    });
    if (!upstream.ok) { await upstream.body?.cancel(); return json({ error: "수정 요청을 보내지 못했습니다." }, engineStatus(upstream.status)); }
    const payload = await readEngineJson(upstream);
    return json(payload, upstream.status);
  } catch (error) { return engineFetchError(error); }
}
