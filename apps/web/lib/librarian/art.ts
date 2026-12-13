import type {Sql} from "postgres";
import type {WorldId} from "@/lib/world/model";
import {artFields,type Asset} from "@/lib/art/media";
import {listArt} from "@/lib/art/store";
import type {LibrarianTool} from "./model";
import type {Hands} from "./hands";

export function artTools(hands:Hands,world:WorldId,sql:Sql):LibrarianTool[]{
  return [{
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
