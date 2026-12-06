import { beforeEach, expect, it, vi } from "vitest";
const deletion = vi.hoisted(() => vi.fn());
vi.mock("@/lib/account/supabaseAccountDeletion", () => ({ deleteSupabaseAccount: deletion }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "owner" } }, error: null }) } }),
}));
import { DELETE } from "./route";
beforeEach(() => vi.clearAllMocks());
it.each([
  [{ status: "blocked", reason: "pending_generation" }, 409, "진행 중인 AI 생성"],
  [{ status: "failed", step: "engine_data_deletion", cause: { code: "ENGINE_DELETION_FAILED" } }, 503, "잠시 후 다시 시도"],
] as const)("maps engine deletion outcomes to retry guidance", async (result, status, message) => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    deletion.mockResolvedValue(result);
    const response = await DELETE(new Request("http://localhost/api/account", {
      method: "DELETE", body: JSON.stringify({ confirmation: "탈퇴" }),
    }));
    expect(response.status).toBe(status);
    expect((await response.json()).error).toContain(message);
    if (status === 503) expect(log).toHaveBeenCalledWith("Failed account deletion step: engine_data_deletion", { code: "ENGINE_DELETION_FAILED" });
  } finally { log.mockRestore(); }
});
