-- Relic V2 — the Session model: number, lifecycle, scenes, context, checklist.
--
-- SES-001 gives a Session a place in the Saga, a life (planned → ready → in
-- play → played) and Session-local composition. Until now it had a title, an
-- intent and a flat running order. Everything added here is Session-local:
-- none of it can hold world content, and none of it can reach `claims`.

-- Lifecycle -----------------------------------------------------------------

alter table public.sessions drop constraint sessions_state_check;
alter table public.sessions add constraint sessions_state_check
  check (state in ('planned', 'ready', 'in_play', 'played'));

-- The moments the lifecycle turns on. Ready is not a lock, so `ready_at` can
-- outlive the `ready` state; the other two say what state allows.
alter table public.sessions
  add column ready_at   timestamptz,
  add column started_at timestamptz,
  add column ended_at   timestamptz;

alter table public.sessions add constraint sessions_ready_stamped
  check (state <> 'ready' or ready_at is not null);
alter table public.sessions add constraint sessions_live_stamped
  check (state not in ('in_play', 'played') or started_at is not null);
alter table public.sessions add constraint sessions_played_stamped
  check ((state = 'played') = (ended_at is not null));

-- A table plays one evening at a time. Stage needs to ask "what is live?" and
-- get one answer.
create unique index sessions_one_in_play
  on public.sessions (world_id) where state = 'in_play';

-- Number --------------------------------------------------------------------

-- "Session 12": its place in the Saga. Assigned by the store as the world's
-- next number, never reused, so a renamed evening is still the twelfth.
alter table public.sessions add column number integer;

update public.sessions s
   set number = n.number
  from (select id, row_number() over (partition by world_id order by seq) as number
          from public.sessions) n
 where n.id = s.id;

alter table public.sessions
  alter column number set not null,
  add constraint sessions_number_positive check (number > 0),
  add constraint sessions_number_unique unique (world_id, number);

-- Scenes --------------------------------------------------------------------

-- A Scene is Session-local composition (PREP-005), never a World Object. It
-- may say where it happens; the place is a reference, resolved on read.
create table public.session_scenes (
  id          uuid primary key,
  session_id  uuid not null references public.sessions(id) on delete cascade,
  title       text not null,
  purpose     text,
  place_id    uuid references public.world_objects(id) on delete set null,
  position    integer not null,
  lifecycle   text not null default 'active'
                check (lifecycle in ('active', 'archived', 'deleted')),
  version     integer not null default 1 check (version > 0),
  created_at  timestamptz not null,
  seq         bigint generated always as identity
);

create index session_scenes_by_session
  on public.session_scenes (session_id, lifecycle, position, seq);

-- A beat belongs to at most one scene, and is ordered within it. Existing
-- beats belong to none and keep their order among the unplaced.
alter table public.session_beats
  add column scene_id uuid references public.session_scenes(id) on delete set null;

-- Context -------------------------------------------------------------------

-- What tonight brings forward (PREP-006): an object, or a whole Board Section
-- named by the composition that holds it. References and relevance only — the
-- Session never holds a copy of canon.
create table public.session_context (
  id              uuid primary key,
  session_id      uuid not null references public.sessions(id) on delete cascade,
  object_id       uuid references public.world_objects(id) on delete cascade,
  composition_id  uuid references public.compositions(id) on delete cascade,
  section_id      text,
  relevance       text,
  position        integer not null,
  seq             bigint generated always as identity,
  constraint session_context_one_target check (
    (object_id is not null and composition_id is null and section_id is null)
    or (object_id is null and composition_id is not null and section_id is not null)
  )
);

create unique index session_context_object
  on public.session_context (session_id, object_id) where object_id is not null;
create unique index session_context_section
  on public.session_context (session_id, composition_id, section_id) where section_id is not null;
create index session_context_by_session on public.session_context (session_id, position, seq);

-- Checklist -----------------------------------------------------------------

-- Practical preparation tasks (PREP-007). Checkboxes belong here because these
-- are tasks; a Thread is never one.
create table public.session_checklist (
  id          uuid primary key,
  session_id  uuid not null references public.sessions(id) on delete cascade,
  body        text not null,
  done        boolean not null default false,
  in_stage    boolean not null default false,
  position    integer not null,
  version     integer not null default 1 check (version > 0),
  created_at  timestamptz not null,
  seq         bigint generated always as identity
);

create index session_checklist_by_session on public.session_checklist (session_id, position, seq);

alter table public.session_scenes     enable row level security;
alter table public.session_context    enable row level security;
alter table public.session_checklist  enable row level security;
