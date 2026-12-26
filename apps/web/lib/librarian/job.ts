/**
 * A request with several parts.
 *
 * The Librarian writes the checklist; Relic keeps it. An item is ticked off when
 * work for it is saved, never because the model said so, and Relic goes on
 * handing over what is left until everything is done, the GM presses Stop, or a
 * limit is reached. The list is stored with the request, so a job that was
 * interrupted can be continued, and one Undo still takes back all of it.
 */
import {db} from "@/lib/world/db";
import type {CompositionId,ObjectRef,WorldId} from "@/lib/world/model";
import type {Catalogue} from "./context";
import type {LibrarianEvent,LibrarianProvider,LibrarianTool,Turn} from "./model";
import type {Pace} from "./models";
import {BUILD} from "./playbooks";
import {combine,reckon,type Spend} from "./spend";
import {taskResponse} from "./task-response";
import type {Task} from "./tasks";

export type JobItem=Readonly<{
  title:string;
  /** `review` is made and waiting for the GM. `left` was skipped, for the reason in `note`. */
  status:"open"|"done"|"review"|"left";
  /** Rounds it was handed over in that finished nothing. */
  tries:number;
  note?:string;
  made?:readonly Readonly<{ref:ObjectRef;gist:string}>[];
}>;
export type Job=Readonly<{items:readonly JobItem[];/** What the pieces need to know from the conversation. They are not given the conversation itself. */brief?:string;/** Being made at the moment, by position. */now?:readonly number[];paused?:string;/** Work between steps, so a stop loses none of it. */kept?:unknown}>;
/** What the GM's browser is told. */
export type JobView=Readonly<{task:string;goal:string;running:boolean;paused?:string;items:readonly Readonly<{title:string;status:JobItem["status"];/** Handed over and being made. */now?:boolean;note?:string;made:readonly ObjectRef[]}>[]}>;

const MOST_ITEMS=30;
/** Handed over together, so related things are written with each other in mind. */
const AT_ONCE=3;
/** The last try is on its own, with nothing beside it to be finished instead. */
const MOST_TRIES=3;
const MOST_MINUTES=20;
/** In dollars, for one run of one job. Continue starts a new run. */
const MOST_SPENT=1;
/** A running job says it is alive every half minute. One this quiet was cut off, by a restart for instance. */
const STALE="2 minutes";

/** Building gets more thought and more room than conversation. A choice the GM made stands. */
export const buildingPace=(pace:Pace={}):Pace=>({...pace,effort:pace.effort??"medium",maxOutput:pace.maxOutput??24000,lookups:pace.lookups??14});

export const viewOf=(task:string,goal:string,running:boolean,job:Job):JobView=>({task,goal,running,...(job.paused?{paused:job.paused}:{}),
  items:job.items.map(({title,status,note,made},i)=>({title,status,...(running&&status==="open"&&job.now?.includes(i)?{now:true}:{}),...(note?{note}:{}),made:(made??[]).map(m=>m.ref)}))});

const save=(task:Task,job:Job)=>db()`update librarian_tasks set job=${db().json(job as never)},moved_at=now() where id=${task.id} and world_id=${task.world} and status='running'`;

