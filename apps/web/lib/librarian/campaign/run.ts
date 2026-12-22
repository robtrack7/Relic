/**
 * Making a campaign, from a wish to a first session.
 *
 * Relic runs the steps and the model writes what each one asks for. It keeps
 * the GM's words, offers three ideas unlike each other, works out what is going
 * on behind the chosen one, checks that nothing is missing, lays it on the table
 * and then writes the opening in full. A stop at any point can be continued.
 */
import {db} from "@/lib/world/db";
import type {CompositionId,WorldId} from "@/lib/world/model";
import type {Catalogue} from "../context";
import {chance,pick} from "../invention/chance";
import {hand,leastAlike,objections,sayHand,spark,startOf,type Known} from "../invention/invention";
import {runJob,viewOf,type Job,type JobItem} from "../job";
import type {LibrarianEvent,LibrarianProvider,LibrarianTool,Turn} from "../model";
import type {Pace} from "../models";
import type {Task} from "../tasks";
import {layDown,opening} from "./lay";
import {amendPlan,EMPTY,isSize,renamed,sayPlan,SIZES,tidy,wayGaps,words,worldGaps,type Plan,type Size} from "./plan";
import {FULLY,PITCHES,pitchSchema,waySchema,waySteps,worldSchema,worldSteps} from "./steps";
import {beginCampaign,changeCampaign,type Campaign,type Pitch,type Question} from "./store";

export type Act=
  | Readonly<{do:"start";wish:string;size:Size|null;just:boolean;questions:readonly Question[]}>
  /** The questions were answered, or passed over. */
  | Readonly<{do:"pitch";wish:string;size:Size|null;just?:boolean}>
  | Readonly<{do:"more";steer?:string}>
  | Readonly<{do:"build";pitches:readonly number[];change?:string}>;

const SIZE_QUESTION:Question={ask:"How big should it be?",options:[SIZES.evening.label,SIZES.short.label,SIZES.full.label]};
const sizeNamed=(text:string):Size|null=>(Object.keys(SIZES) as Size[]).find(s=>text.toLowerCase().includes(SIZES[s].label.toLowerCase()))??null;
/** Whether the GM has said anything about length at all. A guess at it is asked about instead. */
const speaksOfSize=(text:string)=>/\b(?:one|two|three|four|five|six|single|few|couple|several|many|\d+)[ -]?(?:shot|night|evening|session|hour|week|month)s?\b|\b(?:tonight|one-?off|short|small|little|quick|long|full|whole|epic|huge|big|campaign|path|saga|arc|mini)\b/i.test(text);
const quote=(v:unknown,max:number)=>words(v,max).replace(/[[\]|]/g,"");
const effect={kind:"plan"} as const;

