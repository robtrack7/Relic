import type {Sql} from "postgres";
import {BudgetError,reserve,reconcile,settings} from "@/lib/librarian/budget";
import {PostgresDeskRepository} from "@/lib/world/postgres-store";
import {asWorldObjectId,type WorldId} from "@/lib/world/model";
import {textBlocks} from "@/lib/world/entity-composition";
import {richPlainText,type EntitySnapshot} from "@/lib/world/entity-document";
import {artFields,type Asset} from "./media";
import {storeImage} from "./store";
import {hasUploads,readLook,settledStyle,styleFor} from "./match";
import {frameFor,isFrame,picturePrompt} from "./template";

type Job={id:string;object_id:string;description:string;version:number;priority:boolean;framing:string|null;asked:boolean;approved:boolean;replaces:Record<string,string>|null};
/** `cost` is what it came to, in microdollars, when the service says. */
type Provider=(prompt:string)=>Promise<Buffer|{bytes:Buffer;cost?:number}>;
const model="gpt-image-2.5-flare";
export function configured(){
  const amount=Number(process.env.RELIC_ART_MICRODOLLARS_PER_IMAGE);
  return Boolean(process.env.OPENAI_API_KEY&&Number.isSafeInteger(amount)&&amount>0);
}
/** The record's own description, in whole sentences where it can be. The GM's notes are never sent. */
export function ownWords(entity:EntitySnapshot,most=400){
  const said=textBlocks(entity,["narrative"]).map(block=>richPlainText(block.content)).join(" ").replace(/\s+/g," ").trim();
  if(said.length<=most)return said;
  const cut=said.slice(0,most),end=cut.lastIndexOf(". ");
  return end>80?cut.slice(0,end+1):cut;
}
/** $5 a million text tokens in and $30 a million image tokens out, which are also microdollars a token. */
export function paid(usage:unknown){
  const {input_tokens:read,output_tokens:drawn}=(usage??{}) as Record<string,unknown>;
  return typeof read==="number"&&typeof drawn==="number"&&read>=0&&drawn>0?Math.ceil(read*5+drawn*30):undefined;
}
async function generate(prompt:string){
  const result=await fetch("https://api.openai.com/v1/images/generations",{
    method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+process.env.OPENAI_API_KEY},
    // Left to itself the service picks a quality, up to several times the price the GM allowed. Medium is about $0.015.
    body:JSON.stringify({model,n:1,size:"1024x1024",quality:"medium",prompt}),
    signal:AbortSignal.timeout(180000)
  });
  if(!result.ok)throw Error("Pictures can’t be made right now.");
  const {data,usage}=await result.json();
  const encoded=data?.[0]?.b64_json;
  if(typeof encoded!=="string"||encoded.length>17000000)throw Error("Invalid image.");
  return {bytes:Buffer.from(encoded,"base64"),cost:paid(usage)};
}

export async function cleanArt(sql:Sql,world:string){
  await sql.begin(async tx=>{
    await tx`update art_jobs set status='failed',message='Interrupted. Check reserved costs before retrying.'
      where world_id=${world} and status='working' and started_at<now()-interval '10 minutes'`;
    const expired=await tx`select id from world_art where world_id=${world} and expires_at<=now() and origin='generated' for update`;
    for(const asset of expired){
      await tx`update art_jobs set status='expired',asset_id=null where world_id=${world} and asset_id=${asset.id}`;
      await tx`delete from world_art where world_id=${world} and id=${asset.id}`;
    }
  });
}

/** Whether a record's picture is one Relic painted on its own. An asked-for picture may take its place. */
export async function paintedUnasked(sql:Sql,object:string,image:unknown){
  if(typeof image!=="string")return false;
  return (await sql`select 1 from art_jobs where object_id=${object} and status='attached' and not asked and '/api/art?id='||asset_id=${image}`).length>0;
}
/** Starts on what was asked for while Relic was busy with its own picture of the same thing. */
async function follow(tx:Sql,world:WorldId,id:string){
  await tx`insert into art_jobs(world_id,object_id,version,description,framing,priority,asked,replaces)
    select j.world_id,j.object_id,r.version,j.next->>'description',j.next->>'framing',true,true,
      case when j.status='attached' then jsonb_strip_nulls(jsonb_build_object('image',r.fields->'image','imageAlt',r.fields->'imageAlt','imagePosition',r.fields->'imagePosition')) end
    from art_jobs j join representations r on r.object_id=j.object_id and r.lifecycle='active'
    where j.id=${id} and j.world_id=${world} and j.next is not null order by r.seq limit 1 on conflict do nothing`;
}

