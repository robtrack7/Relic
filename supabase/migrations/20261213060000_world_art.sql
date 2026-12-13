create table public.world_art (
 id uuid primary key default gen_random_uuid(),
 world_id uuid not null references worlds(id) on delete cascade,
 origin text not null check(origin in ('upload','generated')),
 description text not null check(length(description) between 1 and 500),
 image bytea not null,
 thumbnail bytea not null,
 created_at timestamptz not null default now(),
 expires_at timestamptz,
 unique(world_id,id)
);
alter table world_art enable row level security;
create index world_art_recent on world_art(world_id,created_at desc);

create table public.art_jobs (
 id uuid primary key default gen_random_uuid(),
 world_id uuid not null references worlds(id) on delete cascade,
 object_id uuid not null references world_objects(id) on delete cascade,
 version int not null,
 description text not null,
 priority boolean not null,
 status text not null default 'queued' check(status in ('queued','working','attached','candidate','failed','paused','expired')),
 asset_id uuid,
 message text,
 created_at timestamptz not null default now(),
 started_at timestamptz,
 foreign key(world_id,asset_id) references world_art(world_id,id)
);
alter table art_jobs enable row level security;
create unique index art_jobs_active on art_jobs(world_id,object_id) where status in ('queued','working','paused');
create index art_jobs_queue on art_jobs(world_id,status,priority desc,created_at);

-- A managed image belongs to the same world as the representation, even on restore.
create function public.check_world_art() returns trigger language plpgsql set search_path=public as $$
declare asset uuid;
begin
 if new.fields->>'image' like '/api/art?%' then
   select a.id into asset from world_art a join world_objects o on o.world_id=a.world_id
   where o.id=new.object_id and '/api/art?id='||a.id=new.fields->>'image' for update of a;
   if asset is null then raise exception 'Artwork unavailable in this world'; end if;
   update world_art set expires_at=null where id=asset;
 end if;
 return new;
end;
$$;
create trigger check_world_art before insert or update of fields on representations
  for each row execute function check_world_art();

-- Queue only after a representation exists. Version and title are rechecked at dispatch.
create function public.queue_world_art() returns trigger language plpgsql set search_path=public as $$
declare campaign uuid;
declare policy text;
declare important boolean;
begin
 if new.kind not in ('character','place','artifact','faction') or coalesce(trim(new.label),'')=''
    or new.lifecycle<>'active' or coalesce(new.fields->>'image','')<>'' then return new; end if;
 select a.world_id,coalesce(s.art,'selective') into campaign,policy from world_objects o
 join world_access a on a.world_id=o.world_id left join ai_world_settings s on s.world_id=o.world_id
 where o.id=new.object_id and o.lifecycle='active';
 important:=new.kind in ('character','place');
 if campaign is null or policy='off' or (policy='selective' and not important) then return new; end if;
 insert into art_jobs(world_id,object_id,version,description,priority)
 values(campaign,new.object_id,new.version,left(new.label,450)||' · '||new.kind,important)
 on conflict do nothing;
 return new;
end;
$$;
create trigger queue_world_art after insert on representations for each row execute function queue_world_art();
