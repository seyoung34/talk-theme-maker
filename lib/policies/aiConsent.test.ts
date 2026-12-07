import { describe, expect, it, vi } from "vitest";
import { aiGenerationConsentVersion, hasAiGenerationConsent, recordAiGenerationConsent } from "@/lib/policies/aiConsent";
import { currentPolicyVersions } from "@/lib/policies/consent";

describe("aiConsent", () => {
  it("keeps the AI consent version separate from signup policy versions", () => {
    expect(Object.keys(currentPolicyVersions)).toEqual(["terms", "privacy"]);
    expect(aiGenerationConsentVersion).not.toBe("");
  });

  it("records an ai_generation row with an allowed source and ignores duplicates", async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null });
    await recordAiGenerationConsent({ from: () => ({ upsert }) } as never);
    expect(upsert).toHaveBeenCalledWith(
      { policy_type: "ai_generation", policy_version: aiGenerationConsentVersion, source: "account_reconsent" },
      { onConflict: "user_id,policy_type,policy_version", ignoreDuplicates: true },
    );
  });

  it("reports consent only for the current version", async () => {
    const chain = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn() };
    chain.select.mockReturnValue(chain);
    chain.eq.mockReturnValue(chain);
    chain.maybeSingle.mockResolvedValue({ data: { policy_version: aiGenerationConsentVersion }, error: null });
    expect(await hasAiGenerationConsent({ from: () => chain } as never, "u1")).toBe(true);
    expect(chain.eq).toHaveBeenCalledWith("policy_version", aiGenerationConsentVersion);
    chain.maybeSingle.mockResolvedValue({ data: null, error: null });
    expect(await hasAiGenerationConsent({ from: () => chain } as never, "u1")).toBe(false);
  });
});
