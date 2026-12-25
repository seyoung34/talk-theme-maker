-- Hidden art-style wording lives in its own private, append-only table. Never add it to ai_prompt_templates: that table is readable by anon.
-- This repository is public, so the wording itself is NOT here. After this migration and before the app deploy, an operator runs the SQL
-- made by scripts/generate-ai-style-seed.mjs from the private seed file.
create table public.ai_style_versions (
  style_id   text not null check (style_id ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
  version    integer not null check (version between 1 and 1000000),
  definition jsonb not null check (jsonb_typeof(definition) = 'object' and octet_length(definition::text) <= 32768),
  note       text not null default '' check (char_length(note) <= 200),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (style_id, version)
);
alter table public.ai_style_versions enable row level security;
revoke all on public.ai_style_versions from public, anon, authenticated, service_role;
grant select, insert on public.ai_style_versions to service_role;
-- No policies on purpose: even admins read this only through the app server. No update/delete: a saved version never changes.

alter table public.ai_prompt_templates add column style_version integer;
alter table public.ai_prompt_templates add constraint ai_prompt_templates_style_fk
  foreign key (style_template_id, style_version) references public.ai_style_versions(style_id, version);
-- Fails (and rolls back) when two public cards already share one style; resolve that by hand first.
create unique index ai_prompt_templates_public_style_idx
  on public.ai_prompt_templates(style_template_id) where is_public and style_template_id is not null;
-- NOT VALID: the existing public cards get their version from the operator seed, which then validates this constraint.
alter table public.ai_prompt_templates add constraint ai_prompt_templates_public_style_check
  check (not is_public or style_template_id is null or style_version is not null) not valid;

-- Same as before plus style_version, so the audit shows who published or rolled back which version. Never log the wording.
create or replace function public.audit_ai_prompt_template() returns trigger language plpgsql security definer set search_path = public as $$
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
    values (actor, 'prompt_template.' || op, jsonb_build_object('id', snapshot.id, 'slug', snapshot.slug, 'style_version', snapshot.style_version));
  return snapshot;
end $$;

-- "silly-doodle" starts private. An admin publishes it after the engine and the app are both deployed.
-- Migrations run without an actor, and the audit trigger rejects actor-less mutations, so skip it for this one statement.
alter table public.ai_prompt_templates disable trigger audit_ai_prompt_templates;
insert into public.ai_prompt_templates(slug,title,prompt_ko,subject_highlight,style_template_id,thumbnail_path,is_public,sort_order) values
('silly-doodle','하찮은 낙서','하늘색 목도리를 한 크림색 아기 고양이, 마우스로 대충 그린 하찮은 낙서 느낌','고양이','silly-doodle','/images/ai-templates/silly-doodle.webp',false,50)
on conflict (slug) do nothing;
alter table public.ai_prompt_templates enable trigger audit_ai_prompt_templates;
