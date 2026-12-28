import { expect, it, vi } from "vitest";
import { aiGenerationConsentVersion as version } from "@/lib/policies/aiConsent";
import { POST } from "./route";

const upsert = vi.hoisted(() => vi.fn().mockResolvedValue({ error: null }));
vi.mock("@/lib/theme/server/aiEngineProxy", () => ({
  requireAiPilotAccess: async () => ({ ok: true, ownerRef: "user" }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "user" } } }) },
    from: () => ({ upsert }),
  }),
}));

function submit(body: unknown) {
  return POST(new Request("https://example.com/api/ai/consent", { method: "POST", body: JSON.stringify(body) }));
}

it.each([{ transfer: true, version }, { transfer: true, rights: true, version }])(
  "records current and legacy requests %j",
  async (body) => {
    expect((await submit(body)).status).toBe(200);
    expect(upsert).toHaveBeenCalledWith(
      { policy_type: "ai_generation", policy_version: version, source: "account_reconsent" },
      expect.anything(),
    );
  },
);

it.each([{ version }, { transfer: false, version }, { transfer: true, version: "old" }])(
  "rejects missing consent or stale version %j",
  async (body) => {
    upsert.mockClear();
    expect((await submit(body)).status).toBe(400);
    expect(upsert).not.toHaveBeenCalled();
  },
);
