create table public.mechanic_definitions (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.worlds(id) on delete cascade,
  kind text not null check(kind in ('spell','equipment','ability')),
  name text not null check(length(trim(name)) between 1 and 120),
  description text not null check(length(description)<=5000),
  expression text not null check(length(expression)<=128),
  version integer not null default 1,
  unique(world_id,id)
);
create table public.mechanic_uses (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null,
  definition_id uuid not null,
  object_id uuid references public.world_objects(id) on delete cascade,
  instance_id uuid references public.session_instances(id) on delete cascade,
  quantity integer not null default 1 check(quantity between 0 and 99999),
  spent integer not null default 0 check(spent between 0 and 99999),
  override_roll text not null default '' check(length(override_roll)<=128),
  version integer not null default 1,
  foreign key(world_id,definition_id) references public.mechanic_definitions(world_id,id) on delete cascade,
  check(num_nonnulls(object_id,instance_id)=1),
  unique(definition_id,object_id),
  unique(definition_id,instance_id)
);
alter table public.mechanic_definitions enable row level security;
alter table public.mechanic_uses enable row level security;
revoke all on public.mechanic_definitions,public.mechanic_uses from anon,authenticated;
