-- The same worlds from more than one browser. A linked browser keeps its own credential, so it can be removed alone.
create table public.workspace_browsers (
  workspace_id   uuid not null references public.ai_workspaces(id) on delete cascade,
  browser_digest text not null check (length(browser_digest) = 64),
  label          text not null check (length(label) between 1 and 80),
  added_at       timestamptz not null default now(),
  primary key (workspace_id, browser_digest)
);
create index workspace_browsers_by_browser on public.workspace_browsers (browser_digest);
alter table public.workspace_browsers enable row level security;
revoke all on public.workspace_browsers from public;

-- One waiting code per workspace, good once and for ten minutes. Only its digest is kept.
create table public.workspace_links (
  workspace_id uuid primary key references public.ai_workspaces(id) on delete cascade,
  code_digest  text unique not null check (length(code_digest) = 64),
  expires_at   timestamptz not null
);
alter table public.workspace_links enable row level security;
revoke all on public.workspace_links from public;
