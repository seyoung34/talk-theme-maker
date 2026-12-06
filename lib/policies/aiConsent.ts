import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * 계정당 1회 AI 생성 동의(약관 동의형)의 버전.
 *
 * 가입용 `currentPolicyVersions`(terms/privacy)와 분리한다. 가입 정책 버전을 올리면
 * 기존 사용자의 로그인 흐름이 영향을 받기 때문이다. 동의 문구가 바뀌어 다시 받아야 할 때만 올린다.
 */
export const aiGenerationConsentVersion = "2026-12-07";

export const aiGenerationConsentPolicyType = "ai_generation";

export async function hasAiGenerationConsent(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("user_policy_consents")
    .select("policy_version")
    .eq("user_id", userId)
    .eq("policy_type", aiGenerationConsentPolicyType)
    .eq("policy_version", aiGenerationConsentVersion)
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export async function recordAiGenerationConsent(supabase: SupabaseClient) {
  const { error } = await supabase
    .from("user_policy_consents")
    .upsert(
      { policy_type: aiGenerationConsentPolicyType, policy_version: aiGenerationConsentVersion, source: "account_reconsent" },
      { onConflict: "user_id,policy_type,policy_version", ignoreDuplicates: true },
    );
  if (error) throw error;
}
