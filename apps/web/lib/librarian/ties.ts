/**
 * Joining records to each other. A tie is a pencil statement the GM can follow
 * from either end, and it is drawn between the cards when both are on the board.
 * Ties are only ever added here. What is already recorded stays as it is.
 */
import {randomUUID} from "node:crypto";
import type {TransactionSql} from "postgres";
import {asClaimId,type DeskCard,type ObjectRef,type WorldId} from "@/lib/world/model";
import {RELATIONSHIP_TYPES,relationshipTypeFor} from "@/lib/world/relationship-types";
import type {Hands} from "./hands";
import type {LibrarianTool} from "./model";
import {Kept,type CardMark,type Moved} from "./reverse";

export type Tie=Readonly<{from:ObjectRef;to:ObjectRef;kind:string}>;
/** What was added, so that Undo can take exactly that away. */
export type Ties=Readonly<{claims:readonly string[];/** Pencil facts these took the place of. Undo puts them back. */replaced?:readonly string[];cards:readonly (CardMark&Readonly<{edges:readonly string[]}>)[]}>;

/** "Is located at" and "location" are one thing said two ways, and something is in one place at a time. */
const said=(kind:string)=>relationshipTypeFor(kind)?.key==="located-at"?"location":kind.trim();
const kindOf=(kind:string)=>relationshipTypeFor(said(kind))?.key??said(kind).toLowerCase();

export async function drawTies(hands:Hands,world:WorldId,wanted:readonly Tie[]){
  const view=await hands.repository.openComposition(hands.compositionId);
  const cards=new Map<string,DeskCard>((view?.cards??[]).map(card=>[card.objectId,card]));
  const versions=new Map<string,number>(),edges=new Map<string,string[]>(),claims:string[]=[];
  const made:Tie[]=[],already:Tie[]=[],kept:string[]=[];
  for(const tie of wanted){
    const from=await hands.repository.loadEntity(world,tie.from.objectId);
    if(!from||from.lifecycle!=="active")throw Error(`${tie.from.label} is no longer there`);
    const type=relationshipTypeFor(said(tie.kind)),kind=kindOf(tie.kind);
    if(from.links.some(link=>link.other.objectId===tie.to.objectId&&kindOf(link.claimKind)===kind&&(link.direction==="out"||type?.symmetric))){already.push(tie);continue;}
    // Someone can be in one place, or loyal to one power, at a time. Changing that is the GM's to accept.
    const standing=type?.cardinality==="one"?from.claims.find(claim=>kindOf(claim.claimKind)===kind):undefined;
    if(standing){kept.push(`${tie.from.label}, ${type!.label}: ${standing.value}`);continue;}
    const card=cards.get(tie.from.objectId),drawn=card&&cards.has(tie.to.objectId);
    const version=card?versions.get(card.cardId)??card.cardVersion:0;
    const saved=await hands.repository.setClaim({subjectId:tie.from.objectId,claimId:asClaimId(randomUUID()),claimKind:said(tie.kind),
      value:tie.to.label,objectValue:tie.to.objectId,author:"librarian",
      ...(drawn?{boardProjection:{compositionId:hands.compositionId,cardId:card.cardId,observedCardVersion:version}}:{})});
    if(saved.state!=="ok")throw Error(`${tie.from.label} and ${tie.to.label} could not be joined`);
    claims.push(saved.data.id);
    if(drawn){
      versions.set(card.cardId,version+1);
      edges.set(card.cardId,[...(edges.get(card.cardId)??[]),saved.data.relationshipId??saved.data.id]);
    }
    made.push(tie);
  }
  const ties:Ties={claims,cards:[...edges].map(([id,list])=>({id,version:versions.get(id)!,edges:list}))};
  return {made,already,kept,ties};
}

/** Two lots of ties from one step, the second drawn after the first. */
export const both=(first:Ties,second:Ties):Ties=>({claims:[...first.claims,...second.claims],cards:[...new Set([...second.cards,...first.cards].map(card=>card.id))].map(id=>{
  const at=[first,second].flatMap(ties=>ties.cards.filter(card=>card.id===id));
  return {id,version:at.at(-1)!.version,edges:at.flatMap(card=>card.edges)};
})});

