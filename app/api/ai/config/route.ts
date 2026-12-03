import { NextResponse } from "next/server";
import { getEngineConfig, requireAiPilotAccess } from "@/lib/theme/server/aiEngineProxy";

export const dynamic = "force-dynamic";

export async function GET() {
  const access = await requireAiPilotAccess();
  if (!access.ok) return access.response;

  const { baseUrl, host } = getEngineConfig();
  return NextResponse.json(
    {
      engineConfigured: Boolean(baseUrl),
      engineHost: host,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
