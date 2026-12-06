import { afterEach, beforeEach, expect, it, vi } from "vitest";
const engine = vi.hoisted(() => ({ fetch: vi.fn(), headers: vi.fn(), config: vi.fn() }));
vi.mock("@/lib/theme/server/aiEngineProxy", () => ({
  fetchEngine: engine.fetch, getEngineHeaders: engine.headers, getEngineConfig: engine.config,
}));
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), deleteUser: vi.fn(), maybeSingle: vi.fn(), pending: vi.fn(), statuses: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({
  rpc: mocks.rpc, auth: { admin: { deleteUser: mocks.deleteUser } },
  from: () => {
    const query = { select: () => query, eq: () => query, limit: () => query, maybeSingle: mocks.maybeSingle,
      in: (column: string, statuses: string[]) => {
        mocks.statuses(column, statuses);
        return { limit: () => ({ maybeSingle: mocks.pending }) };
      },
    };
    return query;
  },
}) }));
import { deleteSupabaseAccount } from "./supabaseAccountDeletion";
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("TALKTHEME_ENGINE_URL", "");
  vi.stubEnv("ENGINE_API_TOKEN", "");
  engine.config.mockReturnValue({ baseUrl: null });
  engine.headers.mockResolvedValue({ Authorization: "Bearer test", "X-Serverless-Authorization": "Bearer oidc" });
  mocks.rpc.mockResolvedValue({ error: null });
  mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
  mocks.pending.mockResolvedValue({ data: null, error: null });
  mocks.deleteUser.mockResolvedValue({ error: null });
});
afterEach(() => vi.unstubAllEnvs());
it("allows unconfigured engine only with no generation history", async () => {
  expect(await deleteSupabaseAccount("owner")).toEqual({ status: "deleted" });
  expect(engine.fetch).not.toHaveBeenCalled();
  expect(mocks.deleteUser).toHaveBeenCalledWith("owner");
});
it.each(["reserved", "running", "reconciling"])("blocks DB %s generation before engine deletion", async status => {
  engine.config.mockReturnValue({ baseUrl: "https://engine.invalid" });
  mocks.pending.mockResolvedValue({ data: { id: "job", status }, error: null });
  expect(await deleteSupabaseAccount("owner")).toEqual({ status: "blocked", reason: "pending_generation" });
  expect(mocks.statuses).toHaveBeenCalledWith("status", ["reserved", "running", "reconciling"]);
  expect(engine.fetch).not.toHaveBeenCalled();
  expect(mocks.rpc).not.toHaveBeenCalled();
  expect(mocks.deleteUser).not.toHaveBeenCalled();
});
it("fails closed when DB pending generation lookup fails", async () => {
  mocks.pending.mockResolvedValue({ data: null, error: { message: "unavailable" } });
  expect(await deleteSupabaseAccount("owner")).toMatchObject({ status: "failed", step: "engine_data_deletion" });
  expect(engine.fetch).not.toHaveBeenCalled();
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it.each([200, 204, 202, 400, 401, 403, 404, 409, 500, 503])("handles engine deletion HTTP %i before local deletion", async status => {
  engine.config.mockReturnValue({ baseUrl: "https://engine.invalid" });
  engine.fetch.mockResolvedValue(new Response(status === 204 ? null : "{}", { status }));
  const result = await deleteSupabaseAccount("owner");
  expect(engine.fetch).toHaveBeenCalledWith("https://engine.invalid/api/engine/owners/owner", {
    method: "DELETE", cache: "no-store",
    headers: { Authorization: "Bearer test", "X-Serverless-Authorization": "Bearer oidc" },
  });
  if (status === 200 || status === 204) {
    expect(result).toEqual({ status: "deleted" });
    expect(engine.fetch.mock.invocationCallOrder[0]).toBeLessThan(mocks.rpc.mock.invocationCallOrder[0]);
  } else {
    expect(result).toMatchObject(status === 409 ? { status: "blocked", reason: "pending_generation" } : { status: "failed", step: "engine_data_deletion" });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.deleteUser).not.toHaveBeenCalled();
  }
});
it.each(["fetch", "headers"] as const)("fails closed on %s errors without leaking details", async method => {
  engine.config.mockReturnValue({ baseUrl: "https://engine.invalid" });
  engine[method].mockRejectedValueOnce(new Error("private upstream details"));
  const result = await deleteSupabaseAccount("owner");
  expect(result).toEqual({ status: "failed", step: "engine_data_deletion", cause: { code: "ENGINE_DELETION_FAILED" } });
  expect(mocks.deleteUser).not.toHaveBeenCalled();
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it("blocks unconfigured engine with generation history", async () => {
  mocks.maybeSingle.mockResolvedValueOnce({ data: null, error: null })
    .mockResolvedValueOnce({ data: null, error: null })
    .mockResolvedValueOnce({ data: null, error: null })
    .mockResolvedValueOnce({ data: null, error: null })
    .mockResolvedValueOnce({ data: { id: "job" }, error: null });
  expect(await deleteSupabaseAccount("owner")).toMatchObject({ status: "failed", step: "engine_data_deletion" });
  expect(mocks.deleteUser).not.toHaveBeenCalled();
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it("blocks partial engine configuration", async () => {
  vi.stubEnv("ENGINE_API_TOKEN", "configured");
  expect(await deleteSupabaseAccount("owner")).toMatchObject({ status: "failed", step: "engine_data_deletion" });
  expect(mocks.deleteUser).not.toHaveBeenCalled();
});
it("blocks history lookup errors", async () => {
  mocks.maybeSingle.mockResolvedValueOnce({ data: null, error: null })
    .mockResolvedValueOnce({ data: null, error: null })
    .mockResolvedValueOnce({ data: null, error: null })
    .mockResolvedValueOnce({ data: null, error: null })
    .mockResolvedValueOnce({ data: null, error: { message: "lookup failed" } });
  expect(await deleteSupabaseAccount("owner")).toMatchObject({ status: "failed", step: "engine_data_deletion" });
  expect(mocks.deleteUser).not.toHaveBeenCalled();
});
it("preserves Auth when the atomic RPC finds pending generation", async () => {
  mocks.rpc.mockResolvedValue({ error: { message: "pending_generation" } });
  expect(await deleteSupabaseAccount("owner")).toEqual({ status: "blocked", reason: "pending_generation" });
  expect(mocks.deleteUser).not.toHaveBeenCalled();
});
it("deletes Auth only after preparation succeeds", async () => {
  mocks.rpc.mockResolvedValue({ error: null });
  expect(await deleteSupabaseAccount("owner")).toEqual({ status: "deleted" });
  expect(mocks.rpc.mock.calls.map(call => call[0])).toEqual(["prepare_account_deletion", "complete_account_deletion"]);
  expect(mocks.deleteUser).toHaveBeenCalledWith("owner");
});
