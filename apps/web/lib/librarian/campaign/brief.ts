/**
 * The story brief: what the GM wants, gathered by asking and read back to them
 * before anything is made. Everything later is written from it, so a change of
 * model loses nothing, and the GM can see what will be built.
 *
 * Relic keeps the list of what a story needs and who each line came from. The
 * Librarian words the questions and may guess, but a guess never passes for
 * something the GM said.
 */
import {words} from "./plan";

/** said: the GM's own words. picked: an answer they chose. guess: the Librarian's suggestion. open: the GM left it to the Librarian. */
export type From="said"|"picked"|"guess"|"open";
export type Line=Readonly<{text:string;from:From}>;
export type Depth="quick"|"shape"|"world";
export type Option=Readonly<{label:string;/** What choosing it would mean, in one line. */means:string}>;
type Slot=Readonly<{label:string;/** What belongs here, for the Librarian. */holds:string;/** Asked in these words when the Librarian has none of its own. */ask:string;options:readonly Option[];/** Always asked in Relic's words. */fixed?:true;/** May stay empty. */spare?:true;/** The shallowest interview that asks about it. */since:Depth}>;
const o=(label:string,means:string):Option=>({label,means});

export const SLOTS={
  heart:{since:"quick",label:"What it’s about",holds:"The one thing this story has to have, and how it is used: what the GM brought, and whether the players start with it, work towards it, uncover it or live with what came of it",
    ask:"Where does your idea belong in the story?",options:[o("It starts with it","The players are in the middle of it from the first scene"),o("It builds to it","It’s the moment everything leads towards"),o("It already happened","The players live with what came of it"),o("They uncover it","It’s hidden, and finding out is the story")]},
  against:{since:"quick",label:"Who stands in the way",holds:"Who or what the players are up against, what they want, and why a sensible person might side with them",
    ask:"What are the players up against?",options:[o("A person","Someone with a face, a plan and a reason"),o("A group","Many hands and one goal, with people inside who disagree"),o("A place or a force","Nobody to argue with, only something to survive or change"),o("Each other’s friends","People they like want things that can’t all happen")]},
  doing:{since:"quick",label:"What the players do",holds:"What the players will spend most of their time doing",
    ask:"What should the players spend most of their time doing?",options:[o("Finding things out","Clues, questions and people who hide something"),o("Exploring","New places, and choosing where to go next"),o("Taking sides","Deals, loyalties and hard choices"),o("Fighting and daring","Danger first, talk second")]},
  feel:{since:"quick",label:"How it should feel",holds:"The mood at the table, and how dark or light it may get",
    ask:"How should it feel at the table?",options:[o("Light","Warm and funny, even when it’s dangerous"),o("Adventurous","Bold, hopeful and quick"),o("Tense","Something is wrong, and it’s getting closer"),o("Grim","Losses are real, and victories cost something")]},
  where:{since:"quick",label:"Where it happens",holds:"Where the story takes place, and how far it ranges",
    ask:"How much ground should it cover?",options:[o("One place","A single spot they come to know well"),o("A place and its surroundings","A home base with somewhere to go"),o("A journey","Somewhere new each time"),o("A whole region","Many places, each with its own trouble")]},
  focus:{since:"shape",fixed:true,spare:true,label:"Where the detail goes",holds:"What the GM most wants written well",
    ask:"What do you most want done well?",options:[o("The people","Characters worth remembering, and what’s between them"),o("The mystery","Secrets that hold together and clues that pay off"),o("The world and its history","What came before, and how it still shows"),o("Getting to the table","Scenes ready to run, with little to read")]},
  why_now:{since:"shape",label:"Why now",holds:"What has just changed, so that the story begins now and not a year ago",
    ask:"What starts the story?",options:[o("Something was found","What was hidden isn’t any more"),o("Someone is gone","They left a gap that others want to fill"),o("Time is running out","There’s a day after which it’s too late"),o("Someone asks for help","And they aren’t telling all of it")]},
  players:{since:"shape",label:"Who the players are",holds:"Who the players’ characters are to all this, and why they can’t stay out of it. Never who they are as people: that is theirs",
    ask:"Who are the players in all this?",options:[o("Newcomers","They learn the place as the players do"),o("They belong here","It’s their home, and their people"),o("They were hired","A job, and someone who expects results"),o("They’re caught in it","They’d leave if they could")]},
  stakes:{since:"shape",label:"If nobody steps in",holds:"What happens if the players do nothing",
    ask:"What happens if the players do nothing?",options:[o("Someone they like pays","It’s personal and close to home"),o("The place changes for good","It goes on, but never the same"),o("The wrong people win","And they aren’t wrong about everything"),o("It gets out","What was one place’s trouble becomes everyone’s")]},
  before:{since:"shape",label:"What came before",holds:"The past that led here, and what is left of it today",
    ask:"How much should the past matter?",options:[o("One old event","It explains everything, once they find it"),o("Layers of it","Every age left something behind"),o("Living memory","People were there, and remember it differently"),o("Hardly at all","What matters is happening now")]},
  hidden:{since:"shape",label:"What’s hidden",holds:"What the players do not know at first, and what learning it would change",
    ask:"What should the players get wrong at first?",options:[o("Who to trust","Someone close isn’t what they seem"),o("What really happened","The story everybody tells is false"),o("What it’s for","The danger has a purpose nobody mentions"),o("Nothing","The trouble is plain to see, and hard to solve")]},
  others:{since:"world",label:"Who else matters",holds:"The people and groups around the story who have a stake in it without being the opposition",
    ask:"Who else has a stake in it?",options:[o("Rivals","After the same thing, by other means"),o("Someone in power","Who would like it kept quiet"),o("Ordinary people","Who will live with whatever happens"),o("An old friend","With a debt on one side or the other")]},
  keep:{since:"shape",spare:true,label:"What must stay true",holds:"The known setting it belongs to, such as a book, a film or a published world, with its time and place, or something already played, and how closely that must be followed. Only when the GM named one",
    ask:"How close should it stay to what’s already known?",options:[o("By the book","Nothing in it is contradicted"),o("Close, with room","The big things stand, and the corners are ours"),o("Our own version","Keep what we like and change the rest")]},
  avoid:{since:"world",spare:true,label:"What to leave out",holds:"What the GM does not want in it",
    ask:"What should stay out of it?",options:[o("Nothing special","Use your judgement"),o("Cruelty shown up close","It may happen, away from the table"),o("The end of everything","Keep the danger smaller than the world"),o("Long backstory","Show it in play or leave it out")]},
  open:{since:"world",spare:true,label:"Left open for play",holds:"What is not decided on purpose, for the table to find out",
    ask:"What should be left for the table to decide?",options:[o("Who is right","Every side has a case"),o("How it ends","No planned ending at all"),o("What’s beyond the map","Room to wander off it"),o("How the players fit in","They’ll write that part themselves")]}
} as const satisfies Record<string,Slot>;
export type SlotId=keyof typeof SLOTS;
export const SLOT_IDS=Object.keys(SLOTS) as SlotId[];
export const isSlot=(v:unknown):v is SlotId=>typeof v==="string"&&Object.hasOwn(SLOTS,v);
const slot=(id:SlotId):Slot=>SLOTS[id];

