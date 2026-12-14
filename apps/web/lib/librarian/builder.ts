import {changeDefinition, type DefinitionFields} from "@/lib/mechanics/definitions";
import type {Sql} from "postgres";
import {randomUUID} from "node:crypto";
import {adaptMechanicsProfile, MECHANICS_TEMPLATES} from "@/lib/mechanics/templates";
import {calculateMechanicsProfile} from "@/lib/mechanics/calculations";
import {BLOCK_CHOICES, legacyMechanics, richText, type EntitySnapshot} from "@/lib/world/entity-document";
import {cardRef, type WorldId} from "@/lib/world/model";
import {handTools, type Hands} from "./hands";
import type {LibrarianTool} from "./model";

const string = {type:"string",minLength:1,maxLength:8000};
const rows = (properties:Record<string,unknown>) => ({
  type:"array",maxItems:50,items:{type:"object",additionalProperties:false,properties,required:Object.keys(properties)}
});
const roles = ["narrative","goals","roleplay","notes"] as const;
export const characterFields = {
  subject:{type:"integer",minimum:1,description:"Existing citation. Omit only for creation."},
  name:{...string,description:"New character name only."},
  narrative:string, goals:string, roleplay:string, notes:string,
  template:{type:"string",enum:MECHANICS_TEMPLATES.map(t=>t.id)},
  fields:rows({label:string,value:{type:["string","number"]}}),
  resources:rows({label:string,current:{type:"integer"},max:{type:"integer"}}),
  features:rows({name:string,description:string}),
  shared:rows({kind:{type:"string",enum:["spell","ability","equipment"]},name:string,description:string,expression:{type:"string",maxLength:128}}),
  equipment:{type:"array",items:string,maxItems:50}
};

function clean(value:unknown) {
  if(typeof value!=="string" || !value.trim() || value.length>8000) throw Error("Invalid Builder text");
  return value.trim();
}
function list(value:unknown):unknown[] {
  if(value===undefined) return [];
  if(!Array.isArray(value)||value.length>50) throw Error("Invalid Builder list");
  return value;
}
function record(row:unknown){
  if(!row||typeof row!=="object"||Array.isArray(row)) throw Error("Invalid Builder row");
  return row as Record<string,unknown>;
}
const key=(label:string)=>label.toLowerCase().trim();
export function patchSheet(entity:EntitySnapshot,input:Record<string,unknown>){
  let profile=entity.representation?.mechanics??legacyMechanics(entity);
  if(input.template!==undefined){
    const template=MECHANICS_TEMPLATES.find(t=>t.id===input.template);
    if(!template) throw Error("Unknown template");
    profile=adaptMechanicsProfile(profile,template);
  }
  const fields=[...profile.fields], resources=[...profile.resources], features=[...profile.features], equipment=[...profile.equipment];
  for(const row of list(input.fields)){
    const data=record(row), label=clean(data.label);
    const value=typeof data.value==="number" && Number.isFinite(data.value)?data.value:clean(data.value);
    const index=fields.findIndex(f=>[key(f.id),key(f.label)].includes(key(label)));
    if(index<0) fields.push({id:randomUUID(),label,value,group:"Custom"});
    else fields[index]={...fields[index]!,value};
  }
  for(const row of list(input.resources)){
    const data=record(row),label=clean(data.label);
    const {current,max}=data;
    if(typeof current!=="number"||typeof max!=="number"||!Number.isSafeInteger(current)||!Number.isSafeInteger(max)||current<0||current>max) throw Error("Invalid resource");
    const index=resources.findIndex(r=>key(r.label)===key(label));
    resources[index<0?resources.length:index]={id:resources[index]?.id??randomUUID(),label,current,max};
  }
  for(const row of list(input.features)){
    const data=record(row), name=clean(data.name);
    const index=features.findIndex(f=>key(f.name)===key(name));
    features[index<0?features.length:index]={id:features[index]?.id??randomUUID(),name,description:richText(clean(data.description))};
  }
  for(const item of list(input.equipment)){
    const label=clean(item);
    if(!equipment.some(e=>key(e.label)===key(label))) equipment.push({id:randomUUID(),label});
  }
  const next={...profile,fields,resources,features,equipment};
  return next.edition?calculateMechanicsProfile(next):next;
}