export function outlineTool(task:Task,started:(job:Job)=>void):LibrarianTool{
  return {name:"outline",writes:false,note:()=>"Planning the work",
    description:"Use this first, by itself, when the request needs three or more separate things made: a location with its rooms, a faction with its people, a region to explore. A whole new campaign or one-shot is not a checklist: start_campaign makes all of it. Post the checklist and start; do not ask permission. Relic then hands you the items a few at a time until all are done. Each item is one thing to make or do, named as the GM would name it. Bigger things come before what belongs to them. Finish with connecting them and, if pictures would help, one item for each picture that matters. Not for one or two things.",
    schema:{type:"object",additionalProperties:false,required:["brief","items"],properties:{brief:{type:"string",maxLength:2000,description:"Everything the pieces need that was settled in this conversation: what the GM asked for, in their own terms, and every choice, limit and preference that applies. Whoever makes the pieces sees this and not the conversation."},items:{type:"array",minItems:2,maxItems:MOST_ITEMS,items:{type:"string",minLength:2,maxLength:120},description:"A name for each and a few words on what it is, at most a dozen words in all"}}},
    async run(input){
      const titles=[...new Set((Array.isArray(input.items)?input.items:[]).filter((t):t is string=>typeof t==="string").map(t=>t.trim().slice(0,120)).filter(Boolean))].slice(0,MOST_ITEMS);
      if(titles.length<2)return {told:"That is small enough to do now, without a checklist."};
      const brief=typeof input.brief==="string"?input.brief.trim().slice(0,2000):"";
      const job:Job={items:titles.map(title=>({title,status:"open",tries:0})),...(brief?{brief}:{})};
      const [saved]=await db()`update librarian_tasks set job=${db().json(job as never)},moved_at=now() where id=${task.id} and world_id=${task.world} and status='running' and job is null returning id`;
      if(!saved)return {told:"The checklist is already set. Carry on with it."};
      started(job);
      return {told:"Checklist saved.",effect:{kind:"job",job:viewOf(task.id,"",true,job)}};
    }};
}

const open=(job:Job)=>job.items.flatMap((item,i)=>item.status==="open"?[i]:[]);
const plain=(text:string)=>text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();

/** Which items a saved piece of work finishes: the ones it names, or the one open item that carries its name. */
function finishedBy(job:Job,finishes:unknown,name:unknown):number[]{
  const named=(Array.isArray(finishes)?finishes:finishes===undefined?[]:[finishes]).filter((n):n is number=>Number.isInteger(n)).map(n=>n-1).filter(i=>job.items[i]?.status==="open");
  if(named.length)return named;
  const said=typeof name==="string"?plain(name):"";
  const matching=said?open(job).filter(i=>` ${plain(job.items[i]!.title)} `.includes(` ${said} `)):[];
  return matching.length===1?matching:[];
}

function handover(goal:string,job:Job,now:readonly number[],cite:Catalogue["cite"],refused:readonly string[]){
  const line=(item:JobItem,i:number)=>`${i+1}. ${item.status==="open"?(now.includes(i)?"NOW":"later"):item.status==="left"?"left out":"done"} · ${item.title}`+
    (item.made??[]).map(m=>`\n   [${cite(m.ref)}] ${m.ref.label}: ${m.gist}`).join("");
  return `${goal}\n\nRelic is keeping the checklist for this request. Do the items marked NOW, in order, and nothing else. In \`finishes\`, give the numbers of the items a call completes. Reach what is already made by its citation. Every item marked NOW needs a saved call before you stop.${refused.length?`\n\nLast time a tool answered: ${refused.join(" ")}`:""}\n\n${job.items.map(line).join("\n")}`;
}

