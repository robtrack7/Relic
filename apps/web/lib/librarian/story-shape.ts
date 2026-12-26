/**
 * Shaping what is already on the Story canvas: wording, beats, who is in a
 * scene, which thread it belongs to, the condition on a line, sagas and stacks.
 *
 * It works through the same actions the GM's own hands use, and saves through
 * the same save, so revisions, loops and history are checked exactly as they
 * are for the GM. What has happened is history: only the GM changes it.
 */
import {randomUUID} from "node:crypto";
import type {Sql,TransactionSql} from "postgres";
import type {WorldId} from "@/lib/world/model";
import {diff} from "@/lib/story/canvas";
import {addBeat,connect,editBeat,editWords,foldScenes,gatherThread,linkEntity,moveBeat,nameThread,putPressure,removeBeat,sagaOf,sceneOf,setCondition,setThread,threadOf,unfold,unlinkEntity} from "@/lib/story/actions";
import {isDrawn} from "@/lib/story/beats";
import {isColour,THREAD_COLOURS,type Scene,type StoryDoc} from "@/lib/story/model";
import {readStory,saveStoryIn,StoryRefused} from "@/lib/story/store";
import {stands,type Stood} from "@/lib/story/sketch-store";
import type {Hands} from "./hands";
import type {LibrarianTool,ToolOutcome} from "./model";

const text=(max:number,description?:string)=>({type:"string",maxLength:max,...(description?{description}:{})});
const many=(items:object,max:number,description?:string)=>({type:"array",items,maxItems:max,...(description?{description}:{})});
const words=(v:unknown,max:number)=>typeof v==="string"?v.trim().slice(0,max):"";
const list=(v:unknown,max:number):Record<string,unknown>[]=>Array.isArray(v)?v.slice(0,max).filter(x=>x&&typeof x==="object"):[];
const same=(a:string,b:string)=>a.trim().toLowerCase()===b.trim().toLowerCase();

export type Shaped=Readonly<{before:StoryDoc;revisions:Readonly<Record<string,number>>;canvasRevision:number;/** What it was before. The same when only scenes changed. */canvasBefore?:number}>;