/** How many questions about the story, besides the ones about how to go about it. */
export const DEPTHS:Record<Depth,Readonly<{label:string;means:string;asks:number}>>={
  quick:{label:"Just get me playing",means:"About 3 questions. I’ll suggest the rest.",asks:3},
  shape:{label:"Shape it with me",means:"About 7 questions",asks:7},
  world:{label:"Build the whole world",means:"About 12 questions, history and all",asks:12}
};
const RANK:Record<Depth,number>={quick:0,shape:1,world:2};
export const AT_ONCE=3;

/** A question on the table. `size` and `depth` are about the work, and the rest fill a line of the brief. */
export type Question=Readonly<{about:SlotId|"size"|"depth";ask:string;options:readonly Option[]}>;
/** What the GM gave to a question. Nothing at all means they left it to the Librarian. */
export type Answer=Readonly<{about:string;pick?:string;own?:string}>;

export type Landmark=Readonly<{name:string;what:string}>;
/** Something the GM brought: a card, a picture, a map. */
export type Spark=Readonly<{object?:string;label:string;kind:string;/** What is written on it. */text:string;image?:string;/** What is in the picture, as the Librarian saw it once. */seen?:string;map?:true;landmarks?:readonly Landmark[];/** Why it could not be looked at. */unseen?:string}>;
/** What sort of start it is, which decides what is worth asking first. `none` is a bare wish or only a setting. */
export const KINDS=["moment","turn","someone","somewhere","map","many","feeling","none"] as const;
export type Kind=(typeof KINDS)[number];
export type Brief=Readonly<{kind:Kind;depth:Depth|null;lines:Readonly<Partial<Record<SlotId,Line>>>;sparks:readonly Spark[];/** Everything asked about so far. */asked:readonly SlotId[]}>;
export const EMPTY_BRIEF:Brief={kind:"none",depth:null,lines:{},sparks:[],asked:[]};

