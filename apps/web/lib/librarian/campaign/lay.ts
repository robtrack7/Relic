/**
 * Turning a plan into a world: cards for everyone and everywhere in it, the ties
 * between them, the opening on the Story canvas and a session ready to run.
 *
 * Relic does all of it from the plan, so nothing is lost or renamed on the way.
 * Each part goes through the same tools the Librarian uses, one saved step at a
 * time, which is what lets one Undo take back the whole campaign.
 */
import {randomUUID} from "node:crypto";
import type {Sql,TransactionSql} from "postgres";
import {clearBelow,foldScenes,GAP_X,nameThread,putPressure} from "@/lib/story/actions";
import {arrange,tallness} from "@/lib/story/arrange";
import {diff} from "@/lib/story/canvas";
import {CARD_WIDTH,linkId,THREAD_COLOURS,type Link,type Scene,type StoryDoc,type Thread} from "@/lib/story/model";
import {readStory,saveStoryIn,StoryRefused} from "@/lib/story/store";
import {cardRef,type ObjectRef,type WorldId} from "@/lib/world/model";
import type {Catalogue} from "../context";
import type {LibrarianEvent,LibrarianTool} from "../model";
import {amendPlan,meant,nextMove,tidy,type Plan,type PlanScene,type Power} from "./plan";
import {drawNext} from "./next";
import {campaignOf,changeCampaign,runningCampaign,savePlanIn,type Campaign,type Made} from "./store";