/** The tools that begin a campaign or settle which idea to build. What they choose is carried out by Relic. */
export function campaignTools(campaign:Campaign|null,{ask,spoken}:{ask:string;/** The GM has said something in this chat before. */spoken:boolean},choose:(act:Act)=>void):LibrarianTool[]{
  // Once it is being talked over, what matters from before is already kept.
  const remembers=spoken&&campaign?.stage!=="asking";
  const start:LibrarianTool={name:"start_campaign",writes:false,note:()=>"Thinking about the campaign",
    description:"Use this by itself when the GM wants something new to run: a campaign, an adventure, an adventure path, a story arc, a one-shot or an evening’s play, however small the idea. Relic then offers three ideas to choose from and builds the chosen one with its history, people, places, secrets, opening scenes and first session. Not for adding scenes or people to a campaign that is already here.",
    schema:{type:"object",additionalProperties:false,required:["just_build"],properties:{
      ...(remembers?{earlier:{type:"string",maxLength:2000,description:"What the GM said before their latest message that still matters for this, in their own terms. Only what they said themselves. Leave out when there is nothing."}}:{}),
      size:{type:"string",enum:Object.keys(SIZES),description:"evening: one session. short: a few sessions. full: a long campaign. Leave out unless the GM’s words settle it."},
      just_build:{type:"boolean",description:"True only when the GM says to go ahead without questions or choices, such as “just build it” or “surprise me”."},
      questions:{type:"array",maxItems:2,description:"Up to two questions whose answers would change the whole campaign and that nothing said so far settles, such as what the players will be or how dark it may get. None when the GM has said enough. Never about size, rules or names.",
        items:{type:"object",additionalProperties:false,required:["ask","options"],properties:{ask:{type:"string",maxLength:140},options:{type:"array",minItems:2,maxItems:4,items:{type:"string",maxLength:40},description:"Likely answers, two to five words each, unlike each other"}}}}
    }},
    async run(input){
      // Their own words, whole. Retold by the model they would come back with things the GM never said.
      const earlier=remembers?words(input.earlier,2000):"",wish=[...(campaign?.stage==="asking"?[campaign.wish,`Asked “${campaign.asked.map(q=>q.ask).join(" ")}”, they said: ${ask}`]:[ask]),...(earlier?[`Said earlier: ${earlier}`]:[])].join("\n");
      const size=isSize(input.size)&&speaksOfSize(wish)?input.size:null,questions=(Array.isArray(input.questions)?input.questions:[]).slice(0,2).flatMap((q):Question[]=>{
        const ask=quote(q?.ask,140),options=[...new Set((Array.isArray(q?.options)?q.options:[]).map((o:unknown)=>quote(o,60)).filter(Boolean))].slice(0,4) as string[];
        return ask&&options.length>1?[{ask,options}]:[];
      });
      // Someone who has just been asked is not asked again.
      choose(campaign?.stage==="asking"?{do:"pitch",wish,size:size??campaign.size??"evening",just:input.just_build===true}:{do:"start",wish,size,just:input.just_build===true,questions});
      return {told:"Relic is taking it from here.",effect};
    }};
  if(campaign?.stage!=="pitching"||!campaign.pitches.length)return [start];
  return [start,{name:"choose_idea",writes:false,note:()=>"Taking up the idea",
    description:"The GM has been shown the numbered campaign ideas above. Use this by itself when they pick one, mix several, ask to change one, or ask for others. Not for a question about them: answer that in words.",
    schema:{type:"object",additionalProperties:false,required:["do"],properties:{
      do:{type:"string",enum:["build","more"],description:"build: they have chosen, with or without changes. more: they want different ideas."},
      ideas:{type:"array",items:{type:"integer"},maxItems:3,description:"For build: the numbers of the ideas to build from. More than one mixes them, the first leading."},
      change:{type:"string",maxLength:1500,description:"What the GM wants different, in their own terms"}
    }},
    async run(input){
      const change=words(input.change,1500);
      if(input.do==="more"){choose({do:"more",...(change?{steer:change}:{})});return {told:"Relic is taking it from here.",effect};}
      const ideas=(Array.isArray(input.ideas)?input.ideas:[]).filter((n):n is number=>Number.isInteger(n)&&!!campaign.pitches[n-1]);
      if(!ideas.length)return {told:"Say which of the numbered ideas to build from."};
      choose({do:"build",pitches:ideas.map(n=>n-1),...(change?{change}:{})});
      return {told:"Relic is taking it from here.",effect};
    }}];
}

/** What is still being talked over, for the model to read. */
export function sayOpen(campaign:Campaign|null):string{
  if(campaign?.stage==="asking")return `\nA new campaign is being talked over. The GM asked for: ${campaign.wish}\nThey were just asked: ${campaign.asked.map(q=>`${q.ask} (${q.options.join(", ")})`).join(" ")}\nUnless they are asking you something, use start_campaign now. Relic keeps their words.`;
  if(campaign?.stage==="pitching"&&campaign.pitches.length)return `\nCampaign ideas offered to the GM, who has not chosen yet. They asked for: ${campaign.wish}\n${campaign.pitches.map((p,i)=>`${i+1}. ${p.title}. ${p.truth} ${p.wants} ${p.play}`).join("\n")}`;
  return "";
}

