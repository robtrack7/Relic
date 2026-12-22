/**
 * Notes for the Librarian: how this GM likes to work.
 *
 * One short page for this world and one for all of the GM's worlds. Facts belong
 * in the world and story intentions in the plan, so these hold neither. The
 * Librarian may suggest a line. Only the GM adds one.
 *
 * Each world may also have a voice: how its people talk, and so how the Librarian
 * writes there. A new campaign comes with one. The GM can change or clear it.
 */
import {db} from "@/lib/world/db";
import type {WorldId} from "@/lib/world/model";
import type {LibrarianTool} from "./model";

export const NOTES_LENGTH=2000,VOICE_LENGTH=700;
export type Notes=Readonly<{world:string;everywhere:string;/** How this world sounds. */voice:string}>;
export type Suggestion=Readonly<{id:string;line:string;everywhere:boolean}>;

/** Read through the world's owner, so nobody's notes reach another workspace. */
export async function readNotes(world:WorldId):Promise<Notes>{
  const rows=await db()<{world_id:string|null;body:string;voice:string}[]>`select n.world_id,n.body,n.voice from librarian_notes n join world_access a using(owner_digest)
    where a.world_id=${world} and (n.world_id=${world} or n.world_id is null)`;
  const here=rows.find(r=>r.world_id);
  return {world:here?.body??"",everywhere:rows.find(r=>!r.world_id)?.body??"",voice:here?.voice??""};
}
export async function saveNotes(world:WorldId,owner:string,change:Partial<Notes>):Promise<Notes>{
  for(const scope of ["world","everywhere"] as const){
    const body=change[scope];
    if(body===undefined)continue;
    await db()`insert into librarian_notes(owner_digest,world_id,body) select a.owner_digest,${scope==="world"?world:null}::uuid,${body.trim().slice(0,NOTES_LENGTH)}
      from world_access a where a.world_id=${world} and a.owner_digest=${owner}
      on conflict (owner_digest,world_id) do update set body=excluded.body`;
  }
  if(change.voice!==undefined)await saveVoice(world,owner,change.voice);
  return readNotes(world);
}
/** Sets how this world sounds. "unset" leaves one that is already there. */
export async function saveVoice(world:WorldId,owner:string,voice:string,only:"always"|"unset"="always"):Promise<boolean>{
  const rows=await db()`insert into librarian_notes(owner_digest,world_id,body,voice) select a.owner_digest,${world},'',${voice.trim().slice(0,VOICE_LENGTH)}
    from world_access a where a.world_id=${world} and a.owner_digest=${owner}
    on conflict (owner_digest,world_id) do update set voice=excluded.voice where ${only==="always"} or librarian_notes.voice='' returning 1`;
  return rows.length>0;
}
/** What the model wrote about the voice, as a few lines the GM can read and change. */
export function sayVoice(input:unknown):string{
  const {manner,words,avoid}=(input??{}) as {manner?:unknown;words?:unknown;avoid?:unknown};
  const line=(v:unknown,max:number)=>typeof v==="string"?v.replace(/\s+/g," ").trim().slice(0,max):"";
  const some=(v:unknown,most:number)=>(Array.isArray(v)?v:[]).slice(0,most).map(x=>line(x,50).replace(/\[(.+?)\]/g,"($1)")).filter(Boolean).join("; ");
  const how=line(manner,220),said=some(words,6),never=some(avoid,4);
  return [how,said&&`People say: ${said}.`,never&&`Never: ${never}.`].filter(Boolean).join("\n").slice(0,VOICE_LENGTH);
}
/** What the voice is asked for in. It names no setting: an example would become every world's voice. */
export const VOICE_SHAPE={type:"object",additionalProperties:false,required:["manner","words","avoid"],
  description:"How this world sounds when its people speak and when it is written about, taken from the kind of game and setting the GM asked for.",properties:{
  manner:{type:"string",maxLength:220,description:"One sentence: how people here talk, and how dry, warm, grim or light the writing is"},
  words:{type:"array",minItems:0,maxItems:6,items:{type:"string",maxLength:50},description:"Up to six words anyone living here might say on any day in place of a plain one: slang for a friend, money, trouble, work or the law, an oath, a form of address. Take ones that players of this kind of game already know and enjoy, where there are some. Never the names of this story’s people, places, groups or things. Each written as: word (what it means). None if nothing fits."},
  avoid:{type:"array",minItems:0,maxItems:4,items:{type:"string",maxLength:50},description:"Up to four ways of speaking that would sound wrong here"}
}} as const;

