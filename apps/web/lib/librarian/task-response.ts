import type {LibrarianEvent,LibrarianProvider,LibrarianTool,Turn} from "./model";

// A successful write can still be followed by an invented claim (for
// example, that a ready session is live). Report what the tools confirmed.
// Keep ordinary questions and creative writing on the normal streaming path.
export async function* taskResponse(provider:LibrarianProvider,turn:Turn,tools:readonly LibrarianTool[]):AsyncIterable<LibrarianEvent>{
  const receipts:{text:string;of:string[];failed?:boolean;idle?:boolean}[]=[];
  let proposals=0;
  const checked=tools.map((tool):LibrarianTool=>!tool.writes?tool:{
    ...tool,
    async run(input,callId){
      // The same work, tried again: only how it ended is worth the GM's time.
      // A retry may name the record where the first try cited it, so either one matching is enough.
      const of=[input.name,input.subject].filter(v=>v!==undefined).map(v=>tool.name+"·"+String(v).toLowerCase());
      if(!of.length)of.push(tool.name+"·");
      const note=(text:string,failed?:boolean,idle?:boolean)=>{
        for(let i=receipts.length-1;i>=0;i--)if(receipts[i]!.failed&&receipts[i]!.of.some(o=>of.includes(o)))receipts.splice(i,1);
        receipts.push({text,of,failed,idle});
      };
      try{
        const outcome=await tool.run(input,callId);
        if(outcome.again)return outcome;
        // Proposals are counted, not repeated: one line says how many wait in Review.
        if(outcome.say)note(outcome.say,outcome.failed);
        else if(outcome.told.startsWith("Proposed for GM review."))proposals++;
        // A call that changed nothing is worth saying only if it was never put right.
        else note(outcome.told,outcome.failed||!outcome.effect&&!outcome.already&&!outcome.conflict&&!outcome.reviewTitles,outcome.already);
        return outcome;
      }catch(error){
        note("That may not have been saved. Look in Review before you try again.");
        throw error;
      }
    }
  });
  const wrote=()=>receipts.length>0||proposals>0;
  const summary=()=>[
    // "Already here" answers a question. After real work it is only noise.
    ...receipts.filter((r,_,all)=>!r.idle||all.every(x=>x.idle)).map(r=>r.text),...(proposals?[proposals===1
    ?"1 suggestion is waiting in Review. Nothing changes until you accept it."
    :proposals+" suggestions are waiting in Review. Nothing changes until you accept them."]:[])].join("\n\n");
  const interrupted=():LibrarianEvent=>({type:"done",body:"The reply was cut off. Look in Review to see what was done.\n\n"+summary()});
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
