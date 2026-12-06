import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), deleteUser: vi.fn(), maybeSingle: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({
  rpc: mocks.rpc, auth: { admin: { deleteUser: mocks.deleteUser } },
  from: () => {
    const query = { select: () => query, eq: () => query, limit: () => query, maybeSingle: mocks.maybeSingle };
    return query;
  },
}) }));
import { deleteSupabaseAccount } from "./supabaseAccountDeletion";
beforeEach(() => {
  vi.clearAllMocks();
  mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
  mocks.deleteUser.mockResolvedValue({ error: null });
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
