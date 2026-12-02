import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("unconfigured recommended assets", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); vi.doUnmock("@/lib/supabase/config"); vi.doUnmock("@/lib/supabase/server"); });

  it.each([["development", false, 200], ["production", false, 500], ["development", true, 500]] as const)("handles %s, configured=%s", async (env, configured, status) => {
    vi.stubEnv("NODE_ENV", env);
    const createAdminClient = vi.fn(() => { throw new Error("client called"); });
    vi.doMock("@/lib/supabase/config", () => ({ hasSupabaseBrowserConfig: () => configured }));
    vi.doMock("@/lib/supabase/server", () => ({ createAdminClient }));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { GET } = await import("./route");
    const response = await GET(new NextRequest("http://localhost/api/theme-assets/recommended?platform=android&assetKind=background"));
    expect(response.status).toBe(status);
    if (status === 200) expect(await response.json()).toEqual({ items: [] });
    expect(createAdminClient).toHaveBeenCalledTimes(status === 200 ? 0 : 1);
    log.mockRestore();
  });
});
