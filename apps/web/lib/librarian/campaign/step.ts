/** One step of making a campaign: one question to the model, answered by one tool. */
import type {CompositionId,DeskCard,Prep,WorldId} from "@/lib/world/model";
import type {Catalogue} from "../context";
import type {Known} from "../invention/invention";
import type {Job} from "../job";
import type {LibrarianEvent,LibrarianProvider,LibrarianTool,Turn} from "../model";
import {quickest,type Pace} from "../models";
import type {Task} from "../tasks";
import type {Campaign} from "./store";

const effect={kind:"plan"} as const;
export type Work=Readonly<{
  provider:LibrarianProvider;turn:Turn;world:WorldId;composition:CompositionId;task:Task;chat?:string;campaign:Campaign|null;/** The one being played, when there is one. */running?:Campaign|null;
  /** The cards on the table, and those the GM has picked out. */
  cards:readonly DeskCard[];selected:readonly string[];
  /** Every tool this screen offers, as the checklist uses them, and all of Relic's own for laying the plan down. */
  tools:readonly LibrarianTool[];own:readonly LibrarianTool[];sources:Catalogue;known:Known;/** How the GM likes to work. */notes:string;
  /** The world as it stands, without anything dealt. */brief:string;settled:string;goal:string;job?:Job|null;/** Another session of this world, in full. */openPrep?:(composition:string)=>Promise<Prep|null>;
  dealt?:(round:number)=>string;reads?:(tools:readonly LibrarianTool[])=>readonly LibrarianTool[];
}>;

const pace=(turn:Turn,room:number):Pace=>({...turn.pace,effort:turn.pace?.effort??"medium",maxOutput:turn.pace?.maxOutput??room,lookups:4});
export class Unfinished extends Error {}
/**
 * One step, answered by one tool. `take` keeps what came and says what is still
 * missing; the model is asked for that alone, twice at most, and then what there is will do.
 */
export async function* step(work:Work,{name,soul,ask,schema,room,take,talk,pictures}:{name:string;soul:string;ask:string;schema:Record<string,unknown>;room:number;/** Short back-and-forth with the GM waiting: the quickest model, unless they chose one. */talk?:true;pictures?:Turn["pictures"];take:(input:Record<string,unknown>)=>readonly string[]}):AsyncGenerator<LibrarianEvent,void>{
  let finished=false,came=false,tries=0,failure="",wanting="";
  const tool:LibrarianTool={name,writes:false,note:()=>"Writing it down",description:"Hand over the finished work, all of it, in one call.",schema,
    async run(input){
      const missing=take(input);
      came=true;
      if(!missing.length||tries++>=2){finished=true;return {told:"Thank you. That is everything.",effect};}
      wanting=missing.slice(0,12).join(" ");
      return {again:true,told:`Kept so far. ${wanting} Call ${name} once more with only the parts that change. Give each row you change whole, under the same name or title. Everything else stays as it is.`};
    }};
  // Only the parts that change come back, so the second call may leave the rest out.
  const loose={...tool,schema:{...schema,required:[]}};
  // Told what is missing, a model sometimes stops instead of answering. It is asked afresh, once.
  for(let round=0;round<2&&(!round||came&&!finished&&!failure);round++)for await(const event of work.provider.converse({...work.turn,history:[],soul:soul+work.notes,brief:work.brief,ask:round?`${ask}\n\nYou have handed this over once and it is kept. ${wanting} Call ${name} with only the parts that change.`:ask,...(pictures?.length?{pictures}:{}),pace:talk?{...pace(work.turn,room),model:work.turn.pace?.model??quickest(work.provider.name)}:pace(work.turn,room)},[loose])){
    if(event.type==="spent")yield event;
    if(event.type==="failed")failure=event.message;
    if(finished)break;
  }
  work.turn.signal?.throwIfAborted();
  if(!came)throw new Unfinished(failure||"The Librarian stopped before this was written.");
}
