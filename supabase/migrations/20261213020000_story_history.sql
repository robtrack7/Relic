alter table story_items add unique(world_id,id);
alter table story_items add foreign key(world_id,arc_id) references story_items(world_id,id);
alter table story_links add foreign key(world_id,from_item_id) references story_items(world_id,id);
alter table story_links add foreign key(world_id,to_item_id) references story_items(world_id,id);
create table story_revisions (
  world_id uuid not null,
  item_id uuid not null,
  revision int not null,
  snapshot jsonb not null,
  recorded_at timestamptz not null default now(),
  foreign key(world_id,item_id) references story_items(world_id,id) on delete cascade,
  primary key(item_id, revision)
);
alter table story_revisions enable row level security;
create function record_story_revision() returns trigger language plpgsql set search_path = public as $$
begin
  insert into story_revisions(world_id,item_id,revision,snapshot) values(new.world_id,new.id,new.revision,to_jsonb(new));
  return new;
end;
$$;
create trigger story_revision after insert or update on story_items for each row execute function record_story_revision();
