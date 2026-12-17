import type {LibrarianEvent,LibrarianProvider,LibrarianTool,Turn} from "./model";

// A successful write can still be followed by an invented claim (for
// example, that a ready session is live). Report what the tools confirmed.
// Keep ordinary questions and creative writing on the normal streaming path.
export async function* taskResponse(provider:LibrarianProvider,turn:Turn,tools:readonly LibrarianTool[]):AsyncIterable<LibrarianEvent>{
  const receipts:string[]=[];
  let proposals=0;
  const checked=tools.map((tool):LibrarianTool=>!tool.writes?tool:{
    ...tool,
    async run(input,callId){
      try{
        const outcome=await tool.run(input,callId);
        // Proposals are counted, not repeated: one line says how many wait in Review.
        if(outcome.told.startsWith("Proposed for GM review."))proposals++;
        else receipts.push(outcome.told);
        return outcome;
      }catch(error){
        receipts.push("Could not confirm this operation. Check Review before retrying.");
        throw error;
      }
    }
  });
  const wrote=()=>receipts.length>0||proposals>0;
  const summary=()=>[...receipts,...(proposals?[proposals===1
    ?"1 proposal is waiting in Review. Nothing changes until you accept it."
    :proposals+" proposals are waiting in Review. Nothing changes until you accept them."]:[])].join("\n\n");
  const interrupted=():LibrarianEvent=>({type:"done",body:"The reply was interrupted. Check Review before retrying.\n\n"+summary()});
  try{
    for await(const event of provider.converse(turn,checked)){
      if(turn.signal?.aborted)return;
      if(event.type==="failed"){
        if(wrote())yield interrupted();
        else yield event;
        return;
      }
      if(event.type==="done"){
        yield wrote()?{type:"done",body:summary()}:event;
        return;
      }
      if(wrote()&&event.type==="text")continue;
      yield event;
    }
  }catch(error){
    if(!wrote()||turn.signal?.aborted)throw error;
  }
  if(wrote()&&!turn.signal?.aborted)yield interrupted();
}
