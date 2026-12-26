import {randomUUID} from "node:crypto";
import type {Sql} from "postgres";
import type {WorldId} from "@/lib/world/model";
import {refreshPlannedLinks} from "./prepared-links";
import {passageEvidence} from "./review-store";

export const outcomes=["completed","changed","deferred","retired","rescheduled","unknown"] as const;
export type BeatReview={beat:string;revision:number;disposition:typeof outcomes[number];evidence:string[];successor:string|null;destination?:{sessionId:string;title:string;active:boolean}|null};
export type Resolution=Omit<BeatReview,"successor"|"destination">&{
  version:number;target?:string;session:string;
  sourceChoice?:"follow"|"snapshot";
  observedSource?:number|null;
};

export async function beatReviews(sql:Sql,world:WorldId,session:string){
  return sql<BeatReview[]>`select distinct on (b.id) b.id beat,r.revision,r.disposition,r.evidence,r.successor,
      case when dest.id is not null then jsonb_build_object('sessionId',dest.id,'title',dest.title,'active',next.lifecycle='active') end as destination
    from beat_reviews r join session_beats b on b.id=r.beat_id join sessions s on s.id=b.session_id
    left join session_beats next on next.id=r.successor
    left join sessions dest on dest.id=next.session_id and dest.world_id=s.world_id
    where s.world_id=${world} and s.id=${session} order by b.id,r.revision desc`;
}

/** Beats whose scene the GM has already set in ink on the Story canvas, with how it reads now. */
export async function inkedBeats(sql:Sql,world:WorldId,session:string):Promise<Record<string,string>>{
  const rows=await sql<{beat:string;title:string}[]>`select b.id beat,i.title from session_beats b join sessions s on s.id=b.session_id
    join story_items i on i.world_id=s.world_id and i.id::text=regexp_replace(b.story_source,'^.*/','') and i.state='established'
    where s.world_id=${world} and s.id=${session} and b.lifecycle='active'`;
  return Object.fromEntries(rows.map(r=>[r.beat,r.title]));
}

export async function resolveBeat(sql:Sql,world:WorldId,input:Resolution):Promise<BeatReview|null>{
  if(!outcomes.includes(input.disposition)||!Array.isArray(input.evidence)||input.evidence.length>100||
     input.evidence.some(v=>typeof v!=="string")||new Set(input.evidence).size!==input.evidence.length)return null;
  const {beat,session,revision,disposition,evidence,target}=input;
  if(["completed","changed"].includes(disposition)&&!evidence.length)return null;
  return sql.begin(async tx=>{
    const [source]=await tx`select b.* from session_beats b join sessions s on b.session_id=s.id
      where s.world_id=${world} and s.id=${session} and b.id=${beat} and s.state='played'
      and (s.settlement_confirmed_at is not null or s.ended_at<=now()-interval '60 seconds')
      and b.lifecycle='active' and b.version=${input.version} for update of s,b`;
    if(!source)return null;
    const [prior]=await tx`select revision,successor from beat_reviews where beat_id=${beat} order by revision desc limit 1`;
    if((prior?.revision??0)!==revision||prior?.successor)return null;
    if(evidence.length){
      const captures=await tx`select id from session_captures where session_id=${session}`;
      const passages=evidence.some(e=>e.startsWith("voice:"))?await passageEvidence(tx as unknown as Sql,world,session,evidence):[];
      const accounts=await tx`select 'review:'||r.revision||':'||(e->>'id') as id
        from session_reviews r cross join lateral jsonb_array_elements(r.entries) e
        where r.session_id=${session} and r.revision=(select max(revision) from session_reviews where session_id=${session})
          and e->>'decision'='accepted'`;
      const available=new Set([...captures,...passages,...accounts].map(c=>c.id));
      if(evidence.some(id=>!available.has(id)))return null;
    }
    let successor=null;
    let destination:BeatReview["destination"];
    if(disposition==="rescheduled"){
      if(!target)return null;
      const [dest]=await tx`select id,title from sessions where world_id=${world} and id=${target} and state in ('planned','ready') for update`;
      if(!dest)return null;
      destination={sessionId:dest.id,title:dest.title,active:true};
      let {body,story_source:link,story_revision:version,source_title:title}=source;
      if(link){
        const [plan]=await tx`select revision,title from current_story_sources where world_id=${world} and source=${link}`;
        if(plan?.revision!==version||input.sourceChoice!==undefined){
          // The draft shown to the GM may already be out of date again.
          if(input.observedSource!==(plan?.revision??null))return null;
          if(input.sourceChoice==="follow"&&plan){
            version=plan.revision;
            title=body=plan.title;
          }else if(input.sourceChoice==="snapshot"){
            link=version=title=null;
          }else return null;
        }
        if((await tx`select id from session_beats where session_id=${target} and lifecycle='active' and story_source=${source.story_source}`).length)return null;
      }
      successor=randomUUID();
      await tx`insert into session_beats(id,session_id,body,position,author,lifecycle,version,created_at,story_source,story_revision,source_title)
        select ${successor},${target},${body},coalesce(max(position),0)+1,'gm','active',1,now(),${link},${version},${title}
        from session_beats where session_id=${target} and scene_id is null and lifecycle='active'`;
      await tx`insert into session_beat_refs(beat_id,object_id,seq) select ${successor},r.object_id,r.seq from session_beat_refs r
        join world_objects o on o.id=r.object_id where r.beat_id=${beat} and o.world_id=${world} and o.lifecycle='active'`;
      if(input.sourceChoice==="follow"&&link&&!link.includes("/")){
        const [delta]=await tx`select r.snapshot,i.thread_ids,i.metadata from story_items i
          join story_revisions r on r.item_id=i.id and r.world_id=i.world_id and r.revision=${source.story_revision}
          where i.world_id=${world} and i.id=${link} and i.revision=${version}`;
        if(!delta)throw Error("The original story revision is unavailable.");
        await refreshPlannedLinks(tx,world,link,delta.snapshot,{threadIds:delta.thread_ids,metadata:delta.metadata},successor);
      }
    }
    await tx`insert into beat_reviews(beat_id,revision,disposition,evidence,successor)
      values(${beat},${revision+1},${disposition},${tx.json(evidence)},${successor})`;
    return {beat,revision:revision+1,disposition,evidence,successor,...(destination?{destination}:{})};
  });
}
