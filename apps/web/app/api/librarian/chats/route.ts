import {cookies} from "next/headers";
import {archiveChat,carryOn,listChats,newChat,openChat,readChat,renameChat,reopen} from "@/lib/librarian/chats";
import {librarian} from "@/lib/librarian/store";
import {currentWorld,OWNER_COOKIE} from "@/lib/world/store";
import {db} from "@/lib/world/db";
import type {WorldId} from "@/lib/world/model";
import {ownerDigest} from "@/lib/world/world-access";

/** The chats of the world the GM is in: finding one, opening one, putting one away. */
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const bad=(error:string,status=400)=>Response.json({error},{status});

/** The world this browser has open, if it is theirs. */
async function mine():Promise<WorldId|null>{
  const world=await currentWorld(),owner=ownerDigest((await cookies()).get(OWNER_COOKIE)?.value);
  if(!owner)return null;
  return (await db()`select 1 from world_access where world_id=${world} and owner_digest=${owner}`).length?world:null;
}
export async function GET(request:Request){
  const world=await mine();
  if(!world)return bad("Use a private workspace.",403);
  return Response.json({chats:await listChats(world,new URL(request.url).searchParams.get("find")??"")});
}
export async function POST(request:Request){
  const origin=request.headers.get("origin");
  if(!origin||new URL(origin).host!==request.headers.get("host"))return bad("Invalid origin.",403);
  const world=await mine();
  if(!world)return bad("Use a private workspace.",403);
  const {action,id,title}=(await request.json().catch(()=>null)??{}) as {action?:string;id?:unknown;title?:unknown};
  if(action==="new")return Response.json({chat:await newChat(world)});
  if(typeof id!=="string"||!UUID.test(id)||!await readChat(world,id))return bad("That chat is no longer here.",404);
  if(action==="open")return Response.json({chat:await reopen(world,id)});
  if(action==="rename")return typeof title==="string"&&title.trim()?Response.json({chat:await renameChat(world,id,title)}):bad("Give it a name.");
  if(action==="continue")return Response.json({chat:await carryOn(librarian(),world,id)});
  if(action==="archive"){
    await archiveChat(world,id);
    return Response.json({chat:await openChat(world)});
  }
  return bad("Unknown request.");
}
