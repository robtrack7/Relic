/**
 * Making a campaign, from a wish to a first session.
 *
 * Relic runs the steps and the model writes what each one asks for. It keeps
 * the GM's words and whatever they put on the table, asks a few questions, and
 * reads the story back before anything is made. Someone with no idea yet is
 * offered three. Then it works out what is going on behind the story, checks that nothing is missing, lays it on the table
 * and then writes the opening in full. A stop at any point can be continued.
 */
import {db} from "@/lib/world/db";
import type {ObjectRef} from "@/lib/world/model";
import type {Catalogue} from "../context";
import {chance,pick} from "../invention/chance";
import {hand,leastAlike,objections,sayHand,spark,startOf} from "../invention/invention";
import {runJob,viewOf,type Job,type JobItem} from "../job";
import type {LibrarianEvent,LibrarianTool,Turn} from "../model";
import {answered,AT_ONCE,EMPTY_BRIEF,ENOUGH,left,MAKE,sayAnswers,sayBrief,type Answer,type Brief} from "./brief";
import {bare,listen,sizePicked,type Heard,type Said} from "./interview";
import {layDown,opening,toolOf} from "./lay";
import {amendNext,behind,layNext,nextGaps,nextSchema,nextSteps,NOTHING_NEXT,notYet,playable,shortYet,stillHere,turnTo,whatHappened,type NextPart} from "./next";
import {amendPlan,EMPTY,isSize,renamed,sayPlan,SIZES,tidy,wayGaps,words,worldGaps,type Plan,type Size} from "./plan";
import {notesFor,saveVoice,sayVoice} from "../notes";
import {saysGoAhead,saysJustDoIt} from "../sketch";
import {brought,look,meansAll,meansTheDesk,MOST_SPARKS} from "./sparks";
import {step,Unfinished,type Work} from "./step";
export type {Work} from "./step";
import {FULLY,PITCHES,pitchSchema,waySchema,waySteps,worldSchema,worldSteps} from "./steps";
import {beginCampaign,campaignOf,changeCampaign,type Campaign,type Pitch} from "./store";

export type Act=
  | Readonly<{do:"start";wish:string;size:Size|null;just:boolean;/** Made from what is on the table. Left out when nobody said. */desk?:boolean}>
  /** Taps, typed words, or both. `enough` ends the questions, and `just` skips reading it over as well. */
  | Readonly<{do:"answer";answers:readonly Answer[];said?:string;size?:Size|null;enough?:boolean;just?:boolean}>
  | Readonly<{do:"more";steer?:string}>
  /** What comes after the last session played. */
  | Readonly<{do:"next";steer?:string}>
  /** An idea they like, as the start of theirs. */
  | Readonly<{do:"pick";pitches:readonly number[];change?:string}>
  /** The story is as they want it. */
  | Readonly<{do:"make"}>;

