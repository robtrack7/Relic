-- A GM may explicitly confirm the end of play before the safety undo window
-- expires. Keep ended_at as the actual end of play and record the separate
-- decision that makes the session available to Settlement immediately.
alter table public.sessions add column settlement_confirmed_at timestamptz;

comment on column public.sessions.settlement_confirmed_at is
  'When the GM explicitly confirmed the end and entered Settlement';
