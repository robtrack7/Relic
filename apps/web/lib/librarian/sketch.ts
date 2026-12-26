import {neverPlayed} from "@/lib/story/aside";
import {randomUUID} from "node:crypto";
import type {Sql,TransactionSql} from "postgres";
import type {WorldId} from "@/lib/world/model";
import {plannedSessions} from "@/lib/story/arcs";
import type {Scene,StoryDoc,StorySession} from "@/lib/story/model";
import {MAX_SKETCH,readSketch,sayScenes,sketchInto,type SketchPlan} from "@/lib/story/sketch";
import {buildSketch} from "@/lib/story/sketch-store";
import {aheadIn} from "@/lib/story/start";
import type {OpenStory} from "@/lib/story/store";
import {putOnThread} from "./story-shape";
import type {Hands} from "./hands";
import type {LibrarianTool} from "./model";

/** The GM asked for the thing itself, not for a plan of it. */
/** The GM asked for ideas to choose from, not for the thing itself. */
export const saysSuggest=(goal:string)=>/\b(?:suggest|ideas?|options?|brainstorm|propose|pitch|what could|what might|show me (?:some|a few))\b/i.test(goal);
export const saysJustDoIt=(goal:string)=>/\bjust (?:do|build|make|add|write|draw) (?:it|them|this|that)\b/i.test(goal);
/** The GM has seen the sketch and agrees to it. */
export const saysGoAhead=(goal:string)=>/^(?:(?:yes|yep|yeah|ok|okay|sure|great|perfect|lovely|good)[,.!]*\s*)*(?:please\s+)?(?:go ahead|build it|do it|make it|add them|build them|go for it)(?:,?\s*please)?[.!]*$/i.test(goal.trim());

const line=(v:unknown,max:number)=>typeof v==="string"?v.trim().slice(0,max):"";
const list=(v:unknown,max:number)=>Array.isArray(v)?v.slice(0,max):[];
const same=(a:string,b:string)=>a.trim().toLowerCase()===b.trim().toLowerCase();

/**
 * Turns what the Librarian said into scenes with identities, so the canvas
 * shows exactly what would be saved. Every name has to mean one thing.
 */
