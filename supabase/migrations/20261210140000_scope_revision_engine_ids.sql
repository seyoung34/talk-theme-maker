-- Existing revision IDs are parent-local; preserve the global unique constraint.
update public.generation_jobs child
set engine_job_id = parent.engine_job_id || ':' || child.engine_job_id
from public.generation_jobs parent
where child.kind = 'revision' and child.parent_job_id = parent.id
  and child.user_id = parent.user_id and parent.engine_job_id is not null
  and child.engine_job_id is not null
  and left(child.engine_job_id, length(parent.engine_job_id) + 1) <> parent.engine_job_id || ':';

create or replace function public.attach_generation_engine_job(p_user_id uuid, p_id uuid, p_engine_job_id text)
returns public.generation_jobs language plpgsql security invoker set search_path = public as $$
declare
  job public.generation_jobs%rowtype;
  parent_engine_id text;
begin
  select * into job from public.generation_jobs where id = p_id and user_id = p_user_id for update;
  if not found then raise exception 'generation_not_found'; end if;
  if p_engine_job_id is null or length(p_engine_job_id) = 0 then raise exception 'invalid_engine_job_id'; end if;
  if job.kind = 'revision' then
    select engine_job_id into parent_engine_id from public.generation_jobs
      where id = job.parent_job_id and user_id = p_user_id and kind = 'generate';
    if parent_engine_id is null then raise exception 'generation_parent_not_found'; end if;
    -- Also accept old app callers during rollout, but always persist the scoped ID.
    if left(p_engine_job_id, length(parent_engine_id) + 1) <> parent_engine_id || ':' then
      p_engine_job_id := parent_engine_id || ':' || p_engine_job_id;
    end if;
  end if;
  if job.engine_job_id is not null and job.engine_job_id <> p_engine_job_id then raise exception 'generation_request_conflict'; end if;
  update public.generation_jobs set engine_job_id = p_engine_job_id,
    status = case when status in ('reserved','reconciling') then 'running' else status end,
    updated_at = now() where id = job.id returning * into job;
  return job;
end; $$;