/** Apply the requested changes to a copy of the story. A string is a refusal to pass back to the model. */
export function shapeStory(input:Record<string,unknown>,doc:StoryDoc,cite:Hands["catalogue"]):{doc:StoryDoc;did:string[];left:string[]}|string{
  let next=doc;
  const did:string[]=[],left:string[]=[];
  const threaded=new Map<string,string[]>();
  const find=(title:string):Scene|string=>{
    const hits=next.story.scenes.filter(s=>same(s.title,title)&&!s.sheet);
    if(!hits.length)return `“${title}” isn’t a scene on the canvas. Use an exact title.`;
    return hits.at(-1)!;
  };
  const threadNamed=(name:string,colour?:string)=>{
    const known=next.story.threads.find(t=>same(t.name,name));
    if(known){
      if(colour&&isColour(colour)&&colour!==known.colour){next=nameThread(next,{...known,colour});did.push(`made ${known.name} ${colour}`);}
      return threadOf(next,known.id)!;
    }
    const used=new Set(next.story.threads.map(t=>t.colour));
    const thread={id:randomUUID(),name:name.slice(0,80),colour:colour&&isColour(colour)?colour:THREAD_COLOURS.find(c=>!used.has(c))??"slate"};
    next=nameThread(next,thread);
    return thread;
  };

  for(const change of list(input.scenes,12)){
    const found=find(words(change.scene,180));
    if(typeof found==="string")return found;
    if(found.state==="happened"||found.record)return `“${found.title}” has happened. Only the GM changes history.`;
    const id=found.id;
    const title=words(change.title,180),body=typeof change.text==="string"?words(change.text,1200):undefined;
    if(title||body!==undefined){next=editWords(next,id,{title:title||found.title,text:body??found.text??""});did.push(`reworded “${title||found.title}”`);}
    for(const b of (Array.isArray(change.remove_beats)?change.remove_beats:[]).slice(0,8)){
      const beat=sceneOf(next,id)!.beats.find(x=>same(x.title,words(b,180)));
      if(!beat)return `“${found.title}” has no beat called “${words(b,180)}”.`;
      next=removeBeat(next,id,beat.id);did.push(`took out “${beat.title}”`);
    }
    for(const b of list(change.rename_beats,8)){
      const beat=sceneOf(next,id)!.beats.find(x=>same(x.title,words(b.beat,180)));
      if(!beat||!words(b.title,180))return `“${found.title}” has no beat called “${words(b.beat,180)}”.`;
      next=editBeat(next,id,beat.id,{title:words(b.title,180)});did.push(`reworded a beat`);
    }
    for(const b of (Array.isArray(change.add_beats)?change.add_beats:[]).slice(0,8)){
      const beatTitle=words(b,180);
      if(!beatTitle)continue;
      next=addBeat(next,id,{id:randomUUID(),title:beatTitle});did.push(`added “${beatTitle}”`);
    }
    if(Array.isArray(change.beat_order)){
      if(isDrawn(sceneOf(next,id)!.beats))return `The GM has drawn the lines between the beats of “${found.title}”, so their order is theirs to change.`;
      const order=change.beat_order.map(t=>words(t,180));
      order.forEach((t,i)=>{const beat=sceneOf(next,id)!.beats.find(x=>same(x.title,t));if(beat)next=moveBeat(next,id,beat.id,i);});
      did.push("reordered beats");
    }
    for(const c of list(change.cast,12)){
      const ref=typeof c.record==="number"?cite.resolve(c.record):undefined;
      if(!ref)return "One of the cast isn’t a record you have a citation for. Search first.";
      const beat=words(c.beat,180)?sceneOf(next,id)!.beats.find(x=>same(x.title,words(c.beat,180))):undefined;
      if(words(c.beat,180)&&!beat)return `“${found.title}” has no beat called “${words(c.beat,180)}”.`;
      next=linkEntity(next,id,{entityId:ref.objectId,...(words(c.why,200)?{part:words(c.why,200)}:{})},beat?.id);did.push(`brought in ${ref.label}`);
    }
    for(const r of (Array.isArray(change.remove_cast)?change.remove_cast:[]).slice(0,12)){
      const ref=typeof r==="number"?cite.resolve(r):undefined;
      if(ref){next=unlinkEntity(next,id,ref.objectId);did.push(`took ${ref.label} out`);}
    }
    const threadName=words(change.thread,80);
    if(threadName){
      const colour=words(change.colour,20);
      if(colour&&!isColour(colour))return `Choose a colour from ${THREAD_COLOURS.join(", ")}.`;
      const thread=threadNamed(threadName,colour);
      if(sceneOf(next,id)!.thread!==thread.id){next=setThread(next,[id],thread);threaded.set(thread.name,[...threaded.get(thread.name)??[],`“${sceneOf(next,id)!.title}”`]);}
    }else if(words(change.colour,20)){
      const colour=words(change.colour,20);
      if(!isColour(colour))return `Choose a colour from ${THREAD_COLOURS.join(", ")}.`;
      const thread=threadOf(next,sceneOf(next,id)!.thread);
      if(!thread)return `“${found.title}” is on no thread. Name one with thread first.`;
      next=nameThread(next,{...thread,colour});did.push(`coloured ${thread.name||"its thread"}`);
    }
    const after=list(change.follows??change.after,6);
    for(const a of after){
      const from=find(words(a.scene,180));
      if(typeof from==="string")return from;
      const condition=words(a.condition,200);
      const outcome=connect(next,from.id,id,condition?{condition}:{});
      // A line that can't be drawn is left out and said. The rest of the work stands.
      if(outcome.refused!==undefined){const title=sceneOf(next,id)!.title;left.push(from.id===id?outcome.refused:`“${title}” already comes before “${from.title}”, so it can’t follow it as well.`);continue;}
      next=outcome.doc;
      const link=next.story.links.find(l=>l.from===from.id&&l.to===id);
      if(link&&condition)next=setCondition(next,link.id,condition);
      const to=sceneOf(next,id)!.title;
      did.push(condition?`“${to}” now follows “${from.title}” only if: ${condition}`:`joined “${to}” after “${from.title}”`);
    }
  }

  // One line per thread, however many scenes went onto it.
  for(const [name,titles] of threaded)did.push(`put ${new Intl.ListFormat("en",{type:"conjunction"}).format(titles)} on ${name}`);

  for(const t of list(input.threads,8)){
    const thread=next.story.threads.find(x=>same(x.name,words(t.thread,80))),name=words(t.name,80),colour=words(t.colour,20);
    if(!thread)return `There is no thread called “${words(t.thread,80)}”.`;
    if(colour&&!isColour(colour))return `Choose a colour from ${THREAD_COLOURS.join(", ")}.`;
    if(!name&&!colour)continue;
    next=nameThread(next,{...thread,...(name?{name}:{}),...(colour?{colour}:{})});
    did.push(name?`renamed ${thread.name||"a thread"} to ${name}`:`made ${thread.name||"the thread"} ${colour}`);
  }

  for(const g of list(input.sagas,4)){
    const name=words(g.name,80);
    if(!name)return "Give the saga a name.";
    const known=(next.layout.sagas??[]).find(s=>same(s.name,name));
    const saga=known??{id:randomUUID(),name};
    for(const t of (Array.isArray(g.threads)?g.threads:[]).slice(0,12)){
      const thread=next.story.threads.find(x=>same(x.name,words(t,80)));
      if(!thread)return `There is no thread called “${words(t,80)}”.`;
      if(sagaOf(next,thread.id)?.id!==saga.id){next=gatherThread(next,thread.id,saga);}
    }
    did.push(`gathered ${(Array.isArray(g.threads)?g.threads:[]).slice(0,12).map(t=>words(t,80)).join(", ")||"threads"} into ${name}`);
  }

  for(const p of list(input.pressures,6)){
    const name=words(p.name,80),known=next.story.pressures.find(x=>same(x.name,name)),count=(v:unknown,low:number,high:number)=>typeof v==="number"&&Number.isFinite(v)?Math.min(high,Math.max(low,Math.round(v))):undefined;
    if(!name)return "Give the pressure a name.";
    const steps=count(p.steps,2,10)??known?.steps??6,then=words(p.next,300);
    next=putPressure(next,{id:known?.id??randomUUID(),name:known?.name??name,next:then||known?.next||"",steps,filled:count(p.filled,0,steps)??Math.min(steps,known?.filled??0)});
    did.push(known?`changed the pressure ${known.name}`:`started tracking ${name}`);
  }

  for(const f of list(input.folds,4)){
    const members=(Array.isArray(f.scenes)?f.scenes:[]).slice(0,40).map(t=>find(words(t,180)));
    const missing=members.find(m=>typeof m==="string");
    if(missing)return missing as string;
    if(members.length<2)return "A stack holds two scenes or more.";
    next=foldScenes(next,{id:randomUUID(),name:words(f.name,80)||`${members.length} scenes`,members:(members as Scene[]).map(m=>m.id)});did.push("stacked scenes");
  }
  for(const name of (Array.isArray(input.unfold)?input.unfold:[]).slice(0,4)){
    const fold=next.layout.folds.find(x=>same(x.name,words(name,80)));
    if(!fold)return `There is no stack called “${words(name,80)}”.`;
    next=unfold(next,fold.id);did.push(`opened ${fold.name}`);
  }
  return did.length?{doc:next,did,left}:left[0]??"Nothing to change. Name a scene and what to do with it.";
}