/** Reads new work before it is saved. */
type Reads=(tools:readonly LibrarianTool[])=>readonly LibrarianTool[];
/** Whether every card is still where it landed. */
type Untouched=(spots:ReadonlyMap<string,{x:number;y:number}>)=>Promise<boolean>;
type Running={/** What to say at the end, when there is more to say than the checklist. */closing?:(job:Job)=>string|undefined;reads?:Reads;/** The world as the model is shown it, with new names and ideas dealt for each round. */dealt?:(round:number)=>string;untouched?:Untouched;provider:LibrarianProvider;turn:Turn;tools:readonly LibrarianTool[];task:Task;sources:Catalogue;resume?:{goal:string;job:Job}|null};
export async function* runJob(work:Running):AsyncIterable<LibrarianEvent>{
  const beat=setInterval(()=>{void db()`update librarian_tasks set moved_at=now() where id=${work.task.id} and status='running' and job is not null`.catch(()=>{});},30_000);
  try{yield* working(work);}finally{clearInterval(beat);}
}
async function* working({closing,reads=same=>same,dealt,untouched,provider,turn,tools,task,sources,resume}:Running):AsyncIterable<LibrarianEvent>{
  let job:Job|null=resume?{...resume.job,paused:undefined,items:resume.job.items.map(item=>({...item,tries:0}))}:null;
  const goal=resume?.goal??turn.ask;
  if(!job){
    // The request as asked. Only the Librarian can tell whether it is a big one, and it says so with a checklist.
    for await(const event of taskResponse(provider,turn,[...tools,...reads([outlineTool(task,made=>{job=made;})])])){
      if(event.type==="acted"&&event.effect.kind==="job")break;
      yield event;
    }
    if(!job)return;
  }
  let state:Job=job;
  const update=async(next:Job)=>{state=next;await save(task,state);};
  const mark=(at:readonly number[],change:(item:JobItem)=>JobItem)=>update({...state,items:state.items.map((item,i)=>at.includes(i)?change(item):item)});
  const show=():LibrarianEvent=>({type:"job",job:viewOf(task.id,goal,true,state)});
  await save(task,state);
  yield show();

  const loose:{ref:ObjectRef;gist:string}[]=[],spots=new Map<string,{x:number;y:number}>();
  let refused:string[]=[],laidOut=false;
  const hands=tools.filter(tool=>!["start_session","clear","attend","suggest_note","set_voice"].includes(tool.name)).map((tool):LibrarianTool=>!tool.writes?tool:{...tool,
    schema:{...tool.schema,properties:{...(tool.schema.properties as object),finishes:{type:"array",items:{type:"integer"},description:"Checklist numbers this call completes. Leave out if more is needed for them."}}},
    async run({finishes,...input},callId){
      const known=new Set(sources.sources().map(ref=>ref.objectId));
      const outcome=await tool.run(input,callId);
      if(outcome.again)return outcome;
      const waiting=outcome.told.startsWith("Proposed for GM review.");
      if(tool.name==="arrange"&&outcome.effect)laidOut=true;
      if(outcome.failed||!outcome.effect&&!waiting&&!outcome.already){refused.push(outcome.told.slice(0,300));return outcome;}
      // Adding to something the checklist already holds finishes the item it belongs to.
      const subject=sources.resolve(input.subject)?.objectId,own=subject?open(state).filter(i=>state.items[i]!.made?.some(m=>m.ref.objectId===subject)):[];
      const named=finishedBy(state,finishes,input.name??input.title),at=named.length||finishes!==undefined?named:own;
      // Made here, whatever else the call cited: a room is sometimes given with its parent as the subject.
      const card=outcome.effect?.kind==="cards"&&typeof input.name==="string"
        ?outcome.effect.cards.find(c=>!known.has(c.objectId)&&plain(c.representation?.label??"")===plain(String(input.name))):undefined;
      const gist=String(input.narrative??input.text??"").replace(/\s+/g," ").slice(0,220);
      if(card)spots.set(card.objectId,card.layout);
      const made=card?{ref:{objectId:card.objectId,label:card.representation?.label??String(input.name),kind:card.representation?.kind??null} satisfies ObjectRef,gist}:null;
      if(made)loose.push(made);
      // An item may take several calls, and only the last says it is finished. All of them belong to it.
      if(at.length){const mine=loose.splice(0);await mark(at,item=>({...item,status:waiting?"review":"done",...(mine.length?{made:[...(item.made??[]),...mine]}:{})}));}
      return outcome;
    }});
  hands.push({name:"leave_item",writes:false,note:()=>"Checking the list",
    description:"Say that a checklist item cannot or need not be done, and why in a few plain words for the GM. Only when it already exists or a tool has refused it.",
    schema:{type:"object",additionalProperties:false,required:["item","why"],properties:{item:{type:"integer"},why:{type:"string",maxLength:160}}},
    async run(input){
      const at=Number(input.item)-1;
      if(state.items[at]?.status!=="open")return {told:"That item is not open."};
      await mark([at],item=>({...item,status:"left",note:String(input.why??"").trim().slice(0,160)||"Not needed"}));
      return {told:"Left out."};
    }});

  // Each piece is made from what was settled, not from the talk around it.
  const apart:Partial<Turn>=state.brief?{history:[]}:{},wanted=state.brief&&plain(state.brief)!==plain(goal)?`${goal}\n\nWhat was settled: ${state.brief}`:goal;
  const began=Date.now(),costs:Spend[]=[];
  let trouble=0,paused="",round=0;
  const stopped=()=>Boolean(turn.signal?.aborted);
  while(open(state).length&&!paused&&!stopped()){
    const spent=reckon({turns:1,byModel:costs.length?[combine(costs)!]:[]}).usd??0;
    if(Date.now()-began>MOST_MINUTES*60_000){paused=`Paused after ${MOST_MINUTES} minutes.`;break;}
    if(spent>=MOST_SPENT){paused=`Paused after about $${MOST_SPENT.toFixed(2)} of work.`;break;}
    const left=open(state),stubborn=left.find(i=>state.items[i]!.tries>=MOST_TRIES-1);
    const now=stubborn===undefined?left.slice(0,AT_ONCE):[stubborn];
    const again=refused.slice(-3);
    refused=[];
    await update({...state,now});
    yield show();
    let failure="";
    try{for await(const event of provider.converse({...turn,...apart,...(dealt?{brief:dealt(++round)}:{}),soul:turn.soul+BUILD,ask:handover(wanted,state,now,sources.cite,again),pace:buildingPace(turn.pace)},hands)){
      if(stopped())break;
      if(event.type==="spent"){costs.push(event.spend);yield event;}
      else if(event.type==="consulting")yield event;
      else if(event.type==="acted"){yield event;yield show();}
      else if(event.type==="failed")failure=event.message;
    }}catch(error){if(!stopped())throw error;}
    if(stopped())break;
    if(failure){
      // A dropped connection is worth one more go. The items it interrupted are not to blame.
      if(++trouble>1||/limit|credentials|misconfigured/i.test(failure))paused=failure;
    }else{
      trouble=0;
      if(now.every(i=>state.items[i]!.status==="open"))await mark(now,item=>item.tries+1<MOST_TRIES?{...item,tries:item.tries+1}
        :{...item,tries:item.tries+1,status:"left",note:"The Librarian could not finish this. Ask for it on its own."});
    }
    yield show();
  }
  // Whatever was made before the thing it belongs with stands alone. One last look joins it up.
  const everyone=[...new Map(state.items.flatMap(item=>item.made??[]).map(m=>[m.ref.objectId as string,m])).values()],connect=hands.find(tool=>tool.name==="connect");
  if(!paused&&!stopped()&&everyone.length>2&&connect){
    const joined=new Set((await db()<{id:string}[]>`select unnest(array[c.subject_id,c.object_value]) as id from claims c join world_objects o on o.id=c.subject_id where o.world_id=${task.world} and c.lifecycle='active' and c.object_value is not null`).map(r=>r.id));
    const alone=everyone.filter(m=>!joined.has(m.ref.objectId)),line=(m:typeof everyone[number])=>`[${sources.cite(m.ref)}] ${m.ref.label} (${m.ref.kind}): ${m.gist}`;
    if(alone.length)try{
      for await(const event of provider.converse({...turn,...apart,ask:`${wanted}\n\nEverything on the checklist is made. These still stand alone:\n${alone.map(line).join("\n")}\n\nJoin each to whatever it belongs with, in one connect call, going by what is written. Make nothing new.\n\nEverything made:\n${everyone.map(line).join("\n")}`,pace:turn.pace},[connect])){
        if(stopped())break;
        if(event.type==="spent"||event.type==="acted")yield event;
      }
    }catch{/* The work itself is saved. Ties can still be drawn by hand. */}
  }
  // Cards arrive one at a time and land wherever there was room. Once they are all here they are laid
  // out by how they are joined, unless the GM has begun placing them.
  if(!paused&&!laidOut&&spots.size>2&&!stopped()){
    const made=[...new Map(state.items.flatMap(item=>item.made??[]).map(m=>[m.ref.objectId as string,m.ref])).values()].filter(ref=>spots.has(ref.objectId));
    if(await untouched?.(spots)){
      const outcome=await tools.find(tool=>tool.name==="arrange")?.run({by:"ties",subjects:made.map(sources.cite)},"laid-out");
      if(outcome?.effect)yield {type:"acted",note:outcome.told,effect:outcome.effect};
    }
  }
  await update({items:state.items,...(state.brief?{brief:state.brief}:{}),...(paused?{paused}:{})});
  yield {type:"job",job:viewOf(task.id,goal,false,state)};
  // Said even when the GM pressed Stop, so the conversation remembers what was asked and how far it got.
  const ended=state.paused||!stopped()?state:{...state,paused:"Stopped."};
  yield {type:"done",body:closing?.(ended)??account(ended,sources.cite)};
}

