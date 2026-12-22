/**
 * How Relic keeps one world from sounding like the last.
 *
 * Before the writing, it deals names and ingredients for whatever the GM left
 * open. After it, it reads what came back. A name or an image nobody asked for,
 * that a model would always reach for or that the GM's other worlds already
 * hold, sends that piece back once with something else to work from.
 */
import type {Sql} from "postgres";
import type {WorldId} from "@/lib/world/model";
import type {LibrarianTool} from "../model";
import {chance,deal,pick,type Chance} from "./chance";
import {FINDS,HABITS,LIVING,MOOD,POWER,PROBLEM,SCARCE,WANTS,WONDER} from "./decks";
import {commonplaceName,firstName,leansOn,speaksOf,type Written} from "./habits";
import {namesFor,type NameList} from "./names";

/** What is already named, here and in the GM's other worlds. */
export type Known=Readonly<{/** First names of people in other worlds. */people:ReadonlySet<string>;/** Whole names of everything else in them. */things:ReadonlySet<string>;/** First names in this world. */here:ReadonlySet<string>;/** How much this world holds. */size:number}>;
export const NOTHING_KNOWN:Known={people:new Set(),things:new Set(),here:new Set(),size:0};
/** A world with less in it than this is still being imagined. */
const YOUNG=6;
const whole=(label:string)=>label.toLowerCase().replace(/^(?:the|a|an)\s+/,"").replace(/[^\p{L}\p{N}]+/gu," ").trim();

export async function alreadyNamed(sql:Sql,world:WorldId):Promise<Known>{
  const all=await sql<{label:string;kind:string;ours:boolean}[]>`select r.label,r.kind,o.world_id=${world} as ours from world_access mine join world_access other on other.owner_digest=mine.owner_digest
    join world_objects o on o.world_id=other.world_id join representations r on r.object_id=o.id
    where mine.world_id=${world} and o.lifecycle='active' and r.lifecycle='active' and r.kind in ('character','place','faction','artifact') order by ours desc,o.created_at desc limit 3000`,rows=all.filter(r=>!r.ours),ours=all.filter(r=>r.ours);
  const people=(of:readonly (typeof all)[number][])=>new Set(of.filter(r=>r.kind==="character").map(r=>firstName(r.label)).filter(Boolean));
  return {here:people(ours),size:ours.length,people:people(rows),things:new Set(rows.filter(r=>r.kind!=="character").map(r=>whole(r.label)).filter(Boolean))};
}

/** The shape of a new world: one card from each deck. */
export type Ground=Readonly<{living:string;scarce:string;power:string;problem:string;wonder:string;mood:string}>;
export const ground=(roll:Chance):Ground=>({living:pick(LIVING,roll),scarce:pick(SCARCE,roll),power:pick(POWER,roll),problem:pick(PROBLEM,roll),wonder:pick(WONDER,roll),mood:pick(MOOD,roll)});
export const sayGround=(g:Ground)=>`People live ${g.living}. What is short: ${g.scarce}. What rules: ${g.power}. The trouble: ${g.problem}. Magic, if there is any, ${g.wonder}. The mood: ${g.mood}.`;
/** Enough to start one idea from and no more: a trouble, and one thing about where it happens. Any more and an idea is only its ingredients. */
export function startOf(roll:Chance){
  const g=ground(roll);
  return `The trouble: ${g.problem}. ${pick([`People live ${g.living}.`,`What rules: ${g.power}.`,`What is short: ${g.scarce}.`,`Magic, if there is any, ${g.wonder}.`],roll)} The mood: ${g.mood}.`;
}

