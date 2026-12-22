-- Finding a world's records read every world's records. That is slow, and it
-- makes unrelated worlds collide when a change is checked for conflicts.
create index world_objects_world on public.world_objects(world_id, lifecycle);
create index session_recordings_session on public.session_recordings(session_id, started_at);
