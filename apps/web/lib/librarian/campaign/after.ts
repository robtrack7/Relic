/**
 * What a played session does to the campaign's plan. The model compares the two
 * and proposes; each proposal is one small step the GM accepts, declines or
 * takes back, like any other change after play. Nothing here writes to a world.
 */
import {isDeepStrictEqual} from "node:util";
import type {Mutation,PlanStep} from "@/lib/narrative/story-change";
import {ask,type Asking,type Found} from "../after-play";
import {nextMove,words,type Chapter,type Clue,type Plan,type Power,type Size} from "./plan";

type Rows=Readonly<{in:"powers";name:string;was:Power;now:Power}|{in:"chapters";name:string;was:Chapter;now:Chapter}|{in:"clues";name:string;was:Clue;now:Clue}>;
/** What one step changed, so that it alone can be taken back. */
export type PlanMark=Rows;
/** By what they say. A row comes back from the database with its keys in another order. */
const same=isDeepStrictEqual;

/** Puts one row in another's place, or nothing when it no longer reads as expected. */
function swap(plan:Plan,mark:PlanMark,from:"was"|"now",to:"was"|"now"):Plan|null{
  let done=false;
  const put=<T,>(rows:readonly T[]):T[]=>rows.map(row=>{if(done||!same(row,mark[from]))return row;done=true;return mark[to] as T;});
  const next=mark.in==="clues"?{...plan,secrets:plan.secrets.map(s=>s.name===mark.name?{...s,clues:put(s.clues)}:s)}:mark.in==="powers"?{...plan,powers:put(plan.powers)}:{...plan,chapters:put(plan.chapters)};
  return done?next:null;
}
/** Takes one step in the plan. Says why when it no longer fits. */
export function takeStep(plan:Plan,step:PlanStep):{plan:Plan;mark:PlanMark}|{stuck:string}{
  const go=(mark:PlanMark)=>{const next=swap(plan,mark,"was","now");return next?{plan:next,mark}:{stuck:"The plan changed in the meantime."};};
  if(step.kind==="move"||step.kind==="moves"||step.kind==="finished"){
    const was=plan.powers.find(p=>p.name===step.power);
    if(!was)return {stuck:`${step.power} is no longer in the plan.`};
    if(step.kind==="moves")return go({in:"powers",name:was.name,was,now:{...was,moves:[...was.moves.slice(0,was.done),...step.moves]}});
    if(step.kind==="finished"){const moves=[...was.moves.slice(0,was.done),step.how];return go({in:"powers",name:was.name,was,now:{...was,moves,done:moves.length}});}
    if(was.moves[was.done]!==step.move)return {stuck:`That is no longer the next move for ${step.power}.`};
    return go({in:"powers",name:was.name,was,now:{...was,done:was.done+1}});
  }
  if(step.kind==="clue"){
    const was=plan.secrets.find(s=>s.name===step.secret)?.clues.find(c=>c.clue===step.clue);
    return !was?{stuck:"That clue is no longer in the plan."}:was.found?{stuck:"That clue is already marked as found."}:go({in:"clues",name:step.secret,was,now:{...was,found:true}});
  }
  const was=plan.chapters.find(c=>c.title===step.chapter);
  if(!was)return {stuck:`“${step.chapter}” is no longer in the plan.`};
  if(was.state==="done")return {stuck:`“${step.chapter}” is already finished.`};
  return go({in:"chapters",name:was.title,was,now:step.kind==="over"?{...was,state:"done"}:{...was,question:step.question,change:step.change||was.change,ways:step.ways}});
}
/** The plan as it was before a step, or nothing when that part has been changed since. */
export const untake=(plan:Plan,marks:readonly PlanMark[]):Plan|null=>marks.reduceRight<Plan|null>((now,mark)=>now&&swap(now,mark,"now","was"),plan);

