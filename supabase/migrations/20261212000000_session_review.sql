-- Each revision preserves the GM's previous interpretation and original evidence.
create table public.session_reviews (
  session_id uuid not null references public.sessions(id) on delete cascade,
  revision integer not null check (revision > 0),
  entries jsonb not null check (jsonb_typeof(entries) = 'array'),
  recorded_at timestamptz not null default now(),
  primary key (session_id, revision)
);
alter table public.session_reviews enable row level security;
revoke all on public.session_reviews from public;

