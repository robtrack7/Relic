-- The Story canvas. The story itself stays in story_items and story_links; this
-- row is where the GM has put things, plus what only the canvas knows: pressures,
-- lines that touch settled records, and threads that have no name yet.
create table public.story_canvas (
  world_id uuid primary key references public.worlds(id) on delete cascade,
  revision int not null default 1,
  canvas jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.story_canvas enable row level security;

-- A gap, a loose idea, or anything on the What if sheet is not something to prepare yet.
create or replace view current_story_sources with (security_invoker=true) as
select world_id,id::text as source,revision,title from story_items
where kind in ('beat','event') and state='planned' and coalesce(metadata->>'piece','scene') not in ('gap','idea')
union all
select o.world_id, o.id::text || '/' || (branch->>'id'), latest.revision, branch->>'title'
from world_objects o join lateral (select revision,plan from thread_plans where thread_id=o.id order by revision desc limit 1) latest on true
cross join lateral jsonb_array_elements(latest.plan->'branches') branch
where o.lifecycle='active' and branch->>'carried'='true';
