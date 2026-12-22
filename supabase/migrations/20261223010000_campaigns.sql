-- A campaign from its first idea to its last session (SGA). The plan is the GM's private notes, never canon.
create table campaigns (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references worlds(id) on delete cascade,
  -- Where it is being talked about, and the request that built it.
  chat_id uuid references librarian_chats(id) on delete set null,
  task_id uuid references librarian_tasks(id) on delete set null,
  stage text not null check (stage in ('asking', 'pitching', 'building', 'running', 'dropped')),
  size text check (size in ('evening', 'short', 'full')),
  -- What the GM asked for, in their own words, and what they were asked back.
  wish text not null check (length(wish) between 1 and 6000),
  asked jsonb not null default '[]',
  pitches jsonb not null default '[]',
  chosen text not null default '',
  plan jsonb,
  -- What the plan became: names to records, scene titles to scenes.
  made jsonb not null default '{}',
  revision integer not null default 1,
  created_at timestamptz not null default clock_timestamp()
);
create index campaigns_newest on campaigns (world_id, created_at desc);
create index campaigns_by_task on campaigns (task_id);
alter table campaigns enable row level security;
