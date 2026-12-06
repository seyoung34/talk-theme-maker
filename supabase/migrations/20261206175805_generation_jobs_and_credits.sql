-- Reserve under both the account-write lock and a global capacity lock.
create table public.generation_limits (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  per_user_active integer not null default 1 check (per_user_active >= 0),
  per_user_daily integer not null default 5 check (per_user_daily >= 0),
  global_active integer not null default 5 check (global_active >= 0),
  global_daily integer not null default 50 check (global_daily >= 0),
  generate_cost integer not null default 0 check (generate_cost >= 0),
  revision_cost integer not null default 0 check (revision_cost >= 0),
  free_revisions_per_job integer not null default 2 check (free_revisions_per_job >= 0)
);
insert into public.generation_limits default values;
alter table public.generation_limits enable row level security;
revoke all on public.generation_limits from anon, authenticated;
grant select, update on public.generation_limits to service_role;

create table public.generation_jobs (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('generate', 'revision')),
  parent_job_id uuid references public.generation_jobs(id) on delete cascade,
  engine_job_id text unique,
  status text not null default 'reserved' check (status in ('reserved','running','ready','settled','refunded','failed','reconciling')),
  credit_cost integer not null check (credit_cost >= 0),
  is_free_revision boolean not null default false,
  has_references boolean not null default false,
  consent_version text,
  consented_at timestamptz,
  cost_usd numeric check (cost_usd >= 0),
  unpriced_calls integer check (unpriced_calls >= 0),
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  check ((kind = 'generate' and parent_job_id is null) or (kind = 'revision' and parent_job_id is not null))
);
create index generation_jobs_user_created on public.generation_jobs(user_id, created_at desc);
create index generation_jobs_active on public.generation_jobs(updated_at) where status in ('reserved','running','reconciling');
create index generation_jobs_parent on public.generation_jobs(parent_job_id) where kind = 'revision';
alter table public.generation_jobs enable row level security;
revoke all on public.generation_jobs from anon, authenticated;
grant select on public.generation_jobs to authenticated;
grant select, insert, update, delete on public.generation_jobs to service_role;
create policy generation_jobs_owner_select on public.generation_jobs for select to authenticated using ((select auth.uid()) = user_id);

alter table public.credit_ledger add column generation_job_id uuid references public.generation_jobs(id) on delete set null;
alter table public.credit_ledger drop constraint credit_ledger_type_check;
alter table public.credit_ledger add constraint credit_ledger_type_check check (type in ('purchase','export','promotion','refund','generation'));
create unique index credit_ledger_generation_reason on public.credit_ledger(generation_job_id, reason) where generation_job_id is not null;
alter table public.user_policy_consents drop constraint user_policy_consents_policy_type_check;
alter table public.user_policy_consents add constraint user_policy_consents_policy_type_check check (policy_type in ('terms','privacy','age_14','ai_generation'));
alter table private.legal_credit_records drop constraint legal_credit_records_type_check;
alter table private.legal_credit_records add constraint legal_credit_records_type_check check (type in ('purchase','export','generation'));

create function public.reserve_generation_credit(p_user_id uuid, p_request_id uuid, p_kind text, p_parent_job_id uuid default null, p_has_references boolean default false, p_consent_version text default null)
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
  if (select count(*) from public.generation_jobs where user_id = p_user_id and created_at >= day_start) >= limits.per_user_daily then raise exception 'generation_limit_user_daily'; end if;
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
  select * into consent_record from public.user_policy_consents
  where user_id = p_user_id and policy_type = 'ai_generation'
  order by accepted_at desc, policy_version desc limit 1;
  insert into public.generation_jobs(id,user_id,kind,parent_job_id,credit_cost,is_free_revision,has_references,consent_version,consented_at)
  values(p_request_id,p_user_id,p_kind,p_parent_job_id,price,free_revision,p_has_references,
    coalesce(consent_record.policy_version,p_consent_version),
    coalesce(consent_record.accepted_at,case when p_consent_version is not null then now() end)) returning * into job;
  if price > 0 then
    update public.credit_balances set balance = balance - price where user_id = p_user_id;
    insert into public.credit_ledger(user_id,amount,type,reason,generation_job_id) values(p_user_id,-price,'generation','generation_credit_reserved',job.id);
  end if;
  return job;