export function planSketch(input:Record<string,unknown>,doc:StoryDoc,cite:Hands["catalogue"],selected?:string):SketchPlan|{refused:string}{
  const raw=list(input.scenes,MAX_SKETCH+1) as Record<string,unknown>[];
  if(!raw.length||raw.length>MAX_SKETCH||raw.some(s=>!s||typeof s!=="object"||!line(s.title,180)))return {refused:`Sketch one to ${MAX_SKETCH} scenes, each with a title.`};
  const made:Scene[]=raw.map(s=>({
    // A choice with no ways to go is an ordinary scene.
    id:randomUUID(),kind:s.kind==="choice"&&list(s.ways,5).some(w=>line(w,120))?"choice":s.kind==="ending"||s.kind==="checkpoint"?"anchor":"scene",title:line(s.title,180),text:line(s.text,1200),
    state:s.possible===true?"possible":"planned",maker:"librarian",
    beats:list(s.beats,8).flatMap(b=>line(b,180)?[{id:randomUUID(),title:line(b,180)}]:[]),
    entities:[...new Map(list(s.cast,12).flatMap((c:Record<string,unknown>)=>{const ref=typeof c?.record==="number"?cite.resolve(c.record):undefined;return ref?[[ref.objectId as string,{entityId:ref.objectId as string,...(line(c.why,200)?{part:line(c.why,200)}:{})}] as const]:[];})).values()],
    ...(s.kind==="choice"&&list(s.ways,5).some(w=>line(w,120))?{ways:list(s.ways,5).flatMap(w=>line(w,120)?[{id:randomUUID(),title:line(w,120)}]:[])}:{})
  }));
  const unknown=raw.flatMap(s=>list(s.cast,12)).find((c:Record<string,unknown>)=>typeof c?.record!=="number"||!cite.resolve(c.record));
  if(unknown)return {refused:"One of the cast isn’t a record you have a citation for. Search first, or name them in the text."};
  if(new Set(made.map(s=>s.title.toLowerCase())).size!==made.length)return {refused:"Give each scene its own title."};
  const find=(title:string):Scene|undefined=>{
    const hits=doc.story.scenes.filter(s=>same(s.title,title));
    return hits.find(s=>s.id===selected)??hits.at(-1);
  };
  const there=made.find(m=>doc.story.scenes.some(s=>same(s.title,m.title)&&s.state!=="happened"&&!s.record&&!s.sheet&&!doc.layout.shelf.includes(s.id)));
  if(there)return {refused:`“${there.title}” is already on the canvas as a plan. Leave it out of scenes: join new ones to it by its title, change it with shape_story, and ready it with prepare_from_story.`};
  const scenes:SketchPlan["scenes"][number][]=[];
  for(const [i,s] of raw.entries()){
    const into:{from:string;way?:string;condition?:string}[]=[],onto:string[]=[];
    for(const a of list(s.follows??s.after,6) as Record<string,unknown>[]){
      const title=line(a?.scene,180),from=made.find(m=>m!==made[i]&&same(m.title,title))??find(title);
      if(!from)return {refused:`“${title}” isn’t a scene in this story or this sketch. Use an exact title.`};
      const way=line(a.way,120)?from.ways?.find(w=>same(w.title,line(a.way,120))):undefined;
      if(line(a.way,120)&&!way)return {refused:`“${from.title}” has no way called “${line(a.way,120)}”.`};
      into.push({from:from.id,...(way?{way:way.id}:{}),...(line(a.condition,200)?{condition:line(a.condition,200)}:{})});
    }
    for(const title of list(s.leads_to,6).map(t=>line(t,180)).filter(Boolean)){
      const to=find(title);
      if(!to)return {refused:`“${title}” isn’t a scene already in this story. Use an exact title.`};
      if(to.state==="happened")return {refused:`“${title}” has already happened, so nothing new can lead to it.`};
      onto.push(to.id);
    }
    scenes.push({scene:made[i]!,into,onto});
  }
  // Scenes are listed as they are played, so one that only ever follows later ones was joined back to front.
  const order=new Map(made.map((m,i)=>[m.id,i])),joins=scenes.flatMap((s,i)=>s.into.flatMap(l=>order.has(l.from)?[order.get(l.from)!<i]:[]));
  if(joins.length>1&&!joins.includes(true))return {refused:"These scenes are joined back to front. follows names the earlier scenes a scene comes after: the first scene follows none of the others, and each later one follows the one before it."};
  // A choice that something follows is a real one only when every way goes somewhere of its own.
  for(const {scene} of scenes)if(scene.ways?.length){
    const on=scenes.flatMap(s=>s.into.filter(l=>l.from===scene.id)),idle=scene.ways.filter(w=>!on.some(l=>l.way===w.id));
    if(on.length&&idle.length)return {refused:`“${scene.title}” has ways that lead nowhere: ${idle.map(w=>`“${w.title}”`).join(", ")}. Give each way its own next scene, with follows naming the choice and the way. The branches can meet again in a later scene that comes after both.`};
  }
  const plan=readSketch({title:line(input.title,120),scenes,thread:line(input.thread,80)});
  if(!plan)return {refused:"That sketch couldn’t be read. Try fewer, simpler scenes."};
  const drawn=sketchInto(doc,plan);
  return "refused" in drawn?drawn:plan;
}

const text=(maxLength:number,description?:string)=>({type:"string",maxLength,...(description?{description}:{})});
const many=(items:object,maxItems:number,description?:string)=>({type:"array",items,maxItems,...(description?{description}:{})});

/** Its input, once kept, is the finished plan. Only the GM's agreement runs it. */
export function sketchTool(world:WorldId,tx?:TransactionSql):LibrarianTool{
  return {name:"sketch_story",writes:true,note:()=>"Sketching scenes",
    description:"Sketch one to eight connected scenes on the Story canvas, for the GM to build or turn down. One scene holds one place, one open question and one change. A fight is a beat unless the story turns on it. If the GM’s own scenes run larger or smaller, follow theirs. List scenes in the order they are played, and join them with follows, using exact titles from this sketch or the story. To fill a gap between two scenes, put the first scene after the earlier one and let the last lead to the later one. Nothing here is ever established.",
    schema:{type:"object",additionalProperties:false,properties:{
      title:text(120,"What this piece of story is, in a few words"),
      thread:text(80,"The storyline these scenes belong to: the name the GM gave, or an existing thread’s exact name. Leave it out when neither applies"),
      scenes:many({type:"object",additionalProperties:false,properties:{
        title:text(90,"Something the GM would say in one breath"),text:text(600,"Two or three plain sentences: what is here, what is at stake, what could change"),
        kind:{type:"string",enum:["scene","choice","checkpoint","ending"],description:"Nearly always scene, or choice. checkpoint: a point the story is heading for, with nothing to play in it. ending: where the whole story ends, only when the GM asks for one"},
        possible:{type:"boolean",description:"True when it is one way things could go, not the plan"},
        follows:many({type:"object",additionalProperties:false,properties:{scene:text(180),way:text(120,"Which way out of a choice leads here"),condition:text(60,"Only when this scene needs something particular to be true: that, in two to six words. Leave it out when a way already says it, or when it follows whatever happens")},required:["scene"]},6,"The earlier scenes this one comes straight after"),
        leads_to:many(text(180),6,"Exact titles of scenes already in the story that come after it"),
        beats:many(text(180),8,"Moments within the scene, only when they matter"),
        ways:many(text(120),5,"For a choice: each way it can go, in two to four words. Each needs its own next scene"),
        cast:many({type:"object",additionalProperties:false,properties:{record:{type:"integer",description:"Citation number of someone or something in the world"},why:text(200,"What they are doing here")},required:["record"]},12)
      },required:["title","text"]},MAX_SKETCH)
    },required:["title","scenes"]},
    async run(input){
      const plan=readSketch(input);
      if(!tx||!plan)throw Error("Invalid sketch");
      const built=await buildSketch(tx,world,plan);
      if("refused" in built)return {told:built.refused};
      const first=built.items[0]!;
      const shaped=plan.thread?await putOnThread(tx,world,built.items.map(i=>i.id),plan.thread):null;
      return {told:`Added ${sayScenes(plan)} to the story in pencil${shaped?`, on ${plan.thread}`:""}.`,effect:{kind:"story",storyId:first.id,revision:first.revision,sketch:built,...(shaped?{shaped}:{})}};
    }};
}

