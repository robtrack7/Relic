-- A board can be the inside of one thing: Norandell's own board. One each, found again rather than made again.
alter table public.compositions add column focus_object_id uuid references public.world_objects(id) on delete set null;
create unique index compositions_one_board_per_object on public.compositions (focus_object_id) where focus_object_id is not null;

-- Where something is on a picture. Pins belong to the picture, so they appear wherever that map does.
-- The spot is a fraction of the picture, so moving or resizing the map never moves it. A pin says nothing about the world.
create table public.picture_pins (
  id          uuid primary key,
  world_id    uuid not null references public.worlds(id) on delete cascade,
  picture_id  uuid not null references public.world_objects(id) on delete cascade,
  target_id   uuid not null references public.world_objects(id) on delete cascade,
  x           double precision not null check (x between 0 and 1),
  y           double precision not null check (y between 0 and 1),
  created_at  timestamptz not null default now(),
  seq         bigint generated always as identity,
  check (picture_id <> target_id),
  unique (picture_id, target_id)
);
create index picture_pins_by_world on public.picture_pins (world_id, seq);
create index picture_pins_by_target on public.picture_pins (target_id);
alter table public.picture_pins enable row level security;
