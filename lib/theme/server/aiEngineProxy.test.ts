import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ idToken: vi.fn(), invalidate: vi.fn(), config: vi.fn() }));
vi.mock("@/lib/supabase/auth", () => ({ getCurrentAdmin: vi.fn() }));
vi.mock("@/lib/theme/export/buildJobClient", () => ({
  getImpersonatedIdToken: mocks.idToken,
  invalidateImpersonatedIdToken: mocks.invalidate,
  readGcpOidcConfig: mocks.config,
}));
import { engineFetchError, fetchEngine, getEngineHeaders } from "./aiEngineProxy";

describe("engine OIDC authentication", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("TALKTHEME_ENGINE_URL", "https://engine.example/base");
    vi.stubEnv("ENGINE_API_TOKEN", "api-secret");
    vi.stubEnv("ENGINE_INVOKER_SA_EMAIL", "");
    vi.stubEnv("ENGINE_OIDC_AUDIENCE", "");
    mocks.idToken.mockReset().mockResolvedValue("id-secret");
    mocks.invalidate.mockReset();
    mocks.config.mockReturnValue({ wifAudience: "wif" });
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it("keeps local Bearer compatibility but fails closed in production", async () => {
    expect(await getEngineHeaders("owner")).toEqual({ "X-Owner-Ref": "owner", Authorization: "Bearer api-secret" });
    vi.stubEnv("NODE_ENV", "production");
    const response = await getEngineHeaders("owner").catch(engineFetchError);
    expect(response).toBeInstanceOf(Response);
    expect((response as Response).status).toBe(503);
    expect(await (response as Response).json()).toMatchObject({ code: "ENGINE_AUTH_NOT_CONFIGURED" });
    expect(mocks.idToken).not.toHaveBeenCalled();
  });

  it("uses origin by default and supports a configured audience", async () => {
    vi.stubEnv("ENGINE_INVOKER_SA_EMAIL", "invoker@example.test");
    expect(await getEngineHeaders("owner")).toEqual({ "X-Owner-Ref": "owner", Authorization: "Bearer api-secret", "X-Serverless-Authorization": "Bearer id-secret" });
    expect(mocks.idToken).toHaveBeenLastCalledWith("invoker@example.test", { wifAudience: "wif" }, "https://engine.example");
    vi.stubEnv("ENGINE_OIDC_AUDIENCE", "custom-audience");
    await getEngineHeaders("owner");
    expect(mocks.idToken).toHaveBeenLastCalledWith("invoker@example.test", { wifAudience: "wif" }, "custom-audience");
  });

  it("masks token issuance errors", async () => {
    vi.stubEnv("ENGINE_INVOKER_SA_EMAIL", "invoker@example.test");
    mocks.idToken.mockRejectedValue(new Error("invoker@example.test api-secret id-secret"));
    const response = await getEngineHeaders("owner").catch(engineFetchError) as Response;
    expect(response.status).toBe(502);
    const body = await response.text();
    expect(body).toContain("ENGINE_AUTH_FAILED");
    expect(body).not.toMatch(/invoker|api-secret|id-secret/);
  });

  it.each([401, 403])("invalidates rejected tokens on %s without replaying POST", async (status) => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status }));
    vi.stubGlobal("fetch", fetchMock);
    await fetchEngine("https://engine.example", { method: "POST", headers: { "X-Serverless-Authorization": "Bearer rejected" } });
    expect(mocks.invalidate).toHaveBeenCalledWith("rejected");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
