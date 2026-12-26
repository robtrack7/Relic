/**
 * “Prep me”: a session about to start, and a GM with little time. Relic gathers
 * where the story stands and what is already prepared. The Librarian writes what is
 * missing, reads it back as an editor would, and puts right what it found. Then it
 * all goes into the session at once, with one page to run from.
 */
import type {Sql} from "postgres";
import {EMPTY_SHEET,fixes,lacking,readSheetValue,type Sheet} from "@/lib/prep/sheet";
import {mayGo,ownScenes,type Fill,type FillScene} from "@/lib/prep/fill";
import {rememberPlayed,sayWhere,whereWeAre,type Where} from "@/lib/prep/where";
import {matchStory} from "@/lib/story/match";
import {beatWords} from "@/lib/story/prepare";
import {aheadIn,sourcesOf,type Ahead,type Offer} from "@/lib/story/start";
import {readStory,type OpenStory} from "@/lib/story/store";
import {db} from "@/lib/world/db";
import {runningCampaign} from "./campaign/store";
import {cardRef,type ObjectRef,type Prep,type WorldId} from "@/lib/world/model";
import {hand,objections,sayHand,spark} from "./invention/invention";
import {toolOf,sameName} from "./campaign/lay";
import {sayPlan,words} from "./campaign/plan";
import {carry} from "./campaign/run";
import {step,Unfinished,type Work} from "./campaign/step";
import {FULLY,list,personShape,placeShape,shape,STYLE,text} from "./campaign/steps";
import type {Job} from "./job";
import type {LibrarianEvent,LibrarianTool} from "./model";
import {saysGoAhead,saysJustDoIt} from "./sketch";

export type ReadyAct=Readonly<{do:"ready";/** How long the GM has, when they said. */minutes?:number;/** The one scene to see to, by title. */only?:string;/** What happened in a session nobody took notes in. */happened?:string;/** Work without knowing. */unsaid?:boolean;/** The scene the session starts at, as the GM said it. */at?:string;/** What they asked for, when these words only answer a question about it. */wish?:string}>;

