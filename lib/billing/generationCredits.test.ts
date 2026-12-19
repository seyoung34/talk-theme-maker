import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), notify: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => mocks }));
vi.mock("@/lib/ops/dispatcher", () => ({ scheduleOpsEvent: mocks.notify }));
import { refundGeneration, generationError, generationRequestId, reserveGeneration, settleGenerationStatus } from "./generationCredits";

describe("generation credits", () => {
  it("maps SQL allowlist rejection to HTTP 403", () => {
    expect(generationError({ message: "generation_not_allowlisted" })?.status).toBe(403);
  });
  it("bounds user/global limit alerts across fresh request keys", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "generation_limit_user_daily" } });
    await expect(reserveGeneration("user-a", "key-one", "generate")).rejects.toBeTruthy();
    await expect(reserveGeneration("user-a", "key-two", "generate")).rejects.toBeTruthy();
    expect(mocks.notify.mock.calls[0][0].eventId).toBe(mocks.notify.mock.calls[1][0].eventId);
    mocks.notify.mockClear();
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "generation_limit_global_daily" } });
    await expect(reserveGeneration("user-a", "key-three", "generate")).rejects.toBeTruthy();
    await expect(reserveGeneration("user-b", "key-four", "generate")).rejects.toBeTruthy();
    const limitAlerts = mocks.notify.mock.calls.filter(([event]) => event.type === "generation.limit_reached");
    expect(limitAlerts[0][0].eventId).toBe(limitAlerts[1][0].eventId);
    const engineAlerts = mocks.notify.mock.calls.filter(([event]) => event.type === "engine.cost_limit");
    expect(engineAlerts).toHaveLength(2);
    expect(engineAlerts[0][0].eventId).toBe(engineAlerts[1][0].eventId);
  });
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
    await settleGenerationStatus({ id: "job", user_id: "user", kind: "generate", parent_job_id: null, engine_job_id: "engine", status: "running", credit_cost: 2 }, { status: "failed", errorCode: "moderation_blocked", done: true });
    expect(mocks.rpc).toHaveBeenCalledWith("refund_generation_job", expect.objectContaining({ p_error_code: "moderation_blocked" }));
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
  it.each([["insufficient_credits", 402], ["generation_disabled", 503], ["generation_limit_user_active", 409], ["generation_limit_global_daily", 429]])("maps %s", (message, status) => {
    expect(generationError({ message })?.status).toBe(status);
  });
});

it("uses issues kind as fallback and never refunds a successful partial result", async () => {
  mocks.rpc.mockResolvedValue({ data: { id: "job" }, error: null });
  const job = { id: "job", user_id: "user", kind: "generate" as const, parent_job_id: null, engine_job_id: "engine", status: "running", credit_cost: 2 };
  await settleGenerationStatus(job, { status: "failed", done: true, issues: [{ kind: "safety" }] });
  expect(mocks.rpc).toHaveBeenLastCalledWith("refund_generation_job", expect.objectContaining({ p_error_code: "safety" }));
  await settleGenerationStatus(job, { status: "awaiting-approval", done: true, issues: [{ kind: "safety" }] });
  expect(mocks.rpc).toHaveBeenLastCalledWith("settle_generation_job", expect.anything());
});

it.each(["revision_target_refund", "base_revision_not_found", "revision_not_queued", "revision_not_queued:confirm", "revision_not_queued:unsupported", "revision_not_queued:ready", "revision_not_queued:nothing", "revision_not_queued:busy"])("does not alert for expected refund %s", async code => {
  mocks.notify.mockClear();
  mocks.rpc.mockResolvedValue({ data: { id: "job", status: "refunded" }, error: null });
  await refundGeneration({ id: "job", user_id: "user", kind: "revision", parent_job_id: "parent", engine_job_id: null, status: "reserved", credit_cost: 2 }, code);
  expect(mocks.notify).not.toHaveBeenCalled();
});