/** Put scenes that were just added on a thread by name. */
export async function putOnThread(tx:TransactionSql,world:WorldId,ids:readonly string[],name:string):Promise<Shaped|null>{
  const {doc,revisions,canvasRevision}=await readStory(tx as unknown as Sql,world,""),used=new Set(doc.story.threads.map(t=>t.colour));
  const thread=doc.story.threads.find(t=>same(t.name,name))??{id:randomUUID(),name,colour:THREAD_COLOURS.find(c=>!used.has(c))??"slate"};
  const patch=diff(doc,setThread(doc,ids,thread),revisions,canvasRevision);
  if(!patch)return null;
  const saved=await saveStoryIn(tx,world,patch,"librarian");
  if(!("saved" in saved))throw new Error("The scenes couldn’t be put on their thread");
  return {before:doc,revisions:saved.revisions,canvasRevision:saved.canvasRevision,canvasBefore:canvasRevision};
}

/** Put the story back as it was, if nothing has touched it since. Undoing later work of the same request first is not a touch. */
export async function unshape(tx:TransactionSql,world:WorldId,shaped:Shaped,stood:Stood=new Map()):Promise<string|null>{
  const now=await readStory(tx as unknown as Sql,world,"");
  const changed=Object.entries(shaped.revisions).some(([id,revision])=>now.revisions[id]!==undefined&&!stands(stood,id,revision,now.revisions[id]!))||!stands(stood,"canvas",shaped.canvasRevision,now.canvasRevision);
  if(changed)return "The story changed after this. Later edits preserved.";
  const all=diff(now.doc,shaped.before,now.revisions,now.canvasRevision),mine=(id:string)=>shaped.revisions[id]!==undefined;
  if(!all)return null;
  // Only what this changed goes back. Another scene edited since keeps its edit.
  const before=shaped.canvasBefore??shaped.canvasRevision-(all.canvas?1:0);
  const patch={...all,canvas:before===shaped.canvasRevision?undefined:all.canvas,scenes:all.scenes.filter(s=>mine(s.scene.id)),removed:all.removed.filter(mine)};
  try{
    const saved=await tx.savepoint(sp=>saveStoryIn(sp,world,patch,"librarian"));
    if(!("saved" in saved))return "The story changed after this. Later edits preserved.";
    // A thread made here goes too, unless something else has come to hold it.
    const had=new Set(shaped.before.story.threads.map(t=>t.id)),made=now.doc.story.threads.filter(t=>!had.has(t.id)).map(t=>t.id);
    if(made.length)await tx`update world_objects o set lifecycle='archived',version=version+1 where o.world_id=${world} and o.id=any(${made}::uuid[]) and o.lifecycle='active'
      and not exists(select 1 from claims c where (c.subject_id=o.id or c.object_value=o.id) and c.lifecycle='active')
      and not exists(select 1 from thread_plans p where p.thread_id=o.id)
      and not exists(select 1 from story_items i where i.world_id=${world} and i.state<>'retired' and i.thread_ids ? o.id::text)`;
    // Each scene is as it was one revision before, under a new number.
    for(const [id,revision] of Object.entries(shaped.revisions))stood.set(id,{was:revision-1,now:saved.revisions[id]??now.revisions[id]??revision});
    stood.set("canvas",{was:before,now:saved.canvasRevision});
    return null;
  }catch(error){
    if(error instanceof StoryRefused)return error.message;
    throw error;
  }
}

