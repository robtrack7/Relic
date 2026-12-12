create table public.thread_plans (
  thread_id uuid not null references public.world_objects(id) on delete cascade,
  revision integer not null check (revision > 0),
  plan jsonb not null check (jsonb_typeof(plan) = 'object'),
  recorded_at timestamptz not null default now(),
  primary key (thread_id, revision)
);
alter table public.thread_plans enable row level security;
revoke all on public.thread_plans from public;
