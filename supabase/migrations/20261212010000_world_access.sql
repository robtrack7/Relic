-- Browser workspace for a single GM. Only the server sees the digest.
create table public.world_access (
  world_id uuid primary key references public.worlds(id) on delete cascade,
  owner_digest text not null check (length(owner_digest) = 64)
);
create index world_access_by_owner on public.world_access(owner_digest);
alter table public.world_access enable row level security;
revoke all on public.world_access from public;