/** Reads what was stored or sent. Parts that make no sense are left out. */
export function readBrief(v:unknown):Brief{
  const raw=v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{},list=(x:unknown):Record<string,unknown>[]=>Array.isArray(x)?x.filter(i=>i&&typeof i==="object"):[];
  const lines=Object.fromEntries(Object.entries((raw.lines??{}) as Record<string,Partial<Line>|null>).flatMap(([id,l])=>{
    const text=words(l?.text,600),from=(["said","picked","guess","open"] as const).find(f=>f===l?.from);
    return isSlot(id)&&from&&(text||from==="open")?[[id,{text,from}]]:[];
  }));
  return {kind:KINDS.find(k=>k===raw.kind)??"none",depth:raw.depth==="quick"||raw.depth==="shape"||raw.depth==="world"?raw.depth:null,lines,asked:(Array.isArray(raw.asked)?raw.asked:[]).filter(isSlot),
    sparks:list(raw.sparks).slice(0,40).map((s):Spark=>({...(s.object?{object:String(s.object)}:{}),label:words(s.label,200),kind:words(s.kind,40),text:words(s.text,1200),...(s.image?{image:String(s.image).slice(0,500)}:{}),...(s.seen?{seen:words(s.seen,900)}:{}),...(s.map===true?{map:true as const}:{}),
      ...(list(s.landmarks).length?{landmarks:list(s.landmarks).slice(0,24).map(l=>({name:words(l.name,120),what:words(l.what,240)}))}:{}),...(s.unseen?{unseen:words(s.unseen,200)}:{})}))};
}
export function readQuestions(v:unknown):Question[]{
  return (Array.isArray(v)?v:[]).flatMap((q):Question[]=>{
    const about=q?.about,ask=words(q?.ask,200),options=(Array.isArray(q?.options)?q.options:[]).flatMap((x:Partial<Option>|null)=>{const label=words(x?.label,60);return label?[{label,means:words(x?.means,140)}]:[];});
    return (about==="size"||about==="depth"||isSlot(about))&&ask&&options.length>1?[{about,ask,options}]:[];
  });
}

/** The GM settled it, one way or another. The Librarian leaves these alone. */
export const theirs=(line:Line|undefined)=>line?.from==="said"||line?.from==="picked";
/** What an interview this deep could still ask about, most useful first. */
export const askable=(brief:Brief,depth:Depth):SlotId[]=>{
  // What they care about most is asked about first.
  const first=FIRST[(brief.lines.focus?.text??"").split(".")[0]!]??[],rank=(id:SlotId)=>id==="heart"?0:id==="focus"||id==="keep"?1:first.includes(id)?2+first.indexOf(id):9;
  // The heart of it is nearly always given. How the story uses it seldom is. A known setting is only asked about once they name one.
  return SLOT_IDS.filter(id=>RANK[slot(id).since]<=RANK[depth]&&!brief.asked.includes(id)&&(id==="heart"||(id==="keep")===theirs(brief.lines[id]))).sort((a,b)=>rank(a)-rank(b));
};
const FIRST:Readonly<Record<string,readonly SlotId[]>>={
  "The people":["against","players","others"],"The mystery":["hidden","before","against"],"The world and its history":["before","where","keep"],"Getting to the table":["doing","why_now","players"]
};
/** How many more questions there are to come. */
export const left=(brief:Brief):number=>brief.depth?Math.max(0,Math.min(DEPTHS[brief.depth].asks-brief.asked.length,askable(brief,brief.depth).length)):0;
/** What nobody has said anything about yet, and a story can't do without. */
export const missing=(brief:Brief):SlotId[]=>SLOT_IDS.filter(id=>!slot(id).spare&&!brief.lines[id]?.text);
export const ownWords=(id:SlotId):Question=>({about:id,ask:slot(id).ask,options:slot(id).options});

