// @vitest-environment node
import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

// Execute the actual reservation and operations RPCs in PostgreSQL WASM.
// The minimal auth/credit/outbox schema is a fixture, not a full Supabase reset.
const db = new PGlite();
const actor = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const owner = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const job = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const child = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const otherJob = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee";
const migration = (name: string) =>
  readFileSync(
    new URL(`../../supabase/migrations/${name}`, import.meta.url),
    "utf8",
  );

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema private;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql as 'select null::uuid';
    create table public.admin_profiles(user_id uuid,role text);
    create function private.lock_account_writes(uuid) returns void language sql as $$select pg_advisory_xact_lock(hashtext($1::text))$$;
    create table private.account_deletion_jobs(user_id uuid);
    create table public.credit_balances(user_id uuid primary key,balance integer,billing_hold boolean default false);
    create table public.credit_ledger(id serial,user_id uuid,amount integer,type text,reason text,generation_job_id uuid);
    create table public.user_policy_consents(user_id uuid,policy_type text,policy_version text,accepted_at timestamptz);
    create table public.ops_events(event_id text primary key,event_type text constraint ops_events_event_type_check check(event_type <> ''),severity text,source text,entity_kind text,entity_id text,payload jsonb,dedupe_key text,occurred_at timestamptz);
    create table public.ops_notification_deliveries(event_id text,channel text,unique(event_id,channel));
  `);
  const baseline = migration("20261206175805_generation_jobs_and_credits.sql");
  await db.exec(
    baseline.slice(0, baseline.indexOf("alter table public.credit_ledger")),
  );
  await db.exec(
    baseline.slice(
      baseline.indexOf("create function public.reserve_generation_credit"),
      baseline.indexOf("create function public.attach_generation_engine_job"),
    ),
  );
  await db.exec(migration("20261207124141_admin_ai_operations.sql"));
  await db.exec(`insert into auth.users values('${actor}'),('${owner}'); insert into admin_profiles values('${actor}','admin');
    insert into credit_balances(user_id,balance) values('${actor}',100),('${owner}',100);
    update generation_limits set generate_cost=2,free_revisions_per_job=0,revision_cost=1;`);
}, 30000);
beforeEach(async () => {
  await db.exec("begin");
});
afterEach(async () => {
  await db.exec("rollback");
});
afterAll(async () => {
  await db.close();
});
const reserve = (
  user = owner,
  request = job,
  kind = "generate",
  parent: string | null = null,
) =>
  db.query<{ id: string }>(
    "select (public.reserve_generation_credit($1,$2,$3,$4)).*",
    [user, request, kind, parent],
  );
const allowOwner = () =>
  db.exec(`update generation_limits set allowlist=array['${owner}'::uuid]`);
async function fails(action: () => Promise<unknown>, message: string) {
  await db.exec("savepoint expected_failure");
  try {
    await expect(action()).rejects.toThrow(message);
  } finally {
    await db.exec(
      "rollback to savepoint expected_failure; release savepoint expected_failure",
    );
  }
}

it.each([
  ["kill switch", "enabled=false"],
  ["allowlist revoked", "allowlist='{}'"],
  ["daily cost reached", "daily_cost_usd=0"],
  ["daily count reached", "global_daily=0"],
])(
  "replays an existing reservation before %s without a second debit",
  async (_name, changes) => {
    await allowOwner();
    expect((await reserve()).rows[0].id).toBe(job);
    await db.exec(`update generation_limits set ${changes}`);
    expect((await reserve()).rows[0].id).toBe(job);
    expect(
      (
        await db.query<{ balance: number }>("select balance from credit_balances where user_id=$1", [
          owner,
        ])
      ).rows[0].balance,
    ).toBe(98);
    expect(
      (await db.query<{ n: number }>("select count(*)::int as n from credit_ledger")).rows[0]
        .n,
    ).toBe(1);
  },
);
it("replays an existing revision after parent cleanup starts", async () => {
  await allowOwner();
  await reserve();
  await db.exec(
    `update generation_jobs set status='settled' where id='${job}'`,
  );
  await reserve(owner, child, "revision", job);
  await db.exec(
    `update generation_jobs set cleanup_state='pending' where id='${job}'`,
  );
  expect((await reserve(owner, child, "revision", job)).rows[0].id).toBe(child);
  await fails(
    () => reserve(owner, otherJob, "revision", job),
    "generation_parent_not_found",
  );
});
it("never returns another owner's or operation's job on UUID collision", async () => {
  await allowOwner();
  await reserve();
  await fails(() => reserve(actor), "generation_request_conflict");
  await fails(
    () => reserve(owner, job, "revision", job),
    "generation_request_conflict",
  );
});
it("defaults to a closed invite list while letting admins generate with an empty list", async () => {
  const limits = (
    await db.query("select allowlist_enabled,allowlist from generation_limits")
  ).rows[0];
  expect(limits).toEqual({ allowlist_enabled: true, allowlist: [] });
  await fails(() => reserve(), "generation_not_allowlisted");
  expect((await reserve(actor)).rows[0].id).toBe(job);
});
it("reclaims an expired pending cleanup and records completion without deleting credit evidence", async () => {
  await reserve(actor);
  await db.exec(`update generation_jobs set status='settled',engine_job_id='engine-job' where id='${job}';
    select admin_claim_ai_cleanup('${actor}','${job}');`);
  await fails(
    () => db.query("select admin_claim_ai_cleanup($1,$2)", [actor, job]),
    "cleanup_conflict",
  );
  await db.exec(`update generation_jobs set updated_at=now()-interval '16 minutes' where id='${job}';
    select admin_claim_ai_cleanup('${actor}','${job}'); select admin_finish_ai_cleanup('${actor}','${job}',true);`);
  expect(
    (
      await db.query<{ cleanup_state: string }>("select cleanup_state from generation_jobs where id=$1", [
        job,
      ])
    ).rows[0].cleanup_state,
  ).toBe("deleted");
  expect(
    (await db.query<{ n: number }>("select count(*)::int as n from credit_ledger")).rows[0].n,
  ).toBe(1);
});
it("writes one transactional kill-switch outbox event", async () => {
  const settings = (
    await db.query<{ settings: Record<string, unknown> }>(
      "select to_jsonb(l)-'id' as settings from generation_limits l",
    )
  ).rows[0].settings;
  await db.query("select admin_update_ai_settings($1,$2,$3)", [
    actor,
    { ...settings, enabled: false },
    settings,
  ]);
  expect(
    (
      await db.query<{ n: number }>(
        "select count(*)::int as n from ops_events where event_type='engine.queue_paused'",
      )
    ).rows[0].n,
  ).toBe(1);
  expect(
    (
      await db.query<{ n: number }>(
        "select count(*)::int as n from ops_notification_deliveries",
      )
    ).rows[0].n,
  ).toBe(1);
});
