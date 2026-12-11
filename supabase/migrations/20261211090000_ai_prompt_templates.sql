create table public.ai_prompt_templates (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
  title text not null check (length(btrim(title)) between 1 and 40),
  prompt_ko text not null check (length(btrim(prompt_ko)) between 1 and 500),
  subject_highlight text not null default '',
  style_template_id text,
  thumbnail_path text,
  is_public boolean not null default false,
  sort_order integer not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (subject_highlight = '' or position(subject_highlight in prompt_ko) > 0),
  check (not is_public or (thumbnail_path is not null and btrim(thumbnail_path) <> ''))
);
create index ai_prompt_templates_public_idx on public.ai_prompt_templates(sort_order, created_at) where is_public;
create trigger touch_ai_prompt_templates before update on public.ai_prompt_templates
for each row execute function public.touch_updated_at();
alter table public.ai_prompt_templates enable row level security;
grant select on public.ai_prompt_templates to anon, authenticated;
grant insert, update, delete on public.ai_prompt_templates to authenticated;
grant select, insert, update, delete on public.ai_prompt_templates to service_role;
create policy "Public reads public AI templates" on public.ai_prompt_templates for select to anon, authenticated using (is_public);
create policy "Admins manage AI templates" on public.ai_prompt_templates for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ai_admin_audit.operation is unconstrained text. Audit in the same transaction,
-- including writes through authenticated admin RLS rather than only the API.
create function public.audit_ai_prompt_template() returns trigger language plpgsql security definer set search_path = public as $$
declare actor uuid; op text; snapshot public.ai_prompt_templates;
begin
  if TG_OP = 'DELETE' then snapshot := old; actor := coalesce(auth.uid(), nullif(current_setting('app.ai_template_actor', true), '')::uuid); op := 'deleted';
  else snapshot := new; actor := coalesce(auth.uid(), new.updated_by, new.created_by);
    if TG_OP = 'INSERT' then op := 'created';
    elsif old.is_public is distinct from new.is_public then op := case when new.is_public then 'published' else 'unpublished' end;
    else op := 'updated'; end if;
  end if;
  if actor is null then raise exception 'AI template mutation requires an actor'; end if;
  insert into public.ai_admin_audit(actor_id, operation, details)
    values (actor, 'prompt_template.' || op, jsonb_build_object('id', snapshot.id, 'slug', snapshot.slug));
  return snapshot;
end $$;

insert into public.ai_prompt_templates(slug,title,prompt_ko,subject_highlight,style_template_id,thumbnail_path,is_public,sort_order) values
('handdrawn','삐뚤빼뚤 손그림','삐뚤빼뚤한 손그림 일러스트 느낌의 강아지 테마, 따뜻한 크림색 바탕과 부드러운 연필 선','강아지','wobbly-handdrawn','/images/ai-templates/handdrawn.webp',true,10),
('paper','포근한 색종이','포근한 색종이를 오려 붙인 콜라주 느낌의 고양이 테마, 부드러운 파스텔 톤과 둥근 모양','고양이','soft-paper-cut','/images/ai-templates/paper.webp',true,20),
('pixel','픽셀 아트','레트로 픽셀 아트 도트 느낌의 강아지 테마, 깔끔한 파스텔 배경과 귀여운 도트 아이콘','강아지','pixel-art','/images/ai-templates/pixel.webp',true,30)
on conflict (slug) do nothing;
create trigger audit_ai_prompt_templates after insert or update or delete on public.ai_prompt_templates
for each row execute function public.audit_ai_prompt_template();

create function public.delete_ai_prompt_template(p_id uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('app.ai_template_actor', p_actor::text, true);
  delete from public.ai_prompt_templates where id = p_id;
end $$;
revoke all on function public.delete_ai_prompt_template(uuid,uuid) from public, anon, authenticated;
grant execute on function public.delete_ai_prompt_template(uuid,uuid) to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('ai-template-thumbnails','ai-template-thumbnails',true,2097152,array['image/webp'])
on conflict (id) do nothing;