const plain=(s:string)=>s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
export const buildWords=(title:string)=>`Build “${title}”`;
export const MORE="More ideas";
/** An answer that needs no reading: a button, or its words typed out. */
export function plainAct(campaign:Campaign|null,ask:string,just:boolean):Act|null{
  if(!campaign)return null;
  if(campaign.stage==="asking"){
    const said=` ${plain(ask)} `,given=campaign.asked.map(q=>q.options.find(o=>said.includes(` ${plain(o)} `)));
    const spent=given.reduce<string>((left,o)=>o?left.replace(` ${plain(o)} `," "):left,said).trim();
    if(just&&said.trim().split(" ").length<=6)return {do:"pitch",wish:campaign.wish,size:campaign.size,just:true};
    // What they passed over is left open.
    if(spent||given.every(o=>!o))return null;
    return {do:"pitch",wish:[campaign.wish,...campaign.asked.flatMap((q,i)=>q.ask===SIZE_QUESTION.ask||!given[i]?[]:[`${q.ask} ${given[i]}.`])].join("\n"),size:campaign.size??sizeNamed(ask)??"evening"};
  }
  if(campaign.stage!=="pitching")return null;
  if(plain(ask)===plain(MORE))return {do:"more"};
  const n=campaign.pitches.findLastIndex(p=>plain(ask)===plain(buildWords(p.title)));
  return n<0?null:{do:"build",pitches:[n]};
}

export type Work=Readonly<{
  provider:LibrarianProvider;turn:Turn;world:WorldId;composition:CompositionId;task:Task;chat?:string;campaign:Campaign|null;
  /** Every tool this screen offers, as the checklist uses them, and all of Relic's own for laying the plan down. */
  tools:readonly LibrarianTool[];own:readonly LibrarianTool[];sources:Catalogue;known:Known;/** How the GM likes to work. */notes:string;
  /** The world as it stands, without anything dealt. */brief:string;settled:string;goal:string;job?:Job|null;
  dealt?:(round:number)=>string;reads?:(tools:readonly LibrarianTool[])=>readonly LibrarianTool[];
}>;

const pace=(turn:Turn,room:number):Pace=>({...turn.pace,effort:turn.pace?.effort??"medium",maxOutput:turn.pace?.maxOutput??room,lookups:4});
class Unfinished extends Error {}
/**
 * One step, answered by one tool. `take` keeps what came and says what is still
 * missing; the model is asked for that alone, twice at most, and then what there is will do.
 */
async function* step(work:Work,{name,soul,ask,schema,room,take}:{name:string;soul:string;ask:string;schema:Record<string,unknown>;room:number;take:(input:Record<string,unknown>)=>readonly string[]}):AsyncGenerator<LibrarianEvent,void>{
  let finished=false,came=false,tries=0,failure="";
  const tool:LibrarianTool={name,writes:false,note:()=>"Writing it down",description:"Hand over the finished work, all of it, in one call.",schema,
    async run(input){
      const missing=take(input);
      came=true;
      if(!missing.length||tries++>=2){finished=true;return {told:"Thank you. That is everything.",effect};}
      return {again:true,told:`Kept so far. ${missing.slice(0,12).join(" ")} Call ${name} once more with only the parts that change. Give each row you change whole, under the same name or title. Everything else stays as it is.`};
    }};
  // Only the parts that change come back, so the second call may leave the rest out.
  const loose={...tool,schema:{...schema,required:[]}};
  for await(const event of work.provider.converse({...work.turn,history:[],soul:soul+work.notes,brief:work.brief,ask,pace:pace(work.turn,room)},[loose])){
    if(event.type==="spent")yield event;
    if(event.type==="failed")failure=event.message;
    if(finished)break;
  }
  work.turn.signal?.throwIfAborted();
  if(!came)throw new Unfinished(failure||"The Librarian stopped before this was written.");
}

