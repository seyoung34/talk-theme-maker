create table public.play_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  app_user_id uuid unique not null default gen_random_uuid()
);

create table public.billing_provider_events (
  provider text not null,
  environment text not null,
  event_id text not null,
  received_at timestamptz not null default now(),
  state text not null,
  transaction_id text,
  app_user_id uuid,
  product_id text,
  reason_code text,
  retry_at timestamptz,
  last_error text,
  primary key (provider, environment, event_id)
);

create table public.play_purchases (
  id uuid primary key default gen_random_uuid(),
  app_id text not null,
  environment text not null check (environment in ('PRODUCTION','SANDBOX')),
  store text not null check (store = 'PLAY_STORE'),
  transaction_id text not null,
  user_id uuid references auth.users(id) on delete set null,
  sku text not null,
  units integer not null check (units in (1,2,5)),
  price numeric not null check (price > 0),
  currency text not null,
  state text not null check (state in ('pending','granted','reversed')),
  granted_at timestamptz,
  reversed_at timestamptz,
  unrecovered_units integer not null default 0 check (unrecovered_units between 0 and units),
  unique (app_id, environment, store, transaction_id)
);

create index play_unrecovered_by_user on public.play_purchases(user_id) where unrecovered_units > 0;

create table public.play_ledger_effects (
  purchase_id uuid not null references public.play_purchases,
  effect text not null check (effect in ('purchase','refund')),
  ledger_id uuid unique references public.credit_ledger on delete set null deferrable initially deferred,
  primary key (purchase_id, effect)
);

alter table public.play_users enable row level security;
alter table public.billing_provider_events enable row level security;
alter table public.play_purchases enable row level security;
alter table public.play_ledger_effects enable row level security;

revoke all on public.play_users, public.billing_provider_events, public.play_purchases,
  public.play_ledger_effects from public, anon, authenticated;
grant select, insert on public.play_users to service_role;
grant select, insert, update on public.billing_provider_events, public.play_purchases,
  public.play_ledger_effects to service_role;

create function public.apply_play_purchase(
  p_environment text, p_event_id text, p_app_id text, p_transaction_id text,
  p_app_user_id uuid, p_sku text, p_price numeric, p_currency text, p_effect text,
  p_reason_code text default null
) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare
  owner_id uuid;
  reason text := p_reason_code;
  purchase public.play_purchases;
  available integer;
  delta integer;
  missing integer := 0;
  entry_id uuid := gen_random_uuid();
  result text := 'processed';
  units_count integer := case p_sku when 'talktheme_credit_1' then 1
    when 'talktheme_credit_2' then 2 when 'talktheme_credit_5' then 5 end;
begin
  insert into public.billing_provider_events as e
    (provider, environment, event_id, state, transaction_id, app_user_id, product_id)
    values ('revenuecat', p_environment, p_event_id, 'received', p_transaction_id, p_app_user_id, p_sku)
    on conflict (provider, environment, event_id) do update set
      state = 'received', transaction_id = excluded.transaction_id, app_user_id = excluded.app_user_id,
      product_id = excluded.product_id, last_error = null, retry_at = null
    where e.state not in ('processed','ignored');
  if not found then return 'duplicate'; end if;

  <<settle>>
  begin
    if reason is not null then
      result := case when reason in ('test','transfer','other_store') then 'ignored' else 'review' end;
      exit settle;
    end if;
    select user_id into owner_id from public.play_users where app_user_id = p_app_user_id;
    if owner_id is null or units_count is null or p_effect is null or p_effect not in ('purchase','refund')
       or nullif(trim(p_transaction_id),'') is null or nullif(trim(p_app_id),'') is null
       or p_price is null or p_price <= 0 or p_currency is null or p_currency !~ '^[A-Z]{3}$' then
      result := 'review';
      reason := case when owner_id is null then 'unknown_user' when units_count is null then 'unknown_product'
        else 'invalid_purchase' end;
      exit settle;
    end if;

    perform private.lock_account_writes(owner_id);
    if exists (select 1 from private.account_deletion_jobs where user_id = owner_id) then
      result := 'review';
      reason := 'account_deleting';
      exit settle;
    end if;
    perform 1 from public.play_users where app_user_id = p_app_user_id and user_id = owner_id for share;
    if not found then
      result := 'review';
      reason := 'unknown_user';
      exit settle;
    end if;

    insert into public.play_purchases(app_id, environment, store, transaction_id, user_id, sku, units, price, currency, state)
      values (p_app_id, p_environment, 'PLAY_STORE', p_transaction_id, owner_id, p_sku, units_count, p_price, p_currency, 'pending')
      on conflict do nothing;
    select * into strict purchase from public.play_purchases
      where app_id = p_app_id and environment = p_environment and store = 'PLAY_STORE'
        and transaction_id = p_transaction_id for update;
    if purchase.user_id is distinct from owner_id or purchase.sku <> p_sku
       or purchase.price <> p_price or purchase.currency <> p_currency then
      reason := case when purchase.user_id is distinct from owner_id then 'owner_mismatch'
        when purchase.sku <> p_sku then 'product_mismatch' else 'amount_mismatch' end;
      result := 'review';
      exit settle;
    end if;
    if purchase.state = 'reversed' or (purchase.state = 'granted' and p_effect = 'purchase') then
      result := 'duplicate';
      exit settle;
    end if;
    if purchase.state = 'pending' and p_effect = 'refund' then
      update public.play_purchases set state = 'reversed', reversed_at = now() where id = purchase.id;
      exit settle;
    end if;

    insert into public.credit_balances(user_id) values (owner_id) on conflict do nothing;
    select balance into strict available from public.credit_balances where user_id = owner_id for update;
    delta := units_count;
    if p_effect = 'refund' then
      delta := -least(available, units_count);
      missing := units_count + delta;
    end if;
    if delta = 0 then entry_id := null; end if;
    insert into public.play_ledger_effects(purchase_id, effect, ledger_id)
      values (purchase.id, p_effect, entry_id) on conflict (purchase_id, effect) do nothing;
    if not found then
      result := 'duplicate';
      exit settle;
    end if;
    if delta <> 0 then
      insert into public.credit_ledger(id, user_id, amount, type, reason)
        values (entry_id, owner_id, delta, p_effect, 'play_' || p_effect);
    end if;
    update public.credit_balances set balance = balance + delta,
      billing_hold_reason = case when missing > 0 and not billing_hold then 'play_refund_shortfall' else billing_hold_reason end,
      billing_hold = billing_hold or missing > 0
      where user_id = owner_id;
    update public.play_purchases set
      state = case when p_effect = 'purchase' then 'granted' else 'reversed' end,
      granted_at = coalesce(granted_at, now()),
      reversed_at = case when p_effect = 'refund' then now() end,
      unrecovered_units = missing where id = purchase.id;
  exception when others then
    -- Roll back all settlement writes together. Keep only a safe code for retry.
    result := 'error';
    reason := 'settlement_failed';
  end settle;

  update public.billing_provider_events set
    state = case when result = 'duplicate' then 'processed' else result end,
    reason_code = case when result = 'duplicate' then 'duplicate_transaction' else reason end,
    last_error = case when result = 'error' then reason end
    where provider = 'revenuecat' and environment = p_environment and event_id = p_event_id;
  return result;