const ASK=(size:Size)=>`The session has been read. "told" and "changes" say what happened. "plan" is the GM's private plan for the campaign, written before it was played. Bring the plan up to date.

{"clues":[{"ref":"a C","found":"yes or no","changes":[]}],
 "powers":[{"ref":"an F","does":"next, changed, finished or waits","moves":["Only when changed: what F does after this session","What F does after that"],"why":"One sentence for the GM","changes":[]}],
 "chapter":{"over":"yes or no","why":"One sentence: how its question was answered","changes":[]}${size==="evening"?"":`,
 "ahead":[{"ref":"a K","question":"What it turns on now","change":"What is different afterwards, whichever way it goes","ways":["One way through","Another"],"why":"One sentence: why it can't stand as it was","changes":[]}]`}}

- clues: one entry for each C, in order. found is yes when told or a change shows the players coming upon that very thing, even if they saw only part of it or did not understand it. It is no when they never met the person who has it or never went where it is.
- powers: one entry for each F. does is "next" when nobody stood in the way of the move listed as next, whether it was seen at the table or happens elsewhere meanwhile. It is "changed" when what the players did made that move impossible or pointless: then moves is what F itself does from here, for its own ends and in its own way, two to four, each something that can be seen happening. Someone who has fled hides, bargains or strikes back. A move has not happened yet: leave out what F already did tonight, and what the players mean to do. It is "finished" when F now has what it wanted, or has lost it for good, so that none of its moves is worth making. It is "waits" when they are held up for now.
- chapter: over is yes only when the question of the chapter being played has been answered, whichever way it went. A chapter usually takes more than one session.
${size==="evening"?"":`- ahead: only a K that can no longer happen as written, because of what the players did. Reshape it around where they really are and what they really did. Never lead them back to the old plan. Give two or three ways through. Usually none or one.
`}- why is read by the GM before they decide. Say what happened, not what you did. changes are the change numbers that show it.
Leave out every key that has nothing to say. Use only the refs given.`;

type Raw=Record<string,unknown>;
const obj=(v:unknown):Raw=>v&&typeof v==="object"&&!Array.isArray(v)?v as Raw:{};
const list=(v:unknown,most:number):unknown[]=>Array.isArray(v)?v.slice(0,most):[];
const yes=(v:unknown)=>v===true||/^yes\b/i.test(String(v));
const line=(v:unknown,most:number)=>words(typeof v==="string"?v.replace(/\s+/g," "):v,most);

