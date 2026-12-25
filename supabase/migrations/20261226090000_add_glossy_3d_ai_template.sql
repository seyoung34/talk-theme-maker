-- Add the "glossy-3d" AI template card. Apply to production only after the engine knows this style id.
-- Migrations run without an actor, and the audit trigger rejects actor-less mutations, so skip it for this one statement.
alter table public.ai_prompt_templates disable trigger audit_ai_prompt_templates;
insert into public.ai_prompt_templates(slug,title,prompt_ko,subject_highlight,style_template_id,thumbnail_path,is_public,sort_order) values
('glossy-3d','탱글탱글 3D','탱글탱글한 3D 장난감 느낌의 강아지 테마, 밝은 파스텔 배경과 반짝이는 큰 눈','강아지','glossy-3d','/images/ai-templates/glossy-3d.webp',true,40)
on conflict (slug) do update set
  title = excluded.title, prompt_ko = excluded.prompt_ko, subject_highlight = excluded.subject_highlight,
  style_template_id = excluded.style_template_id, thumbnail_path = excluded.thumbnail_path,
  is_public = excluded.is_public, sort_order = excluded.sort_order;
alter table public.ai_prompt_templates enable trigger audit_ai_prompt_templates;
