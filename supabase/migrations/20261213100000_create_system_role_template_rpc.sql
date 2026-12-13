-- Creates a system template bundle together with both platform variants (Android + iOS)
-- as a private draft in one atomic admin call, so role-based editing in /admin/edit can
-- start immediately without choosing a single platform first.

create or replace function public.create_system_role_template(
  p_title text,
  p_description text default null,
  p_tags text[] default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  clean text := btrim(coalesce(p_title, ''));
  new_bundle uuid;
  android_id uuid;
  ios_id uuid;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if char_length(clean) < 1 or char_length(clean) > 25 or clean ~ '[[:cntrl:]]' then
    raise exception 'invalid_template_input' using errcode = 'P0422', detail = 'invalid template title';
  end if;

  if char_length(coalesce(p_description, '')) > 500
     or coalesce(array_length(p_tags, 1), 0) > 20
     or exists (
       select 1
       from unnest(coalesce(p_tags, '{}')) t
       where t is null or char_length(btrim(t)) < 1 or char_length(t) > 30 or t ~ '[[:cntrl:]]'
     ) then
    raise exception 'invalid_template_input' using errcode = 'P0422', detail = 'invalid description or tags';
  end if;

  insert into public.system_template_bundles (title, description, status, visibility, pricing_type, tags, created_by)
  values (clean, nullif(btrim(coalesce(p_description, '')), ''), 'draft', 'private', 'free', coalesce(p_tags, '{}'), auth.uid())
  returning id into new_bundle;

  insert into public.system_template_variants (bundle_id, platform)
  values (new_bundle, 'android')
  returning id into android_id;

  insert into public.system_template_variants (bundle_id, platform)
  values (new_bundle, 'ios')
  returning id into ios_id;

  return jsonb_build_object(
    'bundle_id', new_bundle,
    'android_variant_id', android_id,
    'ios_variant_id', ios_id
  );
end;
$$;

revoke all on function public.create_system_role_template(text, text, text[]) from public, anon;
grant execute on function public.create_system_role_template(text, text, text[]) to authenticated;
