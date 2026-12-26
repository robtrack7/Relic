import {createHash} from "node:crypto";
import type {TransactionSql} from "postgres";
import type {DeskCard,WorldId} from "@/lib/world/model";
import {uncounted} from "./reverse";

type Creation={sessionId:string;boardId?:string;arcId?:string;createdCards?:readonly DeskCard[]};
export type PreparationReceipt={
  session:string;
  compositions:string[];
  story:string[];
  objects:string[];
  hashes:Record<string,string>;
};

// Hash linked rows inside the creation transaction. Session.version alone
// doesn't change when a GM edits one scene, places a new card or adds a note.
export async function preparationReceipt(tx:TransactionSql,world:WorldId,effect:Creation):Promise<PreparationReceipt|null>{
  const {sessionId,boardId,arcId}=effect;
  const [session]=await tx`select * from sessions where world_id=${world} and id=${sessionId} and state='ready' for update`;
  if(!session)return null;
  const compositions:string[]=[session.composition_id,...boardId?[boardId]:[]];
  const boards=await tx`select * from compositions where world_id=${world} and id=any(${compositions}::uuid[]) order by id for update`;
  if(boards.length!==compositions.length||boards.some(b=>b.kind!==(b.id===boardId?"board":"prep")))return null;
  const objects=(effect.createdCards??[]).map(card=>String(card.objectId)).sort();
  const items=arcId?await tx`select * from story_items where world_id=${world} and (id=${arcId} or arc_id=${arcId}) order by id for update`:[];
  if(arcId&&(!items.some(i=>i.id===arcId)||items.some(i=>i.state!=="planned")))return null;
  const story=items.map(i=>String(i.id));
  const hashes:Record<string,string>={};
  function remember(section:string,rows:unknown){
    hashes[section]=createHash("sha256").update(JSON.stringify(uncounted(rows))).digest("hex");
  }
  remember("Session",session);
  remember("Board",boards);
  remember("Story",items);
  // An empty list of drawn ties is the same as none.
  remember("Placements",await tx`select id,composition_id,object_id,x,y,width,height,lifecycle,
    case when presentation->'semanticEdges'='[]'::jsonb then presentation-'semanticEdges' else presentation end as presentation from composition_items where composition_id=any(${compositions}::uuid[]) or object_id=any(${objects}::uuid[]) order by id for update`);
  remember("Scenes",await tx`select * from session_scenes where session_id=${sessionId} or place_id=any(${objects}::uuid[]) order by id for update`);
  remember("Beats",(await tx`select * from session_beats where session_id=${sessionId} or story_source=any(${story}::text[])
    or split_part(story_source,'/',1)=any(${objects}::text[]) order by id for update`)
    // Receipts from before a beat knew where it came from still match. Having been played does not.
    .map(({story_beat:_,story_words:__,reached_at,...beat})=>reached_at?{...beat,reached_at}:beat));
  remember("Participants",await tx`select r.* from session_beat_refs r join session_beats b on r.beat_id=b.id
    where b.session_id=${sessionId} or r.object_id=any(${objects}::uuid[]) order by r.beat_id,r.object_id for update of r`);
  remember("Context",await tx`select * from session_context where session_id=${sessionId} or object_id=any(${objects}::uuid[]) or composition_id=any(${compositions}::uuid[]) order by id for update`);
  remember("Checklist",await tx`select * from session_checklist where session_id=${sessionId} order by id for update`);
  // These tables may gain references without incrementing the session version.
  // A rescheduled beat, for example, can become another session's successor.
  if((await tx`select 1 from beat_reviews r join session_beats b on b.id=r.successor or b.id=r.beat_id
    where b.session_id=${sessionId} limit 1`).length)return null;
  if(objects.length){
    const mentions=objects.join("|");
    remember("Linked records",await tx`select d.object_id,d.document from entity_documents d join world_objects o on o.id=d.object_id
      where o.world_id=${world} and not (o.id=any(${objects}::uuid[])) and d.document::text ~* ${mentions} order by d.object_id`);
    remember("Linked sheets",await tx`select r.id,r.fields,r.mechanics from representations r join world_objects o on o.id=r.object_id
      where o.world_id=${world} and not (o.id=any(${objects}::uuid[])) and (r.mechanics::text ~* ${mentions} or r.fields::text ~* ${mentions}) order by r.id`);
    remember("Evidence",await tx`select r.session_id,r.revision from session_reviews r join sessions s on s.id=r.session_id
      where s.world_id=${world} and r.entries::text ~* ${mentions} order by r.session_id,r.revision`);
    remember("Encounters",await tx`select id from encounter_participants where object_id=any(${objects}::uuid[]) order by id`);
    remember("Instances",await tx`select id from session_instances where template_id=any(${objects}::uuid[]) order by id`);
    remember("Captures",await tx`select id from session_captures where object_id=any(${objects}::uuid[]) order by id`);
    const cardIds=(effect.createdCards??[]).map(c=>String(c.cardId));
    remember("Groups",await tx`select c.id,g from compositions c cross join lateral jsonb_array_elements(c.spatial_collections) g
      where c.world_id=${world} and g::text ~* ${cardIds.join("|")} order by c.id,g::text`);
    remember("Threads",await tx`select * from thread_plans where thread_id=any(${objects}::uuid[]) order by thread_id,revision`);
    remember("Dependencies",await tx`select * from story_links where world_id=${world} and
      (from_item_id=any(${story}::uuid[]) or to_item_id=any(${story}::uuid[])) order by from_item_id,to_item_id,kind`);
    remember("Linked plans",await tx`select * from story_items where world_id=${world}
      and (thread_ids ?| ${objects}::text[] or (metadata->'participants') ?| ${objects}::text[]) order by id`);
    remember("Relationships",await tx`select * from claims where (subject_id=any(${objects}::uuid[]) or object_value=any(${objects}::uuid[])) and lifecycle<>'archived' order by id`);
    remember("Equipment and abilities",await tx`select * from mechanic_uses where object_id=any(${objects}::uuid[]) order by id`);
    // Relic paints new cards by itself, and undo takes that back. Only a picture somebody asked for is later work.
    remember("Artwork",await tx`select id,status from art_jobs where object_id=any(${objects}::uuid[]) and asked
      and status in ('queued','working','paused','attached') order by id`);
  }
  return {session:sessionId,compositions,story,objects,hashes};
}

// Never delete a board that now owns another task or a live or played session.
// Retire the story through its normal revision trigger to preserve its provenance.
export async function revertPreparation(tx:TransactionSql,world:WorldId,receipt:PreparationReceipt){
  const {session,compositions,story}=receipt;
  if(story.length){
    await tx`delete from story_links where world_id=${world} and from_item_id=any(${story}::uuid[]) and to_item_id=any(${story}::uuid[])`;
    const retired=await tx`update story_items set state='retired',revision=revision+1,updated_at=now()
      where world_id=${world} and id=any(${story}::uuid[]) and state='planned' returning id`;
    if(retired.length!==story.length)throw Error("Story changed");
  }
  const removed=await tx`delete from compositions c where c.world_id=${world} and c.id=any(${compositions}::uuid[])
    and (c.kind='board' or (c.kind='prep' and exists(select 1 from sessions s where s.id=${session}
      and s.world_id=${world} and s.composition_id=c.id and s.state='ready'))) returning id`;
  if(removed.length!==compositions.length)throw Error("Preparation changed");
}