/** What every model that writes for this GM is told of them. A record of play is kept in plain words, so it goes without the voice. */
export async function notesFor(world:WorldId,{voiced=true}:{voiced?:boolean}={}):Promise<string>{
  const {world:here,everywhere,voice}=await readNotes(world);
  const sound=voiced&&voice?`\n\n## How this world sounds\n\n${voice}\n\nWrite what people say, what is read aloud, names and descriptions this way, and let a little of it into how you talk to the GM. When you write a person, give them a line or two they would say. A touch is enough: one such word in a few sentences, never one in each. Clues, choices, rules, numbers and warnings stay in plain words, because the GM reads them in the middle of play. Never explain or mention this.`:"";
  if(!here&&!everywhere)return sound;
  return `\n\n## How this GM likes to work\n\nTheir own notes to you. Follow them in everything you make, unless the request says otherwise.${everywhere?`\n\n${everywhere}`:""}${here?`\n\nIn this world:\n${here}`:""}${sound}`;
}

export async function readSuggestions(world:WorldId):Promise<Suggestion[]>{
  return [...await db()<Suggestion[]>`select id,line,everywhere from librarian_note_suggestions where world_id=${world} and not decided order by seq limit 3`];
}
/** The GM's answer to a suggested line. */
export async function decideSuggestion(world:WorldId,owner:string,id:string,where:"world"|"everywhere"|null):Promise<{told?:string}>{
  const [row]=await db()<{line:string}[]>`update librarian_note_suggestions s set decided=true from world_access a
    where s.id=${id} and s.world_id=${world} and a.world_id=s.world_id and a.owner_digest=${owner} and not s.decided returning s.line`;
  if(!row||!where)return {};
  const now=(await readNotes(world))[where],next=now?`${now}\n${row.line}`:row.line;
  if(next.length>NOTES_LENGTH){
    await db()`update librarian_note_suggestions set decided=false where id=${id}`;
    return {told:"Your notes are full. Shorten them, then add this."};
  }
  await saveNotes(world,owner,{[where]:next});
  return {};
}

/** The GM may ask for a different voice, or for one to be thought up. */
export function voiceTool(world:WorldId,owner:string):LibrarianTool{
  return {name:"set_voice",writes:false,note:()=>"Finding the voice",
    description:"Set how you write and talk in this world. Only when the GM asks you to sound a certain way here, or to come up with how this world should sound. It takes the place of the voice this world has now, so keep the parts of that they still want. Not for one piece of writing.",
    schema:VOICE_SHAPE,
    async run(input){
      const voice=sayVoice(input);
      if(!voice)return {told:"Say how it should sound."};
      await saveVoice(world,owner,voice);
      return {told:`Set. This is now how the world sounds:\n${voice}\nTell the GM in a sentence, in that voice, and that they can change it under Notes for the Librarian.`};
    }};
}

export function noteTool(world:WorldId):LibrarianTool{
  return {name:"suggest_note",writes:false,note:()=>"Suggesting a note",
    description:"Suggest one line for the GM’s notes when they state a lasting preference about how they run games or how they like things made, such as how long they play, what to leave out, or how much detail they want. Never for facts about the world, plans for the story, or something wanted only this once. The GM decides whether it is added.",
    schema:{type:"object",additionalProperties:false,required:["line"],properties:{line:{type:"string",maxLength:200,description:"The preference, short, in the GM’s own terms"},everywhere:{type:"boolean",description:"True when it is about the GM rather than this world"}}},
    async run(input){
      const line=typeof input.line==="string"?input.line.replace(/\s+/g," ").trim().slice(0,200):"";
      if(!line)return {told:"Give the line to suggest."};
      const notes=await readNotes(world);
      if(`${notes.world}\n${notes.everywhere}`.toLowerCase().includes(line.toLowerCase()))return {told:"That is already in their notes."};
      const added=await db()`insert into librarian_note_suggestions(world_id,line,everywhere) values(${world},${line},${input.everywhere===true}) on conflict do nothing returning id`;
      return {told:added.length?"Suggested. The GM will be asked whether to add it. Follow it for now.":"This was suggested before. Don’t suggest it again."};
    }};
}