/** Six ideas, each from its own starting point, and the three least alike. */
async function* think(work:Work,campaign:Campaign,steer?:string):AsyncGenerator<LibrarianEvent,Campaign>{
  yield {type:"consulting",note:campaign.pitches.length?"Thinking of different ideas":"Thinking up ways it could go"};
  const round=Math.max(0,...campaign.pitches.map(p=>p.round))+1,roll=chance(`${campaign.id} ideas ${round}`),size=campaign.size??"evening";
  const starts=Array.from({length:6},(_,i)=>`Idea ${i+1}. ${startOf(roll)}`).join("\n");
  let six:Omit<Pitch,"round">[]=[];
  const before=campaign.pitches.map(p=>p.title);
  yield* step(work,{name:"pitch",soul:PITCHES,room:9000,schema:pitchSchema,
    ask:`The GM asked for ${SIZES[size].says}: ${campaign.wish}${steer?`\n\nThey have seen some ideas and now say: ${steer}`:""}${before.length?`\n\nAlready offered, so give nothing like them:\n${campaign.pitches.map(p=>`${p.title}. ${p.truth}`).join("\n")}`:""}\n\nWhere each idea starts, for whatever the GM left open:\n${starts}`,
    take(input){
      const rows=(Array.isArray(input.pitches)?input.pitches:[]).flatMap(p=>{const title=quote(p?.title,60),truth=words(p?.truth,700);return title&&truth&&!before.some(b=>plain(b)===plain(title))?[{title,truth,wants:words(p.wants,500),play:words(p.play,300)}]:[];});
      six=[...new Map([...six,...rows].map(p=>[plain(p.title),p])).values()];
      const wrong=six.length>=4?[]:[`There are ${six.length} ideas and there should be six.`];
      return wrong;
    }});
  if(!six.length)throw new Unfinished("No ideas came back.");
  const settled=work.settled+campaign.wish+(steer??""),say=(p:Omit<Pitch,"round">)=>`${p.title}. ${p.truth} ${p.wants} ${p.play}`;
  const three=leastAlike(six,3,say,settled);
  return changeCampaign(db(),campaign,{stage:"pitching",pitches:[...campaign.pitches,...three.map(p=>({...p,round}))].slice(-12)});
}

const STAGES=["What is really going on","Secrets, clues and the opening","Everything on the table"] as const;
const isStage=(item:JobItem)=>(STAGES as readonly string[]).includes(item.title);

