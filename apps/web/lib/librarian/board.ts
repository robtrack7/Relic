/** A new board for a subject, with the things that belong on it already laid out. */
import {randomUUID} from "node:crypto";
import {columnsAt} from "@/lib/desk/arrange";
import {asCardId,asCompositionId,type DeskCard,type ObjectRef,type WorldId} from "@/lib/world/model";
import {columnsBy,type Hands} from "./hands";
import type {LibrarianTool} from "./model";

/** People, then places, then groups, then everything else, so every board reads the same way. */
const ORDER=["character","creature","place","location","faction","organisation","artifact","item","thread","note"];
const rank=(kind:string)=>{const i=ORDER.indexOf(kind);return i<0?ORDER.length:i;};

export function boardTool(hands:Hands,world:WorldId):LibrarianTool{
  return {name:"make_board",writes:true,note:input=>`Making the board ${typeof input.name==="string"?input.name:""}`.trim(),
    description:"Make a new board about one subject (a faction, a place, a mystery, a session) and lay out cited records on it, in columns by kind or by an attribute. Everything on it is referenced, never copied. Search first so every record is cited. The GM opens it from Boards.",
    schema:{type:"object",additionalProperties:false,properties:{
      name:{type:"string",maxLength:80,description:"What the board is about, as the GM would name it"},
      subjects:{type:"array",items:{type:"integer"},maxItems:40,description:"Citation numbers of records to put on it"},
      by:{type:"string",maxLength:40,description:"Optional. An attribute to make the columns from instead of kind, such as allegiance or location"}
    },required:["name","subjects"]},
    async run(input){
      const name=typeof input.name==="string"?input.name.trim().slice(0,80):"";
      if(!name)return {told:"Name the board."};
      const nums=Array.isArray(input.subjects)?input.subjects.filter((n):n is number=>typeof n==="number"):[];
      const refs=nums.map(n=>hands.catalogue.resolve(n)).filter((r):r is ObjectRef=>!!r);
      if(refs.length!==nums.length)return {told:"One of those isn’t a record you have a citation for. Search first."};
      const unique=[...new Map(refs.map(r=>[r.objectId,r])).values()];
      const groups=new Map<string,ObjectRef[]>();
      for(const ref of unique){const kind=ref.kind??"note";groups.set(kind,[...(groups.get(kind)??[]),ref]);}
      const ordered=[...groups.entries()].sort(([a],[b])=>rank(a)-rank(b)||a.localeCompare(b));
      const spots=columnsAt(ordered.map(([,g])=>g.length),{x:0,y:0});
      const compositionId=asCompositionId(randomUUID());
      const board=await hands.repository.createBoard({worldId:world,compositionId,name});
      const by=typeof input.by==="string"&&input.by.trim().toLowerCase()!=="kind"?input.by.trim().toLowerCase():"";
      let cards:readonly DeskCard[]=[],columns="";
      if(unique.length){
        const placed=await hands.repository.referenceObjects({compositionId:board.compositionId,
          placements:ordered.flatMap(([,g])=>g).map((ref,i)=>({cardId:asCardId(randomUUID()),objectId:ref.objectId,layout:spots[i]!}))});
        if(placed.state!=="ok")throw Error("Board placement failed");
        cards=placed.data;
        // What is recorded about each record arrives with its card, so attribute columns are laid out once they are here.
        const sorted=by?columnsBy(cards,by):[];
        if(sorted.some(([value])=>value!=="Unknown")){
          const at=columnsAt(sorted.map(([,g])=>g.length),{x:0,y:0});
          const moved=await hands.repository.moveCards({compositionId:board.compositionId,bringToFront:false,
            moves:sorted.flatMap(([,g])=>g).map((card,i)=>({cardId:card.cardId,x:at[i]!.x,y:at[i]!.y,observedCardVersion:card.cardVersion}))});
          if(moved.state!=="ok")throw Error("Board layout failed");
          cards=moved.data;columns=`, in columns by ${by}: ${sorted.map(([value])=>value).join(", ")}`;
        }else if(by)columns=`, in columns by kind because no ${by} is recorded for them`;
      }
      return {told:`Made the board “${name}” with ${unique.length} ${unique.length===1?"record":"records"}${columns}.`,
        effect:{kind:"board",boardId:board.compositionId,name},
        reversal:{kind:"board",id:board.compositionId,cards:cards.map(c=>({id:c.cardId,version:c.cardVersion}))}};
    }};
}
