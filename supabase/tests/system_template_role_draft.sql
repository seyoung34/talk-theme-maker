-- Manual local test after db reset; run with psql and ON_ERROR_STOP=1. Never against production.
begin;
do $$
begin
  if (select count(*) from information_schema.columns where table_schema = 'public'
      and table_name = 'system_template_bundles' and column_name in
      ('role_draft','role_draft_schema','role_draft_sigs','role_draft_built_by','role_draft_updated_at')
      and is_nullable = 'YES' and column_default is null) <> 5 then
    raise exception 'role columns missing, non-null, or defaulted';
  end if;
end $$;
insert into public.system_template_bundles (id,title,status,visibility,updated_at) values
 ('00000000-0000-4000-8000-000000000001','private','published','private','2000-01-01'),
 ('00000000-0000-4000-8000-000000000002','draft','draft','public','2000-01-01'),
 ('00000000-0000-4000-8000-000000000003','public','published','public','2000-01-01');
insert into public.system_template_variants (id,bundle_id,platform) values
 ('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000003','android');
create temporary table variant_before as select * from public.system_template_variants where id = '00000000-0000-4000-8000-000000000004';
update public.system_template_bundles set role_draft = '{}', role_draft_schema = 1, role_draft_sigs = '{}' where id = '00000000-0000-4000-8000-000000000003';
do $$ begin
 if (select updated_at from public.system_template_bundles where id = '00000000-0000-4000-8000-000000000003') <> '2000-01-01'::timestamptz then raise exception 'role update bumped timestamp'; end if;
 if exists (select * from public.system_template_variants where id = '00000000-0000-4000-8000-000000000004' except select * from variant_before) then raise exception 'variant changed'; end if;
end $$;
update public.system_template_bundles set title = 'changed' where id = '00000000-0000-4000-8000-000000000003';
do $$ begin
 if (select updated_at from public.system_template_bundles where id = '00000000-0000-4000-8000-000000000003') <> now() then raise exception 'ordinary update did not bump timestamp'; end if;
end $$;
update public.system_template_bundles set title = title where id = '00000000-0000-4000-8000-000000000002';
do $$ begin
 if (select updated_at from public.system_template_bundles where id = '00000000-0000-4000-8000-000000000002') <> now() then raise exception 'no-op save did not bump timestamp'; end if;
end $$;
set local role anon;
do $$ begin
 if (select count(*) from public.system_template_bundles where id in ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003')) <> 1 then raise exception 'public RLS mismatch'; end if;
end $$;
reset role;
set local role authenticated;
do $$ declare n integer; begin
 update public.system_template_bundles set title = 'forbidden' where id = '00000000-0000-4000-8000-000000000003';
 get diagnostics n = row_count;
 if n <> 0 then raise exception 'non-admin update permitted'; end if;
end $$;
reset role;
rollback;