async function* build(work:Work,campaign:Campaign):AsyncGenerator<LibrarianEvent,void>{
  const {task,sources}=work,size=campaign.size??"evening",resumed=work.job;
  let job:Job=resumed??{items:STAGES.map(title=>({title,status:"open",tries:0}))},now=campaign,plan=campaign.plan??EMPTY;
  const save=()=>db()`update librarian_tasks set job=${db().json(job as never)},moved_at=now() where id=${task.id} and world_id=${work.world} and status='running'`;
  const show=(running=true):LibrarianEvent=>({type:"job",job:viewOf(task.id,work.goal,running,job)});
  const at=async(n:number,note:string)=>{job={items:job.items.map((item,i)=>i<n&&isStage(item)?{...item,status:"done"}:item),...(job.brief?{brief:job.brief}:{}),now:[n]};await save();return [show(),{type:"consulting",note}] as LibrarianEvent[];};
  const beat=setInterval(()=>{void db()`update librarian_tasks set moved_at=now() where id=${task.id} and status='running'`.catch(()=>{});},30_000);
  const dealt=sayHand(hand(work.world,campaign.id,{...work.known,size:99},14)),settled=work.settled+campaign.wish+campaign.chosen;
  /** Names and images nobody asked for, each objected to once. */
  const said=new Set<string>(),tired=(names:readonly string[],people:readonly string[],body:string)=>objections({names:[...names],people:[...people],body},settled,work.known).filter(o=>!said.has(o.about)&&said.add(o.about)).map(o=>o.told);
  const worn=(name:string)=>objections({names:[name],people:[name],body:""},settled,work.known).length>0;
  let sent=0;
  try{
    if(!plan.truth||!plan.people.length){
      yield* await at(0,"Working out what is really going on");
      let world=EMPTY;
      yield* step(work,{name:"world_behind_it",soul:worldSteps(size),schema:worldSchema(size),room:16000,ask:`The GM asked for: ${campaign.wish}\n\nThe idea they chose:\n${campaign.chosen}\n${dealt}`,
        take(input){
          world=amendPlan(renamed(world,input,worn),input);
          const gaps=worldGaps(world,size),sore=tired([world.title,...world.places.map(p=>p.name),...world.powers.map(p=>p.name),...world.history.map(h=>h.title)],[...world.people.map(p=>p.name),...world.powers.filter(p=>p.kind==="character").map(p=>p.name)],
            [world.premise,world.truth,...world.history.map(h=>h.what+h.left),...world.places.map(p=>p.what),...world.people.map(p=>p.who)].join("\n"));
          // A name that changes has to change everywhere, so the whole of it is asked for again.
          return sore.length?[...gaps,...sore,`If it helps: ${spark(campaign.id+sent++)}. Where a name changes, change it everywhere it is used.`]:gaps;
        }});
      if(!world.truth||!world.places.length||!world.people.length&&!world.powers.length)throw new Unfinished("The world behind the story came back incomplete.");
      plan=tidy(world);
      now=await changeCampaign(db(),now,{plan});
    }
    if(!plan.scenes.length||!plan.chapters.length){
      yield* await at(1,"Planting secrets and planning the opening");
      let way:Plan={...plan,secrets:[],chapters:[],scenes:[]};
      yield* step(work,{name:"way_in",soul:waySteps(size),schema:waySchema(size),room:16000,ask:`The GM asked for: ${campaign.wish}\n\n${sayPlan(plan,size)}\n\nPlaces: ${plan.places.map(p=>`${p.name}: ${p.what}`).join("\n")}\n\nPeople: ${plan.people.map(p=>`${p.name}, at ${p.place}${p.side?`, with ${p.side}`:""}: ${p.who} Wants ${p.want}`).join("\n")}`,
        take(input){
          const {secrets,chapters,scenes}=amendPlan(renamed(way,input,worn),input);
          way={...way,secrets,chapters,scenes};
          const sore=tired([...secrets.map(s=>s.name),...chapters.map(c=>c.title),...scenes.map(s=>s.title)],[],[...scenes.map(s=>s.happens+s.beats.join(" ")),...secrets.flatMap(s=>s.clues.map(c=>c.clue))].join("\n"));
          return [...wayGaps(way,size),...sore];
        }});
      if(!way.scenes.length||!way.chapters.length)throw new Unfinished("The opening came back incomplete.");
      // Only a story told in one evening ends with its opening.
      plan=tidy(size==="evening"?way:{...way,scenes:way.scenes.map(({ending:_,...s})=>s)});
      now=await changeCampaign(db(),now,{plan});
    }
    if(!now.made.laid){
      yield* await at(2,"Putting everyone and everything on the table");
      now=yield* layDown({tools:work.own,campaign:now,plan,sources,sql:db(),world:work.world,signal:work.turn.signal});
      now=await changeCampaign(db(),now,{stage:"running"});
      const next=opening(plan,now.made,SIZES[size].full);
      job={items:[...STAGES.map((title):JobItem=>({title,status:"done",tries:0})),...next.map(({title,ref,gist}):JobItem=>({title,status:"open",tries:0,made:[{ref,gist}]}))],brief:`${FULLY}\n\n${sayPlan(plan,size)}`};
      await save();
      yield show();
    }
  }catch(error){
    if(work.turn.signal?.aborted)job={...job,paused:"Stopped."};
    else if(error instanceof Unfinished)job={...job,paused:error.message};
    else{console.error("Campaign step failed",campaign.id,error instanceof Error?error.message:error);job={...job,paused:"Something went wrong."};}
    job={items:job.items,...(job.brief?{brief:job.brief}:{}),paused:job.paused};
    await db()`update librarian_tasks set job=${db().json(job as never)},moved_at=now() where id=${task.id} and world_id=${work.world}`;
    yield show(false);
    yield {type:"done",body:`${job.paused} What is done so far is kept. Press Continue to carry on.`};
    return;
  }finally{clearInterval(beat);}
  const finished=now,written=new Set<string>();
  // Each card is written up once. Sent twice, the second would only wait in Review.
  const once=(tool:LibrarianTool):LibrarianTool=>tool.name==="search_world"?tool:{...tool,async run(input,callId){
    const subject=sources.resolve(input.subject)?.objectId;
    if(subject&&written.has(subject))return {told:"That one is already written in full. Go on to the next.",already:true};
    const outcome=await tool.run(input,callId);
    if(subject&&outcome.effect)written.add(subject);
    return outcome;
  }};
  yield* runJob({...work,tools:work.tools.filter(t=>["build_place","build_character","search_world"].includes(t.name)).map(once),resume:{goal:work.goal,job},closing:done=>closing(finished,plan,done,sources.cite)});
}

