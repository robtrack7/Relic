-- The face a Board's cards wear when they have not chosen one of their own.
alter table public.compositions add column card_face text not null default 'editorial'
  check (card_face in ('editorial','written','full-art','compact'));

-- Stat block layouts a GM has made. The structure is copied onto a sheet when it
-- is used, so changing or deleting a template never touches a Character.
create table public.mechanic_templates (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.worlds(id) on delete cascade,
  name text not null check(length(trim(name)) between 1 and 120),
  profile jsonb not null,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);
create index mechanic_templates_world on public.mechanic_templates(world_id);
alter table public.mechanic_templates enable row level security;
revoke all on public.mechanic_templates from anon,authenticated;
