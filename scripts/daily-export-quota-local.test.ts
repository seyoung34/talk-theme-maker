// @vitest-environment node
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { expect, it } from "vitest";
const args = ["exec", "-i", "supabase_db_kakaotalk-theme-maker", "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-tA"];
const sql = (input: string) => execFileSync("docker", args, { input, encoding: "utf8" }).trim();
const user = "00000000-0000-0000-0000-000000000099";
const reserve = `select export_job_id from public.reserve_export_credit('${user}', 'ios', 'ktheme', 0, 0, 0, 0)`;
const cancel = `select * from public.cancel_export_job('${user}', (select id from public.export_jobs where user_id='${user}' and status='pending'), 1)`;
it.skipIf(process.env.RUN_LOCAL_EXPORT_QUOTA !== "1")("serializes reservations, restores free quota without zero ledger, enforces overflow and billing hold", async () => {
  sql(`insert into auth.users(id,email) values ('${user}','quota-local@local.invalid'); update public.credit_balances set balance=5 where user_id='${user}';`);
  try {
    // Separate PostgreSQL connections contend on the same credit balance row.
    const run = promisify(execFile);
    const concurrent = await Promise.allSettled([1,2,3].map(() => run("docker", [...args, "-c", `${reserve}; select pg_sleep(0.2);`])));
    expect(concurrent.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(sql(`select credit_cost from public.export_jobs where user_id='${user}';`)).toBe("0");
    sql(`${cancel};`);
    sql(`${reserve}; select public.fail_export_job('${user}',(select id from public.export_jobs where user_id='${user}' and status='pending'),'test','test',1);`);
    sql(`${reserve}; select * from public.fail_export_job_if_pending('${user}',(select id from public.export_jobs where user_id='${user}' and status='pending'),'test','test',1);`);
    // Stale zero-cost reservations are cleaned without writing a refund ledger.
    sql(`${reserve}; update public.export_jobs set created_at=now()-interval '11 minutes' where user_id='${user}' and status='pending'; ${reserve};`);
    expect(sql(`select count(*) from public.credit_ledger where user_id='${user}' and amount=0;`)).toBe("0");
    expect(sql(`select balance from public.credit_balances where user_id='${user}';`)).toBe("5");
    sql(`update public.export_jobs set status='succeeded' where user_id='${user}' and status='pending'; ${reserve};`);
    expect(sql(`select credit_cost from public.export_jobs where user_id='${user}' and status='pending';`)).toBe("1");
    sql(`${cancel}; ${cancel.replace("(select id from public.export_jobs where user_id='"+user+"' and status='pending')", "(select id from public.export_jobs where user_id='"+user+"' order by created_at desc limit 1)")};`);
    expect(sql(`select balance from public.credit_balances where user_id='${user}';`)).toBe("5");
    sql("update public.export_limits set overflow_mode='block';");
    expect(() => sql(`${reserve};`)).toThrow(/export_daily_limit/);
    sql(`update public.export_limits set daily_free_exports=3, overflow_mode='credit'; update public.credit_balances set billing_hold=true where user_id='${user}';`);
    expect(() => sql(`${reserve};`)).toThrow(/billing_hold/);
    sql(`update public.credit_balances set billing_hold=false where user_id='${user}';`);
    expect(sql(`select remaining from public.get_export_quota('${user}');`)).toBe("2");
    expect(sql(`select extract(hour from resets_at at time zone 'Asia/Seoul') from public.get_export_quota('${user}');`)).toBe("0");
    expect(sql("select has_table_privilege('authenticated','public.export_limits','SELECT') or has_function_privilege('anon','public.get_export_quota(uuid)','EXECUTE');")).toBe("f");
  } finally {
    sql(`update public.export_limits set daily_free_exports=1, overflow_mode='credit'; update public.credit_balances set billing_hold=false where user_id='${user}'; delete from auth.users where id='${user}';`);
  }
}, 60_000);
