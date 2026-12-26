"use client";
import {useRouter} from "next/navigation";
import {Librarian} from "@/components/desk/librarian";
import type {WorkspaceCarriageDefinition} from "@/components/workspace/workspace-shell";
import type {Workspace,SessionId} from "@/lib/world/model";
import type {Effect,Vantage} from "@/lib/librarian/model";

/** The Desk remains the landing place for new cards outside a board. */
export function useStoryCarriage(workspace:Workspace,story:NonNullable<Vantage["story"]>,label?:string,sessionId?:SessionId,canvas?:{
  /** The session being played, so the Librarian works as it does on Stage. */
  playing?:string;
  /** Words to begin the next request with. */
  opener?:{text:string;send?:boolean}|null;
  /** Moves on when the canvas decided something the Librarian should know about. */
  pulse?:number;
  onEffect?:(effect:Effect)=>void;
  onChanged?:()=>void;
}):WorkspaceCarriageDefinition|undefined{
  const router=useRouter();
  const desk=workspace.compositions.find(c=>c.kind==="desk");
  if(!desk)return;
  return {
    id:"librarian",label:"Librarian",title:"Librarian",variant:"librarian",defaultWidth:352,
    render:carriage=><Librarian carriage={carriage} open={carriage.open}
      onOpenChange={open=>{if(!open)carriage.onCollapse()}}
      compositionId={desk.compositionId} compositionName={story.view==="story"?"Story":"Settlement"}
      sessionId={sessionId} sessionLabel={canvas?.playing??(sessionId?"Settlement":undefined)} staging={!!canvas?.playing}
      story={story} focusCardId={null} focusLabel={label??null} selectedCardIds={[]}
      onFollowSource={ref=>router.push("/?library="+encodeURIComponent(ref.label))}
      here={()=>null} opener={canvas?.opener} pulse={canvas?.pulse} onChanged={canvas?.onChanged}
      onActed={effect=>{canvas?.onEffect?.(effect);if(effect.kind!=="attend")router.refresh()}}/>
  };
}
