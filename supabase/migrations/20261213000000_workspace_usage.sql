-- Credentials rotate on recovery. The accounting identity never rotates.
create table public.ai_workspaces (
 id uuid primary key default gen_random_uuid(),
 owner_digest text unique not null,
 limits jsonb not null default '{}',
 version int not null default 1
);
alter table public.ai_workspaces enable row level security;
insert into public.ai_workspaces(owner_digest) select distinct owner_digest from world_access;
create table public.ai_world_settings (
 world_id uuid primary key references worlds(id) on delete cascade,
 limits jsonb not null default '{}',
 art text not null default 'selective' check(art in ('selective','all','off')),
 retention_days integer not null default 30 check(retention_days between 1 and 3650)
);
alter table public.ai_world_settings enable row level security;
create table public.ai_usage (
 id uuid primary key,
 workspace_id uuid not null references ai_workspaces(id),
 world_id uuid not null references worlds(id),
 task_id uuid not null,
 capability text not null,
 model text not null,
 rates jsonb not null,
 reserved bigint not null check(reserved >= 0),
 cost bigint check(cost >= 0),
 created_at timestamptz not null default now()
);
create index ai_usage_period on ai_usage(workspace_id,created_at);
alter table public.ai_usage enable row level security;
create table public.librarian_tasks (
 id uuid primary key,
 world_id uuid not null references worlds(id),
 composition_id uuid not null references compositions(id),
 mode text not null check(mode in ('auto','autonomous','collaborative')),
 goal text not null,
 status text not null default 'running',
 created_at timestamptz not null default now()
);
create index librarian_tasks_world on librarian_tasks(world_id,created_at);
alter table public.librarian_tasks enable row level security;
create table public.librarian_steps (
 id uuid primary key default gen_random_uuid(),
 task_id uuid not null references librarian_tasks(id),
 seq bigint generated always as identity,
 operation text not null,
 payload jsonb not null,
 status text not null default 'pending',
 receipt text,
 changes jsonb,
 unique(task_id,seq)
);
alter table public.librarian_steps enable row level security;
