import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/notices/adminApi", () => ({ denyNonAdmin: vi.fn() }));
vi.mock("@/lib/supabase/auth", () => ({ getCurrentAdmin: vi.fn().mockResolvedValue({ user: { id: "actor" } }) }));
const db = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => db }));
const engine = vi.hoisted(() => ({ fetchEngine: vi.fn(), getEngineConfig: vi.fn(), getEngineHeaders: vi.fn() }));
vi.mock("@/lib/theme/server/aiEngineProxy", async original => ({ ...await original<object>(), ...engine }));
import { denyNonAdmin } from "@/lib/notices/adminApi";
import { GET as getStyle } from "@/app/api/admin/ai-styles/[id]/route";
import { POST as saveVersion } from "@/app/api/admin/ai-styles/[id]/versions/route";
import { POST as preview } from "@/app/api/admin/ai-styles/preview/route";

const secret = "FAKE HIDDEN WORDING";
const definition = { planDirection: secret, ownWords: ["가짜"] };
const context = (id = "fake-style") => ({ params: Promise.resolve({ id }) });
const post = (body: unknown) => new Request("http://localhost", { method: "POST", body: JSON.stringify(body) });
/** A chainable query that resolves to `result`, awaited directly or through maybeSingle. */
function query(result: unknown) {
  const chain: Record<string, unknown> = { then: (done: (value: unknown) => unknown) => Promise.resolve(result).then(done), maybeSingle: async () => result };
  for (const name of ["select", "eq", "lt", "order", "limit"]) chain[name] = vi.fn(() => chain);
  chain.insert = vi.fn(async () => result);
  return chain;
}
beforeEach(() => {
  vi.clearAllMocks(); db.from.mockReset(); engine.fetchEngine.mockReset();
  vi.mocked(denyNonAdmin).mockResolvedValue(null);
  engine.getEngineConfig.mockReturnValue({ baseUrl: "http://engine.invalid" });
  engine.getEngineHeaders.mockResolvedValue({ "X-Owner-Ref": "actor" });
});

it("refuses an oversized body before parsing, database or engine", async () => {
  const body = JSON.stringify({ baseVersion: 0, definition: { ...definition, planDirection: "a".repeat(262144) } });
  for (const reply of [await saveVersion(new Request("http://localhost", { method: "POST", body }), context()), await preview(new Request("http://localhost", { method: "POST", body }))]) expect(reply.status).toBe(413);
  expect(db.from).not.toHaveBeenCalled();
  expect(engine.fetchEngine).not.toHaveBeenCalled();
});

it.each([401, 403])("answers %i to everyone but admins, before any database or engine access", async status => {
  vi.mocked(denyNonAdmin).mockImplementation(async () => Response.json({ error: "denied" }, { status }) as never);
  const replies = [await getStyle(new Request("http://localhost"), context()), await saveVersion(post({}), context()), await preview(post({}))];
  for (const reply of replies) { expect(reply.status).toBe(status); expect(reply.headers.get("Cache-Control")).toBe("private, no-store"); }
  expect(db.from).not.toHaveBeenCalled();
  expect(engine.fetchEngine).not.toHaveBeenCalled();
});

