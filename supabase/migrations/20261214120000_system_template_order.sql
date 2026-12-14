alter table public.system_template_bundles add column sort_order bigint;

with ranked as (
  select id, row_number() over (order by updated_at desc, id desc) as position
  from public.system_template_bundles
)
update public.system_template_bundles b set sort_order = ranked.position
from ranked where b.id = ranked.id;

alter table public.system_template_bundles alter column sort_order set not null;
alter table public.system_template_bundles add column is_default boolean
  generated always as (coalesce(tags, '{}'::text[]) @> array['default']::text[]) stored;
create index system_template_bundles_order_idx on public.system_template_bundles (is_default desc, sort_order, id desc);

create function public.assign_system_template_sort_order() returns trigger
language plpgsql set search_path = public as $$
begin
  perform pg_advisory_xact_lock(72916001);
  select coalesce(min(sort_order), 0) - 1 into new.sort_order from public.system_template_bundles;
  return new;
end;
$$;
create trigger assign_system_template_sort_order before insert on public.system_template_bundles
for each row execute function public.assign_system_template_sort_order();

create function public.reorder_system_templates(p_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(72916001);
  if p_ids is null
    or cardinality(p_ids) <> (select count(distinct requested.id) from unnest(p_ids) as requested(id))
    or exists (select 1 from unnest(p_ids) as requested(id) where not exists (select 1 from public.system_template_bundles b where b.id = requested.id))
    or exists (
      select 1 from public.system_template_bundles b
      where not (b.id = any(p_ids))
        and exists (select 1 from public.system_template_variants v where v.bundle_id = b.id)
    ) then
    raise exception 'template list changed; reload and retry' using errcode = '22023';
  end if;
  update public.system_template_bundles b set sort_order = positions.ordinality
  from unnest(p_ids) with ordinality positions(id, ordinality) where b.id = positions.id;
  -- Invisible orphan bundles are retained after the submitted list, in their previous order.
  with orphans as (
    select b.id, cardinality(p_ids) + row_number() over (order by b.sort_order, b.id desc) as position
    from public.system_template_bundles b where not (b.id = any(p_ids))
  )
  update public.system_template_bundles b set sort_order = orphans.position
  from orphans where b.id = orphans.id;
end;
$$;
revoke all on function public.reorder_system_templates(uuid[]) from public, anon;
grant execute on function public.reorder_system_templates(uuid[]) to authenticated;