export type PendingSketch=Readonly<{id:string;plan:SketchPlan}>;
/** The last thing the Librarian did to the story: scenes it added, or scenes it changed. */
export type BuiltStory=Readonly<{task:string;ids:readonly string[];changed?:boolean}>;
/** The newest sketch still waiting for the GM, and the newest work on the story that can be taken back whole. */
export async function readSketches(sql:Sql,world:WorldId):Promise<{waiting:PendingSketch|null;built:BuiltStory|null}>{
  const rows=await sql<{id:string;task:string;status:string;input:unknown;seq:string}[]>`
    select distinct on(s.status) s.id,s.seq,s.task_id as task,s.status,s.payload->'input' as input from librarian_steps s join librarian_tasks t on t.id=s.task_id
    where t.world_id=${world} and s.operation='sketch_story' and s.status in ('pending','saved') and t.status not in ('cancelled','undone')
    order by s.status,s.seq desc`;
  const plan=(status:string)=>{const row=rows.find(r=>r.status===status),read=row&&readSketch(row.input);return row&&read?{row,plan:read}:null;};
  const waiting=plan("pending"),built=plan("saved");
  const [shaped]=await sql<{task:string;seq:string;ids:string[]}[]>`
    select s.task_id as task,s.seq,array(select jsonb_object_keys(s.changes->'effect'->'shaped'->'revisions')) as ids
    from librarian_steps s join librarian_tasks t on t.id=s.task_id
    where t.world_id=${world} and s.operation='shape_story' and s.status='saved' and t.status not in ('cancelled','undone')
      and s.changes->'effect'->'shaped' is not null
    order by s.seq desc limit 1`;
  // Work done in the same request as its sketch is taken back with it.
  const later=shaped&&(!built||Number(shaped.seq)>Number(built.row.seq)&&shaped.task!==built.row.task);
  return {waiting:waiting&&{id:waiting.row.id,plan:waiting.plan},built:later?{task:shaped.task,ids:shaped.ids,changed:true}:built&&{task:built.row.task,ids:built.plan.scenes.map(s=>s.scene.id)}};
}

/** Where the table is in the story, in titles the Librarian can use as they are. */
export function whereTheTableIs({doc,entities,sessions}:Pick<OpenStory,"doc"|"entities"|"sessions">){
  const ahead=aheadIn(doc,entities),title=new Map(doc.story.scenes.map(s=>[s.id,s.title||"Untitled"])),said=(ids:readonly string[])=>ids.flatMap(id=>title.get(id)??[]),next=sessions.find(s=>s.state==="planned"||s.state==="ready");
  return {
    ...(ahead.last?{lastPlayed:ahead.last.title}:{}),...(ahead.next.length?{comesNext:said(ahead.next)}:{}),
    ...(next?{nextSession:{number:next.number,title:next.title,...(next.starts?{startsAt:title.get(next.starts)}:{}),holds:said(next.scenes)}}:{})
  };
}

