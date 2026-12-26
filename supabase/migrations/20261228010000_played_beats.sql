-- Playing from a scene's own board. A session beat knows which beat of the scene it was copied from, the words it was
-- copied with (so a GM's separate wording is never replaced), and when the table first got to it. Being reached is part of
-- the session's own record. It says nothing about the world: Settlement decides what happened.
alter table public.session_beats
  add column story_beat  text check (length(story_beat) between 1 and 80),
  add column story_words text,
  add column reached_at  timestamptz;
create unique index session_beats_by_story_beat on public.session_beats (scene_id, story_beat)
  where lifecycle = 'active' and story_beat is not null and scene_id is not null;