describe("versions", () => {
  it("lists the history with the published version, uncached", async () => {
    db.from.mockImplementation(table => query(table === "ai_style_versions" ? { data: [{ version: 2, definition, note: "둘째", created_at: "t2" }, { version: 1, definition, note: "", created_at: "t1" }], error: null } : { data: { style_version: 1 }, error: null }));
    const reply = await getStyle(new Request("http://localhost"), context());
    expect(reply.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await reply.json()).toEqual({ id: "fake-style", publishedVersion: 1, versions: [{ version: 2, definition, note: "둘째", createdAt: "t2" }, { version: 1, definition, note: "", createdAt: "t1" }] });
    expect((await getStyle(new Request("http://localhost"), context("../bad"))).status).toBe(400);
  });
  it("reads the whole history even when the API caps each answer", async () => {
    const all = Array.from({ length: 1205 }, (_, i) => ({ version: 1205 - i, definition, note: "", created_at: "t" }));
    db.from.mockImplementation(table => {
      if (table !== "ai_style_versions") return query({ data: null, error: null });
      let before = Infinity;
      const chain: Record<string, unknown> = { then: (done: (value: unknown) => unknown) => Promise.resolve({ data: all.filter(row => row.version < before).slice(0, 400), error: null }).then(done) };
      for (const name of ["select", "eq", "order", "limit"]) chain[name] = () => chain;
      chain.lt = (_column: string, value: number) => { before = value; return chain; };
      return chain;
    });
    const { versions } = await (await getStyle(new Request("http://localhost"), context())).json();
    expect(versions.map((row: { version: number }) => row.version)).toEqual(all.map(row => row.version));
  });
  it("saves the next version with the actor and never touches the card", async () => {
    const insert = query({ data: null, error: null });
    db.from.mockReturnValueOnce(query({ data: { version: 2 }, error: null })).mockReturnValueOnce(insert);
    const reply = await saveVersion(post({ baseVersion: 2, definition: { ...definition, planDirection: `  ${secret} ` }, note: " 메모 " }), context());
    expect(reply.status).toBe(201);
    expect(await reply.json()).toEqual({ id: "fake-style", version: 3 });
    expect(insert.insert).toHaveBeenCalledWith({ style_id: "fake-style", version: 3, definition, note: "메모", created_by: "actor" });
    expect(db.from.mock.calls.flat()).toEqual(["ai_style_versions", "ai_style_versions"]);
  });
  it("starts a new style at version 1 and answers 409 to a stale or racing save", async () => {
    db.from.mockReturnValueOnce(query({ data: null, error: null })).mockReturnValueOnce(query({ error: null }));
    expect(await (await saveVersion(post({ baseVersion: 0, definition }), context())).json()).toMatchObject({ version: 1 });
    db.from.mockReturnValueOnce(query({ data: { version: 5 }, error: null }));
    expect((await saveVersion(post({ baseVersion: 4, definition }), context())).status).toBe(409);
    db.from.mockReturnValueOnce(query({ data: { version: 5 }, error: null })).mockReturnValueOnce(query({ error: { code: "23505", details: secret } }));
    const racing = await saveVersion(post({ baseVersion: 5, definition }), context());
    expect(racing.status).toBe(409);
    expect(await racing.text()).not.toContain(secret);
  });
  it.each([{ baseVersion: -1, definition }, { baseVersion: "1", definition }, { baseVersion: 0, definition: {} }, { baseVersion: 0, definition, note: "가".repeat(201) }, { baseVersion: 0, definition, extra: 1 }])("rejects bad input %j before the database", async body => {
    expect((await saveVersion(post(body), context())).status).toBe(400);
    expect(db.from).not.toHaveBeenCalled();
  });
  it("hides database errors, which can quote the row", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    db.from.mockReturnValue(query({ data: null, error: { code: "XX000", details: secret } }));
    const reply = await saveVersion(post({ baseVersion: 0, definition }), context());
    expect(reply.status).toBe(500);
    expect(await reply.text()).not.toContain(secret);
    expect(log).not.toHaveBeenCalled(); log.mockRestore();
  });
});

describe("final prompt preview", () => {
  const body = { id: "fake-style", definition, concept: "고양이" };
  const result = { planner: { instructions: "I", input: "P" }, images: { commonStyleLine: "C", tabIcons: "T" } };
  it("sends the unsaved draft and returns only the known fields", async () => {
    engine.fetchEngine.mockResolvedValue(Response.json({ schema: 1, ...result, internal: "x" }));
    const reply = await preview(post(body));
    expect(await reply.json()).toEqual(result);
    expect(reply.headers.get("Cache-Control")).toBe("private, no-store");
    const [url, init] = engine.fetchEngine.mock.calls[0];
    expect(url).toBe("http://engine.invalid/api/engine/style-preview");
    expect(JSON.parse(init.body)).toEqual({ style: { ...definition, schema: 1, id: "fake-style", version: 1 }, concept: "고양이" });
    expect(db.from).not.toHaveBeenCalled();
  });
  it("passes engine issues on and explains engines without the route", async () => {
    engine.fetchEngine.mockResolvedValueOnce(Response.json({ issues: [{ path: "fixedSentence", message: "too long", value: secret }, null] }, { status: 400 }));
    const rejected = await preview(post(body));
    expect(rejected.status).toBe(400);
    expect((await rejected.json()).issues).toEqual([{ path: "fixedSentence", message: "too long" }]);
    engine.fetchEngine.mockResolvedValueOnce(new Response("not found", { status: 404 }));
    expect((await (await preview(post(body))).json()).error).toContain("지원하지 않습니다");
    engine.fetchEngine.mockRejectedValueOnce(new Error(secret));
    const down = await preview(post(body));
    expect(down.status).toBe(502);
    expect(await down.text()).not.toContain(secret);
    engine.fetchEngine.mockResolvedValueOnce(Response.json({ planner: {} }));
    expect((await preview(post(body))).status).toBe(502);
  });
  it.each([{ ...body, concept: " " }, { ...body, concept: "a".repeat(501) }, { ...body, id: "../bad" }, { ...body, definition: {} }])("rejects bad input before the engine", async input => {
    expect((await preview(post(input))).status).toBe(400);
    expect(engine.fetchEngine).not.toHaveBeenCalled();
  });
});
