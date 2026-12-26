// @vitest-environment node
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const actor = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const migration = (name: string) => readFileSync(new URL(`../../supabase/migrations/${name}`, import.meta.url), "utf8");
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
    create function public.is_admin() returns boolean language sql stable as $$ select true $$;
    create function public.touch_updated_at() returns trigger language plpgsql as $$ begin new.updated_at=now(); return new; end $$;
    create table public.ai_admin_audit(actor_id uuid not null,operation text,details jsonb);
    create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    insert into auth.users values ('${actor}');`);
  await db.exec(migration("20261211090000_ai_prompt_templates.sql"));
  await db.exec(migration("20261226180000_ai_template_order.sql"));
}, 60000);
afterAll(async () => { await db?.close(); });

const ids = async () => (await db.query<{ id: string }>("select id from ai_prompt_templates order by sort_order, created_at, id")).rows.map(row => row.id);
const reorder = async (next: string[], expected: string[]) => (await db.query<{ ok: boolean }>("select reorder_ai_prompt_templates($1::uuid[],$2::uuid[],$3) as ok", [next, expected, actor])).rows[0].ok;
const audits = async () => (await db.query<{ actor_id: string; operation: string }>("select actor_id,operation from ai_admin_audit")).rows;

it("renumbers the cards, audits only the moved ones, and refuses a stale or partial list", async () => {
  const [a, b, c] = await ids();
  expect(await reorder([a, c, b], [a, b, c])).toBe(true);
  expect(await ids()).toEqual([a, c, b]);
  expect(await audits()).toEqual(Array(2).fill({ actor_id: actor, operation: "prompt_template.updated" }));
  expect(await reorder([b, a, c], [a, b, c])).toBe(false);
  expect(await reorder([a, c], [a, c, b])).toBe(false);
  expect(await reorder([a, c, c], [a, c, b])).toBe(false);
  expect(await ids()).toEqual([a, c, b]);
  expect(await audits()).toHaveLength(2);
});
it("is callable by the server role only", async () => {
  const { rows } = await db.query<{ role: string; ok: boolean }>("select role, has_function_privilege(role, 'public.reorder_ai_prompt_templates(uuid[],uuid[],uuid)', 'execute') as ok from unnest(array['anon','authenticated','service_role']) role");
  expect(rows.map(row => row.ok)).toEqual([false, false, true]);
});
