alter table public.export_jobs add column charge_kind text;
update public.export_jobs set charge_kind = case when credit_cost = 0 then 'daily_free' else 'credit' end;
alter table public.export_jobs alter column charge_kind set not null,
  add constraint export_charge_kind check (
    (charge_kind in ('daily_free','reward') and credit_cost = 0)
    or (charge_kind = 'credit' and credit_cost > 0)
  );

create table public.reward_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  ad_unit text not null,
  state text not null default 'pending' check (state in ('pending','earned','reserved','consumed','expired')),
  expires_at timestamptz not null default (now() + interval '15 minutes'),
  transaction_id text unique,
  -- Account cleanup deletes jobs before removing auth.users.
  bound_export_job_id uuid unique references public.export_jobs on delete cascade,
  earned_at timestamptz,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index reward_attempts_owner on public.reward_attempts(user_id);
alter table public.reward_attempts enable row level security;
revoke all on public.reward_attempts from public, anon, authenticated, service_role;
grant select, insert(user_id,ad_unit) on public.reward_attempts to service_role;

create function private.guard_reward_write() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.lock_account_writes(new.user_id);
  if exists (select from private.account_deletion_jobs where user_id = new.user_id) then
    raise exception 'account_deleting';
  end if;
  -- Existing jobs must be able to finish or release even after a hold.
  if tg_op = 'UPDATE' and old.state = 'reserved' and new.state in ('consumed','earned') then
    return new;
  end if;
  if (select billing_hold from public.credit_balances where user_id = new.user_id for update) then
    raise exception 'billing_hold';
  end if;
  return new;
end;
$$;
create trigger guard_reward before insert or update on public.reward_attempts
for each row execute function private.guard_reward_write();

create function public.mark_reward_attempt_earned(
  p_attempt_id uuid, p_transaction_id text, p_ad_unit text, p_now timestamptz
) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a public.reward_attempts;
begin
  select * into a from public.reward_attempts where id = p_attempt_id and ad_unit = p_ad_unit for update;
  if not found or nullif(trim(p_transaction_id),'') is null then return false; end if;
  if a.transaction_id is not null then return a.transaction_id = p_transaction_id; end if;
  if a.state <> 'pending' or p_now is null or a.expires_at <= p_now then return false; end if;
  update public.reward_attempts set state = 'earned', transaction_id = p_transaction_id,
    earned_at = p_now where id = a.id;
  return true;
exception when unique_violation then return false;
end;
$$;

-- Lock the job first, matching the terminal status trigger.
create function public.consume_reward_attempt_for_export(
  p_attempt_id uuid, p_user_id uuid, p_export_job_id uuid, p_now timestamptz
) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  job_status text;
  a public.reward_attempts;
begin
  select status into job_status from public.export_jobs where id = p_export_job_id
    and user_id = p_user_id and charge_kind = 'reward' for update;
  if not found then return false; end if;
  select * into a from public.reward_attempts where id = p_attempt_id and user_id = p_user_id for update;
  if not found then return false; end if;
  if a.state in ('reserved','consumed') then return a.bound_export_job_id = p_export_job_id; end if;
  if job_status <> 'pending' or a.state <> 'earned' or p_now is null or a.expires_at <= p_now then
    return false;
  end if;
  update public.reward_attempts set state = 'reserved', bound_export_job_id = p_export_job_id where id = a.id;
  return true;
exception when unique_violation then return false;
end;
$$;

