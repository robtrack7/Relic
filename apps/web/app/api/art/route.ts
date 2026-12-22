import {sameOrigin} from "@/lib/world/request-origin";
import {cookies} from "next/headers";
import {db} from "@/lib/world/db";
import {ownerDigest} from "@/lib/world/world-access";
import {currentWorld,OWNER_COOKIE} from "@/lib/world/store";
import {aboutArt,getArt,listArt,storeImage} from "@/lib/art/store";
import {configured,cleanArt,processArt} from "@/lib/art/jobs";

const uuid=/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
async function access(req:Request){
  if(req.method!=="GET"&&!sameOrigin(req))return;
  const owner=ownerDigest((await cookies()).get(OWNER_COOKIE)?.value);
  if(!owner)return;
  const world=await currentWorld();
  if((await db()`select 1 from world_access where world_id=${world} and owner_digest=${owner}`).length)return world;
}
const unavailable=()=>new Response(null,{status:404});
export async function GET(req:Request){
  const world=await access(req);
  if(!world)return unavailable();
  const params=new URL(req.url).searchParams;
  const id=params.get("id");
  if(id){
    if(!uuid.test(id))return unavailable();
    const bytes=await getArt(db(),world,id,params.get("size")==="card");
    return bytes?new Response(new Uint8Array(bytes),{headers:{"Content-Type":"image/webp","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Cross-Origin-Resource-Policy":"same-origin"}}):unavailable();
  }
  const about=params.get("about");
  if(about){
    const found=uuid.test(about)?await aboutArt(db(),world,about):undefined;
    return found?Response.json(found):unavailable();
  }
  const jobs=await db()`select id,description,status,message,asset_id from art_jobs where world_id=${world}
    and status not in ('attached','expired') order by created_at desc limit 30`;
  return Response.json({assets:await listArt(db(),world,params.get("q")??""),jobs,enabled:configured()});
}
export async function POST(req:Request){
  const world=await access(req);
  const params=new URL(req.url).searchParams;
  if(!world)return params.has("work")?Response.json({processed:false}):unavailable();
  const sql=db();
  if(params.has("work")){
    if(params.has("clean"))await cleanArt(sql,world);
    // Three at a time: a batch asked for together arrives together.
    const painted=await Promise.all(Array.from({length:3},()=>processArt(sql,world)));
    return Response.json({processed:painted.some(Boolean)});
  }
  const retry=params.get("retry");
  if(retry&&uuid.test(retry)){
    const [job]=await sql`with prior as (update art_jobs set status='expired' where world_id=${world} and id=${retry} and status in ('paused','failed') returning world_id,object_id,version,description,priority,framing,asked,approved,replaces)
      insert into art_jobs(world_id,object_id,version,description,priority,framing,asked,approved,replaces) select * from prior on conflict do nothing returning id`;
    if(!job)return unavailable();
    return Response.json({ok:true});
  }
  const length=Number(req.headers.get("content-length"));
  if(!(length>0&&length<=12*1024*1024)||!/^image\/(png|jpeg|webp)$/.test(req.headers.get("content-type")??""))return new Response(null,{status:400});
  try{
    const description=decodeURIComponent(req.headers.get("x-description")??"");
    return Response.json(await storeImage(sql,world,Buffer.from(await req.arrayBuffer()),description,"upload"));
  }catch{return new Response(null,{status:400})}
}