/** Take away ties a request added. One the GM has since settled or reworded stops the undo. */
export async function untie(tx:TransactionSql,world:WorldId,{claims,cards}:Ties,moved:Moved){
  for(const card of cards){
    const [row]=await tx<{version:number}[]>`update composition_items i set version=i.version+1,
        presentation=jsonb_set(i.presentation,'{semanticEdges}',coalesce(i.presentation->'semanticEdges','[]'::jsonb)-${card.edges as string[]}::text[])
      from compositions c where c.id=i.composition_id and c.world_id=${world} and i.id=${card.id} and i.lifecycle='active' returning i.version`;
    // Only follow the card's version while nobody else has moved it on.
    if(row&&row.version-1===(moved.cards.get(card.id)??card.version))moved.cards.set(card.id,row.version);
  }
  await forget(tx,world,claims);
}
export async function forget(tx:TransactionSql,world:WorldId,claims:readonly string[]){
  if(!claims.length)return;
  const [changed]=await tx`select 1 from claims c join world_objects o on o.id=c.subject_id where o.world_id=${world}
    and c.id=any(${claims as string[]}::uuid[]) and c.lifecycle in ('active','ended') and (c.version<>1 or c.truth_state<>'pencil') limit 1`;
  if(changed)throw new Kept("Something recorded by this task was changed since. Your changes were preserved.");
  await tx`update claims c set lifecycle='archived',version=c.version+1 from world_objects o where o.id=c.subject_id and o.world_id=${world}
    and c.id=any(${claims as string[]}::uuid[]) and c.lifecycle='active'`;
}

export function connectTool(hands:Hands,world:WorldId):LibrarianTool{
  return {name:"connect",writes:true,note:input=>`Connecting ${Array.isArray(input.ties)?input.ties.length:"some"} things`,
    description:"Join cited records to each other, many at once: who knows, serves, hunts or lives near whom. Each tie is pencil, can be followed from both ends, and is drawn between their cards. Only adds. Anything already recorded stays; use assert to propose changing it.",
    schema:{type:"object",additionalProperties:false,required:["ties"],properties:{ties:{type:"array",minItems:1,maxItems:40,items:{type:"object",additionalProperties:false,required:["from","kind","to"],properties:{
      from:{type:"integer",description:"Citation number"},
      kind:{type:"string",maxLength:60,description:"Read as a sentence: from, kind, to. Prefer one of: "+RELATIONSHIP_TYPES.filter(type=>type.key!=="located-at").map(type=>type.label).join(", ")+". Otherwise two or three plain words, such as is hiding from."},
      to:{type:"integer",description:"Citation number"}
    }}}}},
    async run(input){
      const rows=Array.isArray(input.ties)?input.ties.slice(0,40) as Record<string,unknown>[]:[];
      if(!rows.length)return {told:"Name at least one pair to join."};
      const wanted:Tie[]=[];
      for(const row of rows){
        const from=hands.catalogue.resolve(row?.from),to=hands.catalogue.resolve(row?.to),kind=typeof row?.kind==="string"?row.kind.trim().slice(0,60):"";
        if(!from||!to)throw Error("One of those numbers is not something you were shown. Search first");
        if(!kind)throw Error("Every tie needs a kind");
        if(from.objectId!==to.objectId)wanted.push({from,to,kind});
      }
      const {made,already,kept,ties}=await drawTies(hands,world,wanted);
      const rest=[already.length?`${already.length} already joined`:"",kept.length?`Left as recorded: ${kept.join("; ")}`:""].filter(Boolean).join(". ");
      if(!made.length)return {told:`Nothing new to join. ${rest}.`,already:true};
      const touched=new Set(made.flatMap(tie=>[tie.from.objectId,tie.to.objectId]));
      const cards=(await hands.repository.openComposition(hands.compositionId))!.cards.filter(card=>touched.has(card.objectId));
      const said=made.map(tie=>`${tie.from.label} ${relationshipTypeFor(tie.kind)?.label??tie.kind} ${tie.to.label}`);
      return {told:`Joined: ${said.join("; ")}.${rest?` ${rest}.`:""}`,
        say:`Connected ${made.length===1?said[0]:`${touched.size} things with ${made.length} ties`} in pencil.${kept.length?` Left as recorded: ${kept.join("; ")}.`:""}`,
        effect:{kind:"cards",cards},ties,reversal:{kind:"tied"}};
    }};
}
