import type {Sql} from "postgres";
import type {WorldId} from "@/lib/world/model";
import {readReviews,saveReview} from "./review-store";
import {readThreads} from "./thread-store";

export async function historicalImpact(sql:Sql,world:WorldId,id:string){
  const reviews=await readReviews(sql,world);
  const review=reviews.find(r=>r.entries.some(e=>e.id===id&&e.decision==="accepted"));
  const event=review?.entries.find(e=>e.id===id);
  if(!review||!event)return null;
  const subject=event.subjectId;
  const linked=(await readThreads(sql,world)).filter(t=>t.plan.evidence.includes(id)).map(t=>"Thread evidence · "+t.name);
  if(subject){
    const others=reviews.flatMap(r=>r.entries.filter(e=>e.decision==="accepted"&&e.id!==id&&e.subjectId===subject&&e.order>=event.order)
      .map(e=>"Shared subject · session "+r.number+" · "+e.title));
    const relationships=await sql`select distinct c.claim_kind,coalesce(r.label,'Unnamed') as name from claims c
      join world_objects o on o.id=case when c.subject_id=${subject} then c.object_value else c.subject_id end
      join representations r on r.object_id=o.id and r.lifecycle='active'
      where o.world_id=${world} and c.lifecycle='active' and c.object_value is not null and (c.subject_id=${subject} or c.object_value=${subject})`;
    const scheduled=await sql`select s.title,b.body from sessions s join session_beats b on b.session_id=s.id
      join session_beat_refs r on r.beat_id=b.id where s.world_id=${world} and r.object_id=${subject}
      and b.lifecycle='active' and s.state in ('planned','ready')`;
    const [object]=await sql`select label from representations where object_id=${subject} and lifecycle='active' order by seq limit 1`;
    linked.push("Subject · "+(object?.label??"Archived object"),...others,
      ...relationships.map(r=>"Relationship · "+r.claim_kind+" · "+r.name),
      ...scheduled.map(s=>"Scheduled appearance · "+s.title+" · "+s.body));
  }
  return {session:review.sessionId,number:review.number,revision:review.revision,event,linked};
}

export async function correctHistory(sql:Sql,world:WorldId,id:string,revision:number,title:string,order:number,withdraw:boolean){
  const review=(await readReviews(sql,world)).find(r=>r.entries.some(e=>e.id===id&&e.decision==="accepted"));
  if(!review||review.revision!==revision)return {error:"The review changed. Reload before editing history."};
  const entries=review.entries.map(e=>e.id!==id?e:{...e,title,order,decision:withdraw?"declined":"accepted"});
  return saveReview(sql,world,review.sessionId,revision,entries,review.recap);
}
