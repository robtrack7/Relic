/** The one page a session is run from, and the simple things a scene can lack. Nothing here asks a model or reads the world. */
import type {Beat,Prep,Scene} from "@/lib/world/model";

export type Sheet=Readonly<{/** Read aloud to the players, so it holds only what they know. */recap:string;opening:string;clues:readonly Readonly<{clue:string;at:string}>[];/** Rules or handouts the GM asked for. */pages:readonly Readonly<{title:string;text:string}>[]}>;
export const EMPTY_SHEET:Sheet={recap:"",opening:"",clues:[],pages:[]};

const said=(v:unknown,most:number)=>typeof v==="string"?v.trim().slice(0,most):"";
const rows=(v:unknown,most:number):Record<string,unknown>[]=>Array.isArray(v)?v.slice(0,most).filter(x=>!!x&&typeof x==="object"&&!Array.isArray(x)):[];
/** Reads what a browser, a model or an older save holds. Parts that make no sense are left out. */
export function readSheetValue(v:unknown):Sheet|null{
  if(!v||typeof v!=="object"||Array.isArray(v))return null;
  const s=v as Record<string,unknown>;
  return {recap:said(s.recap,2000),opening:said(s.opening,2000),clues:rows(s.clues,8).flatMap(c=>{const clue=said(c.clue,400);return clue?[{clue,at:said(c.at,120)}]:[];}),
    pages:rows(s.pages,3).flatMap(p=>{const title=said(p.title,120),text=said(p.text,4000);return title&&text?[{title,text}]:[];})};
}

const people=(beats:readonly Beat[])=>beats.some(b=>b.refs.some(r=>r.kind==="character"||r.kind==="faction"));
/** The line that brings a scene in from the story and only says its name. It holds who is in it, and is not a beat to run. */
export const namesScene=(b:Beat,title:string)=>!!b.storySource&&b.body===title;
/** What the GM would miss at the table, in a few words each. */
export function lacks(scene:Scene,beats:readonly Beat[]):string[]{
  const mine=beats.filter(b=>b.sceneId===scene.id);
  return [...(mine.some(b=>!namesScene(b,scene.title))?[]:["no beats"]),...(scene.place?[]:["no place"]),...(mine.length&&!people(mine)?["nobody in it"]:[])];
}
export const lacking=(prep:Pick<Prep,"scenes"|"beats">)=>prep.scenes.flatMap(scene=>{const missing=lacks(scene,prep.beats);return missing.length?[{scene,missing}]:[];});
/** What pressing the button beside a scene says to the Librarian. */
export const fixWords=(title:string,missing:readonly string[])=>`Fill in “${title}”: ${missing.join(", ")}.`;
export const fixes=(ask:string)=>/^Fill in “(.+)”: [a-z, ]+\.$/.exec(ask.trim())?.[1];
/** Everyone and everything the running order names, in the order it comes up. */
export const castOf=(prep:Pick<Prep,"scenes"|"beats">,scene:Scene)=>[...new Map(prep.beats.filter(b=>b.sceneId===scene.id).flatMap(b=>b.refs).filter(r=>r.objectId!==scene.place?.objectId).map(r=>[r.objectId as string,r])).values()];
