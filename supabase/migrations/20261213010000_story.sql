-- Narrative authoring is a world-scoped source of story intent. It is not a
-- replacement for settled world objects or the Chronicle review ledger.
create table public.story_items (
  id uuid primary key,
  world_id uuid not null references public.worlds(id) on delete cascade,
  kind text not null check (kind in ('arc', 'beat', 'event')),
  title text not null check (length(trim(title)) > 0),
  summary text not null default '',
  state text not null default 'planned' check (state in ('planned', 'established', 'possible', 'retired')),
  story_order integer not null default 0,
  arc_id uuid,
  thread_ids jsonb not null default '[]'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  revision integer not null default 0 check (revision >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index story_items_world_order on public.story_items(world_id, story_order, created_at);
alter table public.story_items enable row level security;

create table public.story_links (
  world_id uuid not null references public.worlds(id) on delete cascade,
  from_item_id uuid not null references public.story_items(id) on delete cascade,
  to_item_id uuid not null references public.story_items(id) on delete cascade,
  kind text not null check (kind in ('causes', 'follows', 'supports', 'conflicts', 'connects')),
  metadata jsonb not null default '{}'::jsonb,
  primary key (from_item_id, to_item_id, kind),
  check (from_item_id <> to_item_id)
);
create index story_links_world on public.story_links(world_id);
alter table public.story_links enable row level security;