export type Hand=Readonly<{names:readonly NameList[];everyday:readonly string[];wants:readonly string[];habits:readonly string[];finds:readonly string[];/** For a world that is still nearly empty. */opening?:Ground}>;
export function hand(world:string,request:string,known:Known=NOTHING_KNOWN,many=6):Hand{
  const roll=chance(request+world),{peoples,everyday}=namesFor(world,request,new Set([...known.people,...known.here]),many);
  return {...(known.size<YOUNG?{opening:ground(roll)}:{}),names:peoples,everyday,wants:deal(WANTS,3,roll),habits:deal(HABITS,3,roll),finds:deal(FINDS,3,roll)};
}
/** Shown with the world, for whatever is new. */
export const sayHand=(h:Hand)=>[
  "\nTo draw on for anything new that the GM has not described (dealt by Relic, not part of the world)",
  ...h.names.map((n,i)=>`${i?"Names of outsiders and neighbours":"Names of most people here"}, ${n.sound}: ${n.people.join(", ")}. Places: ${n.places.join(", ")}.`),
  `Only when the world is our own, or close to it, use these names instead: ${h.everyday.join(", ")}.`,
  `Someone might want: ${h.wants.join("; ")}.`,
  `Habits, each for one person at most: ${h.habits.join("; ")}.`,
  `Something to find in a place: ${h.finds.join("; ")}.`,
  ...(h.opening?[`For a world or a campaign the GM has said little about: ${sayGround(h.opening)}`]:[])
].join("\n");
/** One of each for a single piece of a larger job. */
export function spark(seed:string){
  const roll=chance(seed);
  return `someone wants ${pick(WANTS,roll)}, or ${pick(HABITS,roll)}; a place holds ${pick(FINDS,roll)}`;
}

