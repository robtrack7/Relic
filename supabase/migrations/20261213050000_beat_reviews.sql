create table public.beat_reviews (
 beat_id uuid not null references session_beats(id) on delete cascade,
 revision integer not null check(revision>0),
 disposition text not null check(disposition in ('completed','changed','deferred','retired','rescheduled','unknown')),
 evidence jsonb not null,
 successor uuid unique references session_beats(id),
 reviewed_at timestamptz not null default now(),
 primary key(beat_id,revision)
);
alter table public.beat_reviews enable row level security;