export function shapeTool(world:WorldId,hands:Hands,sql:Sql):LibrarianTool{
  return {name:"shape_story",writes:true,note:()=>"Shaping the story",
    description:"Change planned scenes already on the Story canvas, by exact title: reword them, add, reword, reorder or remove beats, bring cast in or out (with why, optionally on one beat), put a scene on a named thread or colour its thread, join it after another scene with an optional condition, gather threads into a named saga, stack scenes, or track a pressure that builds over the story. Several changes go in one call. Never touches scenes that have happened. To add new scenes, use sketch_story.",
    schema:{type:"object",additionalProperties:false,properties:{
      scenes:many({type:"object",additionalProperties:false,properties:{
        scene:text(180,"Exact title of a planned or possible scene"),
        title:text(90,"A new title"),text:text(600,"New wording"),
        add_beats:many(text(180),8,"Beats to add at the end, in order"),
        rename_beats:many({type:"object",additionalProperties:false,properties:{beat:text(180),title:text(180)},required:["beat","title"]},8),
        remove_beats:many(text(180),8,"Exact beat titles"),
        beat_order:many(text(180),12,"Every beat title in the new order"),
        cast:many({type:"object",additionalProperties:false,properties:{record:{type:"integer",description:"Citation number"},why:text(200,"What they do here"),beat:text(180,"Exact beat title, when they belong to one moment")},required:["record"]},12),
        remove_cast:many({type:"integer"},12,"Citation numbers to take out"),
        thread:text(80,"Thread name; created when new"),
        colour:{type:"string",enum:[...THREAD_COLOURS]},
        follows:many({type:"object",additionalProperties:false,properties:{scene:text(180),condition:text(200,"Only if…")},required:["scene"]},6,"Earlier scenes this one should now come straight after")
      },required:["scene"]},12),
      threads:many({type:"object",additionalProperties:false,properties:{thread:text(80,"Exact name of a thread already there"),name:text(80,"A new name"),colour:{type:"string",enum:[...THREAD_COLOURS]}},required:["thread"]},8,"Rename or recolour threads. The GM’s word for a colour goes to the nearest one here."),
      sagas:many({type:"object",additionalProperties:false,properties:{name:text(80),threads:many(text(80),12)},required:["name","threads"]},4),
      pressures:many({type:"object",additionalProperties:false,properties:{name:text(60,"What is building, in a few words. An existing one’s exact name changes it"),next:text(80,"What happens if nobody acts, in up to ten words, such as: Sails for the Spire if nobody stops it"),
        steps:{type:"integer",description:"How many steps until it happens, 4 to 8"},filled:{type:"integer",description:"Steps already taken. Usually 0"}},required:["name"]},6,"Things to track that grow while nobody acts: a rival’s influence, a deadline, a shortage"),
      folds:many({type:"object",additionalProperties:false,properties:{name:text(80),scenes:many(text(180),40)},required:["scenes"]},4,"Scenes to stack together"),
      unfold:many(text(80),4,"Names of stacks to open")
    }},
    async run(input){
      const tx=sql as unknown as TransactionSql;
      if(typeof tx.savepoint!=="function")throw Error("Shaping needs a transaction");
      const open=await readStory(sql,world,"");
      const shaped=shapeStory(input,open.doc,hands.catalogue);
      if(typeof shaped==="string")return {told:shaped} satisfies ToolOutcome;
      const patch=diff(open.doc,shaped.doc,open.revisions,open.canvasRevision);
      if(!patch)return {told:"Nothing changed."};
      let saved;
      try{saved=await tx.savepoint(sp=>saveStoryIn(sp,world,patch,"librarian"));}
      catch(error){if(error instanceof StoryRefused)return {told:error.message};throw error;}
      if(!("saved" in saved))return {told:"stale" in saved?"The story changed meanwhile. Read it again before shaping.":saved.refused};
      const first=patch.scenes[0]?.scene.id??open.doc.story.scenes[0]?.id??"";
      return {told:"Shaped the story in pencil: "+shaped.did.join("; ")+"."+shaped.left.map(l=>" "+l).join(""),
        effect:{kind:"story",storyId:first,revision:saved.revisions[first]??0,shaped:{before:open.doc,revisions:saved.revisions,canvasRevision:saved.canvasRevision,canvasBefore:open.canvasRevision}}};
    }};
}
