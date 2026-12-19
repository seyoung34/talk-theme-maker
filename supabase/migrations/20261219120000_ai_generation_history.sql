-- User metadata only. Account deletion deletes generation_jobs and cascades here;
-- legal_credit_records copies only the existing credit ledger allowlist.
create table public.ai_generation_history (
  generation_job_id uuid primary key references public.generation_jobs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  engine_job_id text,
  concept text not null check (char_length(concept) <= 500),
  title_ko text check (char_length(title_ko) <= 200),
  summary_ko text check (char_length(summary_ko) <= 2000),
  platform text check (platform in ('ios', 'android')),
  thumbnail_path text check (length(thumbnail_path) <= 500 and thumbnail_path ~ '^[A-Za-z0-9_-][A-Za-z0-9_./-]*$' and thumbnail_path !~ '(^|/)\.\.?(/|$)'),
  latest_revision integer not null default 0 check (latest_revision >= 0),
  thread jsonb not null default '[]'::jsonb check (jsonb_typeof(thread) = 'array' and jsonb_array_length(thread) <= 60 and octet_length(thread::text) <= 262144),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ai_generation_history_engine_idx on public.ai_generation_history(engine_job_id);
create index ai_generation_history_owner_idx on public.ai_generation_history(user_id, created_at desc, generation_job_id desc);
alter table public.ai_generation_history enable row level security;
revoke all on public.ai_generation_history from public, anon, authenticated;
grant select on public.ai_generation_history to authenticated;
grant all on table public.ai_generation_history to service_role;
create policy ai_generation_history_owner_select on public.ai_generation_history for select to authenticated using (auth.uid() = user_id);

-- Serialize append and deduplicate retries without read/modify/write races.
create function public.append_ai_generation_thread(p_id uuid, p_user_id uuid, p_entry jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_entry->>'kind' <> 'user' or length(p_entry->>'text') > 1000 then raise exception 'invalid_thread_entry'; end if;
  update public.ai_generation_history h set thread = (
    select coalesce(jsonb_agg(e order by n), '[]'::jsonb) from (
      select e, n from jsonb_array_elements(h.thread || jsonb_build_array(jsonb_build_object(
        'id', left(p_entry->>'id',100), 'at', p_entry->>'at', 'kind', 'user', 'text', p_entry->>'text'
      ))) with ordinality a(e,n) order by n desc limit 60
    ) recent
  ), updated_at = now()
  where h.generation_job_id = p_id and h.user_id = p_user_id
    and not exists (select 1 from jsonb_array_elements(h.thread) e where e->>'id' = p_entry->>'id');
end $$;
revoke all on function public.append_ai_generation_thread(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.append_ai_generation_thread(uuid, uuid, jsonb) to service_role;
