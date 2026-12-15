// @vitest-environment node
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const a = "00000000-0000-4000-8000-000000000001";
const b = "00000000-0000-4000-8000-000000000002";
const orphan = "00000000-0000-4000-8000-000000000003";
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create function public.is_admin() returns boolean language sql as $$ select current_setting('test.admin', true) = 'yes' $$;
    create table public.system_template_bundles (id uuid primary key, updated_at timestamptz not null, tags text[] not null default '{}');
    create table public.system_template_variants (bundle_id uuid not null references public.system_template_bundles(id));
    insert into public.system_template_bundles(id, updated_at) values
      ('${a}', '2026-01-03'), ('${b}', '2026-01-02'), ('${orphan}', '2026-01-01');
    insert into public.system_template_variants values ('${a}'), ('${b}');
  `);
  await db.exec(await readFile("supabase/migrations/20261214120000_system_template_order.sql", "utf8"));
  await db.exec("set test.admin = 'yes'");
});
afterAll(async () => { await db?.close(); });

describe("system template order migration", () => {
  it("reorders visible bundles and appends an omitted orphan", async () => {
    await db.query("select public.reorder_system_templates($1::uuid[])", [[b, a]]);
    const result = await db.query<{ id: string }>("select id from public.system_template_bundles order by sort_order");
    expect(result.rows.map((row) => row.id)).toEqual([b, a, orphan]);
  });
  it("rejects missing visible bundles, duplicates, and non-admin calls", async () => {
    await expect(db.query("select public.reorder_system_templates($1::uuid[])", [[a]])).rejects.toThrow("template list changed");
    await expect(db.query("select public.reorder_system_templates($1::uuid[])", [[a, b, b]])).rejects.toThrow("template list changed");
    await db.exec("set test.admin = 'no'");
    await expect(db.query("select public.reorder_system_templates($1::uuid[])", [[b, a]])).rejects.toThrow("forbidden");
  });
});
