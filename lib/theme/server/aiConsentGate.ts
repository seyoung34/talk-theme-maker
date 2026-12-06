import { NextResponse } from "next/server";
import { hasAiGenerationConsent } from "@/lib/policies/aiConsent";
import { createClient } from "@/lib/supabase/server";

export const AI_CONSENT_REQUIRED = "AI_CONSENT_REQUIRED";
const DEV_PREVIEW_OWNER = "dev-preview";

/** 서버가 `user_policy_consents`에서 직접 확인한다. 클라이언트가 보낸 값은 동의 증거가 아니다. */
export async function checkAiConsent(ownerRef: string): Promise<boolean> {
  if (ownerRef === DEV_PREVIEW_OWNER) return true;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user || data.user.id !== ownerRef) return false;
  return hasAiGenerationConsent(supabase, ownerRef);
}

export function aiConsentRequiredResponse() {
  return NextResponse.json(
    { error: "AI 생성 전에 사진·문장 전송과 권리 보유에 대한 동의가 필요합니다.", code: AI_CONSENT_REQUIRED },
    { status: 403, headers: { "Cache-Control": "no-store" } },
  );
}

export async function requireAiConsent(ownerRef: string): Promise<NextResponse | null> {
  try {
    if (await checkAiConsent(ownerRef)) return null;
  } catch {
    // 확인하지 못하면 허용하지 않는다(fail-closed).
  }
  return aiConsentRequiredResponse();
}
