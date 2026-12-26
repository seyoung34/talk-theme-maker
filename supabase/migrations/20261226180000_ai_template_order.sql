-- Saves the order of every AI template card at once. Only the app server calls this, after checking the admin.
create function public.reorder_ai_prompt_templates(p_ids uuid[], p_expected uuid[], p_actor uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  -- Holds off other writes (not reads) so the order cannot change between the check and the update.
  lock table public.ai_prompt_templates in share row exclusive mode;
  -- false: a card was added, deleted or moved since the admin loaded the list, or p_ids is not that same set.
  if p_expected is distinct from array(select id from public.ai_prompt_templates order by sort_order, created_at, id)
    or array(select unnest(p_ids) order by 1) is distinct from array(select unnest(p_expected) order by 1) then
    return false;
  end if;
  -- Rows already in place are left alone, so the audit trigger records only cards whose number changed.
  update public.ai_prompt_templates t set sort_order = p.position * 10, updated_by = p_actor
  from unnest(p_ids) with ordinality p(id, position)
  where t.id = p.id and t.sort_order is distinct from p.position * 10;
  return true;
end $$;
revoke all on function public.reorder_ai_prompt_templates(uuid[],uuid[],uuid) from public, anon, authenticated;
grant execute on function public.reorder_ai_prompt_templates(uuid[],uuid[],uuid) to service_role;
