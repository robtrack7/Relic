-- A Relationship that stopped being true (REL-007). Ending is not archiving:
-- an archived claim was a mistake, an ended one is history. Every reader that
-- asks for 'active' claims goes on seeing only what is true now.
alter table public.claims drop constraint claims_lifecycle_check;
alter table public.claims add constraint claims_lifecycle_check
  check (lifecycle in ('active','archived','deleted','ended'));
alter table public.claims
  add column ended_at timestamptz,
  add column ended_label text check (ended_label is null or length(btrim(ended_label)) between 1 and 200),
  add constraint claims_ended_is_whole check (lifecycle <> 'ended' or (ended_at is not null and object_value is not null));
