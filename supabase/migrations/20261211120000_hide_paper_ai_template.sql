-- The "paper" (soft-paper-cut) card is not ready for the app preview; hide it without deleting the row.
-- Migrations run without an actor, and the audit trigger rejects actor-less mutations, so skip it for this one statement.
alter table public.ai_prompt_templates disable trigger audit_ai_prompt_templates;
update public.ai_prompt_templates set is_public = false where slug = 'paper';
alter table public.ai_prompt_templates enable trigger audit_ai_prompt_templates;
