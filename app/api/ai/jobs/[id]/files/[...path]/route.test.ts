import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findGeneration } from "@/lib/billing/generationCredits";
import { GET } from "./route";

const auth = vi.hoisted(() => ({ getClaims: vi.fn(), getUser: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth, from: auth.from }) }));
vi.mock("@/lib/supabase/config", () => ({ hasSupabaseBrowserConfig: () => true }));
vi.mock("@/lib/billing/generationCredits", () => ({ findGeneration: vi.fn() }));

const get = () => GET(new Request("http://localhost/api/ai/jobs/job/files/a.png"), { params: Promise.resolve({ id: "job", path: ["a.png"] }) });
const upstream = vi.fn();

beforeEach(() => {
  vi.stubEnv("TALKTHEME_ENGINE_URL", "http://engine.test");
  vi.stubEnv("ENGINE_INVOKER_SA_EMAIL", "");
  vi.stubEnv("NEXT_PUBLIC_DEV_ADMIN_PREVIEW", "");
  vi.stubEnv("ADMIN_QA_BYPASS", "");
  auth.getClaims.mockResolvedValue({ data: { claims: { sub: "owner" } }, error: null });
  vi.mocked(findGeneration).mockImplementation(async (userId) => (userId === "owner" ? ({ cleanup_state: null } as never) : null));
  upstream.mockResolvedValue(new Response("png", { headers: { "Content-Type": "image/png" } }));
  vi.stubGlobal("fetch", upstream);
});
afterEach(() => { vi.clearAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("AI job file proxy", () => {
  it("rejects a signed-out request with 401", async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: null });
    const response = await get();
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(findGeneration).not.toHaveBeenCalled();
    expect(upstream).not.toHaveBeenCalled();
  });

  it("returns 404 for another user's job", async () => {
    auth.getClaims.mockResolvedValue({ data: { claims: { sub: "intruder" } }, error: null });
    const response = await get();
    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(findGeneration).toHaveBeenCalledWith("intruder", "job");
    expect(upstream).not.toHaveBeenCalled();
  });

  it("serves the owner's file with a private cache and only local session verification", async () => {
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, max-age=3600");
    expect(response.headers.get("Vary")).toBe("Cookie");
    expect(await response.text()).toBe("png");
    expect(auth.getClaims).toHaveBeenCalledTimes(1);
    expect(auth.getUser).not.toHaveBeenCalled();
    expect(auth.from).not.toHaveBeenCalled();
  });

  it("does not cache upstream errors", async () => {
    upstream.mockResolvedValue(new Response("nope", { status: 500 }));
    const response = await get();
    expect(response.status).toBe(500);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
});
