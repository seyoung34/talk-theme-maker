// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { it, expect, afterAll } from "vitest";

const db = new PGlite();
afterAll(async () => {
  await db.close();
});
const user = crypto.randomUUID(),
  attempt = crypto.randomUUID(),
  other = crypto.randomUUID();
const job = crypto.randomUUID(),
  retry = crypto.randomUUID();
const scalar = async (sql: string) =>
  (await db.query<{ result: unknown }>("select " + sql + " as result")).rows[0]
    .result;

it("isolates rewards from free quota, restores failures and debits only web overflow", async () => {
  await db.exec(`
 create role anon; create role authenticated; create role service_role;
 create schema private; create schema auth;
 create function private.lock_account_writes(uuid) returns void language sql as $$select pg_advisory_xact_lock(hashtext($1::text))$$;
 create table private.account_deletion_jobs(user_id uuid);
 create table auth.users(id uuid primary key);
 insert into auth.users values ('${user}');
 create table credit_balances(user_id uuid primary key,balance int,billing_hold boolean default false);
 insert into credit_balances values ('${user}',2,false);
 create table credit_ledger(user_id uuid,amount int,type text,reason text,export_job_id uuid);
 create table export_limits(id boolean,daily_free_exports int,overflow_mode text);
 insert into export_limits values(true,1,'credit');
 create function digest(bytea,text) returns bytea language sql as $$ select sha256($1) $$;
 create table export_jobs(id uuid primary key default gen_random_uuid(),user_id uuid,credit_cost int,status text,
 created_at timestamptz default now(),platform text,export_mode text,export_number bigint,application_id text,theme_identifier text,
 stage text,input_file_count int,input_bytes bigint,referenced_asset_bytes bigint,referenced_asset_file_count int,
 started_at timestamptz,completed_at timestamptz,error_code text,error text,duration_ms int,enqueue_state text,input_completed_at timestamptz);
 insert into export_jobs(credit_cost,status) values(0,'failed'),(1,'succeeded');
 `);
  await db.exec(
    readFileSync(
      "supabase/migrations/20261224140000_admob_rewards.sql",
      "utf8",
    ),
  );
  expect(
    await scalar(
      "(select array_agg(charge_kind order by credit_cost) from export_jobs)",
    ),
  ).toEqual(["daily_free", "credit"]);
  await db.exec(`
 insert into reward_attempts(id,user_id,ad_unit) values ('${attempt}','${user}','42'),('${other}','${user}','42');
 insert into export_jobs(id,user_id,credit_cost,status,charge_kind) values ('${job}','${user}',0,'pending','reward');
 `);
  const earn = (id: string, tx = "txn") =>
    scalar(`mark_reward_attempt_earned('${id}','${tx}','42',now())`);
  const reserve = (id: string) =>
    scalar(
      `consume_reward_attempt_for_export('${attempt}','${user}','${id}',now())`,
    );
  const quota = () => scalar(`(select used from get_export_quota('${user}'))`);
  expect(await earn(attempt)).toBe(true);
  expect(await earn(attempt)).toBe(true);
  expect(await earn(other)).toBe(false);
  expect(
    await scalar(
      `mark_reward_attempt_earned('${other}','expired','42',now()+interval '16 minutes')`,
    ),
  ).toBe(false);
  expect(await earn(attempt, "different")).toBe(false);
  expect(await reserve(job)).toBe(true);
  expect(await quota()).toBe(0);
  await db.exec(`update reward_attempts set expires_at=now()-interval '1 minute' where id='${attempt}';
 update credit_balances set billing_hold=true;
 update export_jobs set status='failed' where id='${job}';
 insert into export_jobs(id,user_id,credit_cost,status,charge_kind) values ('${retry}','${user}',0,'pending','reward');`);
  expect(
    await scalar(
      `(select expires_at >= now()+interval '14 minutes 59 seconds' from reward_attempts where id='${attempt}')`,
    ),
  ).toBe(true);
  await expect(reserve(retry)).rejects.toThrow("billing_hold");
  await db.exec("update credit_balances set billing_hold=false");
  expect(await reserve(retry)).toBe(true);
  await db.exec("update credit_balances set billing_hold=true");
  await db.exec(
    `update export_jobs set status='succeeded' where id='${retry}'`,
  );
  expect(
    await scalar(`(select state from reward_attempts where id='${attempt}')`),
  ).toBe("consumed");
  expect(await reserve(job)).toBe(false);
  expect(await quota()).toBe(0);
  await db.exec("update credit_balances set billing_hold=false");
  const web = () =>
    scalar(
      `(select balance from reserve_export_credit('${user}','android','apk',1,1))`,
    );
  expect(await web()).toBe(2);
  expect(await quota()).toBe(1);
  await db.exec(
    "update export_jobs set status='succeeded' where status='pending'",
  );
  expect(await web()).toBe(1);
  expect(await quota()).toBe(1);
  expect(await scalar("(select sum(amount)::int from credit_ledger)")).toBe(-1);
  await db.exec("update credit_balances set billing_hold=true");
  await expect(earn(other, "new")).rejects.toThrow("billing_hold");
  await db.exec(
    `update credit_balances set billing_hold=false; insert into private.account_deletion_jobs values ('${user}');`,
  );
  await expect(earn(other, "new")).rejects.toThrow("account_deleting");
  await db.exec(`delete from export_jobs where user_id='${user}'`);
  expect(await scalar("(select count(*)::int from reward_attempts)")).toBe(1);
}, 30000);
