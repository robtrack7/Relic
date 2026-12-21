-- A request with several parts keeps its own checklist, so Relic, rather than
-- the model, knows what is still to do and can carry on after an interruption.
alter table public.librarian_tasks
  add column job jsonb check (job is null or jsonb_typeof(job) = 'object'),
  add column moved_at timestamptz;
create index librarian_tasks_jobs on public.librarian_tasks(world_id, created_at desc) where job is not null;