export async function processArt(sql:Sql,world:WorldId,provider:Provider=generate,read:typeof readLook=provider===generate?readLook:async()=>undefined){
  if(!configured())return false;
  const config=await settings(sql,world);
  if(!config||config.art==="off")return false;
  const [job]=await sql<Job[]>`update art_jobs set status='working',started_at=now()
    where id=(select id from art_jobs where world_id=${world} and status='queued' and (priority or ${config.art}='all')
      order by priority desc,created_at limit 1 for update skip locked) returning *`;
  if(!job)return false;
  const objectId=asWorldObjectId(job.object_id);
  const failed=async(message:string,paused=false)=>{
    await sql`update art_jobs set status=${paused?"paused":"failed"},message=${message} where id=${job.id} and status='working'`;
    if(!paused)await follow(sql,world,job.id);
  };
  try{
    const entity=await PostgresDeskRepository.open(sql).loadEntity(world,objectId);
    const rep=entity?.representation;
    if(!rep||entity.lifecycle!=="active"||!rep.label||rep.fields.image&&rep.fields.image!==job.replaces?.image||entity.maturity==="ink"&&!job.approved){
      await failed("Existing image or protected record. No artwork generated.");return true;
    }
    // The name as it is now, then what the Librarian asked to be shown, when it did (the queued description's second line).
    // Kept within what storeImage accepts, so nothing is painted that cannot be saved.
    const brief=job.description.split("\n").slice(1).join(" ").trim();
    const description=(rep.label.slice(0,brief?90:450)+" · "+rep.kind+(brief?" · "+brief:"")).slice(0,500);
    // A picture asked for is painted afresh, so asking again after changing the style works.
    const [reuse]=job.asked?[]:await sql<Asset[]>`select id,description,origin from world_art where world_id=${world}
      and lower(description) in (lower(${description}),lower(${rep.label})) order by created_at desc limit 1`;
    let asset=reuse;
    if(!asset){
      const amount=Number(process.env.RELIC_ART_MICRODOLLARS_PER_IMAGE);
      const style=await settledStyle(sql,world,styleFor(config.picture,await hasUploads(sql,world)),job.id,read);
      const charge=await reserve(sql,{id:job.id,world,task:job.id,capability:"art",model,amount,rates:{perImage:amount}});
      // With no brief of its own, a picture is painted from what the record says about itself. The caption stays short.
      const prompt=picturePrompt(style,{name:rep.label.slice(0,200),frame:isFrame(job.framing)?job.framing:frameFor(rep.kind,rep.mechanics?.variant),show:brief,about:ownWords(entity)});
      const painted=await provider(prompt),{bytes,cost}=Buffer.isBuffer(painted)?{bytes:painted,cost:undefined}:painted;
      await reconcile(sql,charge,cost??amount);
      asset=await storeImage(sql,world,bytes,description,"generated",prompt);
    }
    const ready=asset;
    await sql.begin(async tx=>{
      const [running]=await tx`select id from art_jobs where id=${job.id} and status='working' for update`;
      if(!running)return;
      const repo=PostgresDeskRepository.within(tx);
      const now=await repo.loadEntity(world,objectId);
      const current=now?.representation;
      const policy=await settings(tx as unknown as Sql,world);
      let applied=false;
      if(current&&current.version===rep.version&&now.bodyVersion===entity.bodyVersion&&now.document.version===entity.document.version&&
         (now.maturity==="pencil"||job.approved)&&now.lifecycle==="active"&&(!current.fields.image||current.fields.image===job.replaces?.image)&&policy&&policy.art!=="off"&&(job.priority||policy.art==="all")){
        const result=await repo.saveEntityIdentity({worldId:world,objectId,observedVersion:current.version,// A person's face is near the top, and a wide crop taken from the middle would lose it.
          label:current.label,fields:current.kind==="character"?artFields(ready,50,12):artFields(ready)});
        applied=result.state==="ok";
      }
      await tx`update art_jobs set status=${applied?"attached":"candidate"},asset_id=${ready.id},version=${rep.version},description=${description}
        where id=${job.id}`;
      await follow(tx as unknown as Sql,world,job.id);
    });
  }catch(e){
    if(e instanceof BudgetError)await failed(e.message,true);
    else await failed("Generation failed. Check AI usage before retrying.");
  }
  return true;
}