end; $$;

create function public.attach_generation_engine_job(p_user_id uuid, p_id uuid, p_engine_job_id text)
returns public.generation_jobs language plpgsql security invoker set search_path = public as $$
declare job public.generation_jobs%rowtype;
begin
  select * into job from public.generation_jobs where id = p_id and user_id = p_user_id for update;
  if not found then raise exception 'generation_not_found'; end if;
  if p_engine_job_id is null or length(p_engine_job_id) = 0 then raise exception 'invalid_engine_job_id'; end if;
  if job.engine_job_id is not null and job.engine_job_id <> p_engine_job_id then raise exception 'generation_request_conflict'; end if;
  update public.generation_jobs set engine_job_id = p_engine_job_id, status = case when status in ('reserved','reconciling') then 'running' else status end, updated_at = now() where id = job.id returning * into job;
  return job;
end; $$;

create function public.settle_generation_job(p_user_id uuid, p_id uuid, p_cost_usd numeric default null, p_unpriced_calls integer default null)
returns public.generation_jobs language plpgsql security invoker set search_path = public as $$
declare job public.generation_jobs%rowtype;
begin
  select * into job from public.generation_jobs where id = p_id and user_id = p_user_id for update;
  if not found then raise exception 'generation_not_found'; end if;
  if job.status in ('running','ready','reconciling') then
    update public.generation_jobs set status = 'settled', cost_usd = p_cost_usd, unpriced_calls = p_unpriced_calls, updated_at = now(), completed_at = now() where id = job.id returning * into job;
  end if;
  return job;
end; $$;

create function public.refund_generation_job(p_user_id uuid, p_id uuid, p_error_code text)
returns public.generation_jobs language plpgsql security invoker set search_path = public as $$
declare job public.generation_jobs%rowtype;
begin
  -- Same balance -> job lock order as reservation; serialize against account deletion.
  perform private.lock_account_writes(p_user_id);
  perform 1 from public.credit_balances where user_id = p_user_id for update;
  select * into job from public.generation_jobs where id = p_id and user_id = p_user_id for update;
  if not found then raise exception 'generation_not_found'; end if;
  if job.status not in ('settled','refunded') then
    if job.credit_cost > 0 then
      update public.credit_balances set balance = balance + job.credit_cost where user_id = p_user_id;
      insert into public.credit_ledger(user_id,amount,type,reason,generation_job_id) values(p_user_id,job.credit_cost,'generation','generation_failed_refund',job.id);
    end if;
    update public.generation_jobs set status = 'refunded', error_code = p_error_code, updated_at = now(), completed_at = now() where id = job.id returning * into job;
  end if;
  return job;
