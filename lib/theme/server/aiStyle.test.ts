import { beforeEach, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => db }));
import { loadPublicStyle, withoutArtStyle } from "./aiStyle";

type Row = Record<string, unknown>;
let tables: Record<string, Row[]>;
let failing: string | null;
beforeEach(() => {
  failing = null;
  tables = {
    ai_prompt_templates: [{ style_template_id: "fake-style", is_public: true, style_version: 1 }, { style_template_id: "private-style", is_public: false, style_version: 1 }],
    ai_style_versions: [1, 2].map(version => ({ style_id: "fake-style", version, definition: { planDirection: `wording ${version}`, ownWords: ["가짜"] } })),
  };
  db.from.mockImplementation((table: string) => {
    let rows = tables[table];
    const chain = { select: () => chain, eq: (key: string, value: unknown) => { rows = rows.filter(row => row[key] === value); return chain; }, maybeSingle: async () => table === failing ? { data: null, error: { details: "wording 1" } } : { data: rows[0] ?? null, error: null } };
    return chain;
  });
});
const wording = async () => { const result = await loadPublicStyle("fake-style"); return result.ok ? JSON.parse(result.style) : result; };

it("follows publish and rollback, while a merely saved version changes nothing", async () => {
  expect(await wording()).toEqual({ schema: 1, id: "fake-style", version: 1, planDirection: "wording 1", ownWords: ["가짜"] });
  tables.ai_prompt_templates[0].style_version = 2;
  expect(await wording()).toMatchObject({ version: 2, planDirection: "wording 2" });
  tables.ai_prompt_templates[0].style_version = 1;
  expect(await wording()).toMatchObject({ version: 1, planDirection: "wording 1" });
});
it("answers 400 to private, unknown and unversioned styles", async () => {
  tables.ai_prompt_templates.push({ style_template_id: "unversioned", is_public: true, style_version: null });
  for (const id of ["private-style", "unknown", "unversioned"]) expect(await loadPublicStyle(id)).toMatchObject({ ok: false, status: 400 });
});
it.each(["ai_prompt_templates", "ai_style_versions"])("answers 503 without details when %s fails", async table => {
  failing = table;
  const result = await loadPublicStyle("fake-style");
  expect(result).toMatchObject({ ok: false, status: 503 });
  expect(JSON.stringify(result)).not.toContain("wording");
});
it("removes artStyleKo at any depth and keeps the rest", () => {
  expect(withoutArtStyle({ plan: { artStyleKo: "x", palette: ["#fff"] }, revisions: [{ plan: { artStyleKo: "x" } }], done: false, none: null })).toEqual({ plan: { palette: ["#fff"] }, revisions: [{ plan: {} }], done: false, none: null });
});