const NAMED=new Set(["name","title","premise"]),PROSE=6;
/** Every name and all the prose in a tool call, whatever its shape. */
export function writtenIn(input:Record<string,unknown>,tool=""):Written{
  const names:string[]=[],people:string[]=[],body:string[]=[];
  // A checklist is all titles, and only says who someone is in passing.
  if(tool==="outline"){
    const items=(Array.isArray(input.items)?input.items:[]).filter((i):i is string=>typeof i==="string");
    return {names:items,people:items.flatMap(i=>i.match(/\p{Lu}[\p{L}’'-]+/gu)??[]).filter(commonplaceName),body:""};
  }
  const walk=(value:unknown,key:string,depth:number,owner?:Record<string,unknown>)=>{
    if(depth>PROSE)return;
    if(typeof value==="string"){
      if(NAMED.has(key)&&value.length<=300){
        names.push(value);
        if(key==="name"&&(owner?.kind==="character"||owner===input&&tool==="build_character"))people.push(value);
      }else body.push(value);
    }else if(Array.isArray(value))for(const item of value)walk(item,key,depth+1,owner);
    else if(value&&typeof value==="object")for(const [k,v] of Object.entries(value))walk(v,k,depth+1,value as Record<string,unknown>);
  };
  walk(input,"",0);
  return {names,people,body:body.join("\n")};
}

const WRITING=new Set(["build_character","build_place","capture","sketch_story","compose_story","prepare_session","build_saga","outline"]);
/** The part of a sheet that is rules rather than invention. */
const RULES=new Set(["features","resources","shared","equipment","fields","spells"]);
const prose=(input:Record<string,unknown>)=>Object.fromEntries(Object.entries(input).filter(([k])=>!RULES.has(k)));

type Objection=Readonly<{/** What it is about, however it is worded. */about:string;told:string}>;
/** What in this work is a surprise worth sending back, said so that it can be put right. Empty when nothing is. */
export function objections(written:Written,settled:string,known:Known):Objection[]{
  const said=settled.toLowerCase(),found:Objection[]=[],object=(about:string,told:string)=>found.push({about,told});
  const theirs=(word:string)=>new RegExp(`(?<![\\p{L}])${word.replace(/[^\p{L}\p{N} ]/gu,".")}(?![\\p{L}])`,"iu").test(said);
  for(const person of new Set(written.people)){
    const first=firstName(person),usual=commonplaceName(person);
    if(usual&&!theirs(usual))object(usual,`“${person}” is a name that turns up everywhere. Give this person a name from the list.`);
    else if(first&&known.people.has(first)&&!theirs(first))object(first,`Another of the GM’s worlds has someone called ${first[0]!.toUpperCase()+first.slice(1)}. Give this person a name from the list.`);
  }
  for(const name of new Set(written.names))if(!written.people.includes(name)&&whole(name).includes(" ")&&known.things.has(whole(name))&&!theirs(whole(name)))object(whole(name),`Another of the GM’s worlds already has “${name}”. Name and imagine this one differently.`);
  for(const image of leansOn(written)){
    if(speaksOf(settled,image.is))continue;
    object(image.what,`This leans on ${image.what}${image.in?`, in “${image.in}”`:""}, which nobody asked for. Take it out, along with its name if it has one, and build on something else.`);
  }
  return found;
}

/** Each piece of new work is read before it is saved, and sent back at most once for the same thing. */
export function reading({settled,known,seed,ownCards=false}:{/** The cards being written up were just made here, so what they say is invention too. */ownCards?:boolean;/** Everything the GM and the world have already said. */settled:string;known:Known;seed:string}):(tools:readonly LibrarianTool[])=>LibrarianTool[]{
  let sent=0,taken="";
  const back=new Map<string,Set<string>>();
  return tools=>tools.map((tool):LibrarianTool=>!WRITING.has(tool.name)?tool:{...tool,async run(input,callId){
    // Changing something that exists is the GM's idea, not an invention.
    if(!ownCards&&input.subject!==undefined&&input.name===undefined)return tool.run(input,callId);
    // Several cards are written up at once, each with its own second chance.
    const piece=`${tool.name} ${input.subject??""}`,written=writtenIn(prose(input),tool.name),wrong=objections(written,settled+taken,known),before=back.get(piece)??new Set<string>(),fresh=wrong.filter(w=>!before.has(w.about));
    // Once a piece comes back clean, the next one starts with a clean slate.
    if(!wrong.length)back.delete(piece);
    if(!fresh.length){
      // What is kept is part of the world from here on, and the rest of the work may speak of it.
      taken+="\n"+written.names.join("\n");
      return tool.run(input,callId);
    }
    back.set(piece,new Set([...before,...fresh.map(w=>w.about)]));
    return {again:true,told:`Not saved yet. ${fresh.map(w=>w.told).join(" ")} If it helps: ${spark(seed+sent++)}. Then send the whole call again. If the GM did ask for this, or it is already in this world, send it again unchanged.`};
  }});
}

const NOTHING=new Set("the a an and or of to in on at by for from with is are was be who what that this it its their they them he she his her has have not but as into out up one two only every all each than then when where which will would can if no".split(" "));
const stem=(word:string)=>word.replace(/(?:ing|ers?|ed|es|s)$/,"");
const gist=(text:string)=>new Set(text.toLowerCase().split(/[^\p{L}]+/u).filter(w=>w.length>2&&!NOTHING.has(w)).map(stem));
/** How much two ideas share, from 0 to 1. */
export function likeness(a:string,b:string):number{
  const x=gist(a),y=gist(b),both=[...x].filter(w=>y.has(w)).length;
  return both/Math.max(1,Math.min(x.size,y.size));
}
/** The most different few out of many. Ideas that lean on a habit nobody asked for are kept only when there is nothing else. */
export function leastAlike<T>(ideas:readonly T[],many:number,text:(idea:T)=>string,settled=""):T[]{
  const cost=(idea:T)=>leansOn({names:[],people:[],body:text(idea)}).filter(i=>!speaksOf(settled,i.is)).length;
  const left=[...ideas].sort((a,b)=>cost(a)-cost(b)),kept=left.splice(0,1);
  while(kept.length<many&&left.length){
    const score=left.map(idea=>Math.max(...kept.map(k=>likeness(text(k),text(idea))))+cost(idea)*.2);
    kept.push(left.splice(score.indexOf(Math.min(...score)),1)[0]!);
  }
  return kept;
}
