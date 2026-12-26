import type {TransactionSql} from "postgres";

function members(threads:unknown,participants:unknown){
  const ids=[...(Array.isArray(threads)?threads:[]),...(Array.isArray(participants)?participants:[])];
  return new Set(ids.filter((id):id is string=>typeof id==="string"));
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
