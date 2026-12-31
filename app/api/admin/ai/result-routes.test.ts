import { beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "@/lib/theme/engineResult/fixtures/fake-provider-result.json";

const m = vi.hoisted(() => ({
  auth: vi.fn(),
  fetch: vi.fn(),
  headers: vi.fn(),
  from: vi.fn(),
  inserts: vi.fn(),
  filters: vi.fn(),
  job: {} as Record<string, unknown> | null,
  audit: [] as unknown[],
  insertError: null as unknown,
}));
vi.mock("@/lib/supabase/auth", () => ({ getCurrentAdmin: m.auth }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({ from: m.from }) }));
vi.mock("@/lib/theme/server/aiEngineProxy", async (original) => ({
  ...(await original<typeof import("@/lib/theme/server/aiEngineProxy")>()),
  getEngineConfig: () => ({ baseUrl: "https://engine.invalid" }),
  getEngineHeaders: m.headers,
  fetchEngine: m.fetch,
}));
import { GET as manifestGet } from "./jobs/[id]/manifest/route";
import { GET as fileGet } from "./jobs/[id]/files/[...path]/route";

const id = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const owner = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const admin = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const assetPath = (fixture.slots.ios.find((slot) => "assetPath" in slot) as { assetPath: string }).assetPath;

const request = (url = `https://app.invalid/api/admin/ai/jobs/${id}/manifest`) =>
  new Request(url, { headers: { "X-Owner-Ref": "attacker" } });
const manifest = (jobId = id) => manifestGet(request(), { params: Promise.resolve({ id: jobId }) });
const file = (path: string[]) => fileGet(request(), { params: Promise.resolve({ id, path }) });
const engineUrls = () => m.fetch.mock.calls.map((call) => String(call[0]));

beforeEach(() => {
  vi.clearAllMocks();
  m.auth.mockResolvedValue({ configured: true, user: { id: admin }, profile: { role: "admin" } });
  m.job = { user_id: owner, engine_job_id: fixture.jobId, kind: "generate", cleanup_state: null, status: "settled" };
  m.audit = [{ details: { allowedPaths: [assetPath] } }];
  m.insertError = null;
  m.headers.mockImplementation(async (ref: string) => ({ "X-Owner-Ref": ref }));
  m.from.mockImplementation((table: string) => {
    const query = {
      select: () => query,
      eq: (...args: unknown[]) => { m.filters(table, ...args); return query; },
      gte: () => query,
      order: () => query,
      limit: () => Promise.resolve({ data: m.audit, error: null }),
      maybeSingle: () => Promise.resolve({ data: m.job, error: null }),
      insert: (row: unknown) => { m.inserts(table, row); if (!m.insertError) m.audit = [row]; return Promise.resolve({ error: m.insertError }); },
    };
    return query;
  });
  m.fetch.mockImplementation(async (url: string) =>
    url.endsWith("/manifest")
      ? Response.json({
          ...fixture,
          assets: fixture.assets.map((asset) => ({ ...asset, signedUrl: "https://storage.googleapis.com/secret", signedUrlExpiresAt: "2099-01-01T00:00:00Z" })),
        })
      : new Response("png-bytes", { headers: { "content-type": "image/png" } }));
});

describe("authorization", () => {
  it.each([["manifest", () => manifest()], ["file", () => file([assetPath])]])(
    "%s rejects anonymous and ordinary users before any lookup", async (_, call) => {
      m.auth.mockResolvedValue({ configured: true, user: null });
      expect((await call()).status).toBe(401);
      m.auth.mockResolvedValue({ configured: true, user: { id: owner }, profile: null });
      expect((await call()).status).toBe(403);
      expect(m.from).not.toHaveBeenCalled();
      expect(m.fetch).not.toHaveBeenCalled();
    });
});

