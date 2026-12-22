-- A branch is a scene that could still come. The GM readies every side of a choice, so a possible scene can be prepared like a planned one.
create or replace view current_story_sources with (security_invoker=true) as
select world_id,id::text as source,revision,title from story_items
where kind in ('beat','event') and state in ('planned','possible') and coalesce(metadata->>'piece','scene') not in ('gap','idea')
union all
select o.world_id, o.id::text || '/' || (branch->>'id'), latest.revision, branch->>'title'
from world_objects o join lateral (select revision,plan from thread_plans where thread_id=o.id order by revision desc limit 1) latest on true
cross join lateral jsonb_array_elements(latest.plan->'branches') branch
where o.lifecycle='active' and branch->>'carried'='true';
