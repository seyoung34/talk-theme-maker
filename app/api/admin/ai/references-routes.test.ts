import { beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  auth: vi.fn(),
  fetch: vi.fn(),
  inserts: vi.fn(),
  job: {} as Record<string, unknown> | null,
  audit: [] as Array<{ actor_id: string; job_id: string; operation: string; details: Record<string, unknown> }>,
  insertError: null as unknown,
}));
vi.mock("@/lib/supabase/auth", () => ({ getCurrentAdmin: m.auth }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({ from: (table: string) => {
  const filters: Record<string, unknown> = {};
  const query = {
    select: () => query,
    eq: (column: string, value: unknown) => { filters[column] = value; return query; },
    gte: () => query,
    order: () => query,
    limit: () => Promise.resolve({ data: m.audit.filter((row) => Object.entries(filters).every(([key, value]) => row[key as "operation"] === value)), error: null }),
    maybeSingle: () => Promise.resolve({ data: m.job, error: null }),
    insert: (row: (typeof m.audit)[number]) => { m.inserts(table, row); if (!m.insertError) m.audit.push(row); return Promise.resolve({ error: m.insertError }); },
  };
  return query;
} }) }));
vi.mock("@/lib/theme/server/aiEngineProxy", async (original) => ({
  ...(await original<typeof import("@/lib/theme/server/aiEngineProxy")>()),
  getEngineConfig: () => ({ baseUrl: "https://engine.invalid" }),
  getEngineHeaders: async (ref: string) => ({ "X-Owner-Ref": ref }),
  fetchEngine: m.fetch,
}));
import { GET as listGet } from "./jobs/[id]/references/route";
import { GET as photoGet } from "./jobs/[id]/references/[index]/route";

const id = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const owner = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const admin = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const request = () => new Request("https://app.invalid/", { headers: { "X-Owner-Ref": "attacker" } });
const list = () => listGet(request(), { params: Promise.resolve({ id }) });
const photo = (index: string) => photoGet(request(), { params: Promise.resolve({ id, index }) });
const listBody = {
  jobId: "engine-1",
  brief: { styleTemplateId: "crayon", quality: 2, bubbleStructure: null, prompt: "secret" },
  references: [{ index: 0, use: "character", mediaType: "image/png", bytes: 3, path: "input/ref-0.png" }],
};

beforeEach(() => {
  vi.clearAllMocks();
  m.auth.mockResolvedValue({ configured: true, user: { id: admin }, profile: { role: "admin" } });
  m.job = { user_id: owner, engine_job_id: "engine-1", kind: "generate", cleanup_state: null, status: "settled" };
  m.audit = [];
  m.insertError = null;
  m.fetch.mockImplementation(async (url: string) =>
    url.endsWith("/references")
      ? Response.json(listBody)
      : new Response("png", { headers: { "content-type": "image/png", "cache-control": "public, immutable" } }));
});

it.each([["list", list], ["photo", () => photo("0")]])("%s rejects anonymous and ordinary users before any lookup", async (_, call) => {
  m.auth.mockResolvedValue({ configured: true, user: null });
  expect((await call()).status).toBe(401);
  m.auth.mockResolvedValue({ configured: true, user: { id: owner }, profile: null });
  expect((await call()).status).toBe(403);
  expect(m.fetch).not.toHaveBeenCalled();
  expect(m.inserts).not.toHaveBeenCalled();
});

it("lists with the database owner, records the view and drops unknown fields", async () => {
  const response = await list();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual({
    jobId: "engine-1",
    brief: { styleTemplateId: "crayon", quality: 2, bubbleStructure: null },
    references: [{ index: 0, use: "character", mediaType: "image/png", bytes: 3 }],
  });
  expect(m.fetch.mock.calls[0][1].headers).toEqual({ "X-Owner-Ref": owner });
  expect(m.inserts).toHaveBeenCalledWith("ai_admin_audit", { actor_id: admin, operation: "reference.viewed", job_id: id, details: { ownerRef: owner, allowedIndices: [0] } });
});

it("returns nothing when the view cannot be logged", async () => {
  m.insertError = { message: "offline" };
  const response = await list();
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain("references");
});

it.each([
  ["revision job", { kind: "revision" }],
  ["deleted result", { cleanup_state: "deleted" }],
  ["no owner", { user_id: null }],
])("refuses a %s without contacting the engine", async (_, change) => {
  m.job = { ...m.job, ...change };
  expect((await list()).status).toBe(404);
  expect((await photo("0")).status).toBe(404);
  expect(m.fetch).not.toHaveBeenCalled();
});

it.each([404, 501])("reports an engine without the references API (%i)", async (status) => {
  m.fetch.mockResolvedValue(new Response("nope", { status }));
  const response = await list();
  expect(response.status).toBe(status);
  expect(await response.json()).toMatchObject({ code: "REFERENCES_UNAVAILABLE" });
  expect(m.inserts).not.toHaveBeenCalled();
});

it("rejects a list for another job or with a bad index", async () => {
  for (const body of [{ ...listBody, jobId: "other" }, { ...listBody, references: [{ ...listBody.references[0], index: -1 }] }]) {
    m.fetch.mockResolvedValue(Response.json(body));
    expect((await list()).status).toBe(502);
  }
  expect(m.inserts).not.toHaveBeenCalled();
});

it("proxies an allowed photo with no-store and nosniff", async () => {
  await list();
  const response = await photo("0");
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect(await response.text()).toBe("png");
  expect(m.fetch.mock.calls.at(-1)![0]).toBe("https://engine.invalid/api/engine/jobs/engine-1/references/0");
});

it.each(["result.viewed", "inputs.viewed"])("does not open photos from a %s record", async (operation) => {
  m.audit = [{ actor_id: admin, job_id: id, operation, details: { allowedIndices: [0] } }];
  expect((await photo("0")).status).toBe(403);
  expect(m.fetch).not.toHaveBeenCalled();
});

it("refuses another admin's record and indices outside the list", async () => {
  m.audit = [{ actor_id: owner, job_id: id, operation: "reference.viewed", details: { allowedIndices: [0] } }];
  expect((await photo("0")).status).toBe(403);
  await list();
  m.fetch.mockClear();
  expect((await photo("1")).status).toBe(403);
  expect(m.fetch).not.toHaveBeenCalled();
});

it.each(["-1", "1.5", "01", "a", "..", "1e1"])("rejects the index %s", async (index) => {
  expect((await photo(index)).status).toBe(400);
  expect(m.fetch).not.toHaveBeenCalled();
});

it("does not pass through a non-image response", async () => {
  await list();
  m.fetch.mockResolvedValue(Response.json({ secret: true }));
  expect((await photo("0")).status).toBe(502);
});

it("accepts index 9999 in both routes and rejects 10000 in both", async () => {
  const withIndex = (index: number) => Response.json({ ...listBody, references: [{ ...listBody.references[0], index }] });
  m.fetch.mockResolvedValueOnce(withIndex(9999));
  expect((await list()).status).toBe(200);
  expect((await photo("9999")).status).toBe(200);
  m.fetch.mockResolvedValueOnce(withIndex(10000));
  expect((await list()).status).toBe(502);
  m.fetch.mockClear();
  expect((await photo("10000")).status).toBe(400);
  expect(m.fetch).not.toHaveBeenCalled();
});
