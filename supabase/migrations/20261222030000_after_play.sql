-- A transcript the GM wrote or exported, kept beside recorded ones. No audio.
alter table public.session_recordings
  -- What the GM called it. Null for a recording made in Stage.
  add column imported text,
  -- False when the text had no times of its own, so none are shown.
  add column timed boolean not null default true;

-- One reading of a played session by the Librarian (REV-001).
create table public.settlement_runs (
  id          uuid primary key,
  world_id    uuid not null references public.worlds(id) on delete cascade,
  session_id  uuid not null references public.sessions(id) on delete cascade,
  state       text not null check (state in ('reading', 'ready', 'failed', 'superseded')),
  -- The evidence in each part, and how reading it went. A part that failed can be read again alone.
  parts       jsonb not null check (jsonb_typeof(parts) = 'array'),
  recap       text not null default '',
  beats       jsonb not null default '[]'::jsonb,
  paths       jsonb not null default '[]'::jsonb,
  message     text,
  created_at  timestamptz not null default now(),
  moved_at    timestamptz not null default now()
);
create index settlement_runs_by_session on public.settlement_runs (session_id, created_at desc);
create unique index settlement_runs_one_reading on public.settlement_runs (session_id) where state = 'reading';

-- Story changes (REV-004). Each is accepted, declined or reverted whole, and only by the GM.
create table public.settlement_changes (
  id          uuid primary key,
  run_id      uuid not null references public.settlement_runs(id) on delete cascade,
  position    integer not null,
  title       text not null,
  detail      text not null default '',
  evidence    jsonb not null check (jsonb_typeof(evidence) = 'array'),
  mutations   jsonb not null check (jsonb_typeof(mutations) = 'array'),
  status      text not null default 'pending' check (status in ('pending', 'settled', 'attention', 'declined', 'reverted', 'superseded')),
  -- Why it could not be saved, in the GM's words.
  reason      text,
  -- What accepting it wrote, so reverting takes back exactly that.
  applied     jsonb,
  version     integer not null default 1,
  decided_at  timestamptz,
  constraint settlement_changes_settled_has_receipt check (status <> 'settled' or applied is not null)
);
create index settlement_changes_by_run on public.settlement_changes (run_id, position);

alter table public.settlement_runs    enable row level security;
alter table public.settlement_changes enable row level security;
