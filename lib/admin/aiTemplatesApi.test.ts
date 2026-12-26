import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/notices/adminApi", () => ({ denyNonAdmin: vi.fn() }));
vi.mock("@/lib/supabase/auth", () => ({ getCurrentAdmin: vi.fn().mockResolvedValue({ user: { id: "actor" } }) }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: vi.fn() }));
import { denyNonAdmin } from "@/lib/notices/adminApi";
import { createAdminClient } from "@/lib/supabase/server";
import { adminTemplateOrder, adminTemplates, listTemplates } from "./aiTemplatesApi";
/** One stored card. An update changes it only when every filter still matches, as PostgreSQL would. */
function cardStore() {
  const store = {
    row: { id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", slug: "sample", title: "제목", prompt_ko: "고양이", subject_highlight: "", style_template_id: "fake-style", style_version: 1, thumbnail_path: "/images/ai-templates/paper.webp", is_public: true, sort_order: 0, updated_at: "t1" } as Record<string, unknown>,
    error: null as object | null, updates: [] as Record<string, unknown>[], beforeUpdate: () => {},
  };
  const from = () => {
    let changes: Record<string, unknown> | null = null;
    const filters: [string, unknown][] = [];
    const chain = {
      select: () => chain, update: (value: Record<string, unknown>) => { changes = value; return chain; },
      eq: (column: string, value: unknown) => { filters.push([column, value]); return chain; }, is: (column: string, value: unknown) => { filters.push([column, value]); return chain; },
      maybeSingle: async () => {
        if (!changes) return { data: { ...store.row }, error: null };
        store.beforeUpdate(); store.updates.push(changes);
        if (store.error) return { data: null, error: store.error };
        if (filters.some(([column, value]) => store.row[column] !== value)) return { data: null, error: null };
        store.row = { ...store.row, ...changes, updated_at: "t9" };
        return { data: store.row, error: null };
      },
    };
    return chain;
  };
  vi.mocked(denyNonAdmin).mockResolvedValue(null);
  vi.mocked(createAdminClient).mockReturnValue({ from } as never);
  const patch = (body: unknown) => adminTemplates(new Request("http://localhost", { method: "PATCH", body: JSON.stringify(body) }), String(store.row.id));
  return { store, patch };
}
describe("admin AI template API", () => {
  beforeEach(() => vi.clearAllMocks());
  it("denies unauthenticated writes before database access", async () => {
    vi.mocked(denyNonAdmin).mockResolvedValue(new Response(null, { status: 401 }) as never);
    expect((await adminTemplates(new Request("http://localhost", { method: "POST" }))).status).toBe(401);
    expect(createAdminClient).not.toHaveBeenCalled();
  });
  it("returns Korean validation failures", async () => {
    vi.mocked(denyNonAdmin).mockResolvedValue(null);
    vi.mocked(createAdminClient).mockReturnValue({} as never);
    const response = await adminTemplates(new Request("http://localhost", { method: "POST", body: "{}" }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("슬러그");
  });
  it("filters and orders public results, dropping a malformed style only", async () => {
    const query = { select: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), eq: vi.fn().mockResolvedValue({ data: [{ slug: "sample", title: "title", prompt_ko: "prompt", subject_highlight: "", style_template_id: "../bad", style_version: 7, thumbnail_path: "/images/ai-templates/paper.webp", sort_order: 1, created_by: "secret" }], error: null }) };
    const from = vi.fn().mockReturnValue(query);
    vi.mocked(createAdminClient).mockReturnValue({ from } as never);
    const rows = await listTemplates(true);
    expect(from.mock.calls).toEqual([["ai_prompt_templates"]]);
    expect(query.select.mock.calls[0][0]).not.toMatch(/style_version|\*/);
    expect(JSON.stringify(rows)).not.toMatch(/style_?version/i);
    expect(query.eq).toHaveBeenCalledWith("is_public", true);
    expect(query.order.mock.calls).toEqual([["sort_order"], ["created_at"], ["id"]]);
    expect(rows[0]).toMatchObject({ slug: "sample", styleTemplateId: undefined });
    expect(rows[0]).not.toHaveProperty("created_by");
  });
  it("adds the published and latest version numbers for admins, without wording", async () => {
    const cards = { select: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), then: (done: (value: unknown) => unknown) => Promise.resolve({ data: [{ slug: "a", style_template_id: "fake-style", style_version: 1, thumbnail_path: null }, { slug: "b", style_template_id: null, style_version: null, thumbnail_path: null }], error: null }).then(done) };
    const versions: Record<string, unknown> = { maybeSingle: async () => ({ data: { version: 3 }, error: null }) };
    for (const name of ["select", "eq", "order", "limit"]) versions[name] = vi.fn(() => versions);
    vi.mocked(createAdminClient).mockReturnValue({ from: (table: string) => table === "ai_style_versions" ? versions : cards } as never);
    expect(await listTemplates()).toMatchObject([{ style_version: 1, latestStyleVersion: 3 }, { style_version: null, latestStyleVersion: null }]);
    // One newest row per style: a row cap can never hide a style behind another one's long history.
    expect(versions.select).toHaveBeenCalledExactlyOnceWith("version");
    expect(versions.eq).toHaveBeenCalledWith("style_id", "fake-style");
    expect(versions.limit).toHaveBeenCalledWith(1);
  });
  it.each([
    [{ code: "23505", message: 'duplicate key value violates unique constraint "ai_prompt_templates_public_style_idx"' }, 400, "이 그림체를 쓰는 공개 카드가 이미 있습니다."],
    [{ code: "23505", message: 'duplicate key value violates unique constraint "ai_prompt_templates_slug_key"' }, 400, "이미 사용 중인 슬러그입니다."],
    [{ code: "23503", message: "foreign key" }, 400, "저장되지 않은 그림체 버전입니다."],
    [{ code: "XX000", message: "secret" }, 500, "저장하지 못했습니다."],
  ])("publishes a version through PATCH and explains database rejection %j", async (error, status, message) => {
    vi.mocked(denyNonAdmin).mockResolvedValue(null);
    const { store, patch } = cardStore();
    store.error = error;
    const response = await patch({ styleVersion: 2, expected: { styleTemplateId: "fake-style", styleVersion: 1, isPublic: true } });
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: message });
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });
  const expected = { styleTemplateId: "fake-style", styleVersion: 1, isPublic: true };
  it("writes only the changed columns", async () => {
    const { store, patch } = cardStore();
    expect((await patch({ styleVersion: 2, expected })).status).toBe(200);
    expect(store.updates).toEqual([{ style_version: 2, updated_by: "actor" }]);
    expect((await patch({ title: "제목" })).status).toBe(200);
    expect(store.updates).toHaveLength(1);
  });
  it.each([
    ["unpublished", { is_public: false }], ["moved to another style", { style_template_id: "other-style" }],
    ["rolled to another version", { style_version: 3 }], ["edited", { prompt_ko: "강아지" }],
  ])("answers 409 and changes nothing when the card was %s before or during the update", async (_name, change) => {
    for (const during of [false, true]) {
      const { store, patch } = cardStore();
      const other = () => { store.row = { ...store.row, ...change, updated_at: "t2" }; };
      if (during) store.beforeUpdate = other; else other();
      const response = await patch({ styleVersion: 2, expected });
      // An unrelated edit that finished earlier is fine; one that lands in between is not.
      const stale = during || !("prompt_ko" in change);
      expect(response.status).toBe(stale ? 409 : 200);
      expect(store.row).toMatchObject(stale ? { style_version: 1, ...change } : { style_version: 2, ...change });
    }
  });
  it("matches cards without a style or version", async () => {
    const { store, patch } = cardStore();
    store.row = { ...store.row, style_template_id: null, style_version: null, is_public: false };
    expect((await patch({ is_public: true, expected: { styleTemplateId: null, styleVersion: null, isPublic: false } })).status).toBe(200);
    expect(store.row.is_public).toBe(true);
  });
  it("refuses state changes without a valid expectation, and oversized bodies", async () => {
    const { store, patch } = cardStore();
    for (const body of [{ styleVersion: 2 }, { is_public: false }, { styleTemplateId: null }, { styleVersion: 2, expected: { ...expected, isPublic: "true" } }, { styleVersion: 2, expected: null }]) expect((await patch(body)).status).toBe(400);
    expect((await patch({ title: "가".repeat(11000) })).status).toBe(413);
    expect(store.updates).toHaveLength(0);
  });
});
describe("admin AI template order API", () => {
  beforeEach(() => vi.clearAllMocks());
  const a = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const b = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
  const put = (body: unknown) => adminTemplateOrder(new Request("http://localhost", { method: "PUT", body: JSON.stringify(body) }));
  it("denies non-admins before database access", async () => {
    vi.mocked(denyNonAdmin).mockResolvedValue(new Response(null, { status: 403 }) as never);
    const response = await put({ ids: [b, a], expected: [a, b] });
    expect(response.status).toBe(403);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(createAdminClient).not.toHaveBeenCalled();
  });
  it.each([null, {}, { ids: [a] }, { ids: [], expected: [] }, { ids: ["x"], expected: ["x"] }, { ids: [a, a], expected: [a, b] }, { ids: [a], expected: [b] }, { ids: [a], expected: [a, b] }])("rejects %j", async body => {
    vi.mocked(denyNonAdmin).mockResolvedValue(null);
    expect((await put(body)).status).toBe(400);
    expect(createAdminClient).not.toHaveBeenCalled();
  });
  it.each([[{ data: true, error: null }, 200], [{ data: false, error: null }, 409], [{ data: null, error: { message: "secret" } }, 500]])("saves through the RPC %j", async (result, status) => {
    vi.mocked(denyNonAdmin).mockResolvedValue(null);
    const rpc = vi.fn().mockResolvedValue(result);
    vi.mocked(createAdminClient).mockReturnValue({ rpc } as never);
    const response = await put({ ids: [b, a], expected: [a, b] });
    expect(response.status).toBe(status);
    expect(await response.text()).not.toContain("secret");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(rpc).toHaveBeenCalledWith("reorder_ai_prompt_templates", { p_ids: [b, a], p_expected: [a, b], p_actor: "actor" });
  });
});
