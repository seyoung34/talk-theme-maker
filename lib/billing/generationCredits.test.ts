import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => mocks }));
import { generationError, generationRequestId, reserveGeneration, settleGenerationStatus } from "./generationCredits";

describe("generation credits", () => {
  beforeEach(() => vi.clearAllMocks());
  it("scopes a stable request UUID to owner, operation and parent", async () => {
    const id = await generationRequestId("a", "request-key", "generate");
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await generationRequestId("a", "request-key", "generate")).toBe(id);
    expect(await generationRequestId("b", "request-key", "generate")).not.toBe(id);
    expect(await generationRequestId("a", "request-key", "revision", "p")).not.toBe(id);
  });
  it("reserves through the service RPC and preserves nullable consent", async () => {
    mocks.rpc.mockResolvedValue({ data: { id: "job" }, error: null });
    await reserveGeneration("user", "request-key", "generate");
    expect(mocks.rpc).toHaveBeenCalledWith("reserve_generation_credit", expect.objectContaining({ p_user_id: "user", p_kind: "generate", p_consent_version: null }));
  });
  it("never settles failed done payloads and refunds instead", async () => {
    mocks.rpc.mockResolvedValue({ data: { id: "job" }, error: null });
    await settleGenerationStatus({ id: "job", user_id: "user", kind: "generate", parent_job_id: null, engine_job_id: "engine", status: "running", credit_cost: 2 }, { status: "moderation_blocked", done: true });
    expect(mocks.rpc).toHaveBeenCalledWith("refund_generation_job", expect.objectContaining({ p_error_code: "moderation_blocked" }));
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
  it.each([["insufficient_credits", 402], ["generation_disabled", 503], ["generation_limit_user_active", 409], ["generation_limit_global_daily", 429]])("maps %s", (message, status) => {
    expect(generationError({ message })?.status).toBe(status);
  });
});
