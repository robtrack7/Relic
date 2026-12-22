// @vitest-environment node
import {randomBytes,randomUUID} from "node:crypto";
import {afterAll,describe,expect,it} from "vitest";
import {catalogue} from "@/lib/librarian/context";
import {closeJob,currentJob,resumeJob} from "@/lib/librarian/job";
import type {LibrarianEvent,LibrarianProvider,LibrarianTool,Turn,WireEvent} from "@/lib/librarian/model";
import {applyStep,beginTask,cancelTask,recentSteps,taskTools,undoTask,type Task} from "@/lib/librarian/tasks";
import {runTurn} from "@/lib/librarian/turn";
import {ringAt,webAt} from "@/lib/desk/arrange";
import {rectsIntersect,type Rect} from "@/lib/desk/viewport";
import {closeDb,db} from "@/lib/world/db";
import {PostgresDeskRepository} from "@/lib/world/postgres-store";
import {createWorld,ownerDigest} from "@/lib/world/world-access";
import {MEMORY_REPOSITORY} from "./support";
afterAll(closeDb);

type Use=(name:string,input:Record<string,unknown>)=>Promise<string>;
type Round=(use:Use,turn:Turn)=>Promise<void|"failed">;
/** One function per conversation, so a test can answer each hand-over in turn. */
function rounds(...script:Round[]){
  const asked:Turn[]=[];
  const provider:LibrarianProvider={ready:true,name:"openai",model:"test",async *converse(turn:Turn,tools:readonly LibrarianTool[]){
    asked.push(turn);
    const events:LibrarianEvent[]=[];
    const use:Use=async(name,input)=>{
      const tool=tools.find(t=>t.name===name);
      if(!tool)return "no tool called "+name;
      const outcome=await tool.run(input,randomUUID());
      if(outcome.effect)events.push({type:"acted",note:outcome.told,effect:outcome.effect});
      return outcome.told;
    };
    const ended=await script[asked.length-1]?.(use,turn);
    yield* events;
    yield {type:"spent",spend:{provider:"openai",model:"gpt-5.6-luna",input:1000,output:100,cacheRead:0,cacheWrite:0}};
    if(ended==="failed"){yield {type:"failed",message:"The Librarian stopped mid-sentence."};return;}
    yield {type:"done",body:"Ready."};
  }} as LibrarianProvider;
  return {provider,asked};
}
async function scene(){
  const token=randomBytes(32).toString("hex"),owner=ownerDigest(token)!,world=await createWorld(db(),token,"Millwater");
  const repository=PostgresDeskRepository.open(db()),{compositionId}=await repository.openDesk(world);
  const vantage={compositionId,focusCardId:null,selectedCardIds:[],here:null,sessionId:null};
  async function run(provider:LibrarianProvider,options:{task?:Task;resume?:Awaited<ReturnType<typeof resumeJob>>;ask?:string}={}){
    const task=options.task??{id:randomUUID(),owner,world,mode:"auto" as const};
    if(!options.resume)await beginTask(task,compositionId,options.ask??"Build the drowned mill");
    const events:WireEvent[]=[];
    for await(const event of (await runTurn({repository,provider,vantage,ask:options.ask??"Build the drowned mill",task,resume:options.resume}))!)events.push(event);
    await db()`update librarian_tasks set status='finished' where id=${task.id} and status='running'`;
    return {task,events,body:events.flatMap(e=>e.type==="done"?[e.body]:[])[0]};
  }
  async function hands(){
    const task:Task={id:randomUUID(),owner,world,mode:"auto"},cite=catalogue();
    await beginTask(task,compositionId,"By hand");
    const tools=taskTools({compositionId,repository,catalogue:cite,here:null,prep:null},task);
    return {task,cite,use:(name:string,input:Record<string,unknown>)=>tools.find(t=>t.name===name)!.run(input,randomUUID()),
      n:(label:string)=>cite.sources().findIndex(r=>r.label===label)+1};
  }
  const cards=async()=>(await repository.openDesk(world)).cards;
  return {owner,world,repository,compositionId,run,hands,cards,card:async(name:string)=>(await cards()).find(c=>c.representation?.label===name)!};
}
const place=(name:string,more:Record<string,unknown>={})=>({name,narrative:name+" stands in dark water.",...more});
const numbered=(turn:Turn,label:string)=>Number(new RegExp(`\\[(\\d+)\\] ${label}`).exec(turn.ask)![1]);

