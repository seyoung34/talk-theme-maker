create table public.ga4_daily_snapshots (
  snapshot_date date not null,
  report_kind text not null check (report_kind in ('overview', 'events', 'acquisition', 'active_users', 'export_failures')),
  status text not null check (status in ('provisional', 'final', 'failed')),
  payload jsonb not null,
  filter_context jsonb not null default '{}'::jsonb,
  fetched_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (snapshot_date, report_kind)
);
alter table public.ga4_daily_snapshots enable row level security;
revoke all on table public.ga4_daily_snapshots from public, anon, authenticated;
grant all on table public.ga4_daily_snapshots to service_role;

-- A racing provisional refresh or failed force refresh cannot destroy a final.
create function public.protect_ga4_final_snapshot() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status = 'final' and new.status <> 'final' then
    return null;
  end if;
  new.updated_at = now();
  return new;
end;
$$;
create trigger protect_ga4_final_snapshot before update on public.ga4_daily_snapshots
for each row execute function public.protect_ga4_final_snapshot();
