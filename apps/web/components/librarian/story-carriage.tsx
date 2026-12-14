"use client";
import {useRouter} from "next/navigation";
import {Librarian} from "@/components/desk/librarian";
import type {WorkspaceCarriageDefinition} from "@/components/workspace/workspace-shell";
import type {Workspace,SessionId} from "@/lib/world/model";
import type {Vantage} from "@/lib/librarian/model";

/** The Desk remains the landing place for new cards outside a board. */
export function useStoryCarriage(workspace:Workspace,story:NonNullable<Vantage["story"]>,label?:string,sessionId?:SessionId):WorkspaceCarriageDefinition|undefined{
  const router=useRouter();
  const desk=workspace.compositions.find(c=>c.kind==="desk");
  if(!desk)return;
  return {
    id:"librarian",label:"Librarian",title:"Librarian",variant:"librarian",defaultWidth:352,
    render:carriage=><Librarian carriage={carriage} open={carriage.open}
      onOpenChange={open=>{if(!open)carriage.onCollapse()}}
      compositionId={desk.compositionId} compositionName={story.view+" · new cards on Desk"}
      sessionId={sessionId} sessionLabel={sessionId?"Settlement":undefined}
      story={story} focusCardId={null} focusLabel={label??null} selectedCardIds={[]}
      onFollowSource={ref=>router.push("/?library="+encodeURIComponent(ref.label))}
      here={()=>null} onActed={effect=>{if(effect.kind!=="attend")router.refresh()}}/>
  };
}