// Called inside the task transaction. Any failure must roll back creation and placement too.
export type SharedReceipt={definition:string;version:number;use:string;created:boolean};
export function builderTool(hands:Hands,worldId:WorldId,sql:Sql,receipts?:SharedReceipt[]):LibrarianTool{
  return {name:"build_character",writes:true,
    description:"Create and place a character or creature with name and narrative, or update an existing citation with subject. Supply just changed sections. Use typed fields, resources, features and equipment for all mechanics. Use shared for reusable spells, equipment or abilities. Give an empty expression for a non-rolling ability. Keep secrets in notes.",
    schema:{type:"object",additionalProperties:false,properties:characterFields},
    note:input=>"Building "+(hands.catalogue.resolve(input.subject)?.label??String(input.name??"character")),
    async run(input){
      const {repository,compositionId,catalogue}=hands;
      if(Object.keys(input).some(k=>!Object.hasOwn(characterFields,k))) throw Error("Unknown Builder property");
      let ref=catalogue.resolve(input.subject);
      if(input.subject===undefined){
        const name=clean(input.name),text=clean(input.narrative);
        const matches=await repository.searchWorld({worldId,query:name,include:"active",limit:40});
        if(matches.some(m=>key(m.ref.label)===key(name))) return {told:"That name already exists. Search and clarify which character to update."};
        const result=await handTools(hands).find(t=>t.name==="capture")!.run({kind:"character",name,text});
        const card=result.effect?.kind==="cards"?result.effect.cards[0]:null;
        if(!card) throw Error("Character creation failed");
        ref=cardRef(card);
      }else if(input.name!==undefined) throw Error("Choose creation or update");
      if(!ref) throw Error("Missing source");
      const objectId=ref.objectId;
      let entity=await repository.loadEntity(worldId,objectId);
      if(!entity||entity.lifecycle!=="active"||entity.maturity!=="pencil"||entity.representation?.kind!=="character") throw Error("Choose an active Pencil character");
      const blocks=[...entity.document.blocks];
      const sections=roles.filter(role=>input[role]!==undefined);
      const sheet=["template","fields","resources","features","equipment","shared"].some(k=>input[k]!==undefined);
      if(!sections.length&&!sheet) throw Error("No changes requested");
      for(const role of sections){
        const index=blocks.findIndex(b=>b.kind==="text"&&b.role===role);
        const old=blocks[index];
        blocks[index<0?blocks.length:index]={...old,id:old?.id??randomUUID(),title:old?.title??BLOCK_CHOICES.find(b=>b.role===role)!.title,kind:"text",role,content:richText(clean(input[role]))};
      }
      if(sheet&&!blocks.some(b=>b.kind==="mechanics")) blocks.push({id:randomUUID(),kind:"mechanics",title:"Mechanics"});
      if(sections.length||blocks.length!==entity.document.blocks.length){
        const result=await repository.saveEntityDocument({worldId,objectId,author:"librarian",observedVersion:entity.document.version,document:{...entity.document,blocks}});
        if(result.state!=="ok") throw Error("Document conflict");
        entity=result.data;
      }
      if(sheet){
        const result=await repository.saveEntityMechanics({worldId,objectId,observedVersion:entity.representation!.version,profile:patchSheet(entity,input)});
        if(result.state!=="ok") throw Error("Mechanics conflict");
      }
      for(const entry of list(input.shared)){
        const row=record(entry);
        const name=clean(row.name),description=clean(row.description);
        if(!["spell","ability","equipment"].includes(String(row.kind))||typeof row.expression!=="string")throw Error("Invalid shared mechanic");
        const fields={name,description,kind:row.kind as DefinitionFields["kind"],expression:row.expression.trim()};
        const matches=await sql`select id,description,expression from mechanic_definitions
          where world_id=${worldId} and kind=${fields.kind} and lower(name)=lower(${name})`;
        const match=matches[0];
        if(matches.length>1||match&&(match.description!==description||match.expression!==fields.expression))
          throw Error("Ambiguous shared mechanic");
        const definition=await changeDefinition(sql,worldId,{objectId},match?{action:"link",id:match.id}:{action:"create",fields});
        if(receipts){
          const [saved]=await sql`select u.id,d.version from mechanic_uses u join mechanic_definitions d on d.id=u.definition_id
            where u.world_id=${worldId} and u.object_id=${objectId} and d.id=${definition}`;
          if(!saved)throw Error("Missing shared ability");
          receipts.push({definition,version:saved.version,use:saved.id,created:!match});
        }
      }
      const cards=(await repository.openComposition(compositionId))!.cards.filter(c=>c.objectId===objectId);
      return {told:"Saved ["+catalogue.cite(ref)+"] "+ref.label+" · "+[...sections,...(sheet?["mechanics"]:[])].join(", "),effect:{kind:"cards",cards}};
    }
  };
}