const STEP=CARD_WIDTH+GAP_X;
export const BEFORE="Before the story";
/** History shares names with the places it happened to, so it is kept apart from them. */
export const past=(title:string)=>`history/${title}`;
/** “The Smugglers’ Road” is the smugglers' road. */
const plain=(s:string)=>s.toLowerCase().replace(/[’'`]/g,"").replace(/[^\p{L}\p{N}]+/gu," ").trim().replace(/^(?:the|an?) (?=.)/,"");
export const sameName=(a:string,b:string)=>plain(a)===plain(b);
const stop=(s:string)=>/[.!?…]$/.test(s)?s:`${s}.`;

/** The campaign's own line on the canvas, or a new one in a colour nobody uses. */
export function threadFor(doc:StoryDoc,plan:Plan,made:Made):Thread{
  const mine=new Set(Object.values(made.scenes)),id=doc.story.scenes.find(s=>mine.has(s.id)&&s.thread)?.thread,used=new Set(doc.story.threads.map(t=>t.colour));
  return doc.story.threads.find(t=>t.id===id)??{id:randomUUID(),name:plan.title.slice(0,80),colour:THREAD_COLOURS.find(c=>!used.has(c))??"slate"};
}
/** Planned scenes as they stand on the canvas, with the lines between them. */
export function sceneCards(list:readonly PlanScene[],made:Made,thread:string){
  const scenes:Record<string,string>={},drawn:Scene[]=[],links:Link[]=[];
  for(const s of list){
    const id=scenes[s.title]=randomUUID();
    drawn.push({id,kind:s.ending?"anchor":"scene",title:s.title,text:s.happens,state:"planned",maker:"librarian",thread,beats:s.beats.map(title=>({id:randomUUID(),title})),
      entities:[...new Set([s.place,...s.cast])].flatMap(name=>made.objects[name]?[{entityId:made.objects[name].objectId as string}]:[])});
    for(const a of s.after)if(scenes[a])links.push({id:linkId(scenes[a],id),from:scenes[a],to:id,...(s.only?{condition:s.only}:{})});
  }
  return {scenes,drawn,links};
}

/** The plan drawn on a copy of the story: what came before, the opening, and the road ahead as open questions. */
export function drawCampaign(doc:StoryDoc,plan:Plan,made:Made):{doc:StoryDoc;scenes:Record<string,string>;pressures:Record<string,string>}{
  const thread=threadFor(doc,plan,made),{drawn,links,scenes}=sceneCards(plan.scenes,made,thread.id),pressures:Record<string,string>={};
  const join=(from:string,to:string)=>links.push({id:linkId(from,to),from,to});
  // Chapters nobody has reached stay questions. They are written when play gets there.
  let open=drawn.filter(s=>!links.some(l=>l.from===s.id)).map(s=>s.id);
  for(const c of plan.chapters.filter(c=>c.state==="ahead")){
    const id=scenes[c.title]=randomUUID();
    drawn.push({id,kind:"anchor",title:c.title,text:[c.question,...c.ways.map(w=>`Or: ${w}`)].join("\n").replace("\nOr: ","\nPerhaps: "),state:"possible",maker:"librarian",thread:thread.id,beats:[],entities:[]});
    open.forEach(from=>join(from,id));
    open=[id];
  }
  const named=nameThread(doc,thread);
  let next=arrange({...named,story:{...named.story,scenes:[...named.story.scenes,...drawn],links:[...named.story.links,...links]}},new Map(drawn.map((s,i)=>[s.id,i])));
  // What came before stands to the left, oldest first, stacked out of the way.
  const events=plan.history.flatMap(h=>made.objects[past(h.title)]?[made.objects[past(h.title)]!.objectId as string]:[]).filter(id=>next.story.scenes.some(s=>s.id===id)),first=drawn[0]&&next.layout.at[drawn[0].id];
  if(events.length&&first){
    const heights=Object.fromEntries(next.story.scenes.map(s=>[s.id,tallness(s)]));
    events.forEach((id,i)=>{next={...next,layout:{...next.layout,shelf:next.layout.shelf.filter(x=>x!==id),at:{...next.layout.at,[id]:clearBelow(next,{x:first.x-(events.length-i)*STEP,y:first.y},heights,heights[id])}}};});
    if(events.length>1)next=foldScenes(next,{id:randomUUID(),name:BEFORE,members:events});
  }
  for(const p of plan.powers){
    const id=pressures[p.name]=randomUUID();
    next=putPressure(next,{id,name:p.name.slice(0,80),next:nextMove(p),steps:p.moves.length,filled:p.done});
  }
  return {doc:next,scenes,pressures};
}

export function layStoryTool(world:WorldId,sql:Sql):LibrarianTool{
  return {name:"lay_story",writes:true,note:()=>"Drawing the opening",description:"Relic draws a finished plan on the Story canvas.",schema:{type:"object",properties:{}},
    async run(input){
      const tx=sql as unknown as TransactionSql,campaign=await campaignOf(tx,world,{id:String(input.campaign)});
      if(!campaign?.plan)throw Error("There is no plan to draw");
      const open=await readStory(sql,world,""),drawn=input.next?{...drawNext(open.doc,campaign.plan,campaign.made),pressures:campaign.made.pressures}:drawCampaign(open.doc,campaign.plan,campaign.made),patch=diff(open.doc,drawn.doc,open.revisions,open.canvasRevision);
      if(!patch)throw Error("The plan has nothing to draw");
      let saved;
      try{saved=await tx.savepoint(sp=>saveStoryIn(sp,world,patch,"librarian"));}catch(error){if(error instanceof StoryRefused)throw Error(error.message);throw error;}
      if(!("saved" in saved))throw Error("The story changed in the meantime");
      await changeCampaign(tx,campaign,{made:{...campaign.made,scenes:drawn.scenes,pressures:drawn.pressures}});
      const first=drawn.scenes[campaign.plan.scenes[0]!.title]!;
      return {told:input.next?"Drew what comes next on the Story canvas.":"Drew the opening on the Story canvas.",effect:{kind:"story",storyId:first,revision:saved.revisions[first]??0,shaped:{before:open.doc,revisions:saved.revisions,canvasRevision:saved.canvasRevision,canvasBefore:open.canvasRevision}}};
    }};
}

const words=(maxLength:number,description?:string)=>({type:"string",maxLength,...(description?{description}:{})});
const some=(properties:Record<string,unknown>,required:string[])=>({type:"array",maxItems:10,items:{type:"object",additionalProperties:false,required,properties}});
/** Changing the plan by asking for it. */
export function planTool(world:WorldId,sql:Sql):LibrarianTool{
  const clues={type:"array",maxItems:6,items:{type:"object",additionalProperties:false,required:["clue","at"],properties:{clue:words(300),at:words(120,"Exact name of a place, person or power"),found:{type:"boolean"}}}};
  return {name:"change_plan",writes:true,note:()=>"Changing the campaign plan",
    description:"Change the campaign plan shown under “The campaign plan”: what is really going on, who is moving and what they do next, secrets and their clues, or chapters. Name what changes exactly and give only the parts that differ. Use a new name to add something, and remove to take something out. This changes the plan alone, never a card or a scene.",
    schema:{type:"object",additionalProperties:false,properties:{
      premise:words(700),truth:words(2000),
      powers:some({name:words(120),kind:{type:"string",enum:["character","faction"]},who:words(700),want:words(300),method:words(300),moves:{type:"array",items:words(200),maxItems:6,description:"All their moves, in order"},done:{type:"integer",description:"How many of the moves are already made"}},["name"]),
      secrets:some({name:words(80),truth:words(500),clues:{...clues,description:"All its clues"}},["name"]),
      chapters:some({title:words(80),question:words(250),change:words(300),ways:{type:"array",items:words(200),maxItems:4},state:{type:"string",enum:["ahead","now","done"]}},["title"]),
      history:some({title:words(60),when:words(60),what:words(700),left:words(400),at:words(120)},["title"]),
      remove:{type:"array",maxItems:10,items:words(120),description:"Exact names of what to take out of the plan"}
    }},
    async run(input){
      const tx=sql as unknown as TransactionSql,campaign=await runningCampaign(tx,world);
      if(!campaign?.plan)return {told:"There is no campaign plan yet."};
      const plan=tidy(amendPlan(campaign.plan,input));
      if(JSON.stringify(plan)===JSON.stringify(campaign.plan))return {told:"The plan already says that.",already:true};
      const saved=await savePlanIn(tx,world,campaign.id,campaign.revision,plan);
      if("refused" in saved)return {told:saved.refused};
      const names=["powers","secrets","chapters","history"].flatMap(key=>Array.isArray(input[key])?(input[key] as {name?:string;title?:string}[]).map(r=>r?.name??r?.title??""):[]).filter(Boolean),what=[...(input.truth||input.premise?["what is going on"]:[]),...names,...(Array.isArray(input.remove)?input.remove.map(r=>`${r} (taken out)`):[])];
      return {told:`Changed the campaign plan: ${what.join(", ")}.`,effect:{kind:"plan"},reversal:{kind:"planned",campaign:campaign.id,revision:saved.revision,before:campaign.plan}};
    }};
}

/** Who and what from the plan becomes a card, and what the card says to begin with. */
export function cards(plan:Plan){
  const power=(p:Power)=>({kind:p.kind,name:p.name,key:p.name,text:`${stop(p.who)}\n\nWants: ${stop(p.want)}\n\nWorks by: ${stop(p.method)}`});
  return [
    ...plan.places.map(p=>({kind:"place",name:p.name,key:p.name,text:p.what||p.name})),...plan.powers.map(power),
    ...plan.people.map(p=>({kind:"character",name:p.name,key:p.name,text:`${stop(p.who)}${p.want?`\n\nWants: ${stop(p.want)}`:""}`})),
    ...plan.history.map(h=>({kind:"event",name:h.title,key:past(h.title),text:`${h.when?`${stop(h.when)} `:""}${stop(h.what)}${h.left?`\n\nLeft behind: ${stop(h.left)}`:""}`}))
  ];
}
export function tiesOf(plan:Plan):{from:string;kind:string;to:string}[]{
  const powers=new Map(plan.powers.map(p=>[p.name,p]));
  return [
    ...plan.powers.flatMap(p=>p.place?[{from:p.name,kind:p.kind==="faction"?"is located at":"location",to:p.place}]:[]),
    ...plan.people.flatMap(p=>[...(p.place?[{from:p.name,kind:"location",to:p.place}]:[]),...(p.side?[{from:p.name,kind:powers.get(p.side)?.kind==="faction"?"is a member of":"allegiance",to:p.side}]:[]),
      ...(p.tie&&p.tie.to!==p.side?[{from:p.name,kind:p.tie.how,to:p.tie.to}]:[])]),
    ...plan.history.flatMap(h=>h.at?[{from:past(h.title),kind:"left its mark on",to:h.at}]:[])
  ];
}

export function toolOf(tools:readonly LibrarianTool[],name:string):LibrarianTool{
  const found=tools.find(t=>t.name===name);
  if(!found)throw Error(`${name} is not here`);
  return found;
}

type Laying=Readonly<{tools:readonly LibrarianTool[];signal?:AbortSignal;/** Names each step, so one that was already taken isn't taken twice. */key:(step:string)=>string}>;
/** A short card for each, unless the world already has one of that name. */
export async function* layCards({tools,campaign,list,sql,world,signal,key}:Laying&{campaign:Campaign;list:ReturnType<typeof cards>;sql:Sql;world:WorldId}):AsyncGenerator<LibrarianEvent,Campaign>{
  let made:Made=campaign.made,now=campaign;
  const there=await sql<{id:string;label:string;kind:string}[]>`select o.id,r.label,r.kind from world_objects o join representations r on r.object_id=o.id where o.world_id=${world} and o.lifecycle='active' and r.lifecycle='active'`;
  const objects:Record<string,ObjectRef>={...made.objects};
  for(const card of list){
    signal?.throwIfAborted();
    if(objects[card.key])continue;
    const old=there.find(o=>o.kind===card.kind&&sameName(o.label,card.name));
    if(old){objects[card.key]={objectId:old.id,label:old.label,kind:old.kind} as ObjectRef;continue;}
    const outcome=await toolOf(tools,"capture").run({kind:card.kind,name:card.name,text:card.text},key(card.key)),fresh=outcome.effect?.kind==="cards"?outcome.effect.cards[0]:undefined;
    if(!fresh)throw Error(outcome.told);
    objects[card.key]=cardRef(fresh);
    made={...made,objects,fresh:[...made.fresh??[],card.key]};
    now=await changeCampaign(sql,now,{made});
    yield {type:"acted",note:outcome.say??outcome.told,effect:outcome.effect!};
  }
  return changeCampaign(sql,now,{made:{...made,objects}});
}
/** The ties the plan gives them, or only those of the ones named. */
export async function* layTies({tools,made:{objects},plan,only,sources,signal,key}:Laying&{made:Made;plan:Plan;only?:ReadonlySet<string>;sources:Catalogue}):AsyncGenerator<LibrarianEvent,void>{
  const n=(name:string)=>sources.cite(objects[name]!),ties=tiesOf(plan).filter(t=>(!only||only.has(t.from))&&objects[t.from]&&objects[t.to]&&objects[t.from]!.objectId!==objects[t.to]!.objectId);
  for(let i=0;i<ties.length;i+=40){
    signal?.throwIfAborted();
    const outcome=await toolOf(tools,"connect").run({ties:ties.slice(i,i+40).map(t=>({from:n(t.from),kind:t.kind,to:n(t.to)}))},key(`ties ${i}`));
    if(outcome.effect)yield {type:"acted",note:outcome.told,effect:outcome.effect};
  }
}

/** Lays the whole plan down. Anything already there by name is used as it is, so it can be run again after a stop. */
export async function* layDown({tools,campaign,plan,sources,sql,world,signal}:{tools:readonly LibrarianTool[];campaign:Campaign;plan:Plan;sources:Catalogue;sql:Sql;world:WorldId;signal?:AbortSignal}):AsyncGenerator<LibrarianEvent,Campaign>{
  const tool=(name:string)=>toolOf(tools,name);
  const key=(step:string)=>`campaign ${campaign.id} ${campaign.revision} ${step}`;
  const now=yield* layCards({tools,campaign,list:cards(plan),sql,world,signal,key}),n=(name:string)=>sources.cite(now.made.objects[name]!);
  yield* layTies({tools,made:now.made,plan,sources,signal,key});
  const tidied=await tool("arrange").run({by:"ties",subjects:Object.keys(now.made.objects).map(n)},key("arrange"));
  if(tidied.effect)yield {type:"acted",note:tidied.told,effect:tidied.effect};
  signal?.throwIfAborted();
  const drawn=await tool("lay_story").run({campaign:campaign.id},key("story"));
  if(!drawn.effect)throw Error(drawn.told);
  yield {type:"acted",note:drawn.told,effect:drawn.effect};
  const chapter=plan.chapters.find(c=>c.state==="now"),title=campaign.size==="evening"?plan.title:chapter?.title??plan.title;
  const ready=await tool("prepare_from_story").run({title,brief:campaign.size==="evening"?plan.premise:chapter?.question,scenes:plan.scenes.map(s=>s.title).slice(0,8)},key("session"));
  if(ready.effect)yield {type:"acted",note:ready.told,effect:ready.effect};
  const fresh=(await campaignOf(sql,world,{id:now.id}))!;
  return changeCampaign(sql,fresh,{made:{...fresh.made,laid:true,...(ready.effect?.kind==="story"&&ready.effect.prepared?{session:ready.effect.prepared.title}:{})}});
}

/** Who and where the opening needs in full, places first so people have somewhere to be. What each must hold is said beside it. */
export function opening(plan:Plan,made:Made,most:number):{title:string;ref:ObjectRef;gist:string}[]{
  const names=[...new Set([...plan.scenes.map(s=>s.place),...plan.scenes.flatMap(s=>s.cast),...plan.powers.filter(p=>p.kind==="character").map(p=>p.name)])];
  // Someone who was here already is the GM's, and stays as they are.
  const kind=(name:string)=>made.fresh?.includes(name)?made.objects[name]?.kind:undefined;
  const wanted=[...names.filter(n=>kind(n)==="place"),...names.filter(n=>kind(n)==="character")].slice(0,most);
  return wanted.map(name=>{
    const place=plan.places.find(p=>p.name===name),person=plan.people.find(p=>p.name===name),power=plan.powers.find(p=>p.name===name);
    const parts=[place?.what,person&&`${person.who} Wants: ${person.want}${person.place?` Found at ${person.place}.`:""}`,power&&`${power.who} Wants: ${power.want} Works by: ${power.method}`,
      ...plan.secrets.flatMap(s=>s.clues.filter(c=>meant(c.at,[name])).map(c=>`Clue here, about ${s.name}: ${c.clue}`)),...plan.history.filter(h=>h.at===name).map(h=>`Left here by ${h.title}: ${h.left}`),
      ...plan.scenes.filter(s=>s.place===name||s.cast.includes(name)).map(s=>`In the scene “${s.title}”: ${s.happens}`)];
    return {title:name,ref:made.objects[name]!,gist:parts.filter(Boolean).join(" ").slice(0,1400)};
  });
}
