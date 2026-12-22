import {createHash} from "node:crypto";
import type {Sql} from "postgres";
import type {WorldId} from "@/lib/world/model";
import {readReviews,saveReview} from "./review-store";
import {readThreads} from "./thread-store";

export async function historicalImpact(sql:Sql,world:WorldId,id:string,proposedOrder?:number){
  const reviews=await readReviews(sql,world);
  const review=reviews.find(r=>r.entries.some(e=>e.id===id&&e.decision==="accepted"));
  const event=review?.entries.find(e=>e.id===id);
  if(!review||!event)return null;
  const from=Math.min(event.order,proposedOrder??event.order);
  if(!Number.isSafeInteger(from))return null;
  const subject=event.subjectId;
  const threads=(await readThreads(sql,world)).filter(t=>t.plan.evidence.includes(id));
  const linked=threads.map(t=>"Thread evidence · "+t.name);
  const sources=threads.map(t=>"thread:"+t.id+":"+t.revision);
  // A correction must expose decisions citing this account even when the
  // event never had a subject, or the citation points to an older revision.
  const decisions=await sql`select b.id,b.body,r.disposition,r.revision,e.anchor,d.title as destination
    from session_beats b join sessions s on s.id=b.session_id
    join lateral (select * from beat_reviews where beat_id=b.id order by revision desc limit 1) r on true
    cross join lateral jsonb_array_elements_text(r.evidence) e(anchor)
    left join session_beats next on next.id=r.successor
    left join sessions d on d.id=next.session_id and d.world_id=s.world_id
    where s.world_id=${world} and s.id=${review.sessionId}
    and split_part(e.anchor,':',1)='review' and split_part(e.anchor,':',3)=${id}`;
  for(const row of decisions){
    sources.push("decision:"+row.id+":"+row.revision+":"+row.anchor);
    linked.push("Beat decision · "+row.body+" · "+row.disposition+(row.destination?" → "+row.destination:"")+" · review "+row.anchor.split(":")[1]);
  }
  if(subject){
    const others=reviews.flatMap(r=>r.entries.filter(e=>e.decision==="accepted"&&e.id!==id&&e.subjectId===subject&&e.order>=from)
      .map(e=>{
        sources.push("event:"+e.id+":"+r.revision);
        return "Shared subject · session "+r.number+" · position "+e.order+" · "+e.title;
      }));
    const relationships=await sql`select distinct c.id,c.claim_kind,coalesce(r.label,'Unnamed') as name from claims c
      join world_objects o on o.id=case when c.subject_id=${subject} then c.object_value else c.subject_id end
      join representations r on r.object_id=o.id and r.lifecycle='active'
      where o.world_id=${world} and c.lifecycle='active' and c.object_value is not null and (c.subject_id=${subject} or c.object_value=${subject})`;
    const scheduled=await sql`select b.id,b.version,s.title,b.body,sc.title as scene from sessions s join session_beats b on b.session_id=s.id
      left join session_scenes sc on sc.id=b.scene_id and sc.session_id=s.id
      join session_beat_refs r on r.beat_id=b.id where s.world_id=${world} and r.object_id=${subject}
      and b.lifecycle='active' and s.state in ('planned','ready')`;
    const [object]=await sql`select label from representations where object_id=${subject} and lifecycle='active' order by seq limit 1`;
    sources.push(...relationships.map(r=>"claim:"+r.id),...scheduled.map(s=>"beat:"+s.id+":"+s.version));
    linked.push("Subject · "+(object?.label??"Archived object"),...others,
      ...relationships.map(r=>"Relationship · "+r.claim_kind+" · "+r.name),
      ...scheduled.map(s=>"Scheduled appearance · "+s.title+" · "+(s.scene??"Loose beat")+" · "+s.body));
  }
  linked.sort();
  const fingerprint=createHash("sha256").update(JSON.stringify([world,review.sessionId,review.revision,event,from,linked,sources.sort()])).digest("hex");
  return {fingerprint,session:review.sessionId,number:review.number,revision:review.revision,event,linked};
}

export async function correctHistory(sql:Sql,world:WorldId,id:string,revision:number,title:string,order:number,withdraw:boolean,fingerprint:string){
  const review=(await readReviews(sql,world)).find(r=>r.entries.some(e=>e.id===id&&e.decision==="accepted"));
  if(!review||review.revision!==revision)return {error:"The review changed. Reload before editing history."};
  const entries=review.entries.map(e=>e.id!==id?e:{...e,title,order,decision:withdraw?"declined":"accepted"});
  return saveReview(sql,world,review.sessionId,revision,entries,review.recap,async tx=>{
    const current=await historicalImpact(tx,world,id,order);
    return !!current&&current.fingerprint===fingerprint;
  });
}
