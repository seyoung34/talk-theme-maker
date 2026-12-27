import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/ai/consent/route";
import { POST } from "@/app/api/auth/signup-consent/route";
import { finishOAuth } from "@/lib/auth/oauthCallback";
import { addPolicyConsentToCallbackUrl } from "@/lib/policies/consent";
import { recordSignupConsentFromClient } from "@/lib/policies/signupConsentClient";
import { requireAiConsent } from "@/lib/theme/server/aiConsentGate";
import { useAiConsent } from "./useAiConsent";

const userId = "11111111-1111-4111-8111-111111111111";
const createClient = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("@/lib/theme/server/aiEngineProxy", () => ({
  requireAiPilotAccess: () => ({ ok: true, ownerRef: userId }),
}));
vi.mock("@/lib/billing/credits", () => ({ claimSignupBonusWithClient: async () => undefined }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each(["email", "kakao_signup", "kakao_login"])("checks first generation after %s", async (flow) => {
  const rows: Record<string, string>[] = [];
  const user = { id: userId, app_metadata: { provider: "kakao" }, created_at: new Date().toISOString() };
  createClient.mockReturnValue({
    auth: {
      getUser: async () => ({ data: { user } }),
      exchangeCodeForSession: async () => ({ data: { user } }),
    },
    from(table: string) {
      expect(table).toBe("user_policy_consents");
      let matches = rows;
      return {
        upsert(input: Record<string, string> | Record<string, string>[]) {
          for (const row of [input].flat()) rows.push({ user_id: userId, ...row });
          return { error: null };
        },
        select() { return this; },
        eq(key: string, value: string) {
          matches = matches.filter(row => row[key] === value);
          return this;
        },
        maybeSingle: () => ({ data: matches[0] ?? null }),
      };
    },
  });
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    if (path === "/api/auth/signup-consent") return POST(new Request("https://example.com" + path, init));
    if (path === "/api/ai/consent") return GET();
    throw new Error(path);
  });

  if (flow === "email") {
    await recordSignupConsentFromClient(userId);
  } else {
    const callback = "https://example.com/auth/callback?code=test&next=/edit";
    const url = flow === "kakao_signup" ? addPolicyConsentToCallbackUrl(callback, flow) : callback;
    const response = await finishOAuth(new URL(url).searchParams);
    expect(response.cookies.get("tt_kakao_done")?.value).toBe("signup");
  }

  const accepted = flow !== "kakao_login";
  expect(rows.some(row => row.policy_type === "ai_generation" && row.policy_version === "2026-12-07")).toBe(accepted);
  expect(await (await GET()).json()).toEqual({ consented: accepted, version: "2026-12-07" });
  expect((await requireAiConsent(userId))?.status ?? null).toBe(accepted ? null : 403);
  const { result } = renderHook(useAiConsent);
  let decision: Promise<boolean>;
  await act(async () => { decision = result.current.ensureConsent(); });
  if (accepted) {
    expect(result.current.consentDialog).toBeNull();
    await expect(decision!).resolves.toBe(true);
  } else {
    expect(result.current.consentDialog).not.toBeNull();
  }
});
