/** A place worth visiting: what the players meet, what makes it itself, what to do there, and how it joins on. */
import {randomUUID} from "node:crypto";
import type {Sql} from "postgres";
import {cardRef,type ObjectRef,type WorldId} from "@/lib/world/model";
import {richText,type EntityBlock,type TextRole} from "@/lib/world/entity-document";
import {middleOf} from "@/lib/desk/arrange";
import {clean,factsSchema,key,recordFacts,wantedFacts} from "./builder";
import {handTools,type Hands} from "./hands";
import type {LibrarianTool} from "./model";
import {both,drawTies,type Tie} from "./ties";

const PARTS:readonly {key:string;role:TextRole;title:string;says:string;about:string}[]=[
  {key:"narrative",role:"narrative",title:"Narrative",says:"a description",about:"What this place is and what the players see on arriving. Two or three full paragraphs, safe to read aloud."},
  {key:"atmosphere",role:"custom",title:"Atmosphere",says:"its atmosphere",about:"Light, sound, smell, weather, mood. Concrete details, not adjectives."},
  {key:"unique",role:"custom",title:"Only here",says:"what makes it unforgettable",about:"The one thing found nowhere else in this world, which players will still talk about next year."},
  {key:"play",role:"custom",title:"In play",says:"things to do there",about:"Three to five things players can touch, use, climb, bargain with or set off here, one per line starting with a dash."},
  {key:"dangers",role:"custom",title:"Dangers",says:"its dangers",about:"What can go wrong, what warns them, and what it costs."},
  {key:"ways",role:"custom",title:"Ways in and out",says:"ways in and out",about:"Every way in or out, obvious or hidden, one per line starting with a dash, saying where it leads."},
  {key:"secrets",role:"notes",title:"GM notes",says:"GM notes",about:"What only the GM knows, and how the players could find out."}
];
const cite=(description:string)=>({type:"integer",description});

