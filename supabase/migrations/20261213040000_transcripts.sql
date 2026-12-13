create table public.transcript_segments (
 id uuid primary key,
 recording_id uuid not null references session_recordings(id) on delete cascade,
 position_ms integer not null check(position_ms>=0),
 duration_ms integer not null check(duration_ms>0),
 digest text not null,
 passages jsonb not null,
 created_at timestamptz not null default now(),
 unique(recording_id,position_ms)
);
alter table public.transcript_segments enable row level security;
create index transcript_search on public.transcript_segments using gin(to_tsvector('simple',passages::text));
create table public.transcript_versions (
 segment_id uuid not null references transcript_segments(id) on delete cascade,
 revision integer not null,
 passages jsonb not null,
 edited_at timestamptz not null default now(),
 primary key(segment_id,revision)
);
alter table public.transcript_versions enable row level security;
alter table public.transcript_segments add column revision integer not null default 1;
