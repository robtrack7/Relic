import {changeDefinition, type DefinitionFields} from "@/lib/mechanics/definitions";
import type {Sql} from "postgres";
import {randomUUID} from "node:crypto";
import {adaptMechanicsProfile, MECHANICS_TEMPLATES, savedMechanicsTemplate, type MechanicsTemplate} from "@/lib/mechanics/templates";
import {readTemplates} from "@/lib/mechanics/template-store";
import {statLabel,trainingChoices} from "@/lib/world/mechanics-presentation";
import {calculateMechanicsProfile} from "@/lib/mechanics/calculations";
import {BLOCK_CHOICES, legacyMechanics, richText, type EntitySnapshot} from "@/lib/world/entity-document";
import {roll} from "@/lib/mechanics/dice";
import {asClaimId,cardRef,type ObjectRef,type WorldId} from "@/lib/world/model";
import {drawTies,type Tie} from "./ties";
import {handTools, type Hands} from "./hands";
import type {LibrarianTool} from "./model";

const string = {type:"string",minLength:1,maxLength:8000};
const rows = (properties:Record<string,unknown>) => ({
  type:"array",maxItems:50,items:{type:"object",additionalProperties:false,properties,required:Object.keys(properties)}
});
const roles = ["narrative","goals","roleplay","notes"] as const;
export const characterFields = {
  subject:{type:"integer",minimum:1,description:"Existing citation. Omit only for creation."},
  name:{...string,description:"For someone new. Leave out when subject is given."},
  narrative:string, goals:string, roleplay:string, notes:string,
  template:{...string,maxLength:120,description:"One of "+MECHANICS_TEMPLATES.map(t=>t.id).join(", ")+", or the name of a template the GM built. Use the one for the game their notes say they play. For training, give untrained, trained, expert, master or legendary."},
  fields:rows({label:string,value:{type:["string","number"]}}),
  resources:rows({label:string,current:{type:"integer"},max:{type:"integer"}}),
  features:rows({name:string,description:string}),
  shared:rows({kind:{type:"string",enum:["spell","ability","equipment"]},name:string,description:string,expression:{type:"string",maxLength:128,description:"Dice to roll, like d20 + 3, with numbers rather than stat names. Empty when there is nothing to roll."}}),
  equipment:{type:"array",items:string,maxItems:50},
  facts:factsSchema("What the GM said about them that ties them to the world: allegiance, occupation, location, leads.")
};
export function factsSchema(description:string){
  return {type:"array",maxItems:6,description:description+" Recorded in pencil. Never replaces a fact already recorded.",
    items:{type:"object",additionalProperties:false,required:["attribute","value"],properties:{attribute:{...string,maxLength:60},value:{...string,maxLength:200},about:{type:"integer",description:"Citation number, when the value is a record in the world"}}}};
}

