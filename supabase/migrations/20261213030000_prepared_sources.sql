alter table session_beats add column story_source text,
  add column story_revision int,
  add column source_title text,
  add constraint complete_source check (
    (story_source is null and story_revision is null and source_title is null)
    or (story_source is not null and story_revision is not null and source_title is not null));
create unique index session_story_source on session_beats(session_id,story_source) where lifecycle='active' and story_source is not null;

create view current_story_sources with (security_invoker=true) as
select world_id,id::text as source,revision,title from story_items
where kind in ('beat','event') and state='planned'
union all
select o.world_id, o.id::text || '/' || (branch->>'id'), latest.revision, branch->>'title'
from world_objects o join lateral (select revision,plan from thread_plans where thread_id=o.id order by revision desc limit 1) latest on true
cross join lateral jsonb_array_elements(latest.plan->'branches') branch
where o.lifecycle='active' and branch->>'carried'='true';

-- Lock affected sessions in the same order as launch. Preserve a GM's separate wording.
create function refresh_prepared_sources() returns trigger language plpgsql set search_path=public as $$
declare
  campaign uuid;
  source_prefix text;
begin
  if tg_table_name='story_items' then
    campaign:=new.world_id;
    source_prefix:=new.id::text;
  else
    select world_id into campaign from world_objects where id=new.thread_id;
    source_prefix:=new.thread_id::text || '/%';
  end if;
  perform 1 from sessions where world_id=campaign and state in ('planned','ready') order by id for update;
  update session_beats b set
    body=case when b.body=b.source_title then src.title else b.body end,
    source_title=src.title,story_revision=src.revision,version=b.version+1
    from sessions s,current_story_sources src where b.session_id=s.id and s.world_id=campaign
    and s.state in ('planned','ready') and src.world_id=campaign and src.source=b.story_source
    and src.source like source_prefix and b.lifecycle='active' and src.revision>b.story_revision;
  return new;
end;
$$;
create trigger refresh_story_beats after update on story_items for each row execute function refresh_prepared_sources();
create trigger refresh_thread_beats after insert on thread_plans for each row execute function refresh_prepared_sources();
