alter table public.profiles
  add column preferred_platform text check (preferred_platform in ('android', 'ios'));
