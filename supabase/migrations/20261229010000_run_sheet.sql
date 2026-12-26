-- What the GM runs a session from: the story so far to read aloud, how the session opens, clues within reach and any page
-- of rules. It is preparation, so it belongs to the session alone and says nothing about the world.
alter table public.sessions add column run_sheet jsonb check (run_sheet is null or jsonb_typeof(run_sheet) = 'object');
