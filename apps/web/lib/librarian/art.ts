import type {Sql} from "postgres";
import type {WorldId} from "@/lib/world/model";
import {artFields,type Asset} from "@/lib/art/media";
import {listArt} from "@/lib/art/store";
import {configured} from "@/lib/art/jobs";
import {settings} from "./budget";
import type {LibrarianTool} from "./model";
import type {Hands} from "./hands";

export function artTools(hands:Hands,world:WorldId,sql:Sql):LibrarianTool[]{
  return [{
    name:"make_artwork",writes:true,note:()=>"Painting a picture",
    description:"Have a new picture painted for a cited person, place, faction or thing that has none yet, when find_artwork has nothing that fits. Describe what to show in one or two sentences: who or what, the look, the light. It arrives on the card in a minute or two and costs a little. Never for something that already has a picture.",
    schema:{type:"object",properties:{subject:{type:"integer"},show:{type:"string",maxLength:400,description:"What the picture shows"}},required:["subject","show"],additionalProperties:false},
    async run(input){
      if(!configured())return {told:"Picture generation isn’t set up in this world. Upload one, or attach one with attach_artwork."};
      const policy=await settings(sql,world);
      if(!policy||policy.art==="off")return {told:"Pictures are turned off in AI settings."};
      const ref=hands.catalogue.resolve(input.subject);
      if(!ref)return {told:"Search first, then cite what the picture is of."};
      const entity=await hands.repository.loadEntity(world,ref.objectId);
      const rep=entity?.representation;
      if(!rep||entity.lifecycle!=="active")return {told:"Give it a kind first: a picture needs a person, place, faction or thing."};
      if(rep.fields.image)return {told:`${ref.label} already has a picture. The GM can change it from its card.`,already:true};
      if(entity.maturity==="ink")return {told:`${ref.label} is in ink. The GM chooses its picture.`};
      const show=typeof input.show==="string"?input.show.trim().slice(0,400):"";
      const [job]=await sql`insert into art_jobs(world_id,object_id,version,description,priority)
        values(${world},${ref.objectId},${rep.version},${((rep.label??ref.label).slice(0,200)+" · "+rep.kind+(show?"\n"+show.replace(/\s+/g," "):""))},true)
        on conflict(world_id,object_id) where status in ('queued','working','paused')
        -- A picture queued in the background takes the Librarian's brief, until it starts.
        do update set description=excluded.description,priority=true where art_jobs.status='queued'
        returning id`;
      if(!job)return {told:`A picture of ${ref.label} is already on its way.`,already:true};
      return {told:`Painting ${ref.label}. It will appear on the card in a minute or two.`,effect:{kind:"art",objectId:ref.objectId},reversal:{kind:"art",object:ref.objectId}};
    }
  },{
    name:"find_artwork",writes:false,note:()=>"Checking world artwork",
    description:"Find existing images in the current world by description. Empty query lists recent uploads and generated candidates. Use the returned asset ID in attach_artwork.",
    schema:{type:"object",properties:{query:{type:"string"}},required:["query"],additionalProperties:false},
    async run(input){return {told:JSON.stringify(await listArt(sql,world,String(input.query??"")))}}
  },{
    name:"attach_artwork",writes:true,note:()=>"Setting artwork",
    description:"Attach a matching existing world image to a cited record. Supply horizontal and vertical focal percentages if needed. Replacing existing artwork always requires GM review.",
    schema:{type:"object",properties:{subject:{type:"integer"},asset:{type:"string"},x:{type:"number",minimum:0,maximum:100},y:{type:"number",minimum:0,maximum:100}},required:["subject","asset"],additionalProperties:false},
    async run(input){
      const ref=hands.catalogue.resolve(input.subject);
      if(!ref||typeof input.asset!=="string")throw Error("Missing reference");
      const entity=await hands.repository.loadEntity(world,ref.objectId);
      const rep=entity?.representation;
      if(!rep||entity.lifecycle!=="active")throw Error("Missing representation");
      const [asset]=await sql<Asset[]>`select id,description,origin from world_art where world_id=${world} and id=${input.asset}`;
      if(!asset)throw Error("Artwork unavailable");
      const fields=artFields(asset,input.x as number|undefined,input.y as number|undefined);
      const saved=await hands.repository.saveEntityIdentity({worldId:world,objectId:ref.objectId,observedVersion:rep.version,label:rep.label,fields});
      if(saved.state!=="ok")throw Error("Image changed");
      const cards=(await hands.repository.openComposition(hands.compositionId))!.cards.filter(c=>c.objectId===ref.objectId);
      return {effect:{kind:"cards",cards},told:"Attached "+asset.description+" to ["+hands.catalogue.cite(ref)+"] "+ref.label};
    }
  }];
}