export function clean(value:unknown) {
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
export const key=(label:string)=>label.toLowerCase().trim();
export type Fact={kind:string;value:string;other:ObjectRef|null};
/** What is already recorded about something stands. Replacing it is what assert is for, and that asks first. */
export function wantedFacts(entity:EntitySnapshot,value:unknown,catalogue:Hands["catalogue"]){
  const known=new Map(entity.claims.map(c=>[c.claimKind.toLowerCase(),c.value]));
  const kept:string[]=[];
  const facts=list(value).slice(0,6).map((entry):Fact=>{const row=record(entry);
    const far=row.about===undefined?null:catalogue.resolve(row.about);
    return {kind:clean(row.attribute).toLowerCase().slice(0,60),value:clean(row.value).slice(0,200),other:far};})
    .filter(fact=>{const was=known.get(fact.kind);if(was===undefined)return true;if(key(was)!==key(fact.value))kept.push(`${fact.kind}: ${was}`);return false;});
  return {facts,kept};
}
/** Facts that name something in the world are ties, drawn between the cards like any other. Returns what was tied. */
export async function recordFacts(hands:Hands,worldId:WorldId,ref:ObjectRef,facts:readonly Fact[]){
  const {repository}=hands,{objectId}=ref,ties:Tie[]=[];
  for(const fact of facts){
    // “The Fleet” is the Fleet, when the world has exactly one.
    const named=fact.other?[]:(await repository.searchWorld({worldId,query:fact.value,include:"active",limit:10})).filter(m=>key(m.ref.label)===key(fact.value)&&m.ref.objectId!==objectId);
    const other=fact.other??(named.length===1?named[0]!.ref:null);
    if(other&&other.objectId!==objectId){ties.push({from:ref,to:other,kind:fact.kind});continue;}
    const recorded=await repository.setClaim({subjectId:objectId,claimId:asClaimId(randomUUID()),claimKind:fact.kind,value:fact.value,objectValue:null,author:"librarian"});
    if(recorded.state!=="ok") throw Error("Fact not saved");
  }
  return drawTies(hands,worldId,ties);
}
export function patchSheet(entity:EntitySnapshot,input:Record<string,unknown>,own:readonly MechanicsTemplate[]=[]){
  let profile=entity.representation?.mechanics??legacyMechanics(entity);
  if(input.template!==undefined){
    const wanted=key(clean(input.template));
    const template=MECHANICS_TEMPLATES.find(t=>t.id===wanted)??own.find(t=>key(t.name)===wanted);
    if(!template) throw Error("Unknown template. Choose "+[...MECHANICS_TEMPLATES.map(t=>t.id),...own.map(t=>t.name)].join(", "));
    profile=adaptMechanicsProfile(profile,template);
  }
  const fields=[...profile.fields], resources=[...profile.resources], features=[...profile.features], equipment=[...profile.equipment];
  for(const row of list(input.fields)){
    const data=record(row), label=clean(data.label);
    const value=typeof data.value==="number" && Number.isFinite(data.value)?data.value:clean(data.value);
    const index=fields.findIndex(f=>[f.id,f.label,statLabel(f.label)].some(name=>key(name)===key(label)));
    const training=index<0?null:trainingChoices(fields[index]!);
    if(training){
      const level=training.find(([rank,word])=>rank===value||key(word)===key(String(value)));
      if(!level) throw Error(`${label} is one of ${training.map(([,word])=>word.toLowerCase()).join(", ")}`);
      fields[index]={...fields[index]!,value:level[0]};
    }else if(index<0) fields.push({id:randomUUID(),label,value,group:"Custom"});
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
const SAID:Record<(typeof roles)[number],string>={narrative:"a description",goals:"goals",roleplay:"how to play them",notes:"GM notes"};
const rolls=(expression:unknown)=>{try{if(typeof expression==="string"&&expression.trim())roll(expression,()=>0);return true;}catch{return false;}};
const listed=(parts:string[])=>new Intl.ListFormat("en",{type:"conjunction"}).format(parts);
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
      }else if(input.name!==undefined&&ref&&key(clean(input.name))!==key(ref.label))
        throw Error(`[${input.subject}] is ${ref.label}. To update them, leave out name. To make someone new, leave out subject`);
      if(!ref) throw Error("Missing source");
      const objectId=ref.objectId;
      let entity=await repository.loadEntity(worldId,objectId);
      if(!entity||entity.lifecycle!=="active"||entity.representation?.kind!=="character") throw Error("Choose an active character");
      // Ink changes only when the GM accepts it.
      if(entity.maturity!=="pencil"&&!hands.accepted) throw Error("That character is in ink. Only the GM can accept changes to them");
      const blocks=[...entity.document.blocks];
      const sections=roles.filter(role=>input[role]!==undefined);
      const sheet=["template","fields","resources","features","equipment","shared"].some(k=>input[k]!==undefined);
      const {facts,kept}=wantedFacts(entity,input.facts,catalogue);
      if(!sections.length&&!sheet&&!facts.length) throw Error(kept.length?`Already recorded (${kept.join("; ")}). Use assert to propose a change`:"No changes requested");
      // A shared mechanic whose name is taken by one that says something else, with the same
      // dice, stays this character's own. Different dice is a real conflict, refused below.
      const shared:unknown[]=[],own:unknown[]=[];
      for(const entry of list(input.shared)){
        const row=record(entry);
        // Words where dice should be, such as “Might +2”, can't be shared or rolled, but still describe the ability.
        if(!rolls(row.expression)){own.push(entry);continue;}
        const taken=await sql`select 1 from mechanic_definitions where world_id=${worldId} and kind=${String(row.kind)}
          and lower(name)=lower(${clean(row.name)}) and expression=${String(row.expression??"").trim()} and description<>${clean(row.description)}`;
        (taken.length?own:shared).push(entry);
      }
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
        const templates=input.template===undefined||MECHANICS_TEMPLATES.some(t=>t.id===input.template)?[]:(await readTemplates(sql,worldId)).map(savedMechanicsTemplate);
        const result=await repository.saveEntityMechanics({worldId,objectId,observedVersion:entity.representation!.version,profile:patchSheet(entity,own.length?{...input,features:[...list(input.features),...own.map(entry=>{const row=record(entry),dice=String(row.expression??"").trim();return {name:row.name,description:clean(row.description)+(dice?` (${dice})`:"")};})]}:input,templates)});
        if(result.state!=="ok") throw Error("Mechanics conflict");
      }
      for(const entry of shared){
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
      const drawn=await recordFacts(hands,worldId,ref,facts);
      const touched=new Set([objectId,...drawn.made.map(tie=>tie.to.objectId)]);
      const cards=(await repository.openComposition(compositionId))!.cards.filter(c=>touched.has(c.objectId));
      return {told:"Saved ["+catalogue.cite(ref)+"] "+ref.label+" · "+[...sections,...(sheet?["mechanics"]:[])].join(", ")+(facts.length?" · "+facts.map(f=>f.kind+": "+f.value).join(", "):"")+(kept.length?". Left as recorded: "+kept.join("; ")+". Use assert to propose a change":""),
        say:(input.subject===undefined?"Made "+ref.label+" in pencil":"Updated "+ref.label)+", with "+listed([...sections.map(r=>SAID[r]),...(sheet?["a sheet to play from"]:[]),...(!sections.length&&!sheet?["new facts"]:[])])+"."+(facts.length?" Noted "+facts.map(f=>f.kind+": "+f.value).join("; ")+".":""),effect:{kind:"cards",cards},ties:drawn.ties};
    }
  };
}