export type Behind=Readonly<{campaign:string;size:Size;plan:Plan;/** What the GM has already accepted about the plan from this same session. */decided:readonly PlanStep[]}>;
/** How the plan changes now that this has been played. */
export async function readAgainstPlan(asking:Asking,{campaign,size,plan,decided}:Behind,told:readonly string[],changes:readonly Pick<Found,"title"|"evidence">[]):Promise<Found[]|null>{
  const powers=new Map(plan.powers.map((p,i)=>[`F${i+1}`,p])),clues=new Map(plan.secrets.flatMap(s=>s.clues.filter(c=>!c.found).map(c=>({s,c}))).map((x,i)=>[`C${i+1}`,x])),ahead=new Map(plan.chapters.filter(c=>c.state==="ahead").map((c,i)=>[`K${i+1}`,c]));
  const now=plan.chapters.find(c=>c.state==="now");
  const answer=await ask(asking,{told,changes:changes.map((c,i)=>`${i+1}. ${c.title}`),plan:{
    about:`${plan.premise} ${plan.truth}`,
    powers:[...powers].map(([ref,p])=>`${ref} ${p.name} wants ${p.want} Works by ${p.method} ${p.done>=p.moves.length?"Has nothing left to do.":`Next: ${nextMove(p)}`}`),
    clues:[...clues].map(([ref,{s,c}])=>`${ref} ${c.clue} (at ${c.at}, about “${s.name}”)`),
    ...(now?{chapterBeingPlayed:`${now.title}. ${now.question}`}:{}),chaptersAhead:[...ahead].map(([ref,c])=>`${ref} ${c.title}. ${c.question} Ways through: ${c.ways.join("; ")}`)
  }},ASK(size));
  return answer&&checkSteps(answer,{campaign,plan,decided},{powers,clues,ahead,now},changes);
}
/** Whether a move is done to this power instead of by it, such as "Find Ferangi" among Ferangi's own. */
const doneTo=(name:string,move:string)=>move.toLowerCase().lastIndexOf(name.toLowerCase())>0&&!move.toLowerCase().startsWith(name.toLowerCase())&&!/^(?:he|she|they|it|its?|his|her|their|the)\b/i.test(move);
type Refs=Readonly<{powers:ReadonlyMap<string,Power>;clues:ReadonlyMap<string,{s:{name:string};c:Clue}>;ahead:ReadonlyMap<string,Chapter>;now?:Chapter}>;
/** Keeps what fits the plan as it stands. The rest is left out. */
export function checkSteps(answer:Raw,{campaign,plan,decided}:Omit<Behind,"size">,refs:Refs,changes:readonly Pick<Found,"title"|"evidence">[]):Found[]{
  const shows=(...ns:unknown[])=>[...new Set(ns.flatMap(n=>list(n,8)).flatMap(n=>Number.isInteger(n)?changes[(n as number)-1]?.evidence??[]:[]))].slice(0,8);
  const row=(title:string,steps:readonly PlanStep[],evidence:readonly string[]):Found=>({title,detail:"",evidence,mutations:steps.map((step):Mutation=>({do:"plan",campaign,step}))});
  const ref=(v:unknown)=>line(v,8).split(/\s/)[0]??"",moved=new Set(decided.flatMap(s=>s.kind==="move"||s.kind==="moves"||s.kind==="finished"?[s.power]:[]));
  const powers=list(answer.powers,12).flatMap((raw):Found[]=>{
    const r=obj(raw),power=refs.powers.get(ref(r.ref)),why=line(r.why,400);
    if(!power||moved.has(power.name))return [];
    const moves=list(r.moves,6).map(m=>line(m,240)).filter(m=>m&&!doneTo(power.name,m)),next=power.moves[power.done];
    const step:PlanStep|null=r.does==="next"&&next?{kind:"move",power:power.name,move:next}:r.does==="changed"&&moves.length?{kind:"moves",power:power.name,moves}:r.does==="finished"&&next&&why?{kind:"finished",power:power.name,how:why}:null;
    if(!step)return [];
    moved.add(power.name);
    return [row(why||(step.kind==="move"?`Nobody stood in the way of ${power.name}.`:`${power.name} has to do something else.`),[step],shows(r.changes))];
  });
  const seen=new Set<string>(),found=[...new Map(list(answer.clues,60).flatMap(raw=>{const r=obj(raw),hit=yes(r.found)?refs.clues.get(ref(r.ref)):undefined;return hit&&!seen.has(hit.c.clue)&&seen.add(hit.c.clue)?[[hit.c.clue,{step:{kind:"clue",secret:hit.s.name,clue:hit.c.clue} as PlanStep,by:r.changes}] as const]:[];})).values()];
  const over=obj(answer.chapter),reshaped=new Set(decided.flatMap(s=>s.kind==="reshape"?[s.chapter]:[]));
  const ahead=list(answer.ahead,4).flatMap((raw):Found[]=>{
    const r=obj(raw),chapter=refs.ahead.get(ref(r.ref)),question=line(r.question,300),ways=list(r.ways,4).map(w=>line(w,240)).filter(Boolean);
    if(!chapter||!question||ways.length<2||reshaped.has(chapter.title))return [];
    reshaped.add(chapter.title);
    return [row(line(r.why,400)||`“${chapter.title}” can’t happen as it was planned.`,[{kind:"reshape",chapter:chapter.title,question,change:line(r.change,400),ways}],shows(r.changes))];
  });
  return [
    ...(found.length?[row(found.length===1?"The players found a clue.":`The players found ${found.length} clues.`,found.map(f=>f.step),shows(...found.map(f=>f.by)))]:[]),
    ...powers,
    ...(yes(over.over)&&refs.now?[row(line(over.why,400)||`“${refs.now.title}” is over.`,[{kind:"over",chapter:refs.now.title}],shows(over.changes))]:[]),
    ...ahead
  ].filter(f=>f.mutations.reduce<Plan|null>((now,m)=>{if(!now||m.do!=="plan")return null;const taken=takeStep(now,m.step);return "plan" in taken?taken.plan:null;},plan));
}
