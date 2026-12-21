import type {Sql} from "postgres";
import type {WorldId} from "@/lib/world/model";
import {artFields,type Asset} from "@/lib/art/media";
import {listArt} from "@/lib/art/store";
import {configured,paintedUnasked} from "@/lib/art/jobs";
import {FRAME_IDS,isFrame} from "@/lib/art/template";
import {settings} from "./budget";
import type {LibrarianTool} from "./model";
import type {Hands} from "./hands";

/** Why no picture can be painted here, when none can. */
export async function cannotPaint(sql:Sql,world:WorldId){
  if(!configured())return "Picture generation isn’t set up in this world. Upload one, or attach one with attach_artwork.";
  const policy=await settings(sql,world);
  return !policy||policy.art==="off"?"Pictures are turned off in AI settings.":null;
}

export function artTools(hands:Hands,world:WorldId,sql:Sql):LibrarianTool[]{
  return [{
    name:"make_artwork",writes:true,note:()=>"Painting a picture",
    description:"Have a new picture painted for a cited person, place, faction or thing, when find_artwork has nothing that fits. Describe what to show in one or two sentences: who or what, the look, the light. Relic adds this world’s picture style, so say nothing about art style. It arrives on the card in a minute or two and costs a little. It takes the place of a picture Relic painted on its own. Anything the GM chose, or in ink, waits for their review.",
    schema:{type:"object",properties:{subject:{type:"integer"},show:{type:"string",maxLength:400,description:"What the picture shows"},framing:{type:"string",enum:FRAME_IDS,description:"Leave out for the usual one: a portrait for a person, a creature, a place, an item, an emblem for a faction. Use map for a top-down map."}},required:["subject","show"],additionalProperties:false},
    async run(input){
      const no=await cannotPaint(sql,world);
      if(no)return {told:no};
      const ref=hands.catalogue.resolve(input.subject);
      if(!ref)return {told:"Search first, then cite what the picture is of."};
      const entity=await hands.repository.loadEntity(world,ref.objectId);
      const rep=entity?.representation;
      if(!rep||entity.lifecycle!=="active")return {told:"Give it a kind first: a picture needs a person, place, faction or thing."};
      const accepted=Boolean(hands.accepted),{image,imageAlt,imagePosition}=rep.fields;
      if(!accepted&&(entity.maturity==="ink"||image&&!await paintedUnasked(sql,ref.objectId,image)))return {told:`The GM chooses the picture for ${ref.label}. Ask again and it will wait for their review.`};
      const show=typeof input.show==="string"?input.show.trim().slice(0,400):"";
      const description=(rep.label??ref.label).slice(0,200)+" · "+rep.kind+(show?"\n"+show.replace(/\s+/g," "):""),framing=isFrame(input.framing)?input.framing:null;
      const painting={told:`Painting ${ref.label}. It will appear on the card in a minute or two.`,effect:{kind:"art" as const,objectId:ref.objectId},reversal:{kind:"art" as const,object:ref.objectId}};
      // Relic is already painting its own idea of it. This one follows and takes its place.
      if((await sql`update art_jobs set next=${sql.json({description,framing})} where object_id=${ref.objectId} and status='working' and not asked returning id`).length)return painting;
      const replaces=image?JSON.parse(JSON.stringify({image,imageAlt,imagePosition})):null;
      const [job]=await sql`insert into art_jobs(world_id,object_id,version,description,framing,priority,asked,approved,replaces)
        values(${world},${ref.objectId},${rep.version},${description},${framing},true,true,${accepted},${replaces?sql.json(replaces):null})
        on conflict(world_id,object_id) where status in ('queued','working','paused')
        -- A picture queued in the background takes the Librarian's brief, until it starts.
        do update set description=excluded.description,framing=excluded.framing,priority=true,asked=true,approved=excluded.approved,replaces=excluded.replaces where art_jobs.status='queued'
        returning id`;
      if(!job)return {told:`A picture of ${ref.label} is already on its way.`,already:true};
      return painting;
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
