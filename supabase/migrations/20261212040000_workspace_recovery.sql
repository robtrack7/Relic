create table public.workspace_recovery (
  owner_digest text primary key check (length(owner_digest) = 64),
  recovery_digest text unique not null check (length(recovery_digest) = 64)
);
alter table public.workspace_recovery enable row level security;
revoke all on public.workspace_recovery from public;
