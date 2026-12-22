import {cookies} from "next/headers";
import {decideSuggestion,NOTES_LENGTH,readNotes,saveNotes,VOICE_LENGTH} from "@/lib/librarian/notes";
import {currentWorld,OWNER_COOKIE} from "@/lib/world/store";
import {db} from "@/lib/world/db";
import {ownerDigest} from "@/lib/world/world-access";

/** Notes for the Librarian, and the GM's answers to lines it suggested. */
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const bad=(error:string,status=400)=>Response.json({error},{status});
async function mine(){
  const world=await currentWorld(),owner=ownerDigest((await cookies()).get(OWNER_COOKIE)?.value);
  return owner&&(await db()`select 1 from world_access where world_id=${world} and owner_digest=${owner}`).length?{world,owner}:null;
}
export async function GET(){
  const who=await mine();
  return who?Response.json(await readNotes(who.world)):bad("Use a private workspace.",403);
}
export async function PUT(request:Request){
  const origin=request.headers.get("origin");
  if(!origin||new URL(origin).host!==request.headers.get("host"))return bad("Invalid origin.",403);
  const who=await mine();
  if(!who)return bad("Use a private workspace.",403);
  const sent=(await request.json().catch(()=>null)??{}) as Record<string,unknown>;
  if(typeof sent.suggestion==="string"){
    if(!UUID.test(sent.suggestion))return bad("That suggestion is no longer here.",404);
    return Response.json(await decideSuggestion(who.world,who.owner,sent.suggestion,sent.where==="world"||sent.where==="everywhere"?sent.where:null));
  }
  const text=(value:unknown)=>typeof value==="string"?value:undefined,world=text(sent.world),everywhere=text(sent.everywhere),voice=text(sent.voice);
  if((world?.length??0)>NOTES_LENGTH||(everywhere?.length??0)>NOTES_LENGTH)return bad(`Keep each page to ${NOTES_LENGTH} characters.`);
  if((voice?.length??0)>VOICE_LENGTH)return bad(`Keep how it sounds to ${VOICE_LENGTH} characters.`);
  return Response.json(await saveNotes(who.world,who.owner,{world,everywhere,voice}));
}
