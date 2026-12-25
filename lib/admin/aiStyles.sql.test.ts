// @vitest-environment node
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";
// @ts-expect-error -- plain Node script without type declarations
import { assertOutsideRepository, buildSeedSql, writeSeedFile } from "../../scripts/generate-ai-style-seed.mjs";
import { parseStyleDefinition } from "./aiStyles";

// Runs the real migrations in PostgreSQL WASM. The seed uses invented wording: this repository is public.
// To check the real five styles locally: AI_STYLE_SEED_FILE=<seed-styles.json> npx vitest run lib/admin/aiStyles.sql.test.ts
const actor = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const ids = ["wobbly-handdrawn", "soft-paper-cut", "pixel-art", "glossy-3d", "silly-doodle"];
const fakeSeed = Buffer.from(JSON.stringify(Object.fromEntries(ids.map(id => [id, { planDirection: `FAKE ${id} ’ ' $1`, ownWords: ["가짜", "fake"] }]))));
const sha = (source: Buffer) => createHash("sha256").update(source).digest("hex");
const migration = (name: string) => readFileSync(new URL(`../../supabase/migrations/${name}`, import.meta.url), "utf8");
let db: PGlite;
async function createDatabase() {
  const database = new PGlite();
  await database.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
    create function public.is_admin() returns boolean language sql stable as $$ select true $$;
    create function public.touch_updated_at() returns trigger language plpgsql as $$ begin new.updated_at=now(); return new; end $$;
    create table public.ai_admin_audit(actor_id uuid not null,operation text,details jsonb);
    create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    grant usage on schema auth,public to anon,authenticated,service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    insert into auth.users values ('${actor}');`);
  for (const name of ["20261211090000_ai_prompt_templates.sql", "20261211120000_hide_paper_ai_template.sql", "20261226090000_add_glossy_3d_ai_template.sql", "20261226150000_ai_style_versions.sql"]) await database.exec(migration(name));
  return database;
}
const cards = async () => Object.fromEntries((await db.query<{ slug: string; style_version: number | null; is_public: boolean }>("select slug,style_version,is_public from ai_prompt_templates")).rows.map(row => [row.slug, [row.style_version, row.is_public]]));

beforeAll(async () => { db = await createDatabase(); }, 60000);
afterAll(async () => { await db.close(); });

it("migrates without any wording, then the operator seed versions the cards and validates the constraint", async () => {
  expect((await db.query("select * from ai_style_versions")).rows).toHaveLength(0);
  expect(await cards()).toEqual({ handdrawn: [null, true], paper: [null, false], pixel: [null, true], "glossy-3d": [null, true], "silly-doodle": [null, false] });
  const seed = buildSeedSql(fakeSeed, sha(fakeSeed));
  await db.exec(seed);
  expect(await cards()).toEqual({ handdrawn: [1, true], paper: [1, false], pixel: [1, true], "glossy-3d": [1, true], "silly-doodle": [1, false] });
  expect((await db.query("select convalidated from pg_constraint where conname='ai_prompt_templates_public_style_check'")).rows).toEqual([{ convalidated: true }]);
  expect((await db.query("select tgenabled from pg_trigger where tgname='audit_ai_prompt_templates'")).rows).toEqual([{ tgenabled: "O" }]);
  // A second run must not undo a later publish, and different wording for the same version must stop.
  await db.exec(`insert into ai_style_versions(style_id,version,definition) values ('pixel-art',2,'{}'); update ai_prompt_templates set style_version=2, updated_by='${actor}' where slug='pixel'`);
  await db.exec(seed);
  expect((await cards()).pixel).toEqual([2, true]);
  const changed = Buffer.from(fakeSeed.toString().replace("FAKE pixel-art", "OTHER pixel-art"));
  await expect(db.exec(buildSeedSql(changed, sha(changed)))).rejects.toThrow("different version 1");
  await db.exec("rollback");
}, 60000);

it("refuses a changed seed file and an output inside this repository", () => {
  expect(() => buildSeedSql(fakeSeed)).toThrow("SHA-256");
  expect(() => assertOutsideRepository("supabase/seed.sql")).toThrow("outside");
  const base = mkdtempSync(join(tmpdir(), "ai-style-seed-"));
  try {
    const root = join(base, "repo");
    for (const folder of ["repo/..private", "out"]) mkdirSync(join(base, folder), { recursive: true });
    // A folder whose name merely starts with two dots is still inside; a link into the repository is too.
    expect(() => writeSeedFile(join(root, "..private", "seed.sql"), "x", root)).toThrow("outside");
    symlinkSync(root, join(base, "link"), "junction");
    expect(() => writeSeedFile(join(base, "link", "seed.sql"), "x", root)).toThrow("outside");
    const output = join(base, "out", "seed.sql");
    writeSeedFile(output, "first", root);
    expect(() => writeSeedFile(output, "second", root)).toThrow("Already exists");
    expect(readFileSync(output, "utf8")).toBe("first");
    // Creating a file symlink needs extra rights on Windows, so that part runs where it is allowed.
    const alias = join(base, "out", "alias.sql");
    let linked = true;
    try { symlinkSync(join(root, "leak.sql"), alias, "file"); } catch { linked = false; }
    if (linked) expect(() => writeSeedFile(alias, "x", root)).toThrow("Already exists");
    expect(existsSync(join(root, "leak.sql"))).toBe(false);
  } finally { rmSync(base, { recursive: true, force: true }); }
});

it.runIf(process.env.AI_STYLE_SEED_FILE && existsSync(process.env.AI_STYLE_SEED_FILE))("reads the real private styles back unchanged", async () => {
  const source = readFileSync(process.env.AI_STYLE_SEED_FILE!);
  const fresh = await createDatabase();
  await fresh.exec(buildSeedSql(source));
  const rows = (await fresh.query<{ style_id: string; definition: unknown }>("select style_id,definition from ai_style_versions where version=1")).rows;
  // Compare as booleans so a failure never prints the wording.
  const expected = JSON.parse(source.toString("utf8"));
  const stable = (value: unknown): string => JSON.stringify(value, (_key, item) => item && typeof item === "object" && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
  expect(rows.map(row => row.style_id).sort()).toEqual([...ids].sort());
  for (const row of rows) {
    const parsed = parseStyleDefinition(row.definition);
    expect(stable(row.definition) === stable(expected[row.style_id]), row.style_id).toBe(true);
    expect(parsed.ok && stable(parsed.definition) === stable(expected[row.style_id]), row.style_id).toBe(true);
  }
  await fresh.close();
}, 60000);

for (const role of ["anon", "authenticated"]) {
  it(`gives ${role} no access to the wording`, async () => {
    for (const privilege of ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER"]) {
      expect((await db.query<{ ok: boolean }>("select has_table_privilege($1,'ai_style_versions',$2) ok", [role, privilege])).rows[0].ok, privilege).toBe(false);
    }
    await db.exec(`set role ${role}`);
    try {
      await expect(db.query("select definition from ai_style_versions")).rejects.toMatchObject({ code: "42501" });
      await expect(db.query("insert into ai_style_versions(style_id,version,definition) values ('fake-style',1,'{}')")).rejects.toMatchObject({ code: "42501" });
      const visible = (await db.query("select * from ai_prompt_templates")).rows;
      expect(visible.length).toBeGreaterThan(0);
      expect(JSON.stringify(visible)).not.toContain("FAKE");
    } finally { await db.exec("reset role"); }
  });
}

it("lets the server add versions but never change or delete them", async () => {
  await db.exec("set role service_role");
  try {
    await db.query("insert into ai_style_versions(style_id,version,definition) values ('fake-style',1,'{}')");
    await expect(db.query("insert into ai_style_versions(style_id,version,definition) values ('fake-style',1,'{}')")).rejects.toMatchObject({ code: "23505" });
    await expect(db.query("update ai_style_versions set note='x'")).rejects.toMatchObject({ code: "42501" });
    await expect(db.query("delete from ai_style_versions")).rejects.toMatchObject({ code: "42501" });
  } finally { await db.exec("reset role"); }
});

it("publishes and rolls back by number, audits it, and blocks bad public cards", async () => {
  const update = (set: string, slug: string) => db.query(`update ai_prompt_templates set ${set}, updated_by='${actor}' where slug='${slug}'`);
  await db.exec("delete from ai_admin_audit");
  await update("style_version=1", "pixel");
  await update("style_version=2", "pixel");
  const audit = (await db.query<{ details: { style_version: number } }>("select details from ai_admin_audit")).rows;
  expect(audit.map(row => row.details.style_version)).toEqual([1, 2]);
  expect(JSON.stringify(audit)).not.toContain("FAKE");
  await expect(update("style_version=99", "pixel")).rejects.toMatchObject({ code: "23503" });
  await expect(update("style_version=null", "pixel")).rejects.toMatchObject({ code: "23514" });
  await expect(update("is_public=true, style_template_id='pixel-art'", "paper")).rejects.toThrow("ai_prompt_templates_public_style_idx");
});