const plain=(s:string)=>s.toLowerCase().replace(/[’'`]/g,"").replace(/[^\p{L}\p{N}]+/gu," ").trim();
/** Words that ask for a story, or hold a sentence together, and say nothing about what is in it. */
const EMPTY_WORDS=new Set("about after again also always another anything arc around because been before being best build campaign could create desk does doing done each earlier else ever everything from game going good have here idea into just keep kind know last like little long made make making maybe might more most much must need never next only other over party people perhaps play played player players playing please really run said same session sessions should some someone something somewhere start still story such than that their them then there these they thing things think this those through together trying turn under until using very want wants well were what when where which while will with would write your".split(" "));
/** Quoted from just now, alone or run together with what they said before. */
export function justSaid(quote:unknown,latest:string,said:string):boolean{
  if(reallySaid(quote,latest))return true;
  const parts=typeof quote==="string"?quote.split(/[.!?;\n]+/).filter(p=>plain(p).length>2):[];
  return parts.length>1&&parts.some(p=>reallySaid(p,latest))&&parts.every(p=>reallySaid(p,latest)||reallySaid(p,said));
}
/** What the GM wrote that is nowhere in the story. Losing one line of theirs is worse than any gap. */
export function lost(lines:Brief["lines"],said:string):string[]{
  const stems=(s:string)=>plain(s).split(" ").filter(w=>w.length>3&&!EMPTY_WORDS.has(w)).map(w=>w.slice(0,5));
  const kept=new Set(stems(Object.values(lines).map(l=>l?.text??"").join(" ")));
  return said.split(/[.!?;\n]+/).map(s=>s.trim()).filter(s=>{const own=[...new Set(stems(s))];return own.length>0&&own.filter(w=>kept.has(w)).length*2<=own.length&&own.some(w=>!kept.has(w));}).slice(0,4);
}
/** Whether the GM really said this. The Librarian has to show the words, and Relic looks them up. */
export const reallySaid=(quote:unknown,said:string)=>typeof quote==="string"&&plain(quote).length>2&&` ${plain(said)} `.includes(` ${plain(quote)} `);

/** Puts answers into the brief exactly as given. */
export function answered(brief:Brief,questions:readonly Question[],answers:readonly Answer[]):Brief{
  const lines:Partial<Record<SlotId,Line>>={...brief.lines};
  let depth=brief.depth;
  for(const q of questions){
    const a=answers.find(x=>x.about===q.about),own=words(a?.own,600),picked=q.options.find(x=>x.label===a?.pick);
    if(q.about==="size")continue;
    if(q.about==="depth"){depth=(Object.keys(DEPTHS) as Depth[]).find(d=>DEPTHS[d].label===picked?.label)??depth??"shape";continue;}
    // An answer adds to what they had already told us about it.
    const was=lines[q.about],told=theirs(was)&&was!.text?was!.text.replace(/[.!?…]?$/,". "):"";
    if(own)lines[q.about]={text:words(told+own,600),from:"said"};
    else if(picked)lines[q.about]={text:words(told+(picked.means?`${picked.label}. ${picked.means}`:picked.label),600),from:"picked"};
    // Left to the Librarian, which may already have an idea.
    else if(!lines[q.about]?.text)lines[q.about]={text:"",from:"open"};
  }
  return {...brief,depth,lines,asked:[...new Set([...brief.asked,...questions.flatMap(q=>isSlot(q.about)?[q.about]:[])])]};
}

export const ENOUGH="That’s enough";
export const MAKE="Build this story";
/** Answers as the GM would say them, for the conversation. */
export const sayAnswers=(questions:readonly Question[],answers:readonly Answer[],enough=false):string=>[...questions.flatMap(q=>{
  const a=answers.find(x=>x.about===q.about),given=a?.own?.trim()||a?.pick;
  return given?[`${q.ask} ${given}`]:enough?[]:[`${q.ask} You decide`];
}),...(enough?[ENOUGH]:[])].join("\n");
export function readAnswers(v:unknown):Answer[]{
  return (Array.isArray(v)?v.slice(0,8):[]).flatMap((a):Answer[]=>typeof a?.about==="string"?[{about:a.about,...(typeof a.pick==="string"?{pick:a.pick}:{}),...(words(a.own,600)?{own:words(a.own,600)}:{})}]:[]);
}

type Heard=Readonly<{about?:unknown;text?:unknown;words?:unknown}>;
/**
 * Takes in what the Librarian understood. What the GM settled stays as it is,
 * unless what they have just said changes it.
 */
export function understood(brief:Brief,heard:readonly Heard[],{said,latest="",picked="",settled=brief.lines}:{/** What stood before this was asked. A second try may put right what the first one wrote. */settled?:Brief["lines"];/** Everything the GM has said or brought. */said:string;/** What they said just now, which may change what they said before. */latest?:string;/** The answers they chose just now. */picked?:string}):Brief{
  const lines:Partial<Record<SlotId,Line>>={...brief.lines};
  for(const row of heard){
    const text=words(row?.text,600);
    if(!isSlot(row?.about)||!text)continue;
    const now=justSaid(row.words,latest,said),chose=!now&&reallySaid(row.words,picked),was=settled[row.about];
    if(theirs(was)&&!now&&!chose)continue;
    // Chosen from a list, or written by hand. What else they say belongs elsewhere.
    if(row.about==="focus"&&theirs(was))continue;
    const from:From=now||!chose&&reallySaid(row.words,said)?"said":chose?"picked":"guess";
    // What may stay empty is theirs to fill. A suggestion is kept short enough to weigh at a glance.
    if(from==="guess"&&(slot(row.about).spare||theirs(lines[row.about])))continue;
    lines[row.about]={text:from==="guess"?words(text,300):text,from};
  }
  return {...brief,lines};
}
/** The GM changed a line by hand. An empty one is left to the Librarian. */
export function rewritten(brief:Brief,change:Readonly<Record<string,unknown>>):Brief{
  const lines:Partial<Record<SlotId,Line>>={...brief.lines};
  for(const [id,value] of Object.entries(change))if(isSlot(id)&&typeof value==="string"){
    const text=words(value,600);
    if(text!==lines[id]?.text)lines[id]=text?{text,from:"said"}:{text:"",from:"open"};
  }
  return {...brief,lines};
}

const FROM:Record<From,string>={said:"the GM said",picked:"the GM chose",guess:"suggested, and the GM let it stand",open:"yours to decide"};
/** What was brought, for the Librarian to read. */
export const saySparks=(sparks:readonly Spark[]):string=>sparks.map((s,i)=>[`${i+1}. ${s.label||"Untitled"}${s.kind?` (${s.kind})`:""}${s.text?`: ${s.text}`:""}`,
  s.seen&&`   In the ${s.map?"map":"picture"}: ${s.seen}`,...(s.landmarks??[]).map(l=>`   - ${l.name}: ${l.what}`),s.unseen&&`   There is a picture that could not be looked at: ${s.unseen}`].filter(Boolean).join("\n")).join("\n");
/** The brief for whoever writes next. Nothing else from the conversation is needed. */
export function sayBrief(brief:Brief):string{
  const lines=SLOT_IDS.flatMap(id=>{const l=brief.lines[id];return l&&(l.text||l.from==="open")?[`- ${slot(id).label} (${FROM[l.from]})${l.text?`: ${l.text}`:""}`]:[];}),map=brief.sparks.some(s=>s.map&&s.landmarks?.length);
  return [lines.length?`The story the GM wants. What they said or chose is a promise: keep every line of it, and let nothing else contradict it.\n${lines.join("\n")}`:"",
    brief.sparks.length?`What the GM brought to build from. All of it was put here on purpose. Use it by its own names, build on as much as the story can hold, and contradict none of it. What is written on it is the GM’s own. What is in a picture is only how it looked:\n${saySparks(brief.sparks)}${map?"\nThe map is this story’s ground. Take its places from there first, by the names written on it, and keep them where the map has them.":""}`:""].filter(Boolean).join("\n\n");
}

/** The story so far, as the browser shows it. */
export type StoryView=Readonly<{id:string;stage:"asking"|"heard";size:string;/** Questions still to come after these. */left:number;questions:readonly Question[];
  lines:readonly Readonly<{id:SlotId;label:string;text:string;from:From}>[];sparks:readonly Readonly<{object?:string;label:string;image?:string;map?:true;unseen?:string}>[]}>;
export function viewStory(id:string,stage:"asking"|"heard",size:string,brief:Brief,questions:readonly Question[]):StoryView{
  return {id,stage,size,questions,left:Math.max(0,left(brief)-questions.filter(q=>isSlot(q.about)).length),
    // What to leave out is always worth a look, even when nobody brought it up.
    lines:SLOT_IDS.flatMap(slotId=>{const l=brief.lines[slotId];return l?.text||!slot(slotId).spare||slotId==="avoid"?[{id:slotId,label:slot(slotId).label,text:l?.text??"",from:l?.from??"open"}]:[];}),
    sparks:brief.sparks.map(s=>({...(s.object?{object:s.object}:{}),label:s.label,...(s.image?{image:s.image}:{}),...(s.map?{map:true as const}:{}),...(s.unseen?{unseen:s.unseen}:{})}))};
}
