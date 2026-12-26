/** A model that answers each step of a campaign, and a world to make it in. */
import {randomBytes,randomUUID} from "node:crypto";
import {IDEAS,NEXT,WAY,WORLD} from "@/lib/librarian/campaign/samples";
import {SLOTS,type Answer,type Kind,type SlotId} from "@/lib/librarian/campaign/brief";
import {openCampaign} from "@/lib/librarian/campaign/store";
import {openChat} from "@/lib/librarian/chats";
import {resumeJob} from "@/lib/librarian/job";
import type {LibrarianEvent,LibrarianProvider,LibrarianTool,Turn,WireEvent} from "@/lib/librarian/model";
import {beginTask,type Task} from "@/lib/librarian/tasks";
import {runTurn} from "@/lib/librarian/turn";
import {readStory} from "@/lib/story/store";
import {db} from "@/lib/world/db";
import {PostgresDeskRepository} from "@/lib/world/postgres-store";
import {createWorld,ownerDigest} from "@/lib/world/world-access";

export type Use=(name:string,input:Record<string,unknown>)=>Promise<string>;
/**
 * Listens as asked to: puts the wish under its heading, asks as many questions as the
 * tool wants, and fills what is empty at the end. `kind` is what it takes the wish for.
 */
export const listens=(kind:Kind="turn",words?:string)=>async(use:Use,turn:Turn,tools:readonly LibrarianTool[])=>{
  const schema=tools[0]!.schema as {properties:{questions?:{minItems:number;items:{properties:{about:{enum:SlotId[]}}}}}},{questions}=schema.properties,wish=turn.ask.split("\n")[1]!;
  const empty=/still empty: ([^.]+)\./.exec(turn.ask)?.[1]?.split(", ")??[];
  await use("what_i_heard",{kind,reply:"A road nobody has paid for.",
    heard:[...(kind==="none"?[]:[{about:"heart",text:"It turns on a road.",words:words??wish}]),...empty.filter(id=>id!=="none").map(about=>({about,text:`Something for ${SLOTS[about as SlotId].label.toLowerCase()}.`}))],
    ...(questions?{questions:questions.items.properties.about.enum.slice(0,questions.minItems).map(about=>({about,ask:`What about the road, for ${about}?`,options:["First way","Second way","Third way"].map(label=>({label:`${label} ${about}`,means:"It goes differently."}))}))}:{})});
};
/** Answers each step by the tool it is offered. `fail` stops it at a step, once. */
export function writer(answers:Partial<Record<"chat"|"what_i_see"|"what_i_heard"|"world_behind_it"|"way_in"|"next_session"|"ready_session"|"read_back",(use:Use,turn:Turn,tools:readonly LibrarianTool[])=>Promise<void>>>={},fail?:string){
  const turns:{step:string;turn:Turn}[]=[];
  let failed=false;
  const provider={ready:true,name:"openai",model:"test",async *converse(turn:Turn,tools:readonly LibrarianTool[]){
    const events:LibrarianEvent[]=[];
    const use:Use=async(name,input)=>{
      const tool=tools.find(t=>t.name===name);
      if(!tool)return "no tool called "+name;
      const outcome=await tool.run(input,randomUUID());
      if(outcome.effect)events.push({type:"acted",note:outcome.told,effect:outcome.effect});
      return outcome.told;
    };
    const step=["what_i_see","what_i_heard","pitch","world_behind_it","way_in","next_session","ready_session","read_back","leave_item"].find(name=>tools.some(t=>t.name===name))??"chat";
    turns.push({step,turn});
    if(fail===step&&!failed){failed=true;yield {type:"failed",message:"The Librarian stopped mid-sentence."};return;}
    if(step==="what_i_see")await (answers.what_i_see??(u=>u("what_i_see",{pictures:turn.pictures!.map((_,i)=>({picture:i+1,seen:"A wall with a gap in it.",map:false,landmarks:[]}))})))(use,turn,tools);
    else if(step==="what_i_heard")await (answers.what_i_heard??listens())(use,turn,tools);
    else if(step==="pitch")await use("pitch",{pitches:IDEAS});
    else if(step==="world_behind_it")await (answers.world_behind_it??(u=>u("world_behind_it",WORLD)))(use,turn,tools);
    else if(step==="way_in")await (answers.way_in??(u=>u("way_in",WAY)))(use,turn,tools);
    else if(step==="next_session")await (answers.next_session??(u=>u("next_session",NEXT)))(use,turn,tools);
    else if(step==="ready_session"||step==="read_back")await answers[step]?.(use,turn,tools);
    else if(step==="leave_item"){
      // Writing up a place names the people in it, which must not count as a change to them.
      const here=[...turn.ask.matchAll(/\[(\d+)\] ([^:\n]+):/g)].filter(m=>WORLD.people.some(p=>p.name===m[2])).map(m=>Number(m[1]));
      for(const [,line] of turn.ask.matchAll(/^\d+\. NOW · .+\n {3}(\[.+)$/gm)){
        const [,n,name]=/^\[(\d+)\] ([^:]+):/.exec(line!)!;
        const place=[...WORLD.places,...NEXT.places,{name:"The ford"}].some(p=>p.name===name);
        for(let twice=0;twice<2;twice++)await use(place?"build_place":"build_character",place?{subject:Number(n),narrative:`${name}, in full.`,secrets:"What only the GM knows.",here}:{subject:Number(n),narrative:`${name}, in full.`,goals:"What they want.",template:"relic-character"});
      }
    }else await answers.chat?.(use,turn,tools);
    yield* events;
    yield {type:"done",body:"Ready."};
  }} as unknown as LibrarianProvider;
  return {provider,turns};
}
/** The steps taken, in order. One that was asked for again counts once. */
export const stepsOf=(turns:readonly {step:string}[])=>turns.map(t=>t.step).filter((step,i,all)=>step!==all[i-1]);
export async function scene(){
  const token=randomBytes(32).toString("hex"),owner=ownerDigest(token)!,world=await createWorld(db(),token,"Orrin");
  const repository=PostgresDeskRepository.open(db()),{compositionId}=await repository.openDesk(world),chat=(await openChat(world)).id;
  const vantage={compositionId,focusCardId:null,selectedCardIds:[],here:null,sessionId:null};
  async function say(provider:LibrarianProvider,ask:string,options:{mode?:Task["mode"];resume?:string;answers?:readonly Answer[];selected?:readonly string[]}={}){
    const resume=options.resume?await resumeJob(world,owner,options.resume,compositionId):null;
    const task:Task={id:options.resume??randomUUID(),owner,world,mode:resume?.mode??options.mode??"auto"};
    if(!resume)await beginTask(task,compositionId,ask);
    const events:WireEvent[]=[];
    for await(const event of (await runTurn({repository,provider,vantage:{...vantage,selectedCardIds:options.selected??[]},ask,task,resume,chat,...(options.answers?{answers:options.answers}:{})}))!)events.push(event);
    await db()`update librarian_tasks set status='finished' where id=${task.id} and status='running'`;
    return {task,events,body:events.flatMap(e=>e.type==="done"?[e.body]:e.type==="failed"?["failed: "+e.message]:[])[0]??""};
  }
  const cards=async()=>(await repository.openDesk(world)).cards,story=async()=>(await readStory(db(),world,"")).doc;
  return {world,owner,repository,chat,say,cards,story,open:()=>openCampaign(db(),world,chat)};
}
export const begin=(input:Record<string,unknown>={})=>({chat:async(use:Use)=>{await use("start_campaign",{just_build:false,...input});}});

