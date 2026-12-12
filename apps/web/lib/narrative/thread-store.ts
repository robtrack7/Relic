import type { Sql } from "postgres";
import type { WorldId } from "@/lib/world/model";
import { emptyPlan, validPlan, type ThreadPlan, type ThreadRecord } from "./thread-plan";

export async function readThreads(sql: Sql, world: WorldId): Promise<ThreadRecord[]> {
  const rows = await sql<ThreadRecord[]>`
    select o.id, coalesce(r.label,'Untitled thread') as name, coalesce(p.revision,0) as revision, p.plan
    from world_objects o join representations r on r.object_id=o.id
    left join lateral (select revision, plan from thread_plans where thread_id=o.id order by revision desc limit 1) p on true
    where o.world_id=${world} and o.lifecycle='active' and r.kind='thread' and r.lifecycle='active'
    order by r.seq`;
  return rows.map(r => ({...r, plan: r.plan ?? emptyPlan()}));
}

export async function writePlan(sql: Sql, world: WorldId, id: string, revision: number, plan: ThreadPlan) {
  return sql.begin(async tx => {
    const [thread] = await tx`
      select o.id from world_objects o join representations r on r.object_id=o.id
      where o.world_id=${world} and o.id=${id} and o.lifecycle='active' and r.kind='thread' and r.lifecycle='active'
      for update of o`;
    if (!thread) return false;
    const [latest] = await tx`select coalesce(max(revision),0) as revision from thread_plans where thread_id=${id}`;
    if (latest?.revision !== revision) return false;
    const events = await tx<{id:string}[]>`
      select e->>'id' as id from sessions s
      join lateral (select entries from session_reviews where session_id=s.id order by revision desc limit 1) r on true
      cross join lateral jsonb_array_elements(r.entries) e
      where s.world_id=${world} and s.state='played' and e->>'decision'='accepted'`;
    if (!validPlan(plan, new Set(events.map(e => e.id)))) return false;
    await tx`insert into thread_plans (thread_id,revision,plan) values (${id},${revision+1},${tx.json(plan)})`;
    return true;
  });
}
