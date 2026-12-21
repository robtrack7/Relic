-- One picture style per world. Null means the usual one.
alter table public.ai_world_settings add column picture jsonb;
-- The words a picture was painted from, kept with it so the GM can see them.
alter table public.world_art add column prompt text;
alter table public.art_jobs
  add column framing text,
  -- Asked for by the GM or the Librarian, rather than started by Relic on its own.
  add column asked boolean not null default false,
  -- The GM accepted it, so it may go on an inked record.
  add column approved boolean not null default false,
  -- The picture it takes the place of, put back by Undo.
  add column replaces jsonb,
  -- What was asked for while Relic was already painting its own.
  add column next jsonb;