describe("manifest", () => {
  it("uses the owner from the database, logs the view and strips signed URLs", async () => {
    const response = await manifest();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(m.headers).toHaveBeenCalledWith(owner);
    expect(m.inserts).toHaveBeenCalledWith("ai_admin_audit", { actor_id: admin, operation: "result.viewed", job_id: id, details: { allowedPaths: expect.arrayContaining([assetPath]) } });
    expect(await response.text()).not.toContain("signedUrl");
    expect(engineUrls()).toEqual([`https://engine.invalid/api/engine/jobs/${fixture.jobId}/manifest`]);
    // 이력 저장 같은 부작용이 없다.
    expect(m.from.mock.calls.map((call) => call[0])).toEqual(["generation_jobs", "ai_admin_audit"]);
  });

  it.each([
    ["revision job", { kind: "revision" }],
    ["deleted result", { cleanup_state: "deleted" }],
    ["no engine job", { engine_job_id: null }],
    ["no owner", { user_id: null }],
  ])("refuses a %s without contacting the engine", async (_, change) => {
    m.job = { ...m.job, ...change };
    expect((await manifest()).status).toBe(404);
    expect(m.fetch).not.toHaveBeenCalled();
    expect(m.inserts).not.toHaveBeenCalled();
  });

  it("rejects a non-UUID id and a manifest for another job", async () => {
    expect((await manifest("../x")).status).toBe(400);
    m.job = { ...m.job, engine_job_id: "other-job" };
    expect((await manifest()).status).toBe(502);
    expect(m.inserts).not.toHaveBeenCalled();
  });

  it("returns nothing when the view cannot be logged", async () => {
    m.insertError = { message: "offline" };
    const response = await manifest();
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("assets");
  });
});

describe("files", () => {
  it("proxies a referenced file without caching", async () => {
    const response = await file(assetPath.split("/"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(m.headers).toHaveBeenCalledWith(owner);
    expect(await response.text()).toBe("png-bytes");
    expect(engineUrls()).toEqual([`https://engine.invalid/api/engine/jobs/${fixture.jobId}/assets/${assetPath.split("/").map(encodeURIComponent).join("/")}`]);
  });

  it.each([[[".."]], [["a", "%2e%2e", "b"]], [["a%2Fb"]], [["a\\b"]]])("blocks traversal %j", async (path) => {
    expect((await file(path)).status).toBe(400);
    expect(m.fetch).not.toHaveBeenCalled();
  });

  it("refuses a path the viewed manifest did not list, even if the engine would serve it", async () => {
    await manifest();
    m.fetch.mockClear();
    expect((await file(["private", "other.png"])).status).toBe(403);
    expect(m.fetch).not.toHaveBeenCalled();
    expect((await file(assetPath.split("/"))).status).toBe(200);
  });

  it.each([[{}], [{ details: {} }], [{ details: { allowedPaths: "processed" } }]])("fails closed when the view has no path list %j", async (row) => {
    m.audit = [row];
    expect((await file(assetPath.split("/"))).status).toBe(403);
    expect(m.fetch).not.toHaveBeenCalled();
  });

  it("propagates the engine rejection for a listed file", async () => {
    m.fetch.mockResolvedValue(new Response(null, { status: 404 }));
    expect((await file(assetPath.split("/"))).status).toBe(404);
    expect(engineUrls()).toHaveLength(1);
  });

  it("blocks unfinished jobs before contacting the engine", async () => {
    m.job = { ...m.job, status: "running" };
    expect((await file(assetPath.split("/"))).status).toBe(409);
    expect(m.fetch).not.toHaveBeenCalled();
  });

  it.each(["references/a.png", "Reference/a.png", "input/a.png", "x/inputs/a.png", "uploads/a.png", "refs/a.png", "processed/reference-1.png"])(
    "refuses the user source path %s even when the manifest references it",
    async (path) => {
      m.fetch.mockImplementation(async (url: string) =>
        url.endsWith("/manifest")
          ? Response.json(JSON.parse(JSON.stringify(fixture).replaceAll(JSON.stringify(assetPath), JSON.stringify(path))))
          : new Response("photo", { headers: { "content-type": "image/png" } }));
      // 거부가 경로 때문인지 보려면 manifest에는 실제로 그 경로가 있어야 한다.
      expect((await (await manifest()).text())).toContain(path);
      m.fetch.mockClear();
      expect((await file(path.split("/"))).status).toBe(403);
      expect(m.fetch).not.toHaveBeenCalled();
    });

  it("requires a logged view first", async () => {
    m.audit = [];
    expect((await file(assetPath.split("/"))).status).toBe(403);
    expect(m.fetch).not.toHaveBeenCalled();
    expect(m.filters).toHaveBeenCalledWith("ai_admin_audit", "actor_id", admin);
  });
});