/** What the job came to, from the checklist rather than from the model. */
export function account(job:Job,cite:Catalogue["cite"]):string{
  const done=job.items.filter(item=>item.status==="done"),review=job.items.filter(item=>item.status==="review"),left=job.items.filter(item=>item.status==="left"),waiting=open(job).length;
  const made=[...new Map(job.items.flatMap(item=>item.made??[]).map(m=>[m.ref.objectId,m.ref])).values()];
  const other=done.filter(item=>!item.made?.length).map(item=>item.title);
  return [
    `${job.paused?`${job.paused} `:""}${waiting?`${done.length+review.length} of ${job.items.length} done.`:left.length?`Finished, apart from ${left.length} ${left.length===1?"item":"items"}.`:`All ${job.items.length} done.`}`,
    made.length?`Made in pencil: ${made.map(ref=>`${ref.label} [${cite(ref)}]`).join(", ")}.`:"",
    other.length?`Also done: ${other.join("; ")}.`:"",
    review.length?`${review.length===1?"1 change is":`${review.length} changes are`} waiting in Review.`:"",
    ...left.map(item=>`${item.title}: ${item.note}`),
    waiting?"Press Continue to carry on.":""
  ].filter(Boolean).join("\n\n");
}

/** Pick an unfinished job up again, as the same request, so one Undo still covers all of it. */
export async function resumeJob(world:WorldId,owner:string,id:string,composition:CompositionId):Promise<{goal:string;mode:Task["mode"];job:Job}|null>{
  const [task]=await db()<{goal:string;mode:Task["mode"];job:Job}[]>`update librarian_tasks t set status='running',moved_at=now(),job=t.job-'paused' from world_access a
    where t.id=${id} and t.world_id=${world} and a.world_id=t.world_id and a.owner_digest=${owner} and t.composition_id=${composition}
      and jsonb_path_exists(t.job,'$.items[*] ? (@.status=="open")')
      and (t.status in ('finished','cancelled') or t.status='running' and t.moved_at<now()-${STALE}::interval)
    returning t.goal,t.mode,t.job`;
  return task??null;
}

/** The GM is content with what is there. */
export async function closeJob(world:WorldId,owner:string,id:string){
  const [task]=await db()<{job:Job}[]>`select t.job from librarian_tasks t join world_access a using(world_id) where t.id=${id} and t.world_id=${world} and a.owner_digest=${owner} and t.job is not null and t.status in ('finished','cancelled')`;
  if(!task)return false;
  const job:Job={items:task.job.items.map(item=>item.status==="open"?{...item,status:"left",note:"You left this out"}:item)};
  await db()`update librarian_tasks set job=${db().json(job as never)} where id=${id} and status in ('finished','cancelled')`;
  return true;
}

/** The newest job, while it is running or has something left to do. */
export async function currentJob(world:WorldId,composition:CompositionId):Promise<JobView|null>{
  const [task]=await db()<{id:string;goal:string;running:boolean;job:Job}[]>`select id,goal,job,status='running' and moved_at>now()-${STALE}::interval as running from librarian_tasks
    where world_id=${world} and composition_id=${composition} and job is not null and status<>'undone' order by created_at desc limit 1`;
  if(!task||!task.running&&!open(task.job).length)return null;
  return viewOf(task.id,task.goal,task.running,task.job);
}
