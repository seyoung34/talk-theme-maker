import { NextResponse } from "next/server";
import { aiGenerationConsentVersion, hasAiGenerationConsent, recordAiGenerationConsent } from "@/lib/policies/aiConsent";
import { createClient } from "@/lib/supabase/server";
import { requireAiPilotAccess } from "@/lib/theme/server/aiEngineProxy";

export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };

export async function GET() {
  const access = await requireAiPilotAccess();
  if (!access.ok) return access.response;
  if (access.ownerRef === "dev-preview") {
    return NextResponse.json({ consented: true, version: aiGenerationConsentVersion }, { headers: noStore });
  }
  try {
    const supabase = await createClient();
    const consented = await hasAiGenerationConsent(supabase, access.ownerRef);
    return NextResponse.json({ consented, version: aiGenerationConsentVersion }, { headers: noStore });
  } catch {
    return NextResponse.json({ error: "동의 상태를 확인하지 못했습니다." }, { status: 500, headers: noStore });
  }
}

export async function POST(request: Request) {
  const access = await requireAiPilotAccess();
  if (!access.ok) return access.response;
  const body = (await request.json().catch(() => null)) as { transfer?: unknown; rights?: unknown; version?: unknown } | null;
  if (!body || body.transfer !== true || body.rights !== true || body.version !== aiGenerationConsentVersion) {
    return NextResponse.json({ error: "동의 항목을 모두 확인해 주세요." }, { status: 400, headers: noStore });
  }
  if (access.ownerRef === "dev-preview") {
    return NextResponse.json({ consented: true, version: aiGenerationConsentVersion }, { headers: noStore });
  }
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user || data.user.id !== access.ownerRef) {
      return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401, headers: noStore });
    }
    await recordAiGenerationConsent(supabase);
    return NextResponse.json({ consented: true, version: aiGenerationConsentVersion }, { headers: noStore });
  } catch {
    return NextResponse.json({ error: "동의를 저장하지 못했습니다." }, { status: 500, headers: noStore });
  }
}
