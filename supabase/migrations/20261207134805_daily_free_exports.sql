-- Quota decisions run under the existing per-user balance lock.
alter table public.export_jobs drop constraint export_jobs_credit_cost_check;
alter table public.export_jobs add constraint export_jobs_credit_cost_check check (credit_cost >= 0);
create table public.export_limits (
  id boolean primary key default true check (id = true),
  daily_free_exports integer not null default 1 check (daily_free_exports >= 0),
  overflow_mode text not null default 'credit' check (overflow_mode in ('credit', 'block')),
  updated_at timestamptz not null default now()
);
insert into public.export_limits (id) values (true);
alter table public.export_limits enable row level security;
revoke all on public.export_limits from public, anon, authenticated;
grant all on public.export_limits to service_role;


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
  where user_id = p_user_id and credit_cost = 0 and status <> 'failed'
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
    status, stage, credit_cost, input_file_count, input_bytes,
    referenced_asset_bytes, referenced_asset_file_count, started_at
  ) values (
    p_user_id, p_platform, p_export_mode, next_export_number, generated_application_id, generated_theme_identifier,
    'pending', 'queued', price, p_input_file_count, p_input_bytes,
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

create or replace function public.fail_export_job(
  p_user_id uuid,
  p_export_job_id uuid,
  p_error_code text,
  p_error_message text,
  p_duration_ms integer
)
returns integer
language plpgsql
security invoker
set search_path = public, pg_catalog
as $$
declare
  job_row public.export_jobs%rowtype;
  next_balance integer;
begin
  select * into job_row
  from public.export_jobs
  where id = p_export_job_id
    and user_id = p_user_id
  for update;

  if not found then raise exception 'export_job_not_found'; end if;

  if job_row.status = 'failed' then
    select balance into next_balance from public.credit_balances where user_id = p_user_id;
    return coalesce(next_balance, 0);
  end if;

  if job_row.status <> 'pending' then raise exception 'export_job_not_pending'; end if;

  update public.export_jobs
  set
    status = 'failed',
    stage = 'failed',
    error_code = left(coalesce(nullif(p_error_code, ''), 'export_failed'), 80),
    error = left(coalesce(nullif(p_error_message, ''), '내보내기 작업에 실패했습니다.'), 500),
    duration_ms = greatest(0, p_duration_ms),
    completed_at = now()
  where id = p_export_job_id;

  if job_row.credit_cost > 0 then
  update public.credit_balances
  set balance = balance + job_row.credit_cost
  where user_id = p_user_id
  returning public.credit_balances.balance into next_balance;

  insert into public.credit_ledger (user_id, amount, type, reason, export_job_id)
  values (p_user_id, job_row.credit_cost, 'export', 'export_credit_refund', p_export_job_id);
  else
    select cb.balance into next_balance from public.credit_balances cb where cb.user_id = p_user_id;
  end if;

  return coalesce(next_balance, 0);
end;
$$;

create or replace function public.cancel_export_job(
  p_user_id uuid,
  p_export_job_id uuid,
  p_duration_ms integer
)
returns table (transitioned boolean, status text, balance integer)
language plpgsql
security invoker
set search_path = public, pg_catalog
as $$
declare
  job_row public.export_jobs%rowtype;
  next_balance integer;
begin
  select * into job_row
  from public.export_jobs
  where id = p_export_job_id
    and user_id = p_user_id
  for update;

  if not found then
    raise exception 'export_job_not_found';
  end if;

  if job_row.status <> 'pending' then
    select cb.balance into next_balance
    from public.credit_balances cb
    where cb.user_id = p_user_id;
    return query select false, job_row.status, coalesce(next_balance, 0);
    return;
  end if;

  update public.export_jobs
  set
    cancel_requested_at = coalesce(cancel_requested_at, now()),
    status = 'failed',
    stage = 'failed',
    enqueue_state = 'settled',
    error_code = 'build_cancelled',
    error = '내보내기 작업이 취소되었습니다.',
    duration_ms = least(2147483647, greatest(0, coalesce(nullif(p_duration_ms, 0)::numeric, floor(extract(epoch from (now() - job_row.created_at)) * 1000))))::integer,
    completed_at = now()
  where id = p_export_job_id;

  if job_row.credit_cost > 0 then
  update public.credit_balances
  set balance = public.credit_balances.balance + job_row.credit_cost
  where user_id = p_user_id
  returning public.credit_balances.balance into next_balance;

  insert into public.credit_ledger (user_id, amount, type, reason, export_job_id)
  values (p_user_id, job_row.credit_cost, 'export', 'export_cancelled_refund', p_export_job_id);
  else
    select cb.balance into next_balance from public.credit_balances cb where cb.user_id = p_user_id;
  end if;

  return query select true, 'failed'::text, coalesce(next_balance, 0);
end;
$$;

-- fail_export_job_if_pending delegates to fail_export_job and inherits its zero-cost guard.


create or replace function public.get_export_quota(p_user_id uuid)
returns table (used integer, "limit" integer, remaining integer, resets_at timestamptz, overflow_mode text)
language sql stable security invoker set search_path = public, pg_catalog
as $$
  with day as (
    select date_trunc('day', now() at time zone 'Asia/Seoul') as kst_start
  ), usage as (
    select count(*)::integer as used from public.export_jobs, day
    where user_id = p_user_id and credit_cost = 0 and status <> 'failed'
      and created_at >= (kst_start at time zone 'Asia/Seoul')
  )
  select usage.used, el.daily_free_exports, greatest(0, el.daily_free_exports - usage.used),
    (day.kst_start + interval '1 day') at time zone 'Asia/Seoul', el.overflow_mode
  from public.export_limits el, usage, day where el.id = true;
$$;
revoke all on function public.get_export_quota(uuid) from public, anon, authenticated;
grant execute on function public.get_export_quota(uuid) to service_role;