/** What the Librarian is told about the canvas: names and joins, never positions. */
export function describeCanvas(doc:StoryDoc,names:ReadonlyMap<string,string>,waiting:PendingSketch|null,id?:string,sessions:readonly StorySession[]=[]){
  const title=new Map(doc.story.scenes.map(s=>[s.id,s.title||"Untitled"])),thread=new Map(doc.story.threads.map(t=>[t.id,t.name||"Unnamed thread"]));
  const say=(s:Scene,full:boolean)=>({
    title:title.get(s.id),...(s.kind==="anchor"?{kind:doc.story.links.some(l=>l.from===s.id)?"checkpoint":"ending"}:s.kind!=="scene"?{kind:s.kind}:{}),state:s.state,...(s.session?{session:s.session}:{}),
    ...(s.text?{text:s.text.slice(0,full?4000:160)}:{}),...(s.thread?{thread:thread.get(s.thread)}:{}),
    after:doc.story.links.filter(l=>l.to===s.id).map(l=>title.get(l.from)),
    ...(full?{leadsTo:doc.story.links.filter(l=>l.from===s.id).map(l=>title.get(l.to)),beats:s.beats.filter(b=>!neverPlayed(s,sessions).has(b.id)).map(b=>b.title),...(neverPlayed(s,sessions).size?{plannedButNeverPlayed:s.beats.filter(b=>neverPlayed(s,sessions).has(b.id)).map(b=>b.title)}:{}),cast:s.entities.map(e=>names.get(e.entityId)).filter(Boolean)}
      // Plans carry their beats and cast, so the Librarian can shape them by exact name.
      :s.state!=="happened"?{...(s.beats.length?{beats:s.beats.slice(0,8).map(b=>b.title)}:{}),...(s.entities.length?{cast:s.entities.slice(0,8).map(e=>names.get(e.entityId)).filter(Boolean)}:{})}:{}),
    ...(conditions.get(s.id)?.length?{onlyIf:conditions.get(s.id)}:{}),
    ...(s.ways?.length?{ways:s.ways.map(w=>w.title)}:{})
  });
  const conditions=new Map<string,string[]>();
  for(const l of doc.story.links)if(l.condition)conditions.set(l.to,[...(conditions.get(l.to)??[]),`after ${title.get(l.from)}: ${l.condition}`]);
  const scenes=doc.story.scenes.filter(s=>!doc.layout.shelf.includes(s.id)&&!s.sheet),selected=doc.story.scenes.find(s=>s.id===id);
  // Before the first session, an opening belongs at the front of the plan, not beyond its end.
  const begins=scenes.some(s=>s.state==="happened")?undefined:scenes.filter(s=>doc.layout.at[s.id]&&doc.story.links.some(l=>l.from===s.id)&&!doc.story.links.some(l=>l.to===s.id)).sort((a,b)=>doc.layout.at[a.id]!.x-doc.layout.at[b.id]!.x)[0];
  const planned=plannedSessions(doc,sessions);
  const played=Math.max(0,...scenes.map(s=>s.state==="happened"?s.session??0:0));
  return {
    selected:selected?say(selected,true):null,
    scenes:scenes.slice(-120).map(s=>say(s,false)),
    ...(scenes.length>120?{earlierScenesNotShown:scenes.length-120}:{}),
    now:played?`after Session ${played}`:scenes.some(s=>s.state==="happened")?"after what has happened":"before anything has happened",
    // Where the table left the planned story, for joining on what they play next.
    ...whereTheTableIs({doc,entities:[],sessions}),
    ...(begins?{begins:title.get(begins.id)}:{}),
    threads:doc.story.threads.filter(t=>t.name).map(t=>({name:t.name,colour:t.colour,...((doc.layout.sagas??[]).find(g=>g.threads.includes(t.id))?{saga:(doc.layout.sagas??[]).find(g=>g.threads.includes(t.id))!.name}:{})})),
    stacks:doc.layout.folds.map(f=>({name:f.name,scenes:f.members.map(m=>title.get(m)).filter(Boolean)})),
    // Plans the story went past. They are named so that they are not written again, and never as something that happened.
    ...(doc.story.aside?.length?{setAsideNeverHappened:doc.story.aside.slice(-30).map(a=>a.scene.title).filter(Boolean)}:{}),
    looseIdeas:doc.layout.shelf.map(i=>title.get(i)).filter(Boolean).slice(0,30),
    ...(planned.length?{plannedSessions:planned.map(p=>({session:p.session,...(p.name?{name:p.name}:{}),...(p.aim?{wants:p.aim}:{}),scenes:p.scenes.map(i=>title.get(i))}))}:{}),
    pressures:doc.story.pressures.map(p=>({name:p.name,next:p.next,at:`${p.filled} of ${p.steps}`})),
    sketchWaiting:waiting?{title:waiting.plan.title,scenes:waiting.plan.scenes.map(s=>({title:s.scene.title,text:s.scene.text}))}:null
  };
}
