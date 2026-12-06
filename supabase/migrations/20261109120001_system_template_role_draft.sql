-- Additive derived role store; existing variant rows and storage paths remain authoritative for compatibility.
alter table public.system_template_bundles
  add column role_draft jsonb,
  add column role_draft_schema integer,
  add column role_draft_sigs jsonb,
  add column role_draft_built_by text,
  add column role_draft_updated_at timestamptz,
  add constraint system_template_bundles_role_draft_shape check (
    role_draft is null or (
      jsonb_typeof(role_draft) = 'object'
      and role_draft_schema is not distinct from 1
      and coalesce(jsonb_typeof(role_draft_sigs) = 'object', false)
    )
  );

-- A real role-only change preserves the gallery ordering; a no-op save still bumps it.
create function public.touch_system_template_bundle()
returns trigger language plpgsql as $$
declare
  role_columns text[] := array['role_draft', 'role_draft_schema', 'role_draft_sigs', 'role_draft_built_by', 'role_draft_updated_at'];
begin
  if (to_jsonb(new) - role_columns) = (to_jsonb(old) - role_columns)
     and to_jsonb(new) is distinct from to_jsonb(old) then
    new.updated_at := old.updated_at;
  else
    new.updated_at := now();
  end if;
  return new;
end;
$$;
drop trigger if exists touch_system_template_bundles on public.system_template_bundles;
create trigger touch_system_template_bundles before update on public.system_template_bundles
for each row execute function public.touch_system_template_bundle();

-- Temporary least-privilege backfill grant; revoke in a subsequent migration after backfill.
grant update (role_draft, role_draft_schema, role_draft_sigs, role_draft_built_by, role_draft_updated_at)
  on public.system_template_bundles to service_role;

-- Rollback: disable role reads first, then optionally clear the role columns; drop columns only
-- in a later approved cleanup, after restoring the original trigger and revoking this grant.
