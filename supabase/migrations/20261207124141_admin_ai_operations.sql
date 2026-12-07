-- Service-role only; every mutation is audited in the same transaction.
alter table public.ops_events drop constraint ops_events_event_type_check;
alter table public.ops_events add constraint ops_events_event_type_check check (event_type in (
  'engine.queue_paused','engine.cost_limit','generation.failed','generation.limit_reached','generation.reconcile_needed',
  'export.enqueue_failed','export.failed','export.watchdog_timeout','export.failure_spike',
  'billing.webhook_rejected','billing.webhook_processing_failed','billing.refund_failed','runtime.health_failed',
  'admin.template_published','inquiry.created','inquiry.user_replied','ops.daily_summary'
));
alter table public.generation_limits
  add column allowlist_enabled boolean not null default true,
  add column allowlist uuid[] not null default '{}',
  add column daily_cost_usd numeric not null default 10 check (daily_cost_usd >= 0);
alter table public.generation_jobs add column cleanup_state text check (cleanup_state in ('pending','failed','deleted'));
create table public.ai_admin_audit (
  id uuid primary key default gen_random_uuid(), actor_id uuid not null,
  operation text not null, job_id uuid, details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.ai_admin_audit enable row level security;
revoke all on public.ai_admin_audit from public, anon, authenticated;
grant select, insert on public.ai_admin_audit to service_role;

-- Keep the existing reservation/credit locks and enforce the new gates under
-- that same global lock. A missing settings row is an error, never an open gate.
alter function public.reserve_generation_credit(uuid,uuid,text,uuid,boolean,text) rename to reserve_generation_credit_before_ops;
create function public.reserve_generation_credit(p_user_id uuid, p_request_id uuid, p_kind text, p_parent_job_id uuid default null, p_has_references boolean default false, p_consent_version text default null)
returns public.generation_jobs language plpgsql security invoker set search_path = public, private as $$
declare limits public.generation_limits%rowtype; job public.generation_jobs%rowtype;
begin
  perform private.lock_account_writes(p_user_id);
  perform pg_advisory_xact_lock(hashtext('generation_global'));
  -- Replay the original reservation before mutable admission gates. Preserve
  -- ownership/operation checks so a guessed UUID cannot disclose another job.
  select * into job from public.generation_jobs where id = p_request_id;
  if found then
    if job.user_id is distinct from p_user_id or job.kind is distinct from p_kind or job.parent_job_id is distinct from p_parent_job_id then raise exception 'generation_request_conflict'; end if;
    return job;
  end if;
  select * into strict limits from public.generation_limits where id;
  if not limits.enabled then raise exception 'generation_disabled'; end if;
  if limits.allowlist_enabled and not (p_user_id = any(limits.allowlist)) and not exists(select 1 from public.admin_profiles where user_id = p_user_id and role = 'admin') then raise exception 'generation_not_allowlisted'; end if;
  if p_parent_job_id is not null and exists(select 1 from public.generation_jobs where id = p_parent_job_id and cleanup_state is not null) then raise exception 'generation_parent_not_found'; end if;
  if coalesce((select sum(cost_usd) from public.generation_jobs where created_at >= (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')),0) >= limits.daily_cost_usd then raise exception 'generation_limit_cost'; end if;
  return public.reserve_generation_credit_before_ops(p_user_id,p_request_id,p_kind,p_parent_job_id,p_has_references,p_consent_version);
end; $$;
revoke all on function public.reserve_generation_credit(uuid,uuid,text,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.reserve_generation_credit(uuid,uuid,text,uuid,boolean,text) to service_role;
-- The legacy helper remains service-role only, like the underlying credit tables.

create function public.admin_update_ai_settings(p_actor uuid, p_settings jsonb, p_expected jsonb)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare old public.generation_limits%rowtype; new public.generation_limits%rowtype;
begin
  if not exists(select 1 from public.admin_profiles where user_id=p_actor and role='admin') then raise exception 'admin_required'; end if;
  perform pg_advisory_xact_lock(hashtext('generation_global'));
  select * into strict old from public.generation_limits where id for update;
  if to_jsonb(old) - 'id' <> p_expected then raise exception 'settings_conflict'; end if;
  new := jsonb_populate_record(old,p_settings);
  update public.generation_limits set enabled=new.enabled, allowlist_enabled=new.allowlist_enabled, allowlist=new.allowlist,
    per_user_active=new.per_user_active, per_user_daily=new.per_user_daily, global_active=new.global_active, global_daily=new.global_daily,
    generate_cost=new.generate_cost, revision_cost=new.revision_cost, free_revisions_per_job=new.free_revisions_per_job, daily_cost_usd=new.daily_cost_usd where id;
  insert into public.ai_admin_audit(actor_id,operation,details) values(p_actor,'settings.updated',jsonb_build_object('before',to_jsonb(old)-'id','after',to_jsonb(new)-'id'));
  if old.enabled and not new.enabled then
    perform public.enqueue_ops_event('engine.queue_paused:admin_kill_switch:' || floor(extract(epoch from now())/900)::text,
      'engine.queue_paused','P1','runtime',null,null,
      '{"summary":"AI 이미지 생성이 중단되었습니다","details":{"reason":"admin_kill_switch"},"adminPath":"/admin/ai"}'::jsonb,
      'engine.queue_paused:admin_kill_switch:' || floor(extract(epoch from now())/900)::text,now());
  end if;
  return to_jsonb(new)-'id';
end; $$;

create function public.admin_claim_ai_cleanup(p_actor uuid,p_job uuid)
returns public.generation_jobs language plpgsql security invoker set search_path = public as $$
declare job public.generation_jobs%rowtype;
begin
  if not exists(select 1 from public.admin_profiles where user_id=p_actor and role='admin') then raise exception 'admin_required'; end if;
  perform pg_advisory_xact_lock(hashtext('generation_global'));
  select * into strict job from public.generation_jobs where id=p_job for update;
  if job.kind <> 'generate' or job.engine_job_id is null or job.status not in ('settled','refunded') or (job.cleanup_state = 'pending' and job.updated_at > now() - interval '15 minutes')
    or exists(select 1 from public.generation_jobs where parent_job_id=p_job and status not in ('settled','refunded')) then raise exception 'cleanup_conflict'; end if;
  if job.cleanup_state='deleted' then return job; end if;
  update public.generation_jobs set cleanup_state='pending',updated_at=now() where id=p_job returning * into job;
  insert into public.ai_admin_audit(actor_id,operation,job_id) values(p_actor,'cleanup.requested',p_job);
  return job;
end; $$;
create function public.admin_finish_ai_cleanup(p_actor uuid,p_job uuid,p_success boolean)
returns void language plpgsql security invoker set search_path=public as $$
begin
  if not exists(select 1 from public.admin_profiles where user_id=p_actor and role='admin') then raise exception 'admin_required'; end if;
  update public.generation_jobs set cleanup_state=case when p_success then 'deleted' else 'failed' end, updated_at=now() where id=p_job and cleanup_state='pending';
  if not found then raise exception 'cleanup_conflict'; end if;
  if p_success then update public.generation_jobs set cleanup_state='deleted',updated_at=now() where parent_job_id=p_job; end if;
  insert into public.ai_admin_audit(actor_id,operation,job_id) values(p_actor,case when p_success then 'cleanup.completed' else 'cleanup.failed' end,p_job);
end; $$;
revoke all on function public.admin_update_ai_settings(uuid,jsonb,jsonb),public.admin_claim_ai_cleanup(uuid,uuid),public.admin_finish_ai_cleanup(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.admin_update_ai_settings(uuid,jsonb,jsonb),public.admin_claim_ai_cleanup(uuid,uuid),public.admin_finish_ai_cleanup(uuid,uuid,boolean) to service_role;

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
    'engine.queue_paused','engine.cost_limit','generation.failed',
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

-- Persist the alert at the point the observed threshold is reached, without
-- waiting for the next user to receive a rejected request.
create function public.alert_ai_daily_threshold()
returns trigger language plpgsql security invoker set search_path=public as $$
declare limits public.generation_limits%rowtype; reason text; event_id text;
  day_start timestamptz := date_trunc('day',now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
begin
  select * into strict limits from public.generation_limits where id;
  if (select count(*) from public.generation_jobs where created_at >= day_start) >= limits.global_daily then reason := 'global_daily'; end if;
  if coalesce((select sum(cost_usd) from public.generation_jobs where created_at >= day_start),0) >= limits.daily_cost_usd then reason := 'daily_cost'; end if;
  if reason is not null then
    event_id := 'engine.cost_limit:' || reason || ':' || floor(extract(epoch from now())/900)::text;
    perform public.enqueue_ops_event(event_id,'engine.cost_limit','P1','runtime',null,null,
      jsonb_build_object('summary','AI 일일·비용 상한에 도달했습니다','details',jsonb_build_object('reason',reason),'adminPath','/admin/ai'),event_id,now());
  end if;
  return new;
end; $$;
revoke all on function public.alert_ai_daily_threshold() from public,anon,authenticated;
grant execute on function public.alert_ai_daily_threshold() to service_role;
create trigger generation_daily_threshold after insert or update of cost_usd on public.generation_jobs for each row execute function public.alert_ai_daily_threshold();