describe.skipIf(MEMORY_REPOSITORY)("a request with several parts",()=>{
  it("keeps handing over what is left until every item has saved work, and one undo takes it all back",async()=>{
    const {world,owner,run,cards,card}=await scene();
    const {provider,asked}=rounds(
      async use=>{await use("outline",{items:["The Drowned Mill","The Wheel Pit","The Grain Loft","The Widow Harl","Join the people to the rooms"]});},
      async use=>{
        await use("build_place",place("The Drowned Mill",{atmosphere:"Grain rots.",finishes:[1]}));
        // Said nothing about which item this was. Its name is enough.
        await use("build_place",place("The Wheel Pit"));
      },
      async (use,turn)=>{
        expect(turn.ask).toMatch(/3\. NOW · The Grain Loft/);
        expect(turn.ask).toMatch(/1\. done · The Drowned Mill/);
        await use("build_place",place("The Grain Loft",{within:numbered(turn,"The Drowned Mill"),exits:[numbered(turn,"The Wheel Pit")],finishes:[3]}));
        await use("build_character",{name:"The Widow Harl",narrative:"She keeps the lamps.",finishes:[4]});
      },
      async (use,turn)=>{await use("connect",{ties:[{from:numbered(turn,"The Widow Harl"),kind:"protects",to:numbered(turn,"The Grain Loft")}],finishes:[5]});}
    );
    const {task,events,body}=await run(provider);
    expect(asked).toHaveLength(4);
    expect(asked[1]!.pace).toMatchObject({effort:"medium",maxOutput:24000});
    expect(body).toContain("All 5 done.");
    expect(body).toMatch(/The Drowned Mill \[\d+\]/);
    expect(events.filter(e=>e.type==="job").at(-1)).toMatchObject({job:{running:false,items:[1,2,3,4,5].map(()=>({status:"done"}))}});
    expect(await currentJob(world,(await scene()).compositionId)).toBeNull();
    const loft=await card("The Grain Loft");
    expect(loft.links.map(l=>[l.claimKind,l.direction,l.other.label]).sort()).toEqual([
      ["adjacent-to","out","The Wheel Pit"],["location","out","The Drowned Mill"],["protects","in","The Widow Harl"]]);
    // Laid out together at the end, with room for the pictures still to come.
    apart((await cards()).map(c=>({...c.layout,height:Math.max(c.layout.height,250)})));
    // Both on the board, so the ties are drawn there.
    expect(loft.presentation?.semanticEdges).toHaveLength(2);
    expect((await undoTask(world,owner,task.id)).told).toMatch(/is undone/);
    expect(await cards()).toHaveLength(0);
  });

  it("keeps work the GM changed since, and undoes nothing",async()=>{
    const {world,owner,run,cards,card,repository}=await scene();
    const {provider}=rounds(async use=>{await use("outline",{items:["The Drowned Mill","The Wheel Pit"]});},async use=>{
      await use("build_place",place("The Drowned Mill",{finishes:[1]}));await use("build_place",place("The Wheel Pit",{finishes:[2]}));});
    const {task}=await run(provider);
    const mill=(await repository.loadEntity(world,(await card("The Drowned Mill")).objectId))!;
    await repository.saveEntityDocument({worldId:world,objectId:mill.objectId,observedVersion:mill.document.version,document:{...mill.document,blocks:mill.document.blocks.map((b,i)=>i?b:{...b,title:"Mine"})}});
    expect((await undoTask(world,owner,task.id)).told).toMatch(/nothing was undone/);
    expect(await cards()).toHaveLength(2);
  });

  it("leaves an item out after three tries, the last on its own, and finishes the rest",async()=>{
    const {run}=await scene();
    const {provider,asked}=rounds(async use=>{await use("outline",{items:["The Drowned Mill","Something impossible","The lost charter"]});},
      async use=>{await use("build_place",place("The Drowned Mill",{finishes:[1]}));await use("leave_item",{item:3,why:"The charter is already in the chapel."});});
    const {body}=await run(provider);
    expect(asked).toHaveLength(5);
    expect(asked.at(-1)!.ask).toMatch(/2\. NOW · Something impossible/);
    expect(body).toContain("Finished, apart from 2 items.");
    expect(body).toContain("The lost charter: The charter is already in the chapel.");
    expect(body).toContain("Something impossible: The Librarian could not finish this.");
  });

  it("stops when the GM says so, keeps what is saved, and continues as the same request",async()=>{
    const {world,owner,run,cards,compositionId}=await scene();
    const task:Task={id:randomUUID(),owner,world,mode:"auto"},stop=new AbortController();
    const first=rounds(async use=>{await use("outline",{items:["The Drowned Mill","The Wheel Pit"]});},
      async use=>{await use("build_place",place("The Drowned Mill",{finishes:[1]}));await cancelTask(world,owner,task.id);stop.abort();});
    const stopped=await run(first.provider,{task:{...task,signal:stop.signal}});
    expect(stopped.body).toMatch(/^Stopped\. 1 of 2 done\.[\s\S]*Press Continue/);
    const left=await currentJob(world,compositionId);
    expect(left).toMatchObject({task:task.id,running:false,items:[{status:"done"},{status:"open"}]});
    expect(await resumeJob(world,"someone else",task.id,compositionId)).toBeNull();
    const resume=await resumeJob(world,owner,task.id,compositionId);
    expect(resume).toMatchObject({goal:"Build the drowned mill",mode:"auto"});
    expect(await resumeJob(world,owner,task.id,compositionId)).toBeNull();
    const second=rounds(async (use,turn)=>{
      expect(turn.ask).toMatch(/2\. NOW · The Wheel Pit/);
      await use("build_place",place("The Wheel Pit",{within:numbered(turn,"The Drowned Mill"),finishes:[2]}));
    });
    expect((await run(second.provider,{task,resume,ask:"Continue"})).body).toContain("All 2 done.");
    expect(await cards()).toHaveLength(2);
    expect((await undoTask(world,owner,task.id)).told).toMatch(/is undone/);
    expect(await cards()).toHaveLength(0);
  });

  it("tries again once when the connection drops, then pauses with Continue, or lets the GM leave the rest",async()=>{
    const {world,owner,run,compositionId}=await scene();
    const {provider,asked}=rounds(async use=>{await use("outline",{items:["The Drowned Mill","The Wheel Pit"]});},async()=>"failed",async()=>"failed");
    const {task,body}=await run(provider);
    expect(asked).toHaveLength(3);
    expect(body).toMatch(/0 of 2 done\.[\s\S]*Press Continue/);
    expect(await currentJob(world,compositionId)).toMatchObject({running:false,paused:"The Librarian stopped mid-sentence."});
    expect(await closeJob(world,owner,task.id)).toBe(true);
    expect(await currentJob(world,compositionId)).toBeNull();
  });

  it("joins up whatever was left standing alone, and says what was made that is not a card",async()=>{
    const {run,card}=await scene();
    const {provider,asked}=rounds(async use=>{await use("outline",{items:["The Drowned Mill","The Wheel Pit","The Mill Crown","Where the campaign could go"]});},
      async use=>{await use("build_place",{...place("The Drowned Mill"),finishes:[1]});await use("build_place",{...place("The Wheel Pit",{within:1}),finishes:[2]});await use("capture",{kind:"artifact",name:"The Mill Crown",text:"Black gold under the wheel.",finishes:[3]});},
      async use=>{await use("compose_story",{action:"create",kind:"arc",title:"The rising water",summary:"It climbs.",order:1,finishes:[4]});},
      async (use,turn)=>{
        expect(turn.ask).toMatch(/still stand alone:\n\[\d+\] The Mill Crown \(artifact\): Black gold/);
        expect(turn.ask.split("Everything made:")[0]).not.toContain("The Wheel Pit (place)");
        await use("connect",{ties:[{from:numbered(turn,"The Mill Crown"),kind:"is hidden in",to:numbered(turn,"The Wheel Pit")}]});
        expect(await use("capture",{name:"Another",text:"No."})).toBe("no tool called capture");
      });
    const {body}=await run(provider,{ask:"Build the drowned mill and what is under it"});
    expect(asked).toHaveLength(4);
    expect((await card("The Mill Crown")).links.map(l=>l.other.label)).toEqual(["The Wheel Pit"]);
    expect(body).toContain("Also done: Where the campaign could go.");
  });

  it("counts a room as made when the model gives its parent as the subject",async()=>{
    const {run,cards}=await scene();
    const {provider}=rounds(async use=>{await use("outline",{items:["The Drowned Mill","The Wheel Pit","The Loft"]});},
      async use=>{await use("build_place",place("The Drowned Mill",{finishes:[1]}));await use("build_place",place("The Wheel Pit",{subject:1}));await use("build_place",place("The Loft",{within:1}));});
    const {body}=await run(provider,{ask:"Build the drowned mill"});
    expect(await cards()).toHaveLength(3);
    expect(body).toMatch(/Made in pencil: The Drowned Mill \[\d+\], The Wheel Pit \[\d+\], The Loft/);
    expect(body).not.toContain("Also done");
  });

  it("answers a small request as before, with no checklist",async()=>{
    const {run,world,compositionId}=await scene();
    const {provider,asked}=rounds(async use=>{await use("build_place",place("The Drowned Mill"));});
    const {body,events}=await run(provider);
    expect(asked).toHaveLength(1);
    expect(asked[0]!.pace).toBeUndefined();
    expect(body).toContain("Made The Drowned Mill in pencil");
    expect(events.some(e=>e.type==="job")).toBe(false);
    expect(await currentJob(world,compositionId)).toBeNull();
  });
});