const plain=(s:string)=>s.toLowerCase().replace(/['’]/g,"").replace(/[^\p{L}\p{N}]+/gu," ").trim();
const NUMBERS:Record<string,number>={five:5,ten:10,fifteen:15,twenty:20,thirty:30,forty:40,half:30,an:1,one:1,two:2};
export function minutesIn(ask:string):number|undefined{
  const said=/\b(\d{1,3}|five|ten|fifteen|twenty|thirty|forty|half|an|one|two) ?(?:an )?(minutes?|mins?|hours?|hrs?)\b/.exec(plain(ask));
  if(!said)return;
  const n=Number(said[1])||NUMBERS[said[1]!]!;
  return said[1]!=="half"&&/^h/.test(said[2]!)?n*60:n;
}
/** Asked for in so many words. Anything less plain is the Librarian's to read. */
export function saysReady(ask:string):ReadyAct|null{
  const only=fixes(ask);
  if(only)return {do:"ready",only};
  const said=plain(ask),minutes=minutesIn(ask);
  const asked=/^(?:(?:hey|hi|ok|okay|please|now|can you|could you) )*(?:prep me|get me (?:ready|into play)|prep(?:are)? (?:me |us )?for (?:tonight|this session|the session|my session|the game))\b/.test(said)
    ||/\b(?:i have|ive got|ive|weve got|we have|theres) (?:a |my |our |the )?(?:session|game)\b.*\b(?:in|soon|tonight|starting|starts)\b/.test(said)&&(minutes!==undefined||/\b(?:prep|ready|where are we)\b/.test(said))
    ||/\b(?:my |our |the )?(?:session|game) (?:is )?start(?:s|ing) (?:in|soon)\b/.test(said)&&(minutes!==undefined||/\b(?:prep|ready)\b/.test(said));
  return asked?{do:"ready",...(minutes?{minutes}:{}),...(/\bwithout notes from session \d+\b/.test(said)?{unsaid:true}:{})}:null;
}

/** The one thing worth asking first: what happened, when nobody wrote it down. */
export const asksWhat=(n:number,title:string)=>`Session ${n}, “${title}”, has no notes. What happened in it?`;
/** The GM's next words, when that is what was asked last. */
export function answersWhat(asked:string|undefined,ask:string,wish?:string):ReadyAct|null{
  if(!asked||!/^Session \d+, “.+”, has no notes\. What happened in it\?/.test(asked))return null;
  if(saysGoAhead(ask)||saysJustDoIt(ask)||/^(?:(?:just|no|sorry|i) )*(?:go ahead|skip|carry on|not sure|dont know|cant remember|dont remember|nothing(?: much)?|no idea)\b.{0,40}$/.test(plain(ask)))return {do:"ready",unsaid:true,...(wish?{wish}:{})};
  return /\?\s*$/.test(ask)||plain(ask).split(" ").length<3?null:{do:"ready",happened:ask,...(wish?{wish}:{})};
}
/** The other thing worth asking: which way on, when the story has more than one. */
export const asksWhere=(n:number|undefined,ways:readonly string[])=>`Where does ${n?`Session ${n}`:"the session"} start?\n\n${ways.map((w,i)=>`${i+1}. ${w}`).join("\n")}\n\nSay which one, or name any scene still ahead. “Go ahead” starts at the first.`;
const WHERE=/(?:^|\n)Where does (?:Session \d+|the session) start\?\n\n((?:\d+\. .+\n?)+)/;
const ORDINAL=["first","second","third","fourth","fifth","sixth"];
export function answersWhere(asked:string|undefined,ask:string,wish?:string):ReadyAct|null{
  const list=WHERE.exec(asked??"")?.[1]?.trim().split("\n").map(l=>l.replace(/^\d+\. /,""));
  if(!list||/\?\s*$/.test(ask))return null;
  const said=plain(ask),n=/^(?:number |option |the )?(\d)(?: one)?$/.exec(said)?.[1]??(ORDINAL.findIndex(o=>new RegExp(`^(?:the )?${o}(?: one)?$`).test(said))+1||undefined);
  const at=saysGoAhead(ask)||saysJustDoIt(ask)?list[0]:n?list[Number(n)-1]:list.filter(t=>said.includes(plain(t))||said.length>3&&plain(t).includes(said)).sort((a,b)=>b.length-a.length)[0]??(said.split(" ").length<=12?ask.trim():undefined);
  return at?{do:"ready",unsaid:true,at,...(wish?{wish}:{})}:null;
}
/** What the GM first asked for, behind the questions Relic has put since. */
export function wished(history:readonly {speaker:string;body:string}[]):string|undefined{
  let wish:string|undefined;
  for(let i=history.length-1;i>=0;i--){
    const {speaker,body}=history[i]!;
    if(speaker==="gm")wish=body;
    else if(!WHERE.test(body)&&!/^Session \d+, “.+”, has no notes\. What happened in it\?/.test(body))break;
  }
  return wish;
}
/** The scene the GM says to begin at, when they name one that is still ahead. */
export function startsIn(ask:string,ahead:Ahead):Offer|undefined{
  const said=plain(ask);
  return ahead.scenes.filter(o=>{const t=plain(o.title);return !!t&&new RegExp(`\\b(?:starts?|starting|begins?|beginning|opens?|opening|pick(?:ing)? up|play(?:ing)?|from|at)\\b(?: [\\p{L}\\p{N}]+){0,4}? ${t}(?: |$)`,"u").test(said);})
    .sort((a,b)=>plain(b.title).length-plain(a.title).length||Number(ahead.next.includes(b.id))-Number(ahead.next.includes(a.id)))[0];
}
/** For anything said another way. */
export function readyTool(choose:(act:ReadyAct)=>void):LibrarianTool{
  return {name:"prep_me",writes:false,note:()=>"Getting you ready",
    description:"Use this by itself when the GM wants the coming session got ready as a whole: it starts soon, they have had no time to prepare, they ask what they need for it, or they ask you to prepare or fill all of it. Relic then reads what happened last, writes what is missing, checks it and gives them one page to run from. Not for a single beat, card or question, and not to look over what is there without changing it: answer that in words.",
    schema:{type:"object",additionalProperties:false,properties:{minutes:{type:"integer",minimum:1,maximum:600,description:"How long they have, only if they said"}}},
    async run(input){choose({do:"ready",...(Number.isInteger(input.minutes)?{minutes:Number(input.minutes)}:{})});return {told:"Relic is taking it from here.",effect:{kind:"plan"}};}};
}

/* What is written */

type DraftScene=Readonly<{title:string;how:FillScene["how"]|"story";instead:string;happens:string;place:string;cast:readonly string[];beats:readonly string[]}>;
type New=Readonly<{name:string;what:string;want:string;place:string}>;
export type Draft=Readonly<{aim:string;scenes:readonly DraftScene[];places:readonly New[];people:readonly New[]}&Sheet>;
export const NO_DRAFT:Draft={...EMPTY_SHEET,aim:"",scenes:[],places:[],people:[]};

export const READY=`A game master is about to run a session and has little time. Get them ready: call ready_session once with all of it. They will run it from what you write, so everything has to work as it stands.

- The session starts at the scene named as its start, and that scene comes first. It was chosen by the GM or follows from the last scene played. A scene further along has not happened, whatever its title suggests, so write nothing as if it had.
- What has happened is fact. Begin from where the players are now and from what they said, chose, lost or left undone. Leave no consequence of the last session out because it is awkward. A choice the players were left facing is played in one of these scenes.
- What the GM said they want to do next must all be in it, in a form that can be played. When they asked for rules, or for a way to handle something, write a page for it: what the players choose between, what each choice costs, what is rolled or counted, and what follows when it goes badly. Fill in every starting number. It has to be learned in one reading, minutes before play: one page for one thing, under 200 words, one short line for each choice, and as few numbers to keep track of as will do. When the GM’s notes or this world’s stat blocks say which game they play, use its own checks, difficulty numbers, dice, conditions and costs, by their usual names. Bring in no other dice for what that game already has a roll for. When nothing says which game, use one plain d6.
- scenes: every scene of the session, in the order it could be played, two to four in all, or three to five for a long evening. The session holds some already, and the GM's story has more planned after them. Those are the GM's plan for the campaign: use them before you write any of your own, in the order the story has them, and never write another version of one. For each say how:
  keep: it is good as it is. Give its exact title and nothing more.
  add: it is right but thin. Give its exact title and only what is new: beats, and a place or a purpose if it has none. What it holds already stays word for word, so never say any of it again, and anyone who turns up does so in a beat.
  story: it is planned in the story and not in the session yet. Give its exact title. Relic brings it in as it stands, so add beats only where it is thin.
  replace: it no longer fits what happened, or has nothing at stake. Name it in instead, and write the better one.
  new: something the session needs that neither it nor the story has. It joins the story too.
- One scene holds one place, one open question and one change. At least one choice in the session costs the players something whichever way they go, and says what. Not every scene happens in the same place.
- happens: what the players walk into, who wants what, and what hangs on it, told as it would be told to a friend. Never write “the open question is” or “the change is”.
- beats: two to four in each scene that is added to, replaced or new. Each is one moment in full sentences, and someone does something in it because of what they want. A fight is one beat among others, and there is always another way.
- opening: the first minute, starting where the last session ended. Something is already happening that needs an answer.
- recap: read aloud to the players before it begins. Only what their characters saw, heard and did. No secrets, and nothing they have not found out. recap and opening are spoken to the players word for word, so nothing in them is addressed to the GM: no instructions, no questions to settle first, no blanks. When the last session has no notes, start from the last thing that is known. The GM is told separately and will correct it.
- clues: up to five things the players could notice in these scenes that point at what is really going on. Each is something they find by being there.
- places and people: only what a scene needs and the world does not have. Usually none.
Never decide what the players do. Leave every outcome open.`+STYLE;
export const EDITOR=`You are the editor of a game master's session notes. They will be used at the table in a few minutes, exactly as they stand. A scene's alreadyThere is what it holds now. That stays, along with the beats of the draft, and what happens in it is as written. Read the draft against what the GM asked for and what has really happened, and call read_back once.

- asked: every separate thing the GM asked for or said they want next, in their own words, and whether the draft has it: yes, partly or no. Leave nothing out, however small.
- fixes: what would trip the GM up or bore the players, worst first, eight at most. Say where, what is wrong, and exactly what to write instead. None is a fine answer when the draft is good. Look for:
  something that disagrees with what happened, or that the players have settled already;
  a choice with an obvious answer, or one that costs nothing;
  a beat that describes a mood instead of someone acting, or that cannot be run without inventing the rest;
  two scenes, beats, people or clues that do the same job, or a beat that says what is alreadyThere;
  someone who speaks or acts before they have arrived;
  a secret given away in what is read aloud;
  a rule that cannot be used as it is written, or that is too long to learn in one reading. Say what to cut before what to add;
  anything in recap or opening that is said to the GM and not to the players;
  a sentence that breaks off, or one that could stand in any story.
When something is wrong, taking it out is often the best answer: say which scene, beat, clue or page should go. Where nothing was written down about a session, the draft is right to begin from the last thing known. Never answer that with blanks, or with questions to ask first.
Judge what is written. Do not rewrite for taste, and do not ask for more of everything.`+STYLE;

const sceneOf=shape({title:text("Its exact title when it is there already. Otherwise two to six words anyone might say, unlike the others",80),how:{type:"string",enum:["keep","add","story","replace","new"]},instead:text("For replace: the exact title of the scene it takes the place of",80),
  happens:text("Two to four sentences",700),place:text("The exact name of a place",120),cast:list(text("An exact name",120),[0,5],"Who matters in it"),beats:list(text("One moment, in one or two full sentences",280),[0,4])},["title","how"]);
export const readySchema=shape({
  aim:text("What this session turns on, in one sentence, as a question the players will answer",300),
  recap:text("60 to 120 words",1200),opening:text("Two to five sentences",900),scenes:list(sceneOf,[1,6]),
  clues:list(shape({clue:text("What is found, and what it points to",300),at:text("The scene, place or person where it is found",120)}),[0,5]),
  pages:list(shape({title:text("Two to six words",80),text:text("Under 200 words, to use in play. Plain lines, one thing in each.",1500)}),[0,2]),
  places:list(placeShape,[0,2]),people:list(personShape,[0,2])
});
/** The same, for putting a draft right: something in it can also go. */
export const mendSchema={...readySchema,properties:{...readySchema.properties,drop:list(text("The exact title of a scene or page in your draft that should go",90),[0,4])}};
export const editorSchema=shape({asked:list(shape({thing:text("In the GM's own words",200),there:{type:"string",enum:["yes","partly","no"]}}),[0,12]),
  fixes:list(shape({where:text("The scene, or the part",100),wrong:text("What is wrong",250),instead:text("What to write instead",400)}),[0,8])});

const rows=(v:unknown,most:number):Record<string,unknown>[]=>Array.isArray(v)?v.slice(0,most).filter(x=>!!x&&typeof x==="object"&&!Array.isArray(x)):[];
const lines=(v:unknown,many:number,most:number)=>(Array.isArray(v)?v:[]).slice(0,many).map(x=>words(x,most)).filter(Boolean);
/** Puts what came over what was there. A row given again takes the place of the one it names. */
export function amendDraft(was:Draft,input:Record<string,unknown>):Draft{
  const over=<T,>(old:readonly T[],next:readonly T[],key:(row:T)=>string)=>[...old.map(o=>next.find(n=>sameName(key(n),key(o)))??o),...next.filter(n=>!old.some(o=>sameName(key(o),key(n))))];
  const scenes=rows(input.scenes,6).flatMap((s):DraftScene[]=>{
    const title=words(s.title,90),how=(["keep","add","story","replace","new"] as const).find(h=>h===s.how)??"new";
    if(!title)return [];
    const old=was.scenes.find(o=>sameName(o.title,title)),row={title,how,instead:words(s.instead,90),happens:words(s.happens,800),place:words(s.place,120),cast:lines(s.cast,6,120),beats:lines(s.beats,5,800)};
    // What a second telling leaves out has not changed.
    return [!old?row:how==="keep"?old:{title,how,instead:row.instead||old.instead,happens:row.happens||old.happens,place:row.place||old.place,cast:row.cast.length?row.cast:old.cast,beats:row.beats.length?row.beats:old.beats}];
  }),drop=lines(input.drop,4,90),stays=(title:string)=>!drop.some(d=>sameName(d,title));
  const fresh=(v:unknown,what:"what"|"who")=>rows(v,2).flatMap((r):New[]=>{const name=words(r.name,120);return name?[{name,what:words(r[what],800),want:words(r.want,300),place:words(r.place,120)}]:[];});
  const sheet=readSheetValue(input)!,gave=(key:string)=>input[key]!==undefined;
  return {
    aim:words(input.aim,400)||was.aim,recap:sheet.recap||was.recap,opening:sheet.opening||was.opening,clues:(gave("clues")?sheet.clues:was.clues).filter(c=>stays(c.at)),
    pages:over(was.pages,sheet.pages,p=>p.title).filter(p=>stays(p.title)),scenes:over(was.scenes,scenes,s=>s.title).filter(s=>stays(s.title)),
    places:over(was.places,fresh(input.places,"what"),p=>p.name),people:over(was.people,fresh(input.people,"who"),p=>p.name)
  };
}

const telling=(s:string)=>new Set(plain(s).split(" ").filter(w=>w.length>3));
/** Whether a beat says over again what another says already. */
export function echoes(beat:string,other:string){
  const a=telling(beat),b=telling(other),least=Math.min(a.size,b.size);
  return least>4&&[...a].filter(w=>b.has(w)).length/least>=.65;
}
/** A scene the story has planned, as it would come into the session. */
export type Plan=Readonly<{id:string;title:string;text:string;beats:readonly string[];place?:string;cast:readonly string[];after:readonly string[]}>;
/** What a draft is checked against besides the session: where it starts, what the story still has, and which scenes are the Librarian's own to replace. */
export type Told=Readonly<{start?:string;plans:readonly Plan[];own?:ReadonlySet<string>}>;
const UNTOLD:Told={plans:[]};
const planned=(told:Told,title:string)=>told.plans.find(p=>sameName(p.title,title));
/** What happens in a scene already. The line that only names it is not a beat. */
const held=(prep:Prep|null,title:string,told:Told=UNTOLD)=>{const old=there(prep,title);return old?prep!.beats.filter(b=>b.sceneId===old.id&&!(b.storySource&&sameName(b.body,old.title))).map(b=>b.body):[...planned(told,title)?.beats??[]];};
/** The draft as the GM will find it, with what each scene holds already. */
const sayStanding=(draft:Draft,prep:Prep|null,told:Told)=>JSON.stringify({...draft,scenes:draft.scenes.map(s=>{
  const old=there(prep,s.title),plan=old?undefined:planned(told,s.title);
  if(plan&&s.how==="story")return {...s,place:plan.place??s.place,happens:plan.text||s.happens,alreadyThere:plan.beats};
  return !old||s.how!=="add"&&s.how!=="keep"?s:{...s,place:old.place?.label??s.place,happens:old.purpose?.trim()||s.happens,alreadyThere:held(prep,s.title)};
})});
type Names=readonly ObjectRef[];
const there=(prep:Prep|null,title:string)=>prep?.scenes.find(s=>sameName(s.title,title));
/** What the draft still lacks, said to whoever is writing it. */
export function draftGaps(draft:Draft,prep:Prep|null,names:Names,only?:string,told:Told=UNTOLD):string[]{
  const known=(name:string,kinds:readonly string[])=>names.some(n=>kinds.includes(n.kind??"")&&sameName(n.label,name)),place=(n:string)=>known(n,["place"])||draft.places.some(p=>sameName(p.name,n)),who=(n:string)=>known(n,["character","faction"])||draft.people.some(p=>sameName(p.name,n));
  const gaps=draft.scenes.flatMap(s=>{
    const at=`scene “${s.title}”:`,old=there(prep,s.title),plan=old?undefined:planned(told,s.title),whole=s.how==="replace"||s.how==="new",stands=!!old||s.how==="story"&&!!plan;
    if(plan&&s.how!=="story")return [`${at} the story has it planned already. Set how to story, or give yours another title and make it a different scene.`];
    if(s.how==="story"&&!stands)return [`${at} there is no scene of that title planned in the story. Use an exact title, or write it as new.`];
    if(s.how==="keep")return old?[]:[`${at} there is no scene of that title to keep. Use an exact title, or write it as new.`];
    return [
      ...(s.how==="add"&&!old?[`${at} there is no scene of that title to add to. Use an exact title, or write it as new.`]:[]),
      ...(s.how==="replace"&&!there(prep,s.instead)?[`${at} instead must be the exact title of a scene already in the session.`]:[]),
      ...(whole&&!s.happens?[`${at} say what happens.`]:[]),
      ...((whole||stands&&!held(prep,s.title,told).length)&&s.beats.length<2?[`${at} it needs at least two beats.`]:[]),
      ...(s.place?place(s.place)?[]:[`${at} “${s.place}” is not a place in this world. Use an exact name, or put it in places.`]:whole||(old?!old.place:!plan?.place)?[`${at} give the place it happens in.`]:[]),
      ...s.cast.filter(n=>!who(n)).map(n=>`${at} “${n}” is nobody in this world. Use an exact name, or put them in people.`),
      ...(whole?[]:s.beats.filter(b=>held(prep,s.title,told).some(o=>echoes(b,o)))).map(b=>`${at} the beat that begins “${b.slice(0,40)}” says what the scene holds already. Leave it out, or make something new happen.`),
      ...s.beats.filter(b=>/(?:…|\.\.\.)$/.test(b)).map(b=>`${at} the beat that begins “${b.slice(0,40)}” breaks off. Finish it, more briefly.`)
    ];
  });
  if(only)return [...(draft.scenes.some(s=>sameName(s.title,only))?[]:[`scenes: give “${only}”, with how set to add.`]),...gaps];
  return [...(/_{2,}/.test([draft.recap,draft.opening,...draft.pages.map(p=>p.text)].join())?["Something is left blank for the GM to fill in. Settle it from what is known."]:[]),...(draft.aim?[]:["aim is missing."]),...(draft.opening?[]:["opening is missing."]),...(draft.recap?[]:["recap is missing."]),...(draft.scenes.length?told.start&&!sameName(draft.scenes[0]!.title,told.start)?[`scenes: the session starts at “${told.start}”. Put that scene first.`]:[]:["scenes are missing."]),...gaps];
}

/* What it is written from */

const sayPrep=(prep:Prep|null,own?:ReadonlySet<string>)=>prep?[`The session being prepared: Session ${prep.session.number}, “${prep.session.title}”.${prep.session.intent?` The GM says it is for this: ${prep.session.intent}`:""}`,
  prep.scenes.length?`Its scenes now:\n${prep.scenes.map(s=>`- “${s.title}”${s.place?` at ${s.place.label}`:" (no place)"}${s.purpose?`: ${s.purpose}`:""}${mayGo(prep,s.id,own)?"":" (the GM's own: it can be added to, never replaced)"}\n${prep.beats.filter(b=>b.sceneId===s.id&&!(b.storySource&&sameName(b.body,s.title)&&!b.refs.length)).map(b=>`  - ${b.storySource&&sameName(b.body,s.title)?"Who is in it":b.body}${b.refs.length?` (${b.refs.map(r=>r.label).join(", ")})`:""}`).join("\n")||"  No beats."}`).join("\n")}`:"It has no scenes yet.",
  prep.beats.some(b=>!b.sceneId)?`Beats in no scene. Work them in where they fit:\n${prep.beats.filter(b=>!b.sceneId).map(b=>`- ${b.body}`).join("\n")}`:"",
  prep.checklist.some(i=>!i.done)?`On the GM's checklist: ${prep.checklist.filter(i=>!i.done).map(i=>i.body).join("; ")}`:""].filter(Boolean).join("\n\n"):"There is no session waiting. This one is new.";
/** What the GM's story has planned from where the session starts, nearest first. */
function plansFrom({doc,entities}:Pick<OpenStory,"doc"|"entities">,ahead:Ahead,prep:Prep|null,starts:readonly string[]):Plan[]{
  const here=new Set(prep?sourcesOf(prep).values():[]),who=new Map(entities.map(e=>[e.id,e])),title=new Map(doc.story.scenes.map(s=>[s.id,s.title||"Untitled"])),reach:string[]=[...starts],stands=(id:string)=>doc.layout.at[id]?.x??0;
  for(let i=0;i<reach.length;i++)for(const l of doc.story.links)if(l.from===reach[i]&&!reach.includes(l.to))reach.push(l.to);
  return ahead.scenes.filter(o=>o.state==="planned"&&!here.has(o.id)&&reach.includes(o.id)).sort((a,b)=>reach.indexOf(a.id)-reach.indexOf(b.id)).slice(0,8).map(o=>{
    const s=doc.story.scenes.find(x=>x.id===o.id)!,cast=s.entities.flatMap(e=>{const w=who.get(e.entityId);return w&&w.kind!=="place"?[w.name]:[];});
    return {id:s.id,title:o.title,text:s.text.trim(),beats:s.beats.map(beatWords),cast,...(o.place?{place:o.place}:{}),after:doc.story.links.filter(l=>l.to===s.id).map(l=>l.from).sort((a,b)=>stands(a)-stands(b)).flatMap(id=>title.get(id)??[])};
  });
}
const saysFrom=(ahead:Ahead,told:Told)=>[ahead.last?`The last scene played: “${ahead.last.title}”${ahead.last.session?`, in Session ${ahead.last.session}`:""}. No scene after it in the story has been played.`:"",
  told.start?`The session starts at “${told.start}”.`:"",
  told.plans.length?`Planned after that in the GM's story, and not in the session yet, nearest first:\n${told.plans.map(p=>`- “${p.title}”${p.after.length?`, after ${p.after.map(a=>`“${a}”`).join(" and ")}`:""}${p.place?`, at ${p.place}`:" (no place)"}${p.cast.length?`, with ${p.cast.slice(0,8).join(", ")}`:""}${p.text?`: ${p.text.replace(/\s+/g," ").slice(0,600)}`:""}\n${p.beats.slice(0,8).map(b=>`  - ${b.replace(/\s+/g," ").slice(0,300)}`).join("\n")||"  No beats."}`).join("\n")}`:""].filter(Boolean).join("\n\n");
async function namesIn(sql:Sql,world:WorldId):Promise<Names>{
  return sql<ObjectRef[]>`select distinct on (o.id) o.id as "objectId",trim(r.label) as label,r.kind from world_objects o join representations r on r.object_id=o.id
    where o.world_id=${world} and o.lifecycle='active' and r.lifecycle='active' and r.kind in ('place','character','faction') and coalesce(trim(r.label),'')<>'' order by o.id,r.seq desc`;
}
/** The names that matter most: whatever was played with, planned with or spoken of comes before the rest. */
function sayNames(names:Names,where:Where,said:string){
  const heard=plain(said),players=new Set(where.party.map(p=>p.objectId));
  const rank=(n:ObjectRef)=>heard.includes(plain(n.label))?0:1,of=(kinds:readonly string[])=>names.filter(n=>kinds.includes(n.kind??"")&&!players.has(n.objectId)).sort((a,b)=>rank(a)-rank(b)).slice(0,70).map(n=>n.label).join(", ")||"none yet";
  return `Places in this world: ${of(["place"])}.\nPeople and groups in it: ${of(["character","faction"])}.`;
}
/** The next session nobody has played, or the one the GM is looking at. */
async function sessionFor(work:Work,prep:Prep|null):Promise<Prep|null>{
  if(prep)return prep;
  const [next]=await db()<{composition_id:string}[]>`select composition_id from sessions where world_id=${work.world} and state in ('planned','ready') order by number limit 1`;
  return next&&work.openPrep?work.openPrep(next.composition_id):null;
}

const STAGES=["Read where you are, and write what’s missing","Read it back and put it right","Put it into the session"] as const;
/** Whether a checklist belongs to a session being got ready. */
export const getsReady=(job?:Job|null)=>job?.items[0]?.title===STAGES[0];
type Kept={draft:Draft;read?:true;missing?:string[]};

export async function* runReady(work:Work,act:ReadyAct|null,prepared:Prep|null):AsyncGenerator<LibrarianEvent,void>{
  const sql=db(),{world,task}=work;
  // What the canvas says now is what is prepared.
  const matched=await matchStory(sql,world);
  let prep=await sessionFor(work,prepared&&matched&&work.openPrep?await work.openPrep(prepared.session.compositionId):prepared);
  if(prep&&prep.session.state!=="planned"&&prep.session.state!=="ready"){yield {type:"done",body:"That session has already started."};return;}
  let where=await whereWeAre(sql,world,prep?.session.number);
  const last=where.played.at(-1);
  if(last?.empty&&act&&!act.unsaid&&!act.only){
    if(!act.happened){
      yield {type:"done",body:`${asksWhat(last.number,last.title)}\n\nA line or two is plenty: where it ended, and what the players mean to do. Or say “go ahead”, and I’ll work from what came before.`};
      return;
    }
    await rememberPlayed(sql,world,last.sessionId,act.happened);
    where=await whereWeAre(sql,world,prep?.session.number);
  }
  const [names,campaign,story]=await Promise.all([namesIn(sql,world),runningCampaign(sql,world),readStory(sql,world,"")]);
  const ahead=aheadIn(story.doc,story.entities),own=ownScenes(story.doc);
  if(!where.played.length&&!names.length&&!prep?.scenes.length&&!prep?.session.intent&&!work.running){
    yield {type:"done",body:"There’s nothing here to prepare from yet. Tell me what you’d like to run, in a sentence or two, and I’ll build it with you."};
    return;
  }
  await sql`update librarian_tasks set mode='auto' where id=${task.id} and world_id=${world} and mode='collaborative'`;
  if(!act?.only&&!fixes(work.goal)){
    const goal=act?.wish??work.goal,offer=(id:string)=>ahead.scenes.find(o=>o.id===id)!;
    // The GM's word first, then what they have put in the session, then whatever comes next in the story.
    const first=prep?.scenes.find(s=>!mayGo(prep!,s.id,own))?.title;
    const said=act?.at?(ahead.scenes.filter(o=>sameName(o.title,act.at!)).sort((a,b)=>Number(ahead.next.includes(b.id))-Number(ahead.next.includes(a.id)))[0]??startsIn(`at ${act.at}`,ahead))?.title??prep?.scenes.find(s=>sameName(s.title,act.at!))?.title:startsIn(goal,ahead)?.title;
    if(act?.at&&!said){yield {type:"done",body:`I can’t find that scene still ahead in the story.\n\n${asksWhere(prep?.session.number,(ahead.next.length?ahead.next.map(offer):ahead.scenes.slice(0,5)).map(o=>o.title))}`};return;}
    if(act&&!said&&!first&&ahead.next.length>1&&!saysJustDoIt(goal)){yield {type:"done",body:asksWhere(prep?.session.number,ahead.next.slice(0,6).map(id=>offer(id).title))};return;}
    const at=said??(first?undefined:ahead.next[0]&&offer(ahead.next[0]).title);
    if(at&&!(prep?.scenes[0]&&sameName(prep.scenes[0].title,at))){
      const put=await toolOf(work.own,"start_next_session_at").run({scene:at,...(prep?{session:prep.session.id}:{})},`ready ${task.id} start`);
      if(put.effect){yield {type:"acted",note:put.told,effect:put.effect};prep=prep?await work.openPrep!(prep.session.compositionId):await sessionFor(work,null);}
    }
  }
  const starts=prep?.scenes.find(s=>!mayGo(prep!,s.id,own)),source=starts&&sourcesOf(prep!).get(starts.id);
  const told:Told={...(starts?{start:starts.title}:{}),own,plans:plansFrom(story,ahead,prep,source?[source]:ahead.next)};
  const goal=act?.wish??work.goal,facts=[act?`The GM says: ${goal}`:`The GM asked: ${work.goal}`,sayWhere(where),saysFrom(ahead,told),campaign?.plan&&campaign.size?`The plan behind the campaign, for the GM alone. Keep to what is true in it, and use its clues where they fit:\n${sayPlan(campaign.plan,campaign.size)}`:"",sayPrep(prep,own)].filter(Boolean).join("\n\n"),minutes=act?.minutes??minutesIn(goal);
  const known=`${sayNames(names,where,`${facts} ${work.brief}`)}\n${sayHand(hand(world,task.id,{...work.known,size:99},6))}`,only=act?.only??fixes(work.goal);
  const settled=`${work.settled}\n${facts}`,objected=new Set<string>();
  /** Has it written, or put right, and says what is still wrong with it. */
  const write=async function*(from:Draft,ask:string,mend=false):AsyncGenerator<LibrarianEvent,Draft>{
    let draft=from;
    yield* step(work,{name:"ready_session",soul:READY,schema:mend?mendSchema:readySchema,room:16000,ask,take(input){
      draft=amendDraft(draft,input);
      const sore=objections({names:[...draft.places.map(p=>p.name),...draft.scenes.filter(s=>s.how==="new"||s.how==="replace").map(s=>s.title)],people:draft.people.map(p=>p.name),body:[draft.opening,...draft.scenes.flatMap(s=>[s.happens,...s.beats]),...draft.clues.map(c=>c.clue)].join("\n")},settled,work.known).filter(o=>!objected.has(o.about)&&objected.add(o.about)).map(o=>o.told);
      return [...draftGaps(draft,prep,names,only,told),...sore,...(sore.length?[`If it helps: ${spark(task.id+objected.size)}.`]:[])];
    }});
    return draft;
  };
  if(only){
    const scene=prep&&lacking(prep).find(l=>sameName(l.scene.title,only));
    if(!scene){yield {type:"done",body:`“${only}” has everything it needs already.`};return;}
    yield {type:"consulting",note:`Filling in “${only}”`};
    try{
      const draft=yield* write(NO_DRAFT,`${facts}\n\n${known}\n\nThis time only one scene needs work: “${scene.scene.title}” has ${scene.missing.join(" and ")}. Return just that scene, with how set to add, and any new place or person it needs. Leave out every other part.${scene.missing.includes("nobody in it")?" Bring someone into it with a new beat.":""}`);
      const mine={...draft,scenes:draft.scenes.filter(s=>sameName(s.title,only)).map(s=>({...s,how:"add" as const}))};
      if(!mine.scenes.length)throw new Unfinished("That scene came back empty.");
      const filled=yield* lay(work,prep,mine,names,false,told);
      const row=mine.scenes[0]!;
      yield {type:"done",body:[`“${scene.scene.title}” is filled in.`,scene.scene.place||!row.place?"":`It happens at ${row.place}.`,...row.beats.map(b=>`- ${b}`),filled.fresh.length?`New, in pencil: ${filled.fresh.map(f=>`${f.ref.label} [${work.sources.cite(f.ref)}]`).join(", ")}.`:""].filter(Boolean).join("\n")};
    }catch(error){if(work.turn.signal?.aborted||!(error instanceof Unfinished))throw error;yield {type:"failed",message:error.message};}
    return;
  }
  let kept=(work.job?.kept??{draft:NO_DRAFT}) as Kept,session=prep?`Session ${prep.session.number}`:"The session";
  yield* carry(work,STAGES,async function*(at){
    // Everything is in the session. Only the cards were left to write up.
    if(work.job?.items.slice(0,STAGES.length).every(i=>i.status==="done"))return;
    if(!kept.draft.scenes.length){
      yield* await at(0,"Reading where you are, and writing what’s missing");
      const draft=yield* write(NO_DRAFT,[facts,minutes?`They have about ${minutes} minutes before it starts, so nothing may need more work from them.`:"",known].filter(Boolean).join("\n\n"));
      if(!draft.scenes.length)throw new Unfinished("The session came back empty.");
      kept={draft};
    }
    if(!kept.read){
      yield* await at(1,"Reading it back",kept);
      // A draft that could not be read over is still worth having.
      try{
        let asked:{thing:string;there:string}[]=[],fix:string[]=[];
        const draft=sayStanding(kept.draft,prep,told);
        yield* step(work,{name:"read_back",soul:EDITOR,schema:editorSchema,room:8000,ask:`${facts}\n\nThe draft:\n${draft}`,take(input){
          asked=rows(input.asked,12).flatMap(a=>{const thing=words(a.thing,220);return thing?[{thing,there:String(a.there)}]:[];});
          fix=rows(input.fixes,8).flatMap(f=>{const wrong=words(f.wrong,300);return wrong?[`${words(f.where,120)}: ${wrong} ${words(f.instead,500)}`.trim()]:[];});
          return [];
        }});
        const left=asked.filter(a=>a.there!=="yes").map(a=>a.thing);
        if(left.length||fix.length){
          yield {type:"consulting",note:"Putting it right"};
          const better=yield* write(kept.draft,`${facts}\n\n${known}\n\nYou wrote this:\n${draft}\n\nAn editor read it.${left.length?` The GM asked for these and they are missing or only half there:\n${left.map(t=>`- ${t}`).join("\n")}`:""}${fix.length?`\nTo put right:\n${fix.map(f=>`- ${f}`).join("\n")}`:""}\n\nCall ready_session with only the parts that change. Give each scene, page, place or person you change whole, under the same title or name: a scene's beats are all the new beats it should end with, those you keep included. What is alreadyThere stays by itself: never give it again. Name in drop any scene or page that should go. When something goes, take it out of the clues and the other scenes too, and give clues whole. Everything else stays as it is.`,true);
          kept={draft:better,read:true};
        }else kept={...kept,read:true};
      }catch(error){
        if(work.turn.signal?.aborted||!(error instanceof Unfinished))throw error;
        kept={...kept,read:true};
      }
    }
    yield* await at(2,"Putting it into the session",kept);
    const laid=yield* lay(work,prep,kept.draft,names,true,told);
    session=laid.session||session;
    return {items:laid.fresh,brief:`${FULLY}\n\n${sayDraft(kept.draft)}`};
  },job=>job.items.some(i=>i.status==="open")?undefined:[
    `${session} is ready to run.${told.start?` It starts at “${told.start}”.`:""} Your run sheet is at the top of Prepare.`,
    sayDone(kept.draft,prep,told),
    where.played.at(-1)?.empty?`Session ${where.played.at(-1)!.number} still has no notes, so nothing here comes from it.`:"",
    where.party.length?"":"I don’t know who your players’ characters are yet. Add them in Prepare and I’ll write with them in mind.",
    ...job.items.filter(i=>i.status==="left").map(i=>`${i.title}: ${i.note}`)
  ].filter(Boolean).join("\n\n"));
}
/** What changed, from what was done and not from what the model says it did. */
export function sayDone(d:Draft,prep:Prep|null,told:Told=UNTOLD):string{
  const at=(s:DraftScene)=>s.place?`, at ${s.place}`:"";
  return [d.aim,d.scenes.flatMap(s=>{
    const old=there(prep,s.how==="replace"?s.instead:s.title);
    if(s.how==="keep")return old?[`- “${old.title}” stays as it was.`]:[];
    const more=(n:number)=>`${n} more ${n===1?"beat":"beats"}`,news=s.beats.filter(b=>!held(prep,s.title,told).some(o=>echoes(b,o))).length;
    if(!old&&s.how==="story")return [`- “${s.title}” comes in from your story${news?`, with ${more(news)}`:""}.`];
    if(!old)return [`- New scene: “${s.title}”${at(s)}.`];
    if(s.how==="replace"&&mayGo(prep!,old.id,told.own))return [`- “${s.title}”${at(s)} takes the place of “${old.title}”.`];
    const n=s.beats.filter(b=>!held(prep,old.title).some(o=>echoes(b,o))).length;
    return [n?`- “${old.title}” has ${more(n)}. What it held already is untouched.`:`- “${old.title}” stays as it was.`];
  }).concat(d.pages.map(p=>`- Rules to use at the table: “${p.title}”.`)).join("\n")].filter(Boolean).join("\n\n");
}
const sayDraft=(d:Draft)=>`The session: ${d.aim}\n${d.scenes.filter(s=>s.happens).map(s=>`- “${s.title}”${s.place?`, at ${s.place}`:""}: ${s.happens}`).join("\n")}\n${d.clues.map(c=>`Clue at ${c.at}: ${c.clue}`).join("\n")}`.slice(0,6000);

/** New people and places first, as short cards. Then every scene, and the page to run from. */
async function* lay(work:Work,prepared:Prep|null,draft:Draft,names:Names,sheet:boolean,told:Told):AsyncGenerator<LibrarianEvent,{session:string;fresh:{title:string;ref:ObjectRef;gist:string}[]}>{
  const {own,task,sources}=work,all:ObjectRef[]=[...names],fresh:{title:string;ref:ObjectRef;gist:string}[]=[],used=new Set(draft.scenes.flatMap(s=>[s.place,...s.cast]).map(n=>n.toLowerCase()));
  const find=(name:string,kinds:readonly string[])=>name?all.find(n=>kinds.includes(n.kind??"")&&sameName(n.label,name)):undefined,ties:{from:ObjectRef;to:ObjectRef}[]=[];
  for(const [kind,row] of [...draft.places.map(p=>["place",p] as const),...draft.people.map(p=>["character",p] as const)]){
    work.turn.signal?.throwIfAborted();
    if(find(row.name,[kind])||![...used].some(n=>sameName(n,row.name)))continue;
    const gist=[row.what,row.want&&`Wants: ${row.want}`].filter(Boolean).join("\n\n"),outcome=await toolOf(own,"capture").run({kind,name:row.name,text:gist||row.name},`ready ${task.id} ${kind} ${row.name}`),card=outcome.effect?.kind==="cards"?outcome.effect.cards[0]:undefined;
    if(!card)throw Error(outcome.told);
    const ref=cardRef(card);
    all.push(ref);fresh.push({title:row.name,ref,gist:gist.slice(0,1200)});
    yield {type:"acted",note:outcome.say??outcome.told,effect:outcome.effect!};
    const at=kind==="character"?find(row.place,["place"]):undefined;
    if(at)ties.push({from:ref,to:at});
  }
  if(ties.length){
    const joined=await toolOf(own,"connect").run({ties:ties.map(t=>({from:sources.cite(t.from),kind:"location",to:sources.cite(t.to)}))},`ready ${task.id} ties`);
    if(joined.effect)yield {type:"acted",note:joined.told,effect:joined.effect};
  }
  // The story's own scenes come in whole, the way the GM would bring them. What is new goes on top.
  let prep=prepared;
  const theirs=draft.scenes.filter(s=>s.how==="story"&&!there(prep,s.title)&&planned(told,s.title)).map(s=>s.title);
  if(theirs.length){
    const put=await toolOf(own,"prepare_from_story").run({scenes:theirs,...(prep?{session:prep.session.id}:{})},`ready ${task.id} story`);
    if(!put.effect)throw new Unfinished(put.told);
    yield {type:"acted",note:put.told,effect:put.effect};
    prep=prep?await work.openPrep!(prep.session.compositionId):await sessionFor(work,null);
  }
  const id=(name:string,kinds:readonly string[])=>find(name,kinds)?.objectId as string|undefined,cast=(s:DraftScene)=>s.cast.flatMap(n=>id(n,["character","faction"])??[]);
  const fill:Fill={...(prep?{session:prep.session.id as string}:{}),title:prep?.session.title??(draft.scenes[0]!.title),aim:draft.aim,context:draft.scenes.flatMap(cast),
    ...(sheet?{sheet:{recap:draft.recap,opening:draft.opening,clues:draft.clues,pages:draft.pages}}:{}),
    scenes:draft.scenes.flatMap((s):FillScene[]=>{
      const old=there(prep,s.how==="replace"?s.instead:s.title),place=id(s.place,["place"]),mine=cast(s);
      if(s.how==="keep"&&!old)return [];
      // Whoever a beat names is in it. Someone it leaves out is still in the scene, so the first beat holds them.
      const beats=s.how==="keep"?[]:s.beats.filter(b=>!old||s.how==="replace"&&mayGo(prep!,old.id,told.own)||!held(prep,old.title).some(o=>echoes(b,o))).map(body=>({body,refs:mine.filter(ref=>{const label=all.find(n=>n.objectId===ref)!.label;return plain(body).includes(plain(label))||label.split(" ").some(w=>w.length>3&&plain(body).split(" ").includes(plain(w)));})}));
      const missing=mine.filter(ref=>!beats.some(b=>b.refs.includes(ref)));
      if(beats[0]&&missing.length)beats[0]={...beats[0],refs:[...beats[0].refs,...missing]};
      return [{...(old?{id:old.id as string}:{}),how:!old?"new":s.how==="new"||s.how==="story"?"add":s.how,title:s.title,...(s.happens?{purpose:s.happens}:{}),...(place?{place}:{}),beats}];
    })};
  const outcome=await toolOf(own,"fill_session").run(fill as unknown as Record<string,unknown>,`ready ${task.id} fill`);
  if(!outcome.effect)throw new Unfinished(outcome.told);
  yield {type:"acted",note:outcome.told,effect:outcome.effect};
  return {session:outcome.effect.kind==="session"&&outcome.effect.title?prep?`Session ${prep.session.number}`:`“${outcome.effect.title}”`:"",fresh};
}
