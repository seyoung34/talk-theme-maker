-- Preserve locks, idempotency and existing grants.
create or replace function public.reserve_generation_credit_before_ops(p_user_id uuid, p_request_id uuid, p_kind text, p_parent_job_id uuid default null, p_has_references boolean default false, p_consent_version text default null)
returns public.generation_jobs language plpgsql security invoker set search_path = public, private as $$
declare
  job public.generation_jobs%rowtype;
  limits public.generation_limits%rowtype;
  credits public.credit_balances%rowtype;
  price integer;
  free_revision boolean := false;
  consent_record public.user_policy_consents%rowtype;
  day_start timestamptz := date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
begin
  if p_user_id is null or p_request_id is null or p_kind not in ('generate','revision') then raise exception 'invalid_generation_request'; end if;
  perform private.lock_account_writes(p_user_id);
  if exists (select 1 from private.account_deletion_jobs where user_id = p_user_id) then raise exception 'account_deletion_pending'; end if;
  perform pg_advisory_xact_lock(hashtext('generation_global'));
  select * into job from public.generation_jobs where id = p_request_id;
  if found then
    if job.user_id <> p_user_id or job.kind <> p_kind or job.parent_job_id is distinct from p_parent_job_id then raise exception 'generation_request_conflict'; end if;
    return job;
  end if;
  insert into public.credit_balances(user_id, balance) values (p_user_id, 0) on conflict do nothing;
  select * into credits from public.credit_balances where user_id = p_user_id for update;
  if credits.billing_hold then raise exception 'billing_hold'; end if;
  select * into strict limits from public.generation_limits where id;
  if not limits.enabled then raise exception 'generation_disabled'; end if;
  if (select count(*) from public.generation_jobs where user_id = p_user_id and status in ('reserved','running','reconciling')) >= limits.per_user_active then raise exception 'generation_limit_user_active'; end if;
  if (select count(*) from public.generation_jobs where user_id = p_user_id and status <> 'refunded' and created_at >= day_start) >= limits.per_user_daily then raise exception 'generation_limit_user_daily'; end if;
  if (select count(*) from public.generation_jobs where status in ('reserved','running','reconciling')) >= limits.global_active then raise exception 'generation_limit_global_active'; end if;
  if (select count(*) from public.generation_jobs where created_at >= day_start) >= limits.global_daily then raise exception 'generation_limit_global_daily'; end if;
  if p_kind = 'revision' then
    if not exists (select 1 from public.generation_jobs where id = p_parent_job_id and user_id = p_user_id and kind = 'generate' and status = 'settled') then raise exception 'generation_parent_not_found'; end if;
    free_revision := (select count(*) from public.generation_jobs where parent_job_id = p_parent_job_id and is_free_revision and status <> 'refunded') < limits.free_revisions_per_job;
    price := case when free_revision then 0 else limits.revision_cost end;
  else
    price := limits.generate_cost;
  end if;
  if credits.balance < price then raise exception 'insufficient_credits'; end if;
  -- p_consent_version remains for RPC compatibility; client input is not consent evidence.
  select * into consent_record from public.user_policy_consents
  where user_id = p_user_id and policy_type = 'ai_generation'
  order by accepted_at desc, policy_version desc limit 1;
  insert into public.generation_jobs(id,user_id,kind,parent_job_id,credit_cost,is_free_revision,has_references,consent_version,consented_at)
  values(p_request_id,p_user_id,p_kind,p_parent_job_id,price,free_revision,p_has_references,
    consent_record.policy_version, consent_record.accepted_at) returning * into job;
  if price > 0 then
    update public.credit_balances set balance = balance - price where user_id = p_user_id;
    insert into public.credit_ledger(user_id,amount,type,reason,generation_job_id) values(p_user_id,-price,'generation','generation_credit_reserved',job.id);
  end if;
  return job;
end; $$;
revoke all on function public.reserve_generation_credit_before_ops(uuid,uuid,text,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.reserve_generation_credit_before_ops(uuid,uuid,text,uuid,boolean,text) to service_role;
-- settle_generation_job already persists p_cost_usd; refunds retain measured cost_usd.
