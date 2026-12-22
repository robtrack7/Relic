-- Chats with the Librarian (LBR-005). A world may hold many; one is open at a time.
-- What is said in a chat is never canon. `summary` and `carried` are condensed from it for the model alone.
create table librarian_chats (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references worlds(id) on delete cascade,
  title text not null default '' check (length(title) <= 120),
  created_at timestamptz not null default now(),
  -- The chat opened last is the one every workspace shows.
  opened_at timestamptz not null default clock_timestamp(),
  spoke_at timestamptz,
  archived_at timestamptz,
  -- A chat that carries on from another begins with a note of what was said there.
  came_from uuid references librarian_chats(id) on delete set null,
  carried text not null default '',
  -- Messages up to `condensed` are in the summary. They are all still here to read.
  summary text not null default '',
  condensed bigint not null default 0
);
create index librarian_chats_open on librarian_chats (world_id, opened_at desc) where archived_at is null;
alter table librarian_chats enable row level security;

alter table librarian_messages add column chat_id uuid references librarian_chats(id) on delete cascade;
-- What each world has said so far becomes its first chat.
insert into librarian_chats (world_id, title, created_at, opened_at, spoke_at)
  select world_id, case when length(asked) > 48 then regexp_replace(left(asked, 48), '\s+\S*$', '') || '…' else asked end, first, last, last
  from (select world_id, upper(left(said, 1)) || substr(said, 2) as asked, first, last
    from (select world_id, coalesce(regexp_replace((array_agg(body order by seq) filter (where role = 'gm'))[1], '\s+', ' ', 'g'), '') as said, min(said_at) as first, max(said_at) as last
      from librarian_messages group by world_id) spoken) named;
update librarian_messages m set chat_id = c.id from librarian_chats c where c.world_id = m.world_id;
alter table librarian_messages alter column chat_id set not null;
create index librarian_messages_by_chat on librarian_messages (chat_id, seq);

-- How the GM likes to work, in their own words. A null world means all of theirs.
create table librarian_notes (
  owner_digest text not null check (length(owner_digest) = 64),
  world_id uuid references worlds(id) on delete cascade,
  body text not null check (length(body) <= 2000),
  unique nulls not distinct (owner_digest, world_id)
);
alter table librarian_notes enable row level security;

-- Lines the Librarian would like to add. Nothing reads them until the GM says yes.
create table librarian_note_suggestions (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references worlds(id) on delete cascade,
  line text not null check (length(line) between 1 and 200),
  everywhere boolean not null default false,
  decided boolean not null default false,
  seq bigint generated always as identity
);
create unique index librarian_note_suggestions_once on librarian_note_suggestions (world_id, lower(line));
alter table librarian_note_suggestions enable row level security;