/** What there is now, and where to begin. */
export function closing(campaign:Campaign,plan:Plan,job:Job,cite:Catalogue["cite"]):string|undefined{
  if(job.items.some(i=>i.status==="open"))return;
  const size=campaign.size??"evening",ref=(name:string)=>{const made=campaign.made.objects[name];return made?`${name} [${cite(made)}]`:name;};
  const review=job.items.filter(i=>i.status==="review").length,left=job.items.filter(i=>i.status==="left"),ahead=plan.chapters.filter(c=>c.state==="ahead").length;
  return [
    `“${plan.title}” is ready, all in pencil.`,plan.premise,
    `Who is moving: ${plan.powers.map(p=>ref(p.name)).join(", ")}.`,
    `${campaign.made.session?`“${campaign.made.session}” is ready to run, starting with “${plan.scenes[0]!.title}”.`:`It opens with “${plan.scenes[0]!.title}”.`}${size==="evening"?"":ahead?` ${ahead===1?"One more chapter waits":`${ahead} more chapters wait`} on the Story canvas as open questions, to be written when your players get there.`:""}`,
    "The plan, with every secret and clue, opens from the Story canvas.",
    review?`${review===1?"1 change is":`${review} changes are`} waiting in Review.`:"",...left.map(i=>`${i.title}: ${i.note}`)
  ].filter(Boolean).join("\n\n");
}

export async function* runCampaign(work:Work,act:Act|{do:"resume"}):AsyncIterable<LibrarianEvent>{
  let {campaign}=work;
  const world=work.world;
  if(act.do==="resume"){if(campaign)yield* build(work,campaign);return;}
  try{
    if(act.do==="start"||act.do==="pitch"){
      const questions=act.do==="pitch"||act.just?[]:[...(act.size?[]:[SIZE_QUESTION]),...act.questions];
      // Small unless they say otherwise.
      const size=act.size??(questions.length?null:"evening");
      campaign=act.do==="pitch"&&campaign?.stage==="asking"?await changeCampaign(db(),campaign,{wish:act.wish,size}):await beginCampaign(db(),world,work.chat,act.wish,size,questions);
      if(questions.length){
        yield {type:"done",body:`${questions.length===1?"One question":`${questions.length===2?"Two":"Three"} questions`} before I start. You can also say “just build it”.\n\n${questions.map(q=>`${q.ask}\n[[${q.options.join(" | ")}]]`).join("\n\n")}`};
        return;
      }
      campaign=yield* think(work,campaign);
      if(!act.just){yield {type:"done",body:offer(campaign)};return;}
      const latest=Math.max(...campaign.pitches.map(p=>p.round)),three=campaign.pitches.flatMap((p,i)=>p.round===latest?[i]:[]);
      act={do:"build",pitches:[pick(three,chance(campaign.id+"choice"))]};
    }
    if(!campaign)return;
    if(act.do==="more"){
      campaign=yield* think(work,campaign,act.steer);
      yield {type:"done",body:offer(campaign)};
      return;
    }
  }catch(error){
    if(work.turn.signal?.aborted)return;
    if(!(error instanceof Unfinished))throw error;
    yield {type:"failed",message:error.message};
    return;
  }
  // Choosing an idea is the go-ahead for all of it. It arrives in pencil, and one Undo takes it back.
  await db()`update librarian_tasks set mode='auto' where id=${work.task.id} and world_id=${world} and mode='collaborative'`;
  const chosen=act.pitches.flatMap(i=>campaign!.pitches[i]??[]),say=(p:Pitch)=>`${p.title}. ${p.truth} ${p.wants} ${p.play}`;
  campaign=await changeCampaign(db(),campaign,{stage:"building",task:work.task.id,plan:null,made:{objects:{},scenes:{},pressures:{}},
    chosen:[chosen.map(say).join(chosen.length>1?"\n\nMixed with: ":""),...(act.change?[`With this changed: ${act.change}`]:[])].join("\n\n")});
  yield* build({...work,campaign},campaign);
}
function offer(campaign:Campaign){
  const latest=Math.max(...campaign.pitches.map(p=>p.round)),names=campaign.pitches.filter(p=>p.round===latest).map(p=>`“${p.title}”`);
  return `Here ${names.length===1?"is one way":`are ${names.length===2?"two":"three"} ways`} it could go: ${new Intl.ListFormat("en",{type:"conjunction"}).format(names)}. Pick one, or tell me what to mix or change.`;
}
