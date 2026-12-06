-- Run on the reset LOCAL database only: psql -v ON_ERROR_STOP=1.
begin;
insert into auth.users(id) values ('11111111-1111-4111-8111-111111111111'), ('22222222-2222-4222-8222-222222222222');
insert into public.user_policy_consents(user_id,policy_type,policy_version,source,accepted_at)
values ('11111111-1111-4111-8111-111111111111','ai_generation','ai-v1','account_reconsent','2026-12-01T01:02:03Z');
update public.credit_balances set balance = 10 where user_id in ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222');
set local role service_role;
do $$
declare
  u uuid := '11111111-1111-4111-8111-111111111111';
  other_u uuid := '22222222-2222-4222-8222-222222222222';
  j uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  j2 uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  r public.generation_jobs;
begin
  r := public.reserve_generation_credit(u,j,'generate');
  assert r.credit_cost = 0;
  assert r.consent_version = 'ai-v1' and r.consented_at = '2026-12-01T01:02:03Z'::timestamptz;
  r := public.reserve_generation_credit(u,j,'generate');
  assert (select count(*) = 1 from public.generation_jobs where id = j);
  begin
    perform public.reserve_generation_credit(other_u,j,'generate');
    raise exception 'ownership guard missing';
  exception when raise_exception then
    if sqlerrm <> 'generation_request_conflict' then raise; end if;
  end;
  begin
    perform public.reserve_generation_credit(u,j2,'generate');
    raise exception 'active guard missing';
  exception when raise_exception then
    if sqlerrm <> 'generation_limit_user_active' then raise; end if;
  end;
  begin
    perform public.prepare_account_deletion(u);
    raise exception 'deletion guard missing';
  exception when raise_exception then
    if sqlerrm <> 'pending_generation' then raise; end if;
  end;
  perform public.attach_generation_engine_job(u,j,'engine-test');
  perform public.settle_generation_job(u,j,0.12,0);
  perform public.refund_generation_job(u,j,'late_failure');
  assert (select status = 'settled' from public.generation_jobs where id = j);
  update public.generation_limits set generate_cost = 3;
  r := public.reserve_generation_credit(u,j2,'generate');
  assert r.consent_version = 'ai-v1' and r.consented_at = '2026-12-01T01:02:03Z'::timestamptz;
  assert (select balance = 7 from public.credit_balances where user_id = u);
  perform public.refund_generation_job(u,j2,'failed');
  perform public.refund_generation_job(u,j2,'failed');
  assert (select balance = 10 from public.credit_balances where user_id = u);
  assert (select count(*) = 2 from public.credit_ledger where generation_job_id = j2);
  update public.generation_limits set enabled = false;
  begin
    perform public.reserve_generation_credit(u,gen_random_uuid(),'generate');
    raise exception 'kill switch missing';
  exception when raise_exception then
    if sqlerrm <> 'generation_disabled' then raise; end if;
  end;
  update public.generation_limits set enabled = true, generate_cost = 100;
  begin
    perform public.reserve_generation_credit(u,gen_random_uuid(),'generate');
    raise exception 'balance guard missing';
  exception when raise_exception then
    if sqlerrm <> 'insufficient_credits' then raise; end if;
  end;
  update public.generation_limits set generate_cost = 0, global_daily = 2;
  begin
    perform public.reserve_generation_credit(other_u,gen_random_uuid(),'generate');
    raise exception 'global daily guard missing';
  exception when raise_exception then
    if sqlerrm <> 'generation_limit_global_daily' then raise; end if;
  end;
  update public.generation_limits set global_daily = 50, per_user_daily = 2;
  begin
    perform public.reserve_generation_credit(u,gen_random_uuid(),'generate');
    raise exception 'daily guard missing';
  exception when raise_exception then
    if sqlerrm <> 'generation_limit_user_daily' then raise; end if;
  end;
  assert not has_function_privilege('authenticated', 'public.reserve_generation_credit(uuid,uuid,text,uuid,boolean,text)', 'execute');
  assert not has_table_privilege('authenticated','public.generation_jobs','insert');
  assert not has_table_privilege('anon','public.generation_jobs','select');
end; $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$ begin assert (select count(*) = 0 from public.generation_jobs); end; $$;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$ begin assert (select count(*) = 2 from public.generation_jobs); end; $$;
set local role service_role;
do $$
declare
  u uuid := '11111111-1111-4111-8111-111111111111';
  r public.generation_jobs;
begin
  update public.generation_limits set global_daily = 50, per_user_daily = 50, global_active = 0;
  begin
    perform public.reserve_generation_credit(u,gen_random_uuid(),'generate');
    raise exception 'global active guard missing';
  exception when raise_exception then
    if sqlerrm <> 'generation_limit_global_active' then raise; end if;
  end;
  update public.generation_limits set global_active = 5;
  update public.credit_balances set billing_hold = true where user_id = u;
  begin
    perform public.reserve_generation_credit(u,gen_random_uuid(),'generate');
    raise exception 'billing hold guard missing';
  exception when raise_exception then
    if sqlerrm <> 'billing_hold' then raise; end if;
  end;
  update public.credit_balances set billing_hold = false where user_id = u;
  r := public.reserve_generation_credit(u,gen_random_uuid(),'revision','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  assert r.credit_cost = 0 and r.is_free_revision;
  perform public.refund_generation_job(u,r.id,'revision_failed');
  begin
    perform public.reserve_generation_credit('22222222-2222-4222-8222-222222222222',gen_random_uuid(),'revision','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    raise exception 'parent ownership guard missing';
  exception when raise_exception then
    if sqlerrm <> 'generation_parent_not_found' then raise; end if;
  end;
  r := public.reserve_generation_credit('22222222-2222-4222-8222-222222222222',gen_random_uuid(),'generate');
  assert r.consent_version is null and r.consented_at is null;
  perform public.refund_generation_job(r.user_id,r.id,'dispatch_timeout_refund');
  -- Client input is not evidence of a recorded account-level acceptance.
  r := public.reserve_generation_credit('22222222-2222-4222-8222-222222222222',gen_random_uuid(),'generate',null,false,'client-only-version');
  assert r.consent_version is null and r.consented_at is null;
  perform public.refund_generation_job(r.user_id,r.id,'dispatch_timeout_refund');
end; $$;
select * from public.prepare_account_deletion('11111111-1111-4111-8111-111111111111');
do $$ begin
  assert (select count(*) = 2 from private.legal_credit_records where type = 'generation');
  assert (select count(*) = 0 from public.generation_jobs where user_id = '11111111-1111-4111-8111-111111111111');
end; $$;
rollback;
