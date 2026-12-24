// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { apiFastPath } from "@/lib/cloudflare/apiFastPath";
import { POST } from "@/app/api/mobile/rewards/route";
import { GET } from "@/app/api/mobile/rewards/[id]/route";
import { GET as callback } from "@/app/api/ads/admob/ssv/route";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  admin: vi.fn(),
  verify: vi.fn(),
}));
vi.mock("@/lib/billing/credits", () => ({ getCurrentUserOrNull: mocks.user }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: mocks.admin }));
vi.mock("./admobSsv", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./admobSsv")>()),
  verifyAdmobSsv: mocks.verify,
}));
const request = new Request("https://example.org/?a=b");
const id = crypto.randomUUID();
const params = Promise.resolve({ id });
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it("passes the original Worker query to the verifier before OpenNext rewrites it", async () => {
  const query = "reward_item=a%20b+c&ad_unit=42&ad_unit=42&user_id=a%26b";
  mocks.verify.mockResolvedValueOnce(null);
  const response = await apiFastPath(
    new Request("https://example.org/api/ads/admob/ssv?" + query),
    { ADMOB_SSV_ENABLED: "true", ADMOB_REWARDED_AD_UNIT_ID: "42" },
  );
  expect(response?.status).toBe(400);
  expect(mocks.verify).toHaveBeenCalledWith(query, "42");
});

it("requires both flags before accessing auth or keys", async () => {
  for (const [enabled, unit] of [
    ["", "42"],
    ["true", ""],
  ]) {
    vi.stubEnv("ADMOB_SSV_ENABLED", enabled).stubEnv(
      "ADMOB_REWARDED_AD_UNIT_ID",
      unit,
    );
    for (const response of [
      await POST(),
      await GET(request, { params }),
      await callback(request),
    ]) {
      expect(response.status).toBe(404);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
  }
  expect(mocks.user).not.toHaveBeenCalled();
  expect(mocks.verify).not.toHaveBeenCalled();
});

it("scopes reads to the session owner", async () => {
  vi.stubEnv("ADMOB_SSV_ENABLED", "true").stubEnv(
    "ADMOB_REWARDED_AD_UNIT_ID",
    "42",
  );
  mocks.user.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "owner" });
  expect((await POST()).status).toBe(401);
  const table = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: async () => ({ data: null }),
  };
  mocks.admin.mockReturnValue({ from: () => table });
  expect((await GET(request, { params })).status).toBe(404);
  expect(table.eq.mock.calls).toEqual([
    ["id", id],
    ["user_id", "owner"],
  ]);
});

it("only marks verified attempts and returns retriable DB errors", async () => {
  vi.stubEnv("ADMOB_SSV_ENABLED", "true").stubEnv(
    "ADMOB_REWARDED_AD_UNIT_ID",
    "42",
  );
  const rpc = vi
    .fn()
    .mockResolvedValueOnce({ error: {} })
    .mockResolvedValue({ data: true });
  mocks.admin.mockReturnValue({ rpc });
  mocks.verify
    .mockResolvedValueOnce(null)
    .mockResolvedValue({ attemptId: id, transactionId: "tx" });
  expect((await callback(request)).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
  expect((await callback(request)).status).toBe(500);
  expect((await callback(request)).status).toBe(200);
});