export function placeTool(hands:Hands,world:WorldId,sql:Sql):LibrarianTool{
  return {name:"build_place",writes:true,note:input=>"Building "+(hands.catalogue.resolve(input.subject)?.label??String(input.name??"a place")),
    description:"Create and place a location, or one room, district or landmark within a bigger one, or add to a cited place with subject. Cite the bigger place in within and the neighbouring places it opens onto in exits, so rooms belong together and join up. Write in full and keep secrets in secrets.",
    schema:{type:"object",additionalProperties:false,properties:{
      subject:cite("Existing place. Omit to make a new one."),
      name:{type:"string",maxLength:120,description:"For somewhere new. Leave out when subject is given."},
      ...Object.fromEntries(PARTS.map(part=>[part.key,{type:"string",minLength:1,maxLength:8000,description:part.about}])),
      within:cite("The bigger place this is part of"),
      exits:{type:"array",maxItems:12,items:{type:"integer"},description:"Citation numbers of places that already exist and that this one opens directly onto. Places only."},
      here:{type:"array",maxItems:20,items:{type:"integer"},description:"Citation numbers of people and creatures who are inside. Not someone who is only nearby."},
      facts:factsSchema("What ties it to the world: region, ruler, status. Where it is goes in within.")
    }},
    async run(input){
      const {repository,compositionId,catalogue}=hands;
      const given=(value:unknown)=>{const ref=catalogue.resolve(value);if(!ref)throw Error("One of those numbers is not something you were shown. Search first");return ref;};
      const many=(value:unknown)=>Array.isArray(value)?value.map(given):[];
      const within=input.within===undefined?null:given(input.within),exits=many(input.exits),here=many(input.here);
      const wrong=[...(within?[within]:[]),...exits].find(ref=>ref.kind!=="place")??here.find(ref=>ref.kind==="place");
      if(wrong)throw Error(`${wrong.label} is a ${wrong.kind??"note"}. Only places go in within and exits, and only people and creatures in here. Use connect for anything else`);
      const view=await repository.openComposition(compositionId);
      if(!view)throw Error("That board is no longer there");
      let ref:ObjectRef;
      const parts=PARTS.filter(part=>input[part.key]!==undefined);
      if(input.subject===undefined){
        const name=clean(input.name);
        clean(input.narrative);
        const matches=await repository.searchWorld({worldId:world,query:name,include:"active",limit:40});
        const same=matches.find(match=>match.ref.kind==="place"&&key(match.ref.label)===key(name));
        if(same)return {told:`[${catalogue.cite(same.ref)}] ${same.ref.label} already exists. Add to it with subject, or choose another name.`};
        // A room arrives beside the place it belongs to, not wherever the GM happens to be looking.
        const parent=within&&view.cards.find(card=>card.objectId===within.objectId);
        const made=await handTools(parent?{...hands,here:middleOf([parent.layout])}:hands).find(tool=>tool.name==="capture")!.run({kind:"place",name,text:input.narrative});
        const card=made.effect?.kind==="cards"?made.effect.cards[0]:null;
        if(!card)throw Error("The place could not be written");
        ref=cardRef(card);
      }else{
        ref=given(input.subject);
        if(input.name!==undefined&&key(clean(input.name))!==key(ref.label))throw Error(`[${input.subject}] is ${ref.label}. Leave out name to add to it, or leave out subject to make somewhere new`);
      }
      const objectId=ref.objectId;
      const entity=await repository.loadEntity(world,objectId);
      if(!entity||entity.lifecycle!=="active"||entity.representation?.kind!=="place")throw Error("Choose an active place");
      if(entity.maturity!=="pencil"&&!hands.accepted)throw Error("That place is in ink. Only the GM can accept changes to it");
      const wantedOnes=wantedFacts(entity,input.facts,catalogue),{kept}=wantedOnes;
      const facts=wantedOnes.facts.filter(fact=>!within||!/^(location|located|within|inside|part of)/.test(fact.kind));
      if(!parts.length&&!facts.length&&!within&&!exits.length&&!here.length)throw Error("Say what to add");
      if(parts.length){
        const blocks:EntityBlock[]=[...entity.document.blocks];
        for(const part of parts){
          const index=blocks.findIndex(block=>block.kind==="text"&&(part.role==="custom"?block.title===part.title:block.role===part.role));
          const next:EntityBlock={id:blocks[index]?.id??randomUUID(),title:blocks[index]?.title??part.title,kind:"text",role:part.role,content:richText(clean(input[part.key]))};
          if(index<0)blocks.push(next);else blocks[index]=next;
        }
        const saved=await repository.saveEntityDocument({worldId:world,objectId,author:"librarian",observedVersion:entity.document.version,document:{...entity.document,blocks}});
        if(saved.state!=="ok")throw Error("The place changed while it was being written");
      }
      const known=await recordFacts(hands,world,ref,facts);
      const wanted:Tie[]=[
        ...(within?[{from:ref,to:within,kind:"location"}]:[]),
        // Being inside somewhere already says the two are joined.
        ...exits.filter(to=>to.objectId!==within?.objectId).map(to=>({from:ref,to,kind:"is adjacent to"})),
        ...here.map(from=>({from,to:ref,kind:"location"}))
      ].filter(tie=>tie.from.objectId!==tie.to.objectId);
      const drawn=await drawTies(hands,world,wanted);
      kept.push(...drawn.kept);
      const touched=new Set([objectId,...known.made.map(tie=>tie.to.objectId),...drawn.made.flatMap(tie=>[tie.from.objectId,tie.to.objectId])]);
      const cards=(await repository.openComposition(compositionId))!.cards.filter(card=>touched.has(card.objectId));
      const with_=parts.filter(part=>part.key!=="narrative").map(part=>part.says);
      const alone=!drawn.made.length&&!drawn.already.length&&!known.made.length&&!entity.links.length&&catalogue.sources().some(other=>other.kind==="place"&&other.objectId!==objectId);
      return {told:`Saved [${catalogue.cite(ref)}] ${ref.label} · ${parts.map(part=>part.title).join(", ")}${drawn.made.length?` · joined to ${drawn.made.map(tie=>tie.from.objectId===objectId?tie.to.label:tie.from.label).join(", ")}`:""}.${kept.length?` Left as recorded: ${kept.join("; ")}.`:""}${alone?" It is not joined to any other place yet. If it belongs in one or opens onto one, call again with only subject and within or exits.":""}`,
        say:`${input.subject===undefined?`Made ${ref.label} in pencil`:`Added to ${ref.label}`}${with_.length?`, with ${new Intl.ListFormat("en",{type:"conjunction"}).format(with_)}`:""}.`,
        effect:{kind:"cards",cards},ties:both(known.ties,drawn.ties)};
    }};
}
