import type {Sql,TransactionSql} from "postgres";
import {asWorldObjectId,type ObjectRef,type Prep,type WorldId} from "@/lib/world/model";
import {readStoryItems} from "./story-store";
import {readThreads} from "./thread-store";

function members(threads:unknown,participants:unknown){
  const ids=[...(Array.isArray(threads)?threads:[]),...(Array.isArray(participants)?participants:[])];
  return new Set(ids.filter((id):id is string=>typeof id==="string"));
}

/** Build the same list whether or not a participant has a Desk placement. */
export async function preparedPlans(sql:Sql,world:WorldId):Promise<NonNullable<Prep["plans"]>>{
  const [threads,items]=await Promise.all([readThreads(sql,world),readStoryItems(sql,world)]);
  const plans:NonNullable<Prep["plans"]>=[];
  const refs=new Map<string,ObjectRef>();
  for(const thread of threads){
    const ref:ObjectRef={objectId:asWorldObjectId(thread.id),kind:"thread",label:thread.name};
    refs.set(thread.id,ref);
    for(const branch of thread.plan.branches)if(branch.carried)
      plans.push({id:thread.id+"/"+branch.id,title:branch.title,revision:thread.revision,refs:[ref]});
  }
  const pending=items.filter(item=>item.kind!=="arc"&&item.state==="planned"&&item.metadata.piece!=="gap"&&item.metadata.piece!=="idea").map(item=>({
    item,ids:members(item.threadIds,item.metadata.participants)
  }));
  const ids=[...new Set(pending.flatMap(row=>[...row.ids]))].filter(id=>!refs.has(id));
  if(ids.length){
    const rows=await sql<ObjectRef[]>`select distinct on(o.id) o.id as "objectId",r.kind,coalesce(r.label,'Untitled') as label
      from world_objects o join representations r on r.object_id=o.id
      where o.world_id=${world} and o.lifecycle='active' and r.lifecycle='active' and o.id::text=any(${sql.array(ids)}::text[])
      order by o.id,r.seq`;
    for(const ref of rows)refs.set(ref.objectId,ref);
  }
  for(const {item,ids} of pending)plans.push({
    id:item.id,title:item.title,revision:item.revision,refs:[...ids].flatMap(id=>refs.get(id)??[])
  });
  return plans;
}

// Only apply the source delta. Unchanged links that a GM removed for this
// session stay removed, and extra session references remain in their order.
export async function refreshPlannedLinks(tx:TransactionSql,world:string,source:string,
  prior:{thread_ids:unknown;metadata?:{participants?:unknown}},
  next:{threadIds:unknown;metadata:{participants?:unknown}},onlyBeat?:string){
  const before=members(prior.thread_ids,prior.metadata?.participants);
  const after=members(next.threadIds,next.metadata.participants);
  const removed=[...before].filter(id=>!after.has(id));
  const added=[...after].filter(id=>!before.has(id));
  if(!removed.length&&!added.length)return;
  // The source refresh trigger (or reschedule) already holds the session locks.
  const rows=await tx`select b.id from session_beats b join sessions s on s.id=b.session_id
    where s.world_id=${world} and s.state in ('planned','ready') and b.lifecycle='active'
      and b.story_source=${source} and (${onlyBeat??null}::uuid is null or b.id=${onlyBeat??null})`;
  if(!rows.length)return;
  const beats=rows.map(row=>row.id);
  if(removed.length)await tx`delete from session_beat_refs
    where beat_id=any(${beats}::uuid[]) and object_id::text=any(${tx.array(removed)}::text[])`;
  if(added.length)await tx`insert into session_beat_refs(beat_id,object_id,seq)
    select b.id,o.id,coalesce((select max(seq) from session_beat_refs where beat_id=b.id),-1)+a.ordinal
    from unnest(${beats}::uuid[]) b(id)
    cross join unnest(${tx.array(added)}::text[]) with ordinality a(id,ordinal)
    join world_objects o on o.id::text=a.id and o.world_id=${world} and o.lifecycle='active'
    on conflict (beat_id,object_id) do nothing`;
}
