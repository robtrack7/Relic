import type {Sql,TransactionSql} from "postgres";
import {refreshPlannedLinks} from "./prepared-links";
import {randomUUID} from "node:crypto";
import {createStoryItem,updateStoryItem,type StoryItem} from "./story-store";

export type Draft=Pick<StoryItem,"title"|"kind"|"summary"|"storyOrder"|"threadIds"|"arcId">&{
  id?:string;revision?:number;participants:string[];follows:string[];retire?:boolean;undo?:boolean;
};
const idPattern=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const ids=(value:unknown):value is string[]=>Array.isArray(value)&&value.length<=100&&value.every(v=>typeof v==="string"&&idPattern.test(v))&&new Set(value).size===value.length;

export async function authorStory(sql:Sql,world:string,draft:Draft){
  return sql.begin(tx=>authorStoryIn(tx,world,draft,"gm"));
}

export async function authorStoryIn(tx:TransactionSql,world:string,draft:Draft,author:"gm"|"librarian"){
    // Serialize edits to the dependency graph so concurrent opposite edges cannot form a cycle.
    if(!(await tx`select id from worlds where id=${world} for update`).length)return null;
    const id=draft.id??randomUUID();
    if(!idPattern.test(id))return null;
    const [existing]=await tx`select * from story_items where world_id=${world} and id=${id} for update`;
    if(draft.id&&(!existing||existing.revision!==draft.revision||existing.state==="established"))return null;
    let state:StoryItem["state"]=draft.retire?"retired":"planned";
    if(draft.undo&&existing){
      const [row]=await tx`select snapshot from story_revisions where world_id=${world} and item_id=${id} and revision=${existing.revision-1}`;
      const prior=row?.snapshot??existing;
      state=row?prior.state:"retired";
      draft={id,revision:existing.revision,title:prior.title,kind:prior.kind,summary:prior.summary,storyOrder:prior.story_order,arcId:prior.arc_id,threadIds:prior.thread_ids,participants:prior.metadata.participants??[],follows:prior.metadata.follows??[]};
    }
    if(!["arc","beat","event"].includes(draft.kind)||typeof draft.title!=="string"||!draft.title.trim()||draft.title.length>180||
       typeof draft.summary!=="string"||draft.summary.length>12000||!Number.isSafeInteger(draft.storyOrder)||Math.abs(draft.storyOrder)>1e9||
       !ids(draft.threadIds)||!ids(draft.participants)||!ids(draft.follows)||draft.follows.includes(id))return null;
    if(draft.arcId!==null){
      if(draft.kind==="arc"||!idPattern.test(draft.arcId)||!(await tx`select 1 from story_items where id=${draft.arcId} and world_id=${world} and kind='arc' and state<>'retired'`).length)return null;
    }
    if(existing?.kind==="arc"&&(draft.kind!=="arc"||state==="retired")&&(await tx`select 1 from story_items where arc_id=${id} and state<>'retired'`).length)return null;
    for(const [kind,values] of [["thread",draft.threadIds],["participant",draft.participants]] as const){
      if(!values.length)continue;
      const rows=await tx`select distinct o.id from world_objects o join representations r on o.id=r.object_id where o.world_id=${world}
        and o.id in ${tx([...values])} and o.lifecycle='active' and r.lifecycle='active' and (${kind}='participant' or r.kind='thread')`;
      if(rows.length!==values.length)return null;
    }
    if(draft.follows.length){
      const targets=await tx`select id from story_items where world_id=${world} and id in ${tx(draft.follows)} and state<>'retired'`;
      if(targets.length!==draft.follows.length)return null;
      const cycle=await tx`with recursive chain(node) as (
        select to_item_id from story_links where world_id=${world} and from_item_id=${id} and kind='follows'
        union select l.to_item_id from story_links l join chain c on l.from_item_id=c.node where l.world_id=${world} and l.kind='follows'
      ) select node from chain where node in ${tx(draft.follows)} limit 1`;
      if(cycle.length)return null;
    }
    if(state==="retired"&&(await tx`select 1 from story_links where world_id=${world} and from_item_id=${id}`).length)return null;
    const item:StoryItem={id,worldId:world,kind:draft.kind,state,title:draft.title.trim(),summary:draft.summary,storyOrder:draft.storyOrder,
      arcId:draft.arcId,threadIds:draft.threadIds,revision:existing?.revision??0,metadata:{...existing?.metadata,participants:draft.participants,follows:draft.follows,author}};
    const scoped=tx as unknown as Sql;
    const saved=existing?await updateStoryItem(scoped,world,id,existing.revision,item):await createStoryItem(scoped,world,item);
    if(!saved)return null;
    if(existing&&saved.state==="planned"&&saved.kind!=="arc"){
      await refreshPlannedLinks(tx,world,id,{thread_ids:existing.thread_ids,metadata:existing.metadata},saved);
    }
    // Lines that stay keep what the GM wrote on them.
    const follows=state==="retired"?[]:draft.follows;
    await tx`delete from story_links where world_id=${world} and to_item_id=${id} and kind='follows' and not (from_item_id=any(${follows}::uuid[]))`;
    for(const source of follows)await tx`insert into story_links(world_id,from_item_id,to_item_id,kind) values(${world},${source},${id},'follows') on conflict do nothing`;
    return saved;
}