create function public.release_reward_attempt_on_failure(p_attempt_id uuid, p_export_job_id uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.reward_attempts set state = 'earned', bound_export_job_id = null,
    expires_at = greatest(expires_at, now() + interval '15 minutes')
    where id = p_attempt_id and bound_export_job_id = p_export_job_id and state = 'reserved'
      and exists (select from public.export_jobs where id = p_export_job_id and status = 'failed');
  return found;
end;
$$;

create function private.finish_reward_export() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.status = 'succeeded' then
    update public.reward_attempts set state = 'consumed', consumed_at = now()
      where bound_export_job_id = new.id and state = 'reserved';
    if not found then raise exception 'reward_not_reserved'; end if;
  elsif new.status = 'failed' then
    perform public.release_reward_attempt_on_failure(id, new.id)
      from public.reward_attempts where bound_export_job_id = new.id;
  end if;
  return new;
end;
$$;
create trigger finish_reward after update of status on public.export_jobs
for each row when (new.charge_kind = 'reward' and old.status is distinct from new.status)
execute function private.finish_reward_export();

revoke all on function private.guard_reward_write(), private.finish_reward_export(),
  public.mark_reward_attempt_earned(uuid,text,text,timestamptz),
  public.consume_reward_attempt_for_export(uuid,uuid,uuid,timestamptz),
  public.release_reward_attempt_on_failure(uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_reward_attempt_earned(uuid,text,text,timestamptz),
  public.consume_reward_attempt_for_export(uuid,uuid,uuid,timestamptz),
  public.release_reward_attempt_on_failure(uuid,uuid) to service_role;

-- Preserve the web reservation and quota contracts from 20261207134805.
create or replace function public.reserve_export_credit(
  p_user_id uuid,
  p_platform text,
  p_export_mode text,
  p_input_file_count integer,
  p_input_bytes bigint,
  p_referenced_asset_bytes bigint default 0,
  p_referenced_asset_file_count integer default 0
)
returns table (export_job_id uuid, balance integer)
language plpgsql
security invoker
set search_path = public, extensions, pg_catalog
as $$
declare
  current_balance integer;
  next_balance integer;
  new_job_id uuid;
  next_export_number bigint;
  opaque_user_key text;
  generated_application_id text;
  generated_theme_identifier text;
  stale_refund integer := 0;
  free_used integer;
  daily_limit integer;
  overflow text;
  price integer := 1;
  kst_day_start timestamptz := date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
begin
  if p_user_id is null then raise exception 'invalid_user'; end if;
  if p_platform not in ('android', 'ios') then raise exception 'invalid_export_platform'; end if;
  if p_platform = 'android' and p_export_mode not in ('project', 'apk', 'apk-zip') then raise exception 'invalid_export_mode'; end if;
  if p_platform = 'ios' and p_export_mode not in ('theme-zip', 'ktheme') then raise exception 'invalid_export_mode'; end if;
  if p_input_file_count < 0 or p_input_file_count > 500 then raise exception 'invalid_export_file_count'; end if;
  if p_input_bytes < 0 or p_input_bytes > 52428800 then raise exception 'invalid_export_input_size'; end if;
  if p_referenced_asset_bytes < 0 or p_referenced_asset_bytes > 209715200 then raise exception 'invalid_export_referenced_size'; end if;
  if p_referenced_asset_file_count < 0 or p_referenced_asset_file_count > 300 then raise exception 'invalid_export_referenced_file_count'; end if;
  if p_input_bytes + p_referenced_asset_bytes > 209715200 then raise exception 'invalid_export_logical_size'; end if;

  insert into public.credit_balances (user_id, balance)
  values (p_user_id, 0)
  on conflict (user_id) do nothing;

  select cb.balance into current_balance
  from public.credit_balances cb
  where cb.user_id = p_user_id
  for update;

  with stale_jobs as (
    update public.export_jobs
    set
      status = 'failed',
      stage = 'failed',
      error_code = 'export_reservation_expired',
      error = '중단된 내보내기 작업의 크레딧이 자동 복구되었습니다.',
      completed_at = now(),
      duration_ms = least(2147483647, greatest(0, floor(extract(epoch from (now() - created_at)) * 1000)))::integer
    where user_id = p_user_id
      and status = 'pending'
      and created_at < now() - interval '10 minutes'
      and (
        enqueue_state in ('reserved', 'uploading')
        or (enqueue_state = 'input_ready' and input_completed_at is null)
      )
    returning id, credit_cost
  ), refunded as (
    insert into public.credit_ledger (user_id, amount, type, reason, export_job_id)
    select p_user_id, credit_cost, 'export', 'export_reservation_expired_refund', id
    from stale_jobs where credit_cost > 0
    returning amount
  )
  select coalesce(sum(amount), 0)::integer into stale_refund
  from refunded;

  if stale_refund > 0 then
    update public.credit_balances as cb
    set balance = cb.balance + stale_refund
    where cb.user_id = p_user_id
    returning cb.balance into current_balance;
  end if;

  if exists (
    select 1
    from public.export_jobs ej
    where ej.user_id = p_user_id
      and ej.status = 'pending'
  ) then
    raise exception 'export_already_in_progress';
  end if;

  select daily_free_exports, overflow_mode into strict daily_limit, overflow
  from public.export_limits where id = true;
  select count(*) into free_used from public.export_jobs
  where user_id = p_user_id and charge_kind = 'daily_free' and status <> 'failed'
    and created_at >= kst_day_start;
  if free_used < daily_limit then
    price := 0;
  elsif overflow = 'block' then
    raise exception 'export_daily_limit';
  elsif current_balance < 1 then
    raise exception 'insufficient_credits';
  end if;

  select coalesce(max(ej.export_number), 0) + 1
  into next_export_number
  from public.export_jobs ej
  where ej.user_id = p_user_id
    and ej.platform = p_platform;

  opaque_user_key := substring(encode(digest(convert_to(p_user_id::text, 'UTF8'), 'sha256'), 'hex') from 1 for 16);

  if p_platform = 'android' then
    generated_application_id := 'com.kakao.talk.theme.u'
      || opaque_user_key
      || '.e'
      || lpad(next_export_number::text, 6, '0');
  else
    generated_theme_identifier := 'com.kakao.talk.theme.u'
      || opaque_user_key
      || '.i'
      || lpad(next_export_number::text, 6, '0');
  end if;

  insert into public.export_jobs (
    user_id, platform, export_mode, export_number, application_id, theme_identifier,
    status, stage, credit_cost, charge_kind, input_file_count, input_bytes,
    referenced_asset_bytes, referenced_asset_file_count, started_at
  ) values (
    p_user_id, p_platform, p_export_mode, next_export_number, generated_application_id, generated_theme_identifier,
    'pending', 'queued', price, case when price = 0 then 'daily_free' else 'credit' end, p_input_file_count, p_input_bytes,
    p_referenced_asset_bytes, p_referenced_asset_file_count, now()
  ) returning id into new_job_id;

  next_balance := current_balance;
  if price > 0 then
    update public.credit_balances as cb set balance = cb.balance - price
    where cb.user_id = p_user_id returning cb.balance into next_balance;
    insert into public.credit_ledger (user_id, amount, type, reason, export_job_id)
    values (p_user_id, -price, 'export', 'export_credit_reserved', new_job_id);
  end if;

  return query select new_job_id, next_balance;
end;
$$;

create or replace function public.get_export_quota(p_user_id uuid)
returns table (used integer, "limit" integer, remaining integer, resets_at timestamptz, overflow_mode text)
language sql stable security invoker set search_path = public, pg_catalog
as $$
  with day as (
    select date_trunc('day', now() at time zone 'Asia/Seoul') as kst_start
  ), usage as (
    select count(*)::integer as used from public.export_jobs, day
    where user_id = p_user_id and charge_kind = 'daily_free' and status <> 'failed'
      and created_at >= (kst_start at time zone 'Asia/Seoul')
  )
  select usage.used, el.daily_free_exports, greatest(0, el.daily_free_exports - usage.used),
    (day.kst_start + interval '1 day') at time zone 'Asia/Seoul', el.overflow_mode
  from public.export_limits el, usage, day where el.id = true;
$$;
revoke all on function public.get_export_quota(uuid) from public, anon, authenticated;
grant execute on function public.get_export_quota(uuid) to service_role;
