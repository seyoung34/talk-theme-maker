import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), hasConsent: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: mocks.getUser } }) }));
vi.mock("@/lib/policies/aiConsent", () => ({ hasAiGenerationConsent: mocks.hasConsent }));

import { requireAiConsent } from "@/lib/theme/server/aiConsentGate";

describe("requireAiConsent", () => {
  beforeEach(() => {
    mocks.getUser.mockReset();
    mocks.hasConsent.mockReset();
  });

  it("returns null when the signed-in user has the current consent", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    mocks.hasConsent.mockResolvedValue(true);
    expect(await requireAiConsent("u1")).toBeNull();
  });

  it("returns 403 AI_CONSENT_REQUIRED when consent is missing", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    mocks.hasConsent.mockResolvedValue(false);
    const response = await requireAiConsent("u1");
    expect(response?.status).toBe(403);
    expect(await response?.json()).toMatchObject({ code: "AI_CONSENT_REQUIRED" });
  });

  it("fails closed when the session does not match the owner or lookup throws", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "other" } } });
    expect((await requireAiConsent("u1"))?.status).toBe(403);
    mocks.getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    mocks.hasConsent.mockRejectedValue(new Error("db down"));
    expect((await requireAiConsent("u1"))?.status).toBe(403);
  });
});
