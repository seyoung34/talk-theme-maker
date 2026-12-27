import { NextResponse } from "next/server";
import { getSafeReturnTarget } from "@/lib/auth/redirectTarget";
import { claimSignupBonusWithClient, isSignupBonusUnavailableError } from "@/lib/billing/credits";
import { readMinimumAgeConfirmationFromSearchParams, readPolicyConsentFromSearchParams, recordCurrentPolicyConsents, recordMinimumAgeConfirmation } from "@/lib/policies/consent";
import { createClient } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/supabase/config";
import { aiGenerationConsentVersion, recordAiGenerationConsent } from "@/lib/policies/aiConsent";

export async function finishOAuth(params: URLSearchParams) {
  const code = params.get("code");
  const next = getSafeReturnTarget(params.get("next"));
  const providerError = params.get("error") || params.get("error_code");
  const policyConsentSource = readPolicyConsentFromSearchParams(params);
  const minimumAgeConfirmationSource = readMinimumAgeConfirmationFromSearchParams(params);

  if (providerError) {
    return redirectToLogin(next, "인증 링크가 만료됐거나 이미 사용됐습니다. 인증 메일을 다시 요청해 주세요.");
  }

  if (!code) {
    return redirectToLogin(next, "인증 정보를 확인할 수 없습니다. 다시 시도해 주세요.");
  }

  const response = NextResponse.redirect(new URL(next, getSiteUrl()));
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return redirectToLogin(next, "인증 링크가 만료됐거나 이미 사용됐습니다. 인증 메일을 다시 요청해 주세요.");
    if (policyConsentSource) await recordCurrentPolicyConsents(supabase, policyConsentSource);
    else if (minimumAgeConfirmationSource) await recordMinimumAgeConfirmation(supabase, minimumAgeConfirmationSource);
    if (policyConsentSource && params.get("aiConsent") === aiGenerationConsentVersion) await recordAiGenerationConsent(supabase);
    await claimSignupBonusAfterAuth(supabase);
    if (data?.user?.app_metadata?.provider === "kakao") {
      // Either tab can lead to a new account. Estimate first sign-in from the auth timestamps.
      const { created_at, last_sign_in_at } = data.user;
      const signedInAt = last_sign_in_at ? Date.parse(last_sign_in_at) : Date.now();
      const ageAtSignIn = signedInAt - Date.parse(created_at);
      const isNewAccount = ageAtSignIn >= 0 && ageAtSignIn <= 60_000;
      response.cookies.set("tt_kakao_done", isNewAccount ? "signup" : "signin", {
        path: "/", maxAge: 120, sameSite: "lax", secure: response.headers.get("location")?.startsWith("https:"),
      });
    }
  } catch {
    return redirectToLogin(next, "인증을 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }

  return response;
}

async function claimSignupBonusAfterAuth(supabase: Awaited<ReturnType<typeof createClient>>) {
  try {
    await claimSignupBonusWithClient(supabase);
  } catch (error) {
    // 이미 지급된 계정·중지된 캠페인·기존 계정은 인증 자체를 실패시키지 않는다.
    if (isSignupBonusUnavailableError(error)) return;
    // Never log raw RPC messages, details or URLs.
    const code = error && typeof error === "object" && "code" in error ? error.code : null;
    console.error("Signup bonus claim after auth callback failed.", {
      code: typeof code === "string" && /^(?:[A-Z0-9]{5}|PGRST[A-Z0-9]{3})$/.test(code) ? code : "UNKNOWN",
      message: error instanceof Error && error.message === "signup_bonus_claim_failed"
        ? "Missing campaign in signup bonus result"
        : "Signup bonus RPC failed",
    });
  }
}

function redirectToLogin(next: string, message: string) {
  const loginUrl = new URL("/login", getSiteUrl());
  loginUrl.searchParams.set("returnTo", next);
  loginUrl.searchParams.set("authError", message);
  return NextResponse.redirect(loginUrl);
}
