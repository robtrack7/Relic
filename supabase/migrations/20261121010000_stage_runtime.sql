-- Relic V2 — Stage runtime: position, Session Instances, Encounter Flow,
-- live captures and recording segments (SYS-11).
--
-- All of it is Session-local attention and history. None of it can hold world
-- content, and none of it reaches `claims`. A captured Fragment is an ordinary
-- World Object created through the usual tables; this schema only records that
-- the Session captured it.

-- Where the table is in the plan (STG-004), and the recording consent (STG-007).
alter table public.sessions
  add column current_scene_id     uuid references public.session_scenes(id) on delete set null,
  add column current_beat_id      uuid references public.session_beats(id) on delete set null,
  add column recording_consent_at timestamptz;

-- Session Instances (STG-010): runnable, Session-scoped, never in the Library.
create table public.session_instances (
  id           uuid primary key,
  session_id   uuid not null references public.sessions(id) on delete cascade,
  name         text not null,
  kind         text not null
                 check (kind in ('npc', 'creature', 'summon', 'hazard', 'environment', 'object', 'custom')),
  -- The persistent object whose mechanics it runs on. A reference, not a copy.
  template_id  uuid references public.world_objects(id) on delete set null,
  notes        text,
  created_at   timestamptz not null,
  seq          bigint generated always as identity
);

create index session_instances_by_session on public.session_instances (session_id, seq);

-- Encounter Flow (STG-009). Ranked only for now; the column names the adapter.
create table public.session_encounters (
  id                      uuid primary key,
  session_id              uuid not null references public.sessions(id) on delete cascade,
  scene_id                uuid references public.session_scenes(id) on delete set null,
  flow                    text not null default 'ranked' check (flow in ('ranked')),
  tracking                text not null default 'flow' check (tracking in ('flow', 'essentials')),
  round                   integer not null default 1 check (round > 0),
  -- Whose turn it is. Not a foreign key: participants reference the encounter,
  -- and the store keeps this pointing at one of them.
  current_participant_id  uuid,
  status                  text not null default 'active' check (status in ('active', 'ended')),
  version                 integer not null default 1 check (version > 0),
  created_at              timestamptz not null,
  seq                     bigint generated always as identity
);

-- One encounter running at a time in a session.
create unique index session_encounters_one_active
  on public.session_encounters (session_id) where status = 'active';

-- Participants (STG-012): runtime membership pointing at a World Object or a
-- Session Instance. Removing one ends participation, nothing else.
create table public.encounter_participants (
  id            uuid primary key,
  encounter_id  uuid not null references public.session_encounters(id) on delete cascade,
  object_id     uuid references public.world_objects(id) on delete cascade,
  instance_id   uuid references public.session_instances(id) on delete cascade,
  initiative    integer,
  position      integer not null,
  hp_current    integer,
  hp_max        integer,
  seq           bigint generated always as identity,
  constraint encounter_participants_one_subject check ((object_id is null) <> (instance_id is null)),
  constraint encounter_participants_hp check (
    (hp_current is null and hp_max is null)
    or (hp_max > 0 and hp_current >= 0 and hp_current <= hp_max)
  )
);

create index encounter_participants_by_encounter on public.encounter_participants (encounter_id, position);

-- Recording segments (STG-007). No audio yet: the state, the consent and the
-- offsets Marks point into.
create table public.session_recordings (
  id          uuid primary key,
  session_id  uuid not null references public.sessions(id) on delete cascade,
  started_at  timestamptz not null,
  ended_at    timestamptz,
  seq         bigint generated always as identity
);

create unique index session_recordings_one_active
  on public.session_recordings (session_id) where ended_at is null;

-- Live captures (STG-006): a captured Fragment, a Marked Moment, a roll.
create table public.session_captures (
  id                   uuid primary key,
  session_id           uuid not null references public.sessions(id) on delete cascade,
  kind                 text not null check (kind in ('fragment', 'mark', 'roll')),
  body                 text not null,
  object_id            uuid references public.world_objects(id) on delete set null,
  scene_id             uuid references public.session_scenes(id) on delete set null,
  elapsed_ms           bigint not null check (elapsed_ms >= 0),
  recording_id         uuid references public.session_recordings(id) on delete set null,
  recording_offset_ms  bigint check (recording_offset_ms >= 0),
  captured_at          timestamptz not null,
  seq                  bigint generated always as identity,
  constraint session_captures_mark_recorded check (kind <> 'mark' or recording_id is not null)
);

create index session_captures_by_session on public.session_captures (session_id, seq desc);

alter table public.session_instances      enable row level security;
alter table public.session_encounters     enable row level security;
alter table public.encounter_participants enable row level security;
alter table public.session_recordings     enable row level security;
alter table public.session_captures       enable row level security;
