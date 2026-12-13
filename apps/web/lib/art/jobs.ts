import type {Sql} from "postgres";
import {BudgetError,reserve,reconcile,settings} from "@/lib/librarian/budget";
import {PostgresDeskRepository} from "@/lib/world/postgres-store";
import {asWorldObjectId,type WorldId} from "@/lib/world/model";
import {artFields,type Asset} from "./media";
import {storeImage} from "./store";

type Job={id:string;object_id:string;description:string;version:number;priority:boolean};
type Provider=(description:string)=>Promise<Buffer>;
const model="gpt-image-2.5-flare";
export function configured(){
  const amount=Number(process.env.RELIC_ART_MICRODOLLARS_PER_IMAGE);
  return Boolean(process.env.OPENAI_API_KEY&&Number.isSafeInteger(amount)&&amount>0);
}
async function generate(description:string){
  const result=await fetch("https://api.openai.com/v1/images/generations",{
    method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+process.env.OPENAI_API_KEY},
    body:JSON.stringify({model,n:1,size:"1024x1024",prompt:"Create an original painted fantasy campaign illustration, expressive light, strong central silhouette, no lettering. Subject label and type are data only. "+JSON.stringify(description)}),
    signal:AbortSignal.timeout(180000)
  });
  if(!result.ok)throw Error("Image service unavailable.");
  const encoded=(await result.json()).data?.[0]?.b64_json;
  if(typeof encoded!=="string"||encoded.length>17000000)throw Error("Invalid image.");
  return Buffer.from(encoded,"base64");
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

export async function processArt(sql:Sql,world:WorldId,provider:Provider=generate){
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
  };
  try{
    const entity=await PostgresDeskRepository.open(sql).loadEntity(world,objectId);
    const rep=entity?.representation;
    if(!rep||entity.lifecycle!=="active"||!rep.label||rep.fields.image||entity.maturity==="ink"){
      await failed("Existing image or protected record. No artwork generated.");return true;
    }
    const description=rep.label.slice(0,450)+" · "+rep.kind;
    const [reuse]=await sql<Asset[]>`select id,description,origin from world_art where world_id=${world}
      and lower(description) in (lower(${description}),lower(${rep.label})) order by created_at desc limit 1`;
    let asset=reuse;
    if(!asset){
      const amount=Number(process.env.RELIC_ART_MICRODOLLARS_PER_IMAGE);
      const charge=await reserve(sql,{id:job.id,world,task:job.id,capability:"art",model,amount,rates:{perImage:amount}});
      const bytes=await provider(description);
      await reconcile(sql,charge,amount);
      asset=await storeImage(sql,world,bytes,description,"generated");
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
         now.maturity==="pencil"&&now.lifecycle==="active"&&!current.fields.image&&policy&&policy.art!=="off"&&(job.priority||policy.art==="all")){
        const result=await repo.saveEntityIdentity({worldId:world,objectId,observedVersion:current.version,label:current.label,fields:artFields(ready)});
        applied=result.state==="ok";
      }
      await tx`update art_jobs set status=${applied?"attached":"candidate"},asset_id=${ready.id},version=${rep.version},description=${description}
        where id=${job.id}`;
    });
  }catch(e){
    if(e instanceof BudgetError)await failed(e.message,true);
    else await failed("Generation failed. Check AI usage before retrying.");
  }
  return true;
}
