/**
 * Notes for the Librarian: how this GM likes to work.
 *
 * One short page for this world and one for all of the GM's worlds. Facts belong
 * in the world and story intentions in the plan, so these hold neither. The
 * Librarian may suggest a line. Only the GM adds one.
 */
import {db} from "@/lib/world/db";
import type {WorldId} from "@/lib/world/model";
import type {LibrarianTool} from "./model";

export const NOTES_LENGTH=2000;
export type Notes=Readonly<{world:string;everywhere:string}>;
export type Suggestion=Readonly<{id:string;line:string;everywhere:boolean}>;

/** Read through the world's owner, so nobody's notes reach another workspace. */
export async function readNotes(world:WorldId):Promise<Notes>{
  const rows=await db()<{world_id:string|null;body:string}[]>`select n.world_id,n.body from librarian_notes n join world_access a using(owner_digest)
    where a.world_id=${world} and (n.world_id=${world} or n.world_id is null)`;
  return {world:rows.find(r=>r.world_id)?.body??"",everywhere:rows.find(r=>!r.world_id)?.body??""};
}
export async function saveNotes(world:WorldId,owner:string,change:Partial<Notes>):Promise<Notes>{
  for(const scope of ["world","everywhere"] as const){
    const body=change[scope];
    if(body===undefined)continue;
    await db()`insert into librarian_notes(owner_digest,world_id,body) select a.owner_digest,${scope==="world"?world:null}::uuid,${body.trim().slice(0,NOTES_LENGTH)}
      from world_access a where a.world_id=${world} and a.owner_digest=${owner}
      on conflict (owner_digest,world_id) do update set body=excluded.body`;
  }
  return readNotes(world);
}
/** What every model that writes for this GM is told of them. */
export async function notesFor(world:WorldId):Promise<string>{
  const {world:here,everywhere}=await readNotes(world);
  if(!here&&!everywhere)return "";
  return `\n\n## How this GM likes to work\n\nTheir own notes to you. Follow them in everything you make, unless the request says otherwise.${everywhere?`\n\n${everywhere}`:""}${here?`\n\nIn this world:\n${here}`:""}`;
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