const sizeNamed=(text:string):Size|null=>(Object.keys(SIZES) as Size[]).find(s=>text.toLowerCase().includes(SIZES[s].label.toLowerCase()))??null;
/** Whether the GM has said anything about length at all. A guess at it is asked about instead. */
/** Something to play is part of what they are after. */
export const saysStory=(ask:string)=>/\b(?:story|campaign|adventure|saga|one-?shot|arc)\b/i.test(ask);
/** They want it made without being asked anything first. */
export const saysDontAsk=(ask:string)=>saysJustDoIt(ask)||/\bsurprise me\b|\b(?:no|without|skip|enough)(?: any| the| more| all the)* questions?\b|\b(?:don[’']?t|do not|without) ask(?:ing)?\b|\bstraight away\b/i.test(ask);
const speaksOfSize=(text:string)=>/\b(?:one|two|three|four|five|six|single|few|couple|several|many|\d+)[ -]?(?:shot|night|evening|session|hour|week|month)s?\b|\b(?:tonight|one-?off|short|small|little|quick|long|full|whole|epic|huge|big|campaign|path|saga|arc|mini)\b/i.test(text);
const quote=(v:unknown,max:number)=>words(v,max).replace(/[[\]|]/g,"");
const effect={kind:"plan"} as const;

/** The tools that begin a campaign, or settle what kind it should be. What they choose is carried out by Relic. */
export function campaignTools(campaign:Campaign|null,{ask,before}:{ask:string;/** What the GM wrote in this chat before that, word for word. */before:readonly string[]},choose:(act:Act)=>void):LibrarianTool[]{
  const size={type:"string",enum:Object.keys(SIZES),description:"evening: one session. short: a few sessions. full: a long campaign. Leave out unless the GM’s words settle it."},taking={told:"Relic is taking it from here.",effect};
  const sized=(v:unknown,text:string)=>isSize(v)&&speaksOfSize(text)?v:null;
  if(campaign?.stage==="asking"||campaign?.stage==="heard")return [{name:"tell_the_story",writes:false,note:()=>"Thinking about your story",
    description:`The GM is shaping a new campaign with you, and the story so far is above. Use this by itself for anything they say about it: an answer, something to change, add or leave out, or a word to go ahead. Relic keeps their words and takes it further. Not for a question they are asking you: answer that in words.`,
    schema:{type:"object",additionalProperties:false,required:["do"],properties:{
      do:{type:"string",enum:["take","enough","build","new"],description:"take: they answered, changed or added something. enough: they want no more questions, and would like to see the story. build: they plainly say to go ahead and build it now. new: they have dropped this and want an entirely different campaign."},size}},
    async run(input){
      const size=sized(input.size,ask);
      choose(input.do==="new"?{do:"start",wish:ask,size,just:false}:input.do==="build"&&campaign.stage==="heard"?{do:"make"}:{do:"answer",answers:[],said:ask,size,...(input.do==="enough"?{enough:true}:input.do==="build"?saysDontAsk(ask)||saysGoAhead(ask)?{just:true}:{enough:true}:{})});
      return taking;
    }}];
  const start:LibrarianTool={name:"start_campaign",writes:false,note:()=>"Thinking about the campaign",
    description:"Use this by itself when the GM wants something new to run: a campaign, an adventure, an adventure path, a story arc, a one-shot or an evening’s play, however small the idea. Also when they simply share the seed of a story and nothing else: a scene in their head, a twist, a character, a what-if, a mood, or pictures and scraps to make something of. It can begin from words, or from the pictures, maps and notes on the Desk. Relic then asks what it needs to know, reads the story back to them, and builds it with its history, people, places, secrets, opening scenes and first session. Never ask them anything first: Relic does. When they want a picture or a map painted to build from, make that first and say to come back once it is on the card. Not for adding scenes or people to a campaign that is already here.",
    schema:{type:"object",additionalProperties:false,required:["just_build"],properties:{
      ...(before.length?{earlier:{type:"boolean",description:"True when what the GM wrote before their latest message is part of what they want made. Relic has their exact words, so there is nothing to repeat. False when it was about something else."}}:{}),
      size,
      from_desk:{type:"boolean",description:"True when they want it made from the cards, pictures or maps on the Desk. False when it plainly has nothing to do with them. Leave out when unsure."},
      just_build:{type:"boolean",description:"True only when the GM says to go ahead without questions or choices, such as “just build it” or “surprise me”."}
    }},
    async run(input){
      // Skipping the questions is theirs to ask for, so it takes their words and not the model’s reading of them.
      // Their own words, whole. Retold by the model they would come back with things the GM never said.
      const earlier=input.earlier===true?before.join("\n").slice(-2000).trim():"",wish=[ask,...(earlier?[`Said earlier: ${earlier}`]:[])].join("\n");
      choose({do:"start",wish,size:sized(input.size,wish),just:input.just_build===true&&saysDontAsk(ask),...(typeof input.from_desk==="boolean"?{desk:input.from_desk}:{})});
      return taking;
    }};
  if(campaign?.stage!=="pitching"||!campaign.pitches.length)return [start];
  return [start,{name:"choose_idea",writes:false,note:()=>"Taking up the idea",
    description:"The GM has been shown the numbered campaign ideas above. Use this by itself when they pick one, mix several, ask to change one, or ask for others. Not for a question about them: answer that in words.",
    schema:{type:"object",additionalProperties:false,required:["do"],properties:{
      do:{type:"string",enum:["pick","more"],description:"pick: they have chosen, with or without changes. more: they want different ideas."},
      ideas:{type:"array",items:{type:"integer"},maxItems:3,description:"For pick: the numbers of the ideas to start from. More than one mixes them, the first leading."},
      change:{type:"string",maxLength:1500,description:"What the GM wants different, in their own terms"}
    }},
    async run(input){
      const change=words(input.change,1500);
      if(input.do==="more"){choose({do:"more",...(change?{steer:change}:{})});return taking;}
      const ideas=(Array.isArray(input.ideas)?input.ideas:[]).filter((n):n is number=>Number.isInteger(n)&&!!campaign.pitches[n-1]);
      if(!ideas.length)return {told:"Say which of the numbered ideas to start from."};
      choose({do:"pick",pitches:ideas.map(n=>n-1),...(change?{change}:{})});
      return taking;
    }}];
}

/** Offered once a campaign is on the table. */
export function nextTool(choose:(act:Act)=>void):LibrarianTool{
  return {name:"prepare_next_session",writes:false,note:()=>"Preparing the next session",
    description:"Use this by itself when the GM wants the next session or the next chapter of the campaign being played: prepared, written, planned or simply what comes next. Relic then reads what really happened, writes the scenes that follow, with any new people and places they need, and puts them into the next session. Use it instead of adding scenes one by one, even when they say what the players mean to do. Not for a question about it, and not for a new campaign.",
    schema:{type:"object",additionalProperties:false,properties:{wants:{type:"string",maxLength:1500,description:"What the GM said they want in it, in their own terms. Leave out when they only asked for the next one."}}},
    async run(input){const steer=words(input.wants,1500);choose({do:"next",...(steer?{steer}:{})});return {told:"Relic is taking it from here.",effect};}};
}
/** Asked for in so many words, so nobody needs to read it. */
export const saysNext=(ask:string)=>/^(please )?(prepare|write|plan|make|build) (me )?(the |our |my )?next (session|chapter)( please)?$/.test(plain(ask));

/** The same with something said about it, such as "plan what comes next, they want to chase him". Only sure once there is something to carry on from. */
export const asksNext=(ask:string)=>/^(ok |okay |now |please |can you |could you |lets |let s )*(prepare|prep|write|plan|make|build|draft|do) (me |us |up |out )?((the |our |my )?next (session|chapter|part|one)|what (comes|happens|follows|goes) ?(next|after|now)?)( |$)/.test(plain(ask));

/** What is still being talked over, for the model to read. */
export function sayOpen(campaign:Campaign|null):string{
  if(campaign?.stage==="asking"||campaign?.stage==="heard")return `\nA new campaign is being shaped with the GM. They asked for: ${campaign.wish}\n${sayBrief(campaign.brief)}\n${campaign.stage==="heard"?"They are reading the story over. They can build it, or say what to change.":`They were just asked:\n${campaign.asked.map(q=>`- ${q.ask} (${q.options.map(o=>o.label).join(", ")})`).join("\n")}`}\nUnless they are asking you something, use tell_the_story now. Relic keeps their words.`;
  if(campaign?.stage==="pitching"&&campaign.pitches.length)return `\nCampaign ideas offered to the GM, who has not chosen yet. They asked for: ${campaign.wish}\n${campaign.pitches.map((p,i)=>`${i+1}. ${p.title}. ${p.truth} ${p.wants} ${p.play}`).join("\n")}`;
  return "";
}

const plain=(s:string)=>s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
export const pickWords=(title:string)=>`Start from “${title}”`;
export const MORE="More ideas";
/** An answer that needs no reading: a tap, or its words typed out. */
export function plainAct(campaign:Campaign|null,ask:string,just:boolean,answers?:readonly Answer[]):Act|null{
  if(!campaign)return null;
  if(campaign.stage==="heard")return plain(ask)===plain(MAKE)||just&&plain(ask).split(" ").length<=6?{do:"make"}:null;
  if(campaign.stage==="asking"){
    if(just&&plain(ask).split(" ").length<=6)return {do:"answer",answers:answers??[],just:true};
    const about=(answers??[]).filter(a=>campaign.asked.some(q=>q.about===a.about));
    for(const enough of [false,true])if(plain(ask)===plain(sayAnswers(campaign.asked,about,enough)))
      // Everything on the table was seen. What has no answer was left to the Librarian.
      return {do:"answer",answers:campaign.asked.flatMap((q):Answer[]=>{const a=about.find(x=>x.about===q.about);return a?[a]:enough?[]:[{about:q.about}];}),...(enough?{enough}:{})};
    // Sent from the composer, the taps come first and the typed words after them.
    const tapped=sayAnswers(campaign.asked.filter(q=>about.some(a=>a.about===q.about)),about)+"\n";
    if(about.length)return {do:"answer",answers:about,said:ask.startsWith(tapped)?ask.slice(tapped.length):ask};
    let spent=` ${plain(ask)} `;
    const typed=campaign.asked.flatMap((q):Answer[]=>{
      const o=q.options.find(o=>spent.includes(` ${plain(o.label)} `));
      if(!o)return [];
      spent=spent.replace(` ${plain(o.label)} `," ");
      return [{about:q.about,pick:o.label}];
    });
    return typed.length&&!spent.trim()?{do:"answer",answers:typed}:null;
  }
  if(campaign.stage!=="pitching")return null;
  if(plain(ask)===plain(MORE))return {do:"more"};
  const n=campaign.pitches.findLastIndex(p=>plain(ask)===plain(pickWords(p.title)));
  return n<0?null:{do:"pick",pitches:[n]};
}

/** Everything the GM gave a campaign, for whoever writes the next part of it. */
const wanted=(campaign:Campaign)=>[`The GM asked for: ${campaign.wish}`,sayBrief(campaign.brief),campaign.chosen?`The idea they chose to start from. Where it differs from the story above, the story is right:\n${campaign.chosen}`:""].filter(Boolean).join("\n\n");
/** Words that are the GM's own, so nothing in them is a tired choice of the Librarian's. */
const theirWords=(work:Work,campaign:Campaign)=>[work.settled,campaign.wish,campaign.chosen,sayBrief(campaign.brief)].join("\n");

/** Six ideas, each from its own starting point, and the three least alike. */
async function* think(work:Work,campaign:Campaign,steer?:string):AsyncGenerator<LibrarianEvent,Campaign>{
  yield {type:"consulting",note:campaign.pitches.length?"Thinking of different ideas":"Thinking up ways it could go"};
  const round=Math.max(0,...campaign.pitches.map(p=>p.round))+1,roll=chance(`${campaign.id} ideas ${round}`),size=campaign.size??"evening";
  const starts=Array.from({length:6},(_,i)=>`Idea ${i+1}. ${startOf(roll)}`).join("\n");
  let six:Omit<Pitch,"round">[]=[];
  const before=campaign.pitches.map(p=>p.title);
  yield* step(work,{name:"pitch",soul:PITCHES,room:9000,schema:pitchSchema,
    ask:`The GM asked for ${SIZES[size].says}: ${campaign.wish}${Object.keys(campaign.brief.lines).length?`\n\n${sayBrief(campaign.brief)}`:""}${steer?`\n\nThey have seen some ideas and now say: ${steer}`:""}${before.length?`\n\nAlready offered, so give nothing like them:\n${campaign.pitches.map(p=>`${p.title}. ${p.truth}`).join("\n")}`:""}\n\nWhere each idea starts, for whatever the GM left open:\n${starts}`,
    take(input){
      const rows=(Array.isArray(input.pitches)?input.pitches:[]).flatMap(p=>{const title=quote(p?.title,60),truth=words(p?.truth,700);return title&&truth&&!before.some(b=>plain(b)===plain(title))?[{title,truth,wants:words(p.wants,500),play:words(p.play,300)}]:[];});
      six=[...new Map([...six,...rows].map(p=>[plain(p.title),p])).values()];
      const wrong=six.length>=4?[]:[`There are ${six.length} ideas and there should be six.`];
      return wrong;
    }});
  if(!six.length)throw new Unfinished("No ideas came back.");
  const settled=theirWords(work,campaign)+(steer??""),say=(p:Omit<Pitch,"round">)=>`${p.title}. ${p.truth} ${p.wants} ${p.play}`;
  const three=leastAlike(six,3,say,settled);
  return changeCampaign(db(),campaign,{stage:"pitching",pitches:[...campaign.pitches,...three.map(p=>({...p,round}))].slice(-12)});
}

const STAGES=["What is really going on","Secrets, clues and the opening","Everything on the table"] as const;
const AGAIN=["What happened, and what follows","Everything on the table"] as const;

/** Whether a checklist belongs to a next session, rather than to a new campaign. */
export const carriesOn=(job?:Job|null)=>job?.items[0]?.title===AGAIN[0];

/** `kept` is saved with the checklist, for a later step to go on from. */
export type Progress=(stage:number,note:string,kept?:unknown)=>Promise<LibrarianEvent[]>;
type Ready=Readonly<{/** Everyone and everywhere still to be written in full. */items:readonly {title:string;ref:ObjectRef;gist:string}[];brief:string;/** What the writer is told from here on, when a step changed it. */turn?:Turn}>;
/**
 * Runs the steps of a campaign as a checklist that can be stopped and carried on,
 * then has each card they put down written up in full. `steps` skips what is
 * already done, and hands back nothing when the writing-up had already begun.
 */
export async function* carry(work:Work,stages:readonly string[],steps:(at:Progress)=>AsyncGenerator<LibrarianEvent,Ready|undefined>,closing:(job:Job)=>string|undefined):AsyncGenerator<LibrarianEvent,void>{
  const {task,sources}=work;
  let turn=work.turn;
  let job:Job=work.job??{items:stages.map(title=>({title,status:"open",tries:0}))};
  const save=()=>db()`update librarian_tasks set job=${db().json(job as never)},moved_at=now() where id=${task.id} and world_id=${work.world} and status='running'`;
  const show=(running=true):LibrarianEvent=>({type:"job",job:viewOf(task.id,work.goal,running,job)});
  const at:Progress=async(n,note,kept=job.kept)=>{job={items:job.items.map((item,i)=>i<n&&stages.includes(item.title)?{...item,status:"done"}:item),...(job.brief?{brief:job.brief}:{}),...(kept?{kept}:{}),now:[n]};await save();return [show(),{type:"consulting",note}];};
  const beat=setInterval(()=>{void db()`update librarian_tasks set moved_at=now() where id=${task.id} and status='running'`.catch(()=>{});},30_000);
  try{
    const ready=yield* steps(at);
    if(ready){
      turn=ready.turn??turn;
      job={items:[...stages.map((title):JobItem=>({title,status:"done",tries:0})),...ready.items.map(({title,ref,gist}):JobItem=>({title,status:"open",tries:0,made:[{ref,gist}]}))],brief:ready.brief};
      await save();
      yield show();
    }
  }catch(error){
    if(work.turn.signal?.aborted)job={...job,paused:"Stopped."};
    else if(error instanceof Unfinished)job={...job,paused:error.message};
    else{console.error("Campaign step failed",task.id,error instanceof Error?error.message:error);job={...job,paused:"Something went wrong."};}
    job={items:job.items,...(job.brief?{brief:job.brief}:{}),...(job.kept?{kept:job.kept}:{}),paused:job.paused};
    await db()`update librarian_tasks set job=${db().json(job as never)},moved_at=now() where id=${task.id} and world_id=${work.world}`;
    yield show(false);
    yield {type:"done",body:`${job.paused} What is done so far is kept. Press Continue to carry on.`};
    return;
  }finally{clearInterval(beat);}
  const written=new Set<string>();
  // Each card is written up once. Sent twice, the second would only wait in Review.
  const once=(tool:LibrarianTool):LibrarianTool=>tool.name==="search_world"?tool:{...tool,async run(input,callId){
    const subject=sources.resolve(input.subject)?.objectId;
    if(subject&&written.has(subject))return {told:"That one is already written in full. Go on to the next.",already:true};
    const outcome=await tool.run(input,callId);
    if(subject&&outcome.effect)written.add(subject);
    return outcome;
  }};
  yield* runJob({...work,turn,tools:work.tools.filter(t=>["build_place","build_character","search_world"].includes(t.name)).map(once),resume:{goal:work.goal,job},closing});
}

/** Names and images nobody asked for, each objected to once. */
function objecting(work:Work,campaign:Campaign){
  const settled=theirWords(work,campaign),said=new Set<string>();
  return {
    tired:(names:readonly string[],people:readonly string[],body:string)=>objections({names:[...names],people:[...people],body},settled,work.known).filter(o=>!said.has(o.about)&&said.add(o.about)).map(o=>o.told),
    worn:(name:string)=>objections({names:[name],people:[name],body:""},settled,work.known).length>0
  };
}

async function* build(work:Work,campaign:Campaign):AsyncGenerator<LibrarianEvent,void>{
  const {sources}=work,size=campaign.size??"evening",{tired,worn}=objecting(work,campaign);
  const dealt=sayHand(hand(work.world,campaign.id,{...work.known,size:99},14));
  let now=campaign,plan=campaign.plan??EMPTY,sent=0;
  yield* carry(work,STAGES,async function*(at){
    if(!plan.truth||!plan.people.length){
      yield* await at(0,"Working out what is really going on");
      let world=EMPTY,voice="";
      yield* step(work,{name:"world_behind_it",soul:worldSteps(size),schema:worldSchema(size),room:16000,ask:`${wanted(campaign)}\n${dealt}`,
        take(input){
          world=amendPlan(renamed(world,input,worn),input);
          voice=sayVoice(input.voice)||voice;
          const gaps=worldGaps(world,size),sore=tired([world.title,...world.places.map(p=>p.name),...world.powers.map(p=>p.name),...world.history.map(h=>h.title)],[...world.people.map(p=>p.name),...world.powers.filter(p=>p.kind==="character").map(p=>p.name)],
            [world.premise,world.truth,...world.history.map(h=>h.what+h.left),...world.places.map(p=>p.what),...world.people.map(p=>p.who)].join("\n"));
          // A name that changes has to change everywhere, so the whole of it is asked for again.
          return sore.length?[...gaps,...sore,`If it helps: ${spark(campaign.id+sent++)}. Where a name changes, change it everywhere it is used.`]:gaps;
        }});
      if(!world.truth||!world.places.length||!world.people.length&&!world.powers.length)throw new Unfinished("The world behind the story came back incomplete.");
      plan=tidy(world);
      // A voice the GM wrote, or one from an earlier campaign here, is never replaced by a new one.
      const sounds=!!voice&&await saveVoice(work.world,work.task.owner,voice,"unset");
      now=await changeCampaign(db(),now,{plan,...(sounds?{made:{...now.made,voice}}:{})});
      if(sounds){
        const notes=await notesFor(work.world);
        work={...work,notes,turn:{...work.turn,soul:work.turn.soul.replace(work.notes,"")+notes}};
      }
    }
    if(!plan.scenes.length||!plan.chapters.length){
      yield* await at(1,"Planting secrets and planning the opening");
      let way:Plan={...plan,secrets:[],chapters:[],scenes:[]};
      yield* step(work,{name:"way_in",soul:waySteps(size),schema:waySchema(size),room:16000,ask:`${wanted(campaign)}\n\n${sayPlan(plan,size)}\n\n${sayPeople(plan)}`,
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
    if(now.made.laid)return;
    yield* await at(2,"Putting everyone and everything on the table");
    now=yield* layDown({tools:work.own,campaign:now,plan,sources,sql:db(),world:work.world,signal:work.turn.signal});
    now=await changeCampaign(db(),now,{stage:"running"});
    return {turn:work.turn,items:opening(plan,now.made,SIZES[size].full),brief:`${FULLY}\n\n${sayPlan(plan,size)}`};
  },done=>closing(now,plan,done,sources.cite));
}
const sayPeople=(plan:Plan)=>`Places: ${plan.places.map(p=>`${p.name}: ${p.what}`).join("\n")}\n\nPeople: ${plan.people.map(p=>`${p.name}, at ${p.place}${p.side?`, with ${p.side}`:""}: ${p.who} Wants ${p.want}`).join("\n")}`;

/**
 * Writes the next session from what really happened: the chapter it plays as it
 * stands now, new scenes, and only the people and places they need.
 */
async function* carryOn(work:Work,campaign:Campaign,steer=""):AsyncGenerator<LibrarianEvent,void>{
  const {sources,task}=work,size=campaign.size??"evening",{tired,worn}=objecting(work,campaign),sql=db();
  let now=await stillHere(sql,work.world,campaign);
  yield* carry(work,AGAIN,async function*(at){
    if(now.made.next?.task!==task.id){
      yield* await at(0,"Reading what happened, and writing what follows");
      const played=await whatHappened(sql,work.world,now),was=behind(now.plan!,played.passed),open=playable(was),dealt=sayHand(hand(work.world,task.id,{...work.known,size:99},8));
      let part:NextPart={...NOTHING_NEXT};
      yield* step(work,{name:"next_session",soul:nextSteps(size,open.length>0),schema:nextSchema(open.map(c=>c.title)),room:16000,
        ask:[steer&&`The GM asked for: ${steer}`,sayBrief({...now.brief,sparks:[]}),`What has happened\n${played.told}`,sayPlan(was,size),sayPeople(was),
          open.length?`The chapter this session can play:\n${open.map(c=>`- ${c.title}${c.state==="now"?" (being played)":""}`).join("\n")}`:"Every chapter in the plan has been played. What comes next is yours to write.",
          played.unplayed.length?`Scenes that were planned and never played:\n${played.unplayed.map(s=>`- ${s.title}${s.cast.length?` (${s.cast.join(", ")})`:""}: ${s.happens}`).join("\n")}`:"",played.waiting,dealt].filter(Boolean).join("\n\n"),
        take(input){
          part=amendNext(was,part,input,worn);
          const sore=tired([part.chapter?.title??"",...part.places.map(p=>p.name),...part.scenes.map(s=>s.title)],part.people.map(p=>p.name),[...part.scenes.map(s=>s.happens+s.beats.join(" ")),...part.places.map(p=>p.what),...part.people.map(p=>p.who)].join("\n"));
          return [...nextGaps(was,part,played),...sore];
        }});
      if(!part.scenes.length||!part.chapter)throw new Unfinished("The next session came back incomplete.");
      const next=turnTo(was,part,played),turned=await toolOf(work.own,"turn_chapter").run({campaign:now.id,revision:now.revision,plan:next.plan,next:{task:task.id,after:played.last,chapter:next.chapter,kept:next.kept,fresh:next.fresh}},`campaign ${now.id} next ${task.id}`);
      if(!turned.effect)throw new Unfinished(turned.told);
      now=(await campaignOf(sql,work.world,{id:now.id}))!;
    }
    if(now.made.next?.laid)return;
    yield* await at(1,"Putting what is new on the table");
    now=yield* layNext({tools:work.own,campaign:now,sources,sql,world:work.world,signal:work.turn.signal});
    return {items:opening(now.plan!,{...now.made,fresh:await shortYet(sql,work.world,now)},SIZES[size].full),brief:`${FULLY}\n\n${sayPlan(now.plan!,size)}`};
  },done=>{
    if(done.items.some(i=>i.status==="open"))return;
    const plan=now.plan!,kept=new Set(now.made.next?.kept),first=plan.scenes.find(s=>!kept.has(s.title)),chapter=plan.chapters.find(c=>c.title===now.made.next?.chapter),review=done.items.filter(i=>i.status==="review").length;
    return [`${now.made.session?`“${now.made.session}” is ready to run`:"The next session is ready"}${first?`, starting with “${first.title}”`:""}.`,
      chapter?.question??"",kept.size?`${new Intl.ListFormat("en").format([...kept].map(t=>`“${t}”`))} still ${kept.size===1?"fits, so it comes":"fit, so they come"} along.`:"",
      review?`${review===1?"1 change is":`${review} changes are`} waiting in Review.`:"",...done.items.filter(i=>i.status==="left").map(i=>`${i.title}: ${i.note}`)].filter(Boolean).join("\n\n");
  });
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
    campaign.made.voice?`I’ll write this world to match: ${campaign.made.voice.split("\n")[0]} You can change how it sounds under Notes for the Librarian.`:"",
    review?`${review===1?"1 change is":`${review} changes are`} waiting in Review.`:"",...left.map(i=>`${i.title}: ${i.note}`)
  ].filter(Boolean).join("\n\n");
}

export async function* runCampaign(work:Work,act:Act|{do:"resume"}):AsyncIterable<LibrarianEvent>{
  let {campaign}=work;
  const world=work.world;
  if(act.do==="resume"){if(campaign)yield* carriesOn(work.job)?carryOn(work,campaign,saysNext(work.goal)?"":work.goal):build(work,campaign);return;}
  if(act.do==="next"){
    if(!work.running?.plan)return;
    const early=await notYet(db(),world,work.running);
    if(early){yield {type:"done",body:early};return;}
    await db()`update librarian_tasks set mode='auto' where id=${work.task.id} and world_id=${world} and mode='collaborative'`;
    yield* carryOn(work,work.running,act.steer);
    return;
  }
  let making:Campaign|null=null;
  try{
    if(act.do==="start")making=yield* begin(work,act);
    else if(!campaign)return;
    else if(act.do==="answer")making=yield* answer(work,campaign,act);
    else if(act.do==="pick")making=yield* pickUp(work,campaign,act);
    else if(act.do==="more")yield {type:"done",body:offer(yield* think(work,campaign,act.steer))};
    else making=campaign;
  }catch(error){
    if(work.turn.signal?.aborted)return;
    if(!(error instanceof Unfinished))throw error;
    yield {type:"failed",message:error.message};
    return;
  }
  if(!making)return;
  // Saying yes to the story is the go-ahead for all of it. It arrives in pencil, and one Undo takes it back.
  await db()`update librarian_tasks set mode='auto' where id=${work.task.id} and world_id=${world} and mode='collaborative'`;
  campaign=await changeCampaign(db(),making,{stage:"building",task:work.task.id,size:making.size??"evening",asked:[],plan:null,made:{objects:{},scenes:{},pressures:{}}});
  yield* build({...work,campaign},campaign);
}

/** Someone who has just been asked how long it should run may say it any way they like. */
function sizeSaid(own:string):Size{
  const named=sizeNamed(own),many=Math.max(0,...(own.match(/\d+/g)??[]).map(Number));
  return named??(many?many===1?"evening":many<=6?"short":"full":/\b(?:one|single|tonight|evening|night|one-?shot)\b/i.test(own)?"evening":/\b(?:full|long|campaign|year|months?|many|epic|open)\b/i.test(own)?"full":"short");
}
type Next=AsyncGenerator<LibrarianEvent,Campaign|null>;
async function* begin(work:Work,act:Extract<Act,{do:"start"}>):Next{
  // What they picked out is what they mean. Otherwise it is the whole table, when they point at it or have nothing else yet.
  const desk=work.selected.length>0||act.desk===true||meansTheDesk(act.wish)||act.desk!==false&&!work.running&&work.cards.length<=MOST_SPARKS;
  const sparks=desk?yield* look(work,brought(work.cards,work.selected.length===1&&meansAll(act.wish)?[]:work.selected)):[];
  return yield* onward(work,null,{...EMPTY_BRIEF,sparks,...(act.just?{depth:"quick" as const}:{})},{wish:act.wish,size:act.size??(act.just?"evening":null)},act);
}
async function* answer(work:Work,campaign:Campaign,act:Extract<Act,{do:"answer"}>):Next{
  const taken=campaign.asked.filter(q=>act.answers.some(a=>a.about===q.about)),given=taken.map(q=>({q,a:act.answers.find(a=>a.about===q.about)!})),about=(id:string)=>given.find(g=>g.q.about===id)?.a;
  // Words typed instead of tapping are about the story. They cover whatever was asked of it.
  const covered=[...taken,...(act.said?campaign.asked.filter(q=>q.about!=="size"&&q.about!=="depth"&&!taken.includes(q)):[])];
  let brief=answered(campaign.brief,taken,act.answers);
  brief={...brief,asked:[...new Set([...brief.asked,...covered.flatMap(q=>q.about==="size"||q.about==="depth"?[]:[q.about])])]};
  const long=about("size"),size=act.size??(long?long.own?sizeSaid(long.own):sizePicked(long.pick)??"evening":campaign.size);
  const own=given.flatMap(({q,a})=>a.own?[`${q.ask} ${a.own}`]:[]),typed=[...given.flatMap(({a})=>a.own?[a.own]:[]),...(act.said?[act.said]:[])].join("\n");
  const wish=[campaign.wish,...own,...(act.said?[act.said]:[])].join("\n");
  const picked=given.flatMap(({q,a})=>{const o=a.own?undefined:q.options.find(x=>x.label===a.pick);return o&&q.about!=="size"&&q.about!=="depth"?[`${q.ask} ${o.label}. ${o.means}`]:[];}).join("\n");
  return yield* onward(work,campaign,brief,{wish,size,asked:covered,typed,picked},act);
}
/** An idea of the Librarian's becomes the start of the GM's own. */
async function* pickUp(work:Work,campaign:Campaign,act:Extract<Act,{do:"pick"}>):Next{
  const chosen=act.pitches.flatMap(i=>campaign.pitches[i]??[]),lead=chosen[0];
  if(!lead)return null;
  const say=(p:Pitch)=>`${p.title}. ${p.truth} ${p.wants} ${p.play}`,line=(text:string)=>({text:words(text,600),from:"picked" as const}),{brief}=campaign;
  // It says what the story is about, who is against whom and what the players do.
  const next:Brief={...brief,lines:{...brief.lines,heart:line(chosen.map(p=>`${p.title}. ${p.truth}`).join(" ")),against:line(lead.wants||lead.truth),doing:line(lead.play||lead.truth)},asked:[...new Set([...brief.asked,"heart","against","doing"] as const)]};
  const kept=await changeCampaign(db(),campaign,{chosen:[chosen.map(say).join("\n\nMixed with: "),...(act.change?[`With this changed: ${act.change}`]:[])].join("\n\n")});
  return yield* onward(work,kept,next,{wish:act.change?`${kept.wish}\n${act.change}`:kept.wish,size:kept.size,...(act.change?{typed:act.change}:{})},{});
}
/** Ask more, offer ideas, or read the story back: whichever comes next. Hands the campaign over once it is ready to be built. */
async function* onward(work:Work,was:Campaign|null,brief:Brief,said:Said,{enough,just}:{enough?:boolean;just?:boolean}):Next{
  const over=enough||just,opening=!was,sql=db();
  let {size}=said,heard:Heard|null=null;
  if(over){brief={...brief,depth:brief.depth??"quick"};size??="evening";}
  const save=async(change:Partial<Campaign>)=>{
    const now=was??await beginCampaign(sql,work.world,work.chat,{wish:said.wish,size,brief,asked:[]});
    return was=await changeCampaign(sql,now,{wish:said.wish,size,brief,...change});
  };
  // Someone with nothing in mind yet is shown ideas before they are asked about one.
  const idle=bare(brief)&&!said.typed&&brief.depth&&size&&was;
  // Told to just build it: one reading, with every gap filled.
  const whole=over&&opening;
  if(!idle&&(!was||!over&&was.stage!=="heard"&&(!size||!brief.depth||left(brief)>0))){
    heard=yield* listen(work,brief,said,whole);
    brief=whole&&bare(heard.brief)?{...heard.brief,lines:brief.lines}:heard.brief;
    if(!over&&heard.questions.length){
      await save({stage:"asking",asked:heard.questions.slice(0,AT_ONCE)});
      yield {type:"done",body:[heard.reply||(opening?"Let’s work out what you want first.":"Got it."),...(opening?sayUnseen(brief):[])].join("\n\n")};
      return null;
    }
  }
  if(bare(brief)&&!was?.pitches.length){
    const now=yield* think(work,await save({asked:[]}));
    if(!just){yield {type:"done",body:offer(now)};return null;}
    return pickUpAny(now);
  }
  // Nothing more to ask. What is still open is suggested, and the GM reads it before anything is made.
  const changing=was?.stage==="heard"&&Boolean(said.typed);
  let reply="";
  if(!whole)({brief,reply}=yield* listen(work,brief,heard?{wish:said.wish,size}:said,true));
  const now=await save({stage:"heard",asked:[]});
  if(just)return now;
  yield {type:"done",body:changing&&reply?`${reply}\n\nHere’s the story with that in it.`:"Here’s the story I heard. Read it over and change anything that isn’t yours. Nothing is made until you say so."};
  return null;
}
async function pickUpAny(campaign:Campaign):Promise<Campaign>{
  const lead=pick(campaign.pitches,chance(campaign.id+"choice"));
  // The idea says enough for one that nobody wants to be asked about.
  return changeCampaign(db(),campaign,{chosen:`${lead.title}. ${lead.truth} ${lead.wants} ${lead.play}`});
}
const sayUnseen=(brief:Brief)=>brief.sparks.flatMap(s=>s.unseen?[`I couldn’t look at “${s.label}”: ${s.unseen}`]:[]);
function offer(campaign:Campaign){
  const latest=Math.max(...campaign.pitches.map(p=>p.round)),names=campaign.pitches.filter(p=>p.round===latest).map(p=>`“${p.title}”`);
  return `Here ${names.length===1?"is one way":`are ${names.length===2?"two":"three"} ways`} it could go: ${new Intl.ListFormat("en",{type:"conjunction"}).format(names)}. Pick one to start from, or tell me what to mix or change.`;
}
