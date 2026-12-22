-- How the Librarian sounds in one world: a line or two about its people's speech, in words the GM can change.
-- Kept beside the notes, so it moves with a recovered workspace. Only the row for a world has one.
alter table public.librarian_notes add column voice text not null default '' check (length(voice) <= 700);
