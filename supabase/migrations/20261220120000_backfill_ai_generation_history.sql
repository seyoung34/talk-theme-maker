-- Metadata only; preserves existing history and its owner policies/grants.
insert into public.ai_generation_history (
  generation_job_id, user_id, engine_job_id, concept, title_ko, summary_ko,
  platform, thumbnail_path, latest_revision, thread, created_at, updated_at
)
select j.id, j.user_id, j.engine_job_id, '', null, null, 'ios', null, 1,
  '[]'::jsonb, j.created_at, coalesce(j.completed_at, j.updated_at, j.created_at)
from public.generation_jobs j
where j.kind = 'generate' and j.status = 'settled' and j.engine_job_id is not null
  and coalesce(j.cleanup_state, '') <> 'deleted'
on conflict (generation_job_id) do nothing;