end; $$;
revoke all on function public.reserve_generation_credit(uuid,uuid,text,uuid,boolean,text), public.attach_generation_engine_job(uuid,uuid,text), public.settle_generation_job(uuid,uuid,numeric,integer), public.refund_generation_job(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.reserve_generation_credit(uuid,uuid,text,uuid,boolean,text), public.attach_generation_engine_job(uuid,uuid,text), public.settle_generation_job(uuid,uuid,numeric,integer), public.refund_generation_job(uuid,uuid,text) to service_role;

-- 계정 삭제를 문의 쓰기와 같은 advisory lock 으로 직렬화한다.
--
-- 20260805170000 이 문의 쓰기를 RPC 로 옮기면서 private.lock_account_writes() 를 도입했다.
-- 삭제 쪽도 같은 키를 잡아야 "작업 행을 넣었지만 아직 커밋하지 않은" 구간에 문의가 끼어드는
-- 경로가 닫힌다. 본문의 나머지는 20260805160000 과 같다.

create or replace function public.prepare_account_deletion(p_user_id uuid)
returns table (
  retention_subject_id uuid,
  archived_payment_count integer,
  archived_credit_record_count integer
)
language plpgsql
security invoker
set search_path = public, private
as $$
declare
  deletion_job private.account_deletion_jobs%rowtype;
  payment_count integer := 0;
  credit_record_count integer := 0;
  inquiry_count integer := 0;
begin
  if p_user_id is null then raise exception 'invalid_user_id'; end if;

  -- 문의 쓰기와 같은 키를 잡는다. 이 락 없이는 작업 행을 넣고 커밋하기 전에 들어온 문의가
  -- is_account_deletion_pending() 에 보이지 않아, 이관되지 않은 채 cascade 로 사라진다.
  perform private.lock_account_writes(p_user_id);

  if exists (select 1 from public.admin_profiles where user_id = p_user_id) then
    raise exception 'admin_account';
  end if;

  if exists (select 1 from public.generation_jobs where user_id = p_user_id and status in ('reserved','running','reconciling')) then raise exception 'pending_generation'; end if;

  if exists (
    select 1 from public.export_jobs
    where user_id = p_user_id and status = 'pending'
  ) then
    raise exception 'pending_export';
  end if;

  if exists (
    select 1 from public.payments
    where user_id = p_user_id and status = 'pending'
  ) then
    raise exception 'pending_payment';
  end if;

  insert into private.account_deletion_jobs (user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

  select * into deletion_job
  from private.account_deletion_jobs
  where user_id = p_user_id
  for update;

  -- 조기 반환보다 앞. 재시도에서도 남은 문의를 반드시 담는다.
  insert into private.legal_inquiry_records (
    source_inquiry_id,
    retention_subject_id,
    category,
    title,
    status,
    messages,
    opened_at,
    last_activity_at,
    retention_expires_at
  )
  select
    i.id,
    deletion_job.retention_subject_id,
    i.category,
    i.title,
    i.status,
    coalesce(thread.messages, '[]'::jsonb),
    i.created_at,
    greatest(i.updated_at, coalesce(thread.last_message_at, i.updated_at)),
    greatest(i.updated_at, coalesce(thread.last_message_at, i.updated_at)) + interval '3 years'
  from public.inquiries i
  left join lateral (
    select
      jsonb_agg(
        jsonb_build_object('author', m.author, 'body', m.body, 'created_at', m.created_at)
        order by m.created_at
      ) as messages,
      max(m.created_at) as last_message_at
    from public.inquiry_messages m
    where m.inquiry_id = i.id
  ) thread on true
  where i.user_id = p_user_id
  on conflict (source_inquiry_id) do nothing;

  get diagnostics inquiry_count = row_count;

  -- inquiry_messages 는 cascade 로 함께 지워진다.
  delete from public.inquiries where user_id = p_user_id;

  if inquiry_count > 0 then
    -- 재시도에서 추가로 담긴 건수를 덮어쓰지 않고 누적한다.
    update private.account_deletion_jobs
    set archived_inquiry_count = archived_inquiry_count + inquiry_count
    where user_id = p_user_id
    returning * into deletion_job;
  end if;

  if deletion_job.status in ('prepared', 'completed') then
    return query select
      deletion_job.retention_subject_id,
      deletion_job.archived_payment_count,
      deletion_job.archived_credit_record_count;
    return;
  end if;

  insert into private.legal_payment_records (
    source_payment_id,
    retention_subject_id,
    order_id,
    provider,
    provider_payment_id,
    payment_key,
    amount,
    credits,
    status,
    purchased_at,
    last_status_at,
    retention_expires_at
  )
  select
    p.id,
    deletion_job.retention_subject_id,
    p.order_id,
    p.provider,
    p.provider_payment_id,
    p.payment_key,
    p.amount,
    p.credits,
    p.status,
    p.created_at,
    p.updated_at,
    greatest(p.created_at, p.updated_at) + interval '5 years'
  from public.payments p
  where p.user_id = p_user_id
    and p.status in ('paid', 'canceled')
  on conflict (source_payment_id) do nothing;

  get diagnostics payment_count = row_count;

  -- Preserve generation evidence even without a paid purchase.
  if true then
    insert into private.legal_credit_records (
      source_ledger_id,
      retention_subject_id,
      source_payment_id,
      amount,
      type,
      reason,
      occurred_at,
      retention_expires_at
    )
    select
      ledger.id,
      deletion_job.retention_subject_id,
      ledger.payment_id,
      ledger.amount,
      ledger.type,
      ledger.reason,
      ledger.created_at,
      ledger.created_at + interval '5 years'
    from public.credit_ledger ledger
    where ledger.user_id = p_user_id
      and ledger.type in ('purchase', 'export', 'generation')
    on conflict (source_ledger_id) do nothing;

    get diagnostics credit_record_count = row_count;
  end if;

  delete from public.credit_ledger where user_id = p_user_id;
  delete from public.credit_code_redemptions where user_id = p_user_id;
  delete from public.generation_jobs where user_id = p_user_id;
  delete from public.export_jobs where user_id = p_user_id;
  delete from public.payments where user_id = p_user_id;
  delete from public.credit_balances where user_id = p_user_id;
  delete from public.user_policy_consents where user_id = p_user_id;
  delete from public.profiles where user_id = p_user_id;

  update private.account_deletion_jobs
  set
    status = 'prepared',
    archived_payment_count = payment_count,
    archived_credit_record_count = credit_record_count,
    prepared_at = now()
  where user_id = p_user_id
  returning * into deletion_job;

  return query select
    deletion_job.retention_subject_id,
    deletion_job.archived_payment_count,
    deletion_job.archived_credit_record_count;
end;
$$;

-- Add operator Telegram notifications for newly opened inquiries and user follow-ups.
-- Inquiry bodies and titles stay out of the ops payload; the event carries only identifiers,
-- category metadata, and an internal admin link.

alter table public.ops_events
  drop constraint if exists ops_events_event_type_check;

alter table public.ops_events
  add constraint ops_events_event_type_check
  check (event_type in (
    'generation.failed',
    'generation.limit_reached',
    'generation.reconcile_needed',
    'export.enqueue_failed',
    'export.failed',
    'export.watchdog_timeout',
    'export.failure_spike',
    'billing.webhook_rejected',
    'billing.webhook_processing_failed',
    'billing.refund_failed',
    'runtime.health_failed',
    'admin.template_published',
    'inquiry.created',
    'inquiry.user_replied',
    'ops.daily_summary'
  ));

create or replace function public.enqueue_ops_event(
  p_event_id text,
  p_event_type text,
  p_severity text,
  p_source text,
  p_entity_kind text,
  p_entity_id text,
  p_payload jsonb,
  p_dedupe_key text,
  p_occurred_at timestamptz
)
returns text
language plpgsql
security invoker
set search_path = public, pg_catalog
as $$
declare
  inserted boolean;
begin
  if p_event_type is null or p_event_type not in (
    'generation.failed',
    'generation.limit_reached',
    'generation.reconcile_needed',
    'export.enqueue_failed',
    'export.failed',
    'export.watchdog_timeout',
    'export.failure_spike',
    'billing.webhook_rejected',
    'billing.webhook_processing_failed',
    'billing.refund_failed',
    'runtime.health_failed',
    'admin.template_published',
    'inquiry.created',
    'inquiry.user_replied',
    'ops.daily_summary'
  ) then
    raise exception 'invalid_ops_event_type';
  end if;

  if p_entity_kind is not null and p_entity_kind not in ('export_job', 'payment', 'template', 'runtime', 'inquiry') then
    raise exception 'invalid_ops_entity_kind';
  end if;

  if p_severity is null or p_severity not in ('P1', 'P2', 'P3') then
    raise exception 'invalid_ops_severity';
  end if;

  if p_source is null or p_source not in ('export', 'billing', 'runtime', 'admin', 'ops') then
    raise exception 'invalid_ops_source';
  end if;

  insert into public.ops_events (
    event_id, event_type, severity, source, entity_kind, entity_id, payload, dedupe_key, occurred_at
  ) values (
    p_event_id,
    p_event_type,
    p_severity,
    p_source,
    p_entity_kind,
    p_entity_id,
    coalesce(p_payload, '{}'::jsonb),
    p_dedupe_key,
    p_occurred_at
  )
  on conflict (event_id) do nothing;

  inserted := found;

  insert into public.ops_notification_deliveries (event_id, channel)
  values (p_event_id, 'telegram')
  on conflict (event_id, channel) do nothing;

  return case when inserted then 'inserted' else 'duplicate' end;
end;
$$;

revoke all on function public.enqueue_ops_event(text, text, text, text, text, text, jsonb, text, timestamptz)
from public, anon, authenticated;
grant execute on function public.enqueue_ops_event(text, text, text, text, text, text, jsonb, text, timestamptz)
to service_role;