end;
$$;

revoke all on function public.apply_play_purchase(text,text,text,text,uuid,text,numeric,text,text,text) from public, anon, authenticated;
grant execute on function public.apply_play_purchase(text,text,text,text,uuid,text,numeric,text,text,text) to service_role;

-- Preserve the Groble refund flow from 20260827172835, including its balance lock.
create or replace function private.apply_groble_refund(
  p_payment_id uuid,
  p_refund_amount integer,
  p_partial_refund boolean,
  p_refunded_at timestamptz
)
returns text
language plpgsql
security invoker
set search_path = public, private, pg_catalog
as $$
declare
  payment_row public.payments%rowtype;
  current_balance integer;
  refund_ledger_id uuid;
  play_hold boolean;
begin
  select * into payment_row
  from public.payments
  where id = p_payment_id
  for update;

  if not found then return 'pending_match'; end if;
  if payment_row.refund_status = 'refunded' then return 'processed'; end if;

  insert into public.credit_balances (user_id, balance)
  values (payment_row.user_id, 0)
  on conflict (user_id) do nothing;

  select balance into current_balance
  from public.credit_balances
  where user_id = payment_row.user_id
  for update;

  if payment_row.status <> 'paid'
    or p_partial_refund
    or p_refund_amount <> payment_row.amount
    or current_balance < payment_row.credits then
    update public.payments
    set
      refund_status = 'review_required',
      refund_amount = least(amount, refund_amount + p_refund_amount),
      refunded_at = coalesce(p_refunded_at, refunded_at)
    where id = payment_row.id;

    update public.credit_balances
    set
      billing_hold = true,
      billing_hold_reason = case
        when p_partial_refund then 'groble_partial_refund'
        when payment_row.status <> 'paid' then 'groble_refund_payment_state'
        else 'groble_refund_insufficient_balance'
      end,
      billing_hold_payment_id = payment_row.id
    where user_id = payment_row.user_id;

    return 'review_required';
  end if;

  insert into public.credit_ledger (user_id, amount, type, reason, payment_id)
  values (payment_row.user_id, -payment_row.credits, 'refund', 'groble_credit_refund', payment_row.id)
  on conflict do nothing
  returning id into refund_ledger_id;

  if refund_ledger_id is null then return 'processed'; end if;

  select exists (
    select 1 from public.play_purchases
    where user_id = payment_row.user_id and unrecovered_units > 0
  ) into play_hold;

  update public.credit_balances
  set
    balance = balance - payment_row.credits,
    billing_hold = case when billing_hold_payment_id = payment_row.id then play_hold else billing_hold end,
    billing_hold_reason = case when billing_hold_payment_id = payment_row.id then
      case when play_hold then 'play_refund_shortfall' end
      else billing_hold_reason end,
    billing_hold_payment_id = case when billing_hold_payment_id = payment_row.id then null else billing_hold_payment_id end
  where user_id = payment_row.user_id;

  update public.payments
  set
    status = 'canceled',
    refund_status = 'refunded',
    refund_amount = amount,
    refunded_at = coalesce(p_refunded_at, now())
  where id = payment_row.id;

  return 'processed';
end;
$$;

revoke all on function private.apply_groble_refund(uuid, integer, boolean, timestamptz) from public, anon, authenticated;
grant execute on function private.apply_groble_refund(uuid, integer, boolean, timestamptz) to service_role;
