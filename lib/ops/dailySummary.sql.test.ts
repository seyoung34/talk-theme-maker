// @vitest-environment node
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

// 실제 마이그레이션을 PostgreSQL WASM에서 실행한다. 표는 두 함수가 읽는 열만 만든다.
const migration = (name: string) => readFileSync(new URL(`../../supabase/migrations/${name}`, import.meta.url), "utf8");
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create table public.profiles(created_at timestamptz);
    create table public.payments(status text, paid_at timestamptz, updated_at timestamptz, amount integer, refund_status text, refunded_at timestamptz, refund_amount integer);
    create table public.inquiries(created_at timestamptz, status text);
    create table public.ops_events(severity text, occurred_at timestamptz);
    create table public.ops_notification_deliveries(status text, updated_at timestamptz);
    create table public.export_jobs(id serial primary key, platform text, status text, stage text, created_at timestamptz,
      completed_at timestamptz, duration_ms integer, export_backend text, referenced_asset_file_count integer, error_code text);
    create function public.get_ops_daily_summary(timestamptz, timestamptz) returns integer language sql as 'select 0';
    insert into public.export_jobs(platform, status, stage, created_at, completed_at, error_code)
    select 'android', status, status, '2026-12-01T01:00:00Z', '2026-12-01T01:01:00Z', error_code
    from (values ('succeeded', null), ('failed', 'build_failed'), ('failed', null),
      ('failed', 'build_cancelled'), ('failed', 'build_cancelled')) as jobs(status, error_code);`);
  await db.exec(migration("20261003152600_admin_export_diagnostics.sql"));
  await db.exec(migration("20261227120000_ops_daily_summary_export_cancelled.sql"));
}, 60000);
afterAll(async () => { await db.close(); });

const period = "'2026-12-01T00:00:00Z', '2026-12-02T00:00:00Z'";

it("counts cancelled exports apart from failures, matching export diagnostics", async () => {
  const summary = (await db.query<Record<string, number>>(`select * from public.get_ops_daily_summary(${period})`)).rows[0]!;
  expect(summary).toMatchObject({ exports_succeeded: 1, exports_failed: 2, exports_cancelled: 2 });

  const diagnostics = (await db.query<{ result: { summary: { failed: number; cancelled: number }[] } }>(
    `select public.admin_export_diagnostics(${period}) as result`,
  )).rows[0]!.result.summary[0];
  expect(diagnostics).toMatchObject({ failed: summary.exports_failed, cancelled: summary.exports_cancelled });
});
