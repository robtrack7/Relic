import type {LibrarianEvent,LibrarianProvider,LibrarianTool,Turn} from "./model";

// A successful write can still be followed by an invented claim (for
// example, that a ready session is live). Report what the tools confirmed.
// Keep ordinary questions and creative writing on the normal streaming path.
export async function* taskResponse(provider:LibrarianProvider,turn:Turn,tools:readonly LibrarianTool[]):AsyncIterable<LibrarianEvent>{
  const receipts:string[]=[];
  const checked=tools.map((tool):LibrarianTool=>!tool.writes?tool:{
    ...tool,
    async run(input,callId){
      try{
        const outcome=await tool.run(input,callId);
        receipts.push(outcome.told.startsWith("Proposed for GM review.")
          ?"Awaiting your approval in Recent work. This proposal is still a draft."
          :outcome.told);
        return outcome;
      }catch(error){
        receipts.push("Could not confirm this operation. Check Recent work before retrying.");
        throw error;
      }
    }
  });
  const summary=()=>receipts.join("\n\n");
  const interrupted=():LibrarianEvent=>({type:"done",body:"The reply was interrupted. Check Recent work before retrying.\n\n"+summary()});
  try{
    for await(const event of provider.converse(turn,checked)){
      if(turn.signal?.aborted)return;
      if(event.type==="failed"){
        if(receipts.length)yield interrupted();
        else yield event;
        return;
      }
      if(event.type==="done"){
        yield receipts.length?{type:"done",body:summary()}:event;
        return;
      }
      if(receipts.length&&event.type==="text")continue;
      yield event;
    }
  }catch(error){
    if(!receipts.length||turn.signal?.aborted)throw error;
  }
  if(receipts.length&&!turn.signal?.aborted)yield interrupted();
}
