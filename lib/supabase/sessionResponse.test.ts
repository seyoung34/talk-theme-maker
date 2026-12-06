import { afterEach, describe, expect, it, vi } from "vitest";

describe("session response without configuration", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

  it("returns signed out in development even with an auth cookie", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    const { sessionResponse } = await import("./sessionResponse");
    const createClient = vi.fn(() => { throw new Error("missing config"); });
    const response = await sessionResponse([{ name: "sb-test" }], createClient, false);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ user: null, isAdmin: false });
    expect(createClient).not.toHaveBeenCalled();
  });

  it.each([
    ["production", "", ""],
    ["development", "https://example.test", "key"],
  ])("preserves the configured or production path (%s)", async (environment, url, key) => {
    vi.stubEnv("NODE_ENV", environment);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", key);
    const { sessionResponse } = await import("./sessionResponse");
    const createClient = vi.fn(() => { throw new Error("client called"); });
    await expect(sessionResponse([{ name: "sb-test" }], createClient, Boolean(url && key))).rejects.toThrow("client called");
  });
});
