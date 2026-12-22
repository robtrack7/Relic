-- Whether accepting Librarian work in Recent work also settles new objects as Ink.
-- The GM's Accept is the deliberate act; the Librarian itself still never inks.
alter table public.ai_world_settings add column accept_ink boolean not null default true;