describe.skipIf(MEMORY_REPOSITORY)("places and ties",()=>{
  it("writes a place in full, keeps secrets in GM notes, and asks before rewriting a section",async()=>{
    const {world,repository,hands,card}=await scene();
    const {use}=await hands();
    await use("build_place",place("The Drowned Mill",{atmosphere:"Wet flour.",unique:"The wheel turns upstream.",play:"- Ride the wheel",dangers:"The race.",ways:"- The sluice",secrets:"The miller is below."}));
    const mill=(await repository.loadEntity(world,(await card("The Drowned Mill")).objectId))!;
    expect(mill.document.blocks.filter(b=>b.kind==="text").map(b=>[b.title,b.kind==="text"&&b.role])).toEqual([
      ["Narrative","narrative"],["Atmosphere","custom"],["Only here","custom"],["In play","custom"],["Dangers","custom"],["Ways in and out","custom"],["GM notes","notes"]]);
    await use("build_character",{name:"Harl",narrative:"She keeps the lamps."});
    expect((await use("build_place",place("The Yard",{exits:[2]}))).told).toMatch(/Harl is a character. Only places go in within and exits/);
    // Where a room is comes from the place it belongs to, not from a phrase beside it.
    await use("build_place",place("The Loft",{within:1,facts:[{attribute:"location",value:"Above the wheel"}]}));
    expect((await card("The Loft")).links.map(l=>[l.claimKind,l.other.label])).toEqual([["location","The Drowned Mill"]]);
    expect((await use("build_place",{name:"The Drowned Mill",narrative:"Another."})).told).toMatch(/already exists/);
    const n=1;
    expect((await use("build_place",{subject:n,dangers:"None."})).told).toMatch(/Proposed for GM review/);
  });

  it("joins many things once, and never replaces where someone already is",async()=>{
    const {world,owner,hands,card,repository}=await scene();
    const {use,n,task}=await hands();
    for(const name of ["The Mill","The Quay"])await use("build_place",place(name));
    await use("build_character",{name:"Harl",narrative:"She keeps the lamps."});
    expect((await use("connect",{ties:[{from:n("Harl"),kind:"is located at",to:n("The Mill")},{from:n("The Mill"),kind:"is adjacent to",to:n("The Quay")}]})).say).toMatch(/3 things with 2 ties/);
    const again=await use("connect",{ties:[{from:n("Harl"),kind:"location",to:n("The Quay")},{from:n("The Quay"),kind:"is adjacent to",to:n("The Mill")},{from:n("Harl"),kind:"is hiding from",to:n("The Quay")}]});
    expect(again.told).toMatch(/1 already joined/);
    expect(again.told).toMatch(/Left as recorded: Harl, location: The Mill/);
    expect((await card("Harl")).links.map(l=>l.claimKind).sort()).toEqual(["is hiding from","location"]);
    await db()`update librarian_tasks set status='finished' where id=${task.id}`;
    // Settling a tie makes it the GM's.
    const {claimId}=(await card("Harl")).links[0]!;
    await db()`update claims set version=version+1 where id=${claimId}`;
    expect((await undoTask(world,owner,task.id)).told).toMatch(/nothing was undone/);
    expect((await repository.openDesk(world)).cards).toHaveLength(3);
    await db()`update claims set version=1 where id=${claimId}`;
    expect((await undoTask(world,owner,task.id)).told).toMatch(/is undone/);
  });

  it("puts a replaced fact back when the change to it is undone",async()=>{
    const {world,owner,hands,card}=await scene();
    const first=await hands();
    for(const name of ["The Mill","The Quay"])await first.use("build_place",place(name));
    await first.use("build_character",{name:"Harl",narrative:"She keeps the lamps.",facts:[{attribute:"location",value:"The Mill",about:first.n("The Mill")}]});
    await db()`update librarian_tasks set status='finished' where id=${first.task.id}`;
    const second=await hands();
    second.cite.cite({objectId:(await card("Harl")).objectId,label:"Harl",kind:"character"});
    second.cite.cite({objectId:(await card("The Quay")).objectId,label:"The Quay",kind:"place"});
    await second.use("assert",{subject:1,attribute:"location",value:"The Quay",about:2});
    const [step]=await recentSteps(world);
    expect(step!.status).toBe("pending");
    await applyStep(world,owner,step!.id);
    expect((await card("Harl")).claims.map(c=>c.value)).toEqual(["The Quay"]);
    await db()`update librarian_tasks set status='finished' where id=${second.task.id}`;
    expect((await undoTask(world,owner,second.task.id)).told).toMatch(/is undone/);
    expect((await card("Harl")).claims.map(c=>c.value)).toEqual(["The Mill"]);
  });

  it("arranges everything here by its ties, or around one card, and undoes with the rest",async()=>{
    const {world,owner,hands,cards,card}=await scene();
    const {use,n,task}=await hands();
    for(const name of ["The Mill","The Quay","The Loft","The Pit"])await use("build_place",place(name));
    await use("connect",{ties:["The Quay","The Loft","The Pit"].map(name=>({from:n(name),kind:"is adjacent to",to:n("The Mill")}))});
    const hub=(await card("The Mill")).layout;
    expect((await use("arrange",{around:n("The Mill")})).told).toMatch(/around The Mill/);
    expect((await card("The Mill")).layout).toEqual(hub);
    apart((await cards()).map(c=>c.layout));
    expect((await use("arrange",{by:"ties"})).told).toMatch(/how they are joined/);
    apart((await cards()).map(c=>c.layout));
    await db()`update librarian_tasks set status='finished' where id=${task.id}`;
    expect((await undoTask(world,owner,task.id)).told).toMatch(/is undone/);
    expect(await cards()).toHaveLength(0);
  });
});

function apart(rects:readonly Rect[]){
  rects.forEach((a,i)=>rects.slice(i+1).forEach(b=>expect(rectsIntersect(a,b)).toBe(false)));
}
it("lays out a ring and a web without overlaps, joined things near each other",()=>{
  const anchor={x:0,y:0,width:240,height:160},wall={x:400,y:-900,width:200,height:2000};
  const ring=ringAt(9,anchor,[wall]);
  expect(ring).toHaveLength(9);
  apart([anchor,wall,...ring]);
  const ties=[[0,1],[0,2],[0,3],[3,4],[3,5],[7,8]] as const;
  const web=webAt(12,ties,{x:0,y:0});
  expect(web).toHaveLength(12);
  apart(web);
  const far=(a:number,b:number)=>Math.hypot((web[a]!.x-web[b]!.x)/web[a]!.width,(web[a]!.y-web[b]!.y)/web[a]!.height);
  for(const [a,b] of ties)expect(far(a,b)).toBeLessThan(3.2);
  expect(webAt(0,[],{x:0,y:0})).toEqual([]);
});
