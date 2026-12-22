// @vitest-environment node
import {randomBytes,randomUUID} from "node:crypto";
import {afterAll,describe,expect,it,vi} from "vitest";
import {drawCampaign} from "@/lib/librarian/campaign/lay";
import {amendPlan,EMPTY,readPlan,renamed,SIZES,tidy,wayGaps,worldGaps,type Size} from "@/lib/librarian/campaign/plan";
import {plainAct} from "@/lib/librarian/campaign/run";
import {FULLY,PITCHES,pitchSchema,waySchema,waySteps,worldSchema,worldSteps} from "@/lib/librarian/campaign/steps";
import {campaignOf,openCampaign,runningCampaign,type Campaign} from "@/lib/librarian/campaign/store";
import {openChat} from "@/lib/librarian/chats";
import {commonplaceName,IMAGES} from "@/lib/librarian/invention/habits";
import {resumeJob} from "@/lib/librarian/job";
import type {LibrarianEvent,LibrarianProvider,LibrarianTool,Turn,WireEvent} from "@/lib/librarian/model";
import {beginTask,undoTask,type Task} from "@/lib/librarian/tasks";
import {runTurn} from "@/lib/librarian/turn";
import {diff} from "@/lib/story/canvas";
import {emptyDoc} from "@/lib/story/model";
import {readStory,saveStory} from "@/lib/story/store";
import {closeDb,db} from "@/lib/world/db";
import {asWorldObjectId} from "@/lib/world/model";
import {PostgresDeskRepository} from "@/lib/world/postgres-store";
import {createWorld,ownerDigest} from "@/lib/world/world-access";
import {IDEAS,WAY,WORLD} from "@/lib/librarian/campaign/samples";
import {MEMORY_REPOSITORY} from "./support";
// A whole campaign is made, played and taken back in one test.
vi.setConfig({testTimeout:40_000});
afterAll(closeDb);

const whole=amendPlan(amendPlan(EMPTY,WORLD),WAY);

describe("a campaign plan",()=>{
  it("says exactly what is missing, and nothing once it is whole",()=>{
    expect(worldGaps(whole,"evening")).toEqual([]);
    expect(wayGaps(whole,"evening")).toEqual([]);
    const thin=amendPlan(whole,{history:[{title:"The Long Lawsuit",left:""}],powers:[{name:"The Menders",moves:["They wait."]}],people:[{name:"Pell Dunnic",place:"Nowhere"}],
      secrets:[{name:"Where the money went",clues:WAY.secrets[0]!.clues.map(c=>({...c,at:"Toll House"}))}],scenes:[{title:"The Last Cart",ending:false}]});
    expect(worldGaps(thin,"evening").join("\n")).toMatch(/Long Lawsuit” leaves nothing[\s\S]*Menders” needs at least three moves[\s\S]*Pell Dunnic”: place/);
    expect(wayGaps(thin,"evening").join("\n")).toMatch(/three different places[\s\S]*ending/);
    expect(worldGaps(whole,"full").join("\n")).toMatch(/history: there is one and it needs at least three/);
  });
  it("wants a real choice, and a clue the opening can reach",()=>{
    const line=amendPlan(whole,{scenes:WAY.scenes.map((s,i)=>({...s,after:i?[WAY.scenes[i-1]!.title]:[]}))});
    expect(wayGaps(line,"evening").join()).toContain("single line");
    const far=amendPlan({...whole,places:[...whole.places,{name:"A",what:"a"},{name:"B",what:"b"},{name:"C",what:"c"}]},{secrets:[{name:"Where the money went",clues:["A","B","C"].map(at=>({clue:"x",at}))}]});
    expect(wayGaps(far,"evening").join()).toContain("No clue can be found in the opening");
  });
  it("changes one part of a row and keeps the rest, and takes out what is named",()=>{
    const next=amendPlan(whole,{powers:[{name:"menders",done:1}],remove:["Pell Dunnic"]});
    expect(next.powers[0]).toEqual({...whole.powers[0],done:1});
    expect(next.people.map(p=>p.name)).toEqual(["Osk Tamrel","Tibbet Harrun"]);
    expect(amendPlan(whole,{chapters:[{title:"After",question:"What now?",change:"c",ways:["a","b"]}]}).chapters).toHaveLength(2);
  });
  it("puts a renamed row in the old one's place, everywhere it is spoken of",()=>{
    const change={powers:[{...WORLD.powers[0],name:"The Roadhands"}]},next=amendPlan(renamed(whole,change,n=>n==="The Menders"),change);
    expect(next.powers.map(p=>p.name)).toEqual(["The Roadhands"]);
    expect(next.people.find(p=>p.name==="Tibbet Harrun")!.side).toBe("The Roadhands");
    // Someone added beside a good name takes nobody's place.
    expect(renamed(whole,change,()=>false)).toEqual(whole);
  });
  it("is tidied so every name is exact and nothing points nowhere",()=>{
    const plan=tidy(amendPlan(whole,{people:[{name:"Osk Tamrel",place:"the upper yard",side:"menders",tie:{to:"Nobody",how:"knows"}}],
      scenes:[{title:"The Last Cart",place:"The Snow Shed",cast:["Osk","A stranger"],after:["Not a scene"]}]}));
    expect(plan.people[0]).toMatchObject({place:"Upper Yard",side:"The Menders"});
    expect(plan.people[0]!.tie).toBeUndefined();
    expect(plan.places.map(p=>p.name)).toContain("The Snow Shed");
    expect(plan.scenes[3]).toMatchObject({place:"The Snow Shed",cast:["Osk Tamrel"],after:["The Locked Office"]});
    expect(plan.chapters[0]!.state).toBe("now");
  });
  it("says what someone wants without saying “wants” twice",()=>{
    const wants=["He wants the seed back","Vey wants to leave","to be paid","The Wagon Communities want the vote","A place on the winning side"].map((want,i)=>readPlan({people:[{name:`P${i}`,want}]}).people![0]!.want);
    expect(wants).toEqual(["The seed back","To leave","To be paid","The vote","A place on the winning side"]);
  });
  it("survives anything a browser or a model might send",()=>{
    for(const odd of [null,3,"x",[],{powers:"no",people:[null,4,{name:{}}],scenes:[{title:"T",after:5,cast:{}}]}])expect(()=>tidy(amendPlan(whole,odd))).not.toThrow();
    expect(readPlan({truth:"a ".repeat(4000)}).truth!.length).toBeLessThan(2402);
  });
  it("is asked for without a single story image or name to copy",()=>{
    const habits=(text:string)=>[...IMAGES.flatMap(i=>text.match(i.is)??[]),...text.split(/[^\p{L}]+/u).filter(w=>/^\p{Lu}/u.test(w)&&commonplaceName(w))];
    for(const size of Object.keys(SIZES) as Size[])expect(habits([PITCHES,FULLY,worldSteps(size),waySteps(size),JSON.stringify([pitchSchema,worldSchema(size),waySchema(size)])].join("\n"))).toEqual([]);
  });
  it("knows a bell from a toll road or a bellows",()=>{
    const bell=IMAGES.find(i=>i.what==="bells")!;
    expect(["the bell rang","Bellwater Gallery","two bells","a bell-ringer","the belfry"].filter(t=>!t.match(bell.is))).toEqual([]);
    expect(["Toll House","the tolls are due","a smith’s bellows","below","his belly","rebellion"].filter(t=>t.match(bell.is))).toEqual([]);
  });
  it("draws later chapters as open questions after the opening",()=>{
    const plan=tidy(amendPlan(whole,{chapters:[{title:"The Thaw",question:"Who rebuilds?",change:"c",ways:["a","b"]}]}));
    const {doc,scenes}=drawCampaign(emptyDoc(),plan,{objects:{},scenes:{},pressures:{}});
    expect(doc.story.scenes).toHaveLength(5);
    expect(doc.story.scenes.find(s=>s.id===scenes["The Thaw"])).toMatchObject({kind:"anchor",state:"possible"});
    expect(doc.story.links.filter(l=>l.to===scenes["The Thaw"]).map(l=>l.from)).toEqual([scenes["The Last Cart"]]);
    expect(doc.story.links.find(l=>l.to===scenes["The Locked Office"])!.condition).toBe("they go up to the yard");
  });
});

describe("answers that need no reading",()=>{
  const asking={stage:"asking",wish:"Smugglers",size:null,asked:[{ask:"How big should it be?",options:["One evening","A few sessions","A full campaign"]},{ask:"How dark?",options:["Light","Grim"]}],pitches:[]} as unknown as Campaign;
  it("takes the buttons, and leaves anything more to the Librarian",()=>{
    expect(plainAct(asking,"A few sessions. Grim.",false)).toEqual({do:"pitch",wish:"Smugglers\nHow dark? Grim.",size:"short"});
    expect(plainAct(asking,"A few sessions, grim, and no magic please",false)).toBeNull();
    // Passed over is left open, and small unless they say otherwise.
    expect(plainAct(asking,"Grim",false)).toEqual({do:"pitch",wish:"Smugglers\nHow dark? Grim.",size:"evening"});
    expect(plainAct(asking,"just build it",true)).toMatchObject({do:"pitch",just:true});
    const pitching={...asking,stage:"pitching",pitches:IDEAS.map(p=>({...p,round:1}))} as unknown as Campaign;
    expect(plainAct(pitching,"Build “Seed Debt”",false)).toEqual({do:"build",pitches:[3]});
    expect(plainAct(pitching,"More ideas",false)).toEqual({do:"more"});
    expect(plainAct(pitching,"Mix 1 and 3",false)).toBeNull();
    expect(plainAct(null,"More ideas",false)).toBeNull();
  });
});

type Use=(name:string,input:Record<string,unknown>)=>Promise<string>;
/** Answers each step by the tool it is offered. `fail` stops it at a step, once. */
function writer(answers:Partial<Record<"chat"|"world_behind_it"|"way_in",(use:Use,turn:Turn)=>Promise<void>>>={},fail?:string){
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
    const step=["pitch","world_behind_it","way_in","leave_item"].find(name=>tools.some(t=>t.name===name))??"chat";
    turns.push({step,turn});
    if(fail===step&&!failed){failed=true;yield {type:"failed",message:"The Librarian stopped mid-sentence."};return;}
    if(step==="pitch")await use("pitch",{pitches:IDEAS});
    else if(step==="world_behind_it")await (answers.world_behind_it??(u=>u("world_behind_it",WORLD)))(use,turn);
    else if(step==="way_in")await (answers.way_in??(u=>u("way_in",WAY)))(use,turn);
    else if(step==="leave_item"){
      // Writing up a place names the people in it, which must not count as a change to them.
      const here=[...turn.ask.matchAll(/\[(\d+)\] ([^:\n]+):/g)].filter(m=>WORLD.people.some(p=>p.name===m[2])).map(m=>Number(m[1]));
      for(const [,line] of turn.ask.matchAll(/^\d+\. NOW · .+\n {3}(\[.+)$/gm)){
        const [,n,name]=/^\[(\d+)\] ([^:]+):/.exec(line!)!;
        const place=WORLD.places.some(p=>p.name===name);
        for(let twice=0;twice<2;twice++)await use(place?"build_place":"build_character",place?{subject:Number(n),narrative:`${name}, in full.`,secrets:"What only the GM knows.",here}:{subject:Number(n),narrative:`${name}, in full.`,goals:"What they want.",template:"relic-character"});
      }
    }else await answers.chat?.(use,turn);
    yield* events;
    yield {type:"done",body:"Ready."};
  }} as unknown as LibrarianProvider;
  return {provider,turns};
}
async function scene(){
  const token=randomBytes(32).toString("hex"),owner=ownerDigest(token)!,world=await createWorld(db(),token,"Orrin");
  const repository=PostgresDeskRepository.open(db()),{compositionId}=await repository.openDesk(world),chat=(await openChat(world)).id;
  const vantage={compositionId,focusCardId:null,selectedCardIds:[],here:null,sessionId:null};
  async function say(provider:LibrarianProvider,ask:string,options:{mode?:Task["mode"];resume?:string}={}){
    const resume=options.resume?await resumeJob(world,owner,options.resume,compositionId):null;
    const task:Task={id:options.resume??randomUUID(),owner,world,mode:resume?.mode??options.mode??"auto"};
    if(!resume)await beginTask(task,compositionId,ask);
    const events:WireEvent[]=[];
    for await(const event of (await runTurn({repository,provider,vantage,ask,task,resume,chat}))!)events.push(event);
    await db()`update librarian_tasks set status='finished' where id=${task.id} and status='running'`;
    return {task,events,body:events.flatMap(e=>e.type==="done"?[e.body]:e.type==="failed"?["failed: "+e.message]:[])[0]??""};
  }
  const cards=async()=>(await repository.openDesk(world)).cards,story=async()=>(await readStory(db(),world,"")).doc;
  return {world,owner,repository,chat,say,cards,story,open:()=>openCampaign(db(),world,chat)};
}
const begin=(input:Record<string,unknown>={})=>({chat:async(use:Use)=>{await use("start_campaign",{just_build:false,...input});}});

describe.skipIf(MEMORY_REPOSITORY)("making a campaign",()=>{
  it("asks what is open, offers three ideas, and builds the one chosen so it can be played and taken back",async()=>{
    const s=await scene(),first=writer(begin({size:"short",questions:[{ask:"How dark?",options:["Light","Grim"]}]}));
    // Luna guessed at the length. The GM never mentioned it, so they are asked.
    const asked=await s.say(first.provider,"Make me an adventure about a road in the snow");
    expect(asked.body).toContain("[[One evening | A few sessions | A full campaign]]");
    expect(asked.body).toContain("[[Light | Grim]]");
    expect(await s.cards()).toHaveLength(0);

    const second=writer(),offered=await s.say(second.provider,"One evening. Grim.");
    expect(second.turns.map(t=>t.step)).toEqual(["pitch"]);
    // Six starting points, and nothing said in the chat.
    expect(second.turns[0]!.turn.ask.match(/^Idea \d\./gm)).toHaveLength(6);
    expect(second.turns[0]!.turn.history).toEqual([]);
    const open=(await s.open())!;
    expect(open).toMatchObject({stage:"pitching",size:"evening"});
    // Their words, and nothing Relic dealt.
    expect(open.wish).toBe("Make me an adventure about a road in the snow\nHow dark? Grim.");
    expect(open.pitches).toHaveLength(3);
    for(const p of open.pitches)expect(offered.body).toContain(p.title);

    const third=writer(),built=await s.say(third.provider,`Build “${open.pitches[0]!.title}”`);
    expect(third.turns.map(t=>t.step).slice(0,2)).toEqual(["world_behind_it","way_in"]);
    expect(built.body).toContain("“The Unpaid Road” is ready");
    const labels=(await s.cards()).map(c=>c.representation?.label).sort();
    expect(labels).toEqual(["East Bridge","Osk Tamrel","Pell Dunnic","The Long Lawsuit","The Menders","Toll House","Upper Yard","Tibbet Harrun"].sort());
    expect((await s.cards()).every(c=>c.maturity==="pencil")).toBe(true);
    // Written in full, with no second copy and nothing waiting for review.
    const id=(name:string)=>s.cards().then(cards=>cards.find(c=>c.representation?.label===name)!.objectId);
    const osk=(await s.repository.loadEntity(s.world,await id("Osk Tamrel")))!;
    expect(osk.document.blocks.some(b=>b.kind==="text"&&JSON.stringify(b.content).includes("in full"))).toBe(true);
    expect(osk.links.map(l=>l.other.label)).toEqual(expect.arrayContaining(["Upper Yard","Tibbet Harrun"]));
    expect(built.body).not.toContain("Review");
    expect((await s.repository.loadEntity(s.world,await id("The Long Lawsuit")))!.links.map(l=>l.other.label)).toEqual(["Toll House"]);
    const doc=await s.story(),titles=doc.story.scenes.map(x=>x.title);
    expect(titles).toEqual(expect.arrayContaining([...WAY.scenes.map(x=>x.title),"The Long Lawsuit"]));
    expect(doc.layout.shelf).toEqual([]);
    const at=(title:string)=>doc.layout.at[doc.story.scenes.find(x=>x.title===title)!.id]!;
    expect(at("The Long Lawsuit").x).toBeLessThan(at("Stopped at the Gate").x);
    expect(doc.story.scenes.find(x=>x.title==="The Last Cart")!.kind).toBe("anchor");
    expect(doc.story.pressures).toEqual([expect.objectContaining({name:"The Menders",steps:3,filled:0,next:"They close the east bridge."})]);
    const [session]=await db()`select title,intent,(select count(*)::int from session_scenes p where p.session_id=s.id and p.lifecycle='active') as scenes from sessions s where world_id=${s.world}`;
    expect(session).toEqual({title:"The Unpaid Road",intent:WORLD.premise,scenes:4});
    // Told with the next request, whatever it is.
    const later=writer();
    await s.say(later.provider,"Who is at the gate?");
    expect(later.turns[0]!.turn.brief).toContain("What is really going on: The road company spent");

    expect(await undoTask(s.world,s.owner,built.task.id)).toMatchObject({reload:true});
    expect(await s.cards()).toHaveLength(0);
    expect((await s.story()).story).toMatchObject({scenes:[],threads:[],pressures:[]});
    expect(await db()`select 1 from sessions where world_id=${s.world}`).toHaveLength(0);
    // The ideas are back to choose from.
    expect((await s.open())!.pitches).toHaveLength(3);
  });

  it("keeps an answer in the GM's own words when it isn't one of the buttons",async()=>{
    const s=await scene();
    await s.say(writer(begin()).provider,"An adventure about a road");
    const answer=writer(begin({size:"evening"}));
    await s.say(answer.provider,"One night, and make it creepy");
    expect(answer.turns.map(t=>t.step)).toEqual(["chat","pitch"]);
    expect((await s.open())).toMatchObject({size:"evening",stage:"pitching",wish:"An adventure about a road\nAsked “How big should it be?”, they said: One night, and make it creepy"});
  });

  it("goes straight through when told to, small unless they say otherwise, even when asked before every change",async()=>{
    const s=await scene(),{provider,turns}=writer(begin({just_build:true}));
    const built=await s.say(provider,"Surprise me with something",{mode:"collaborative"});
    expect(turns.map(t=>t.step).slice(0,4)).toEqual(["chat","pitch","world_behind_it","way_in"]);
    expect(built.body).toContain("is ready");
    expect(await runningCampaign(db(),s.world)).toMatchObject({size:"evening",stage:"running"});
    expect(await s.cards()).toHaveLength(8);
  });

  it("asks only for what is missing, and keeps the rest",async()=>{
    const told:string[]=[],s=await scene(),{provider}=writer({...begin({just_build:true}),
      world_behind_it:async use=>{told.push(await use("world_behind_it",{...WORLD,history:[],people:WORLD.people.slice(0,2)}));told.push(await use("world_behind_it",{history:WORLD.history,people:[WORLD.people[2]]}));},
      way_in:async use=>{told.push(await use("way_in",{...WAY,secrets:[{...WAY.secrets[0],clues:WAY.secrets[0]!.clues.slice(0,2)}]}));told.push(await use("way_in",{secrets:WAY.secrets}));}});
    await s.say(provider,"Surprise me");
    expect(told[0]).toMatch(/^Kept so far\. history: there are none and it needs at least one\. people: there are two and it needs at least three\. Call/);
    expect(told[2]).toContain("needs at least three clues");
    expect([told[1],told[3]]).toEqual(["Thank you. That is everything.","Thank you. That is everything."]);
    expect((await runningCampaign(db(),s.world))!.plan!.people).toHaveLength(3);
  });

  it("carries on from where it stopped, without making anything twice",async()=>{
    for(const stop of ["world_behind_it","way_in","leave_item"]){
      const s=await scene(),broken=writer(begin({just_build:true}),stop),first=await s.say(broken.provider,"Surprise me");
      const before=(await campaignOf(db(),s.world,{task:first.task.id}))!;
      expect([stop,Boolean(before.plan?.truth)]).toEqual([stop,stop!=="world_behind_it"]);
      if(stop!=="leave_item")expect(first.body).toContain("Press Continue");
      if(stop!=="leave_item"){
        const again=writer(),done=await s.say(again.provider,"Continue",{resume:first.task.id});
        expect(again.turns[0]!.step).toBe(stop);
        expect(done.body).toContain("is ready");
      }
      expect((await s.cards()).map(c=>c.representation?.label).sort()).toEqual([...new Set((await s.cards()).map(c=>c.representation?.label))].sort());
      expect(await s.cards()).toHaveLength(8);
      expect(await undoTask(s.world,s.owner,first.task.id)).toMatchObject({reload:true});
      expect(await s.cards()).toHaveLength(0);
    }
  });

  it("uses who is already here by name, and leaves them as they are",async()=>{
    const s=await scene(),desk=await s.repository.openDesk(s.world);
    const osk=asWorldObjectId(randomUUID());
    await s.repository.captureCard({compositionId:desk.compositionId,cardId:randomUUID() as never,objectId:osk,body:"My own steward.",layout:{x:0,y:0,width:300,height:200},author:"gm"} as never);
    await s.repository.representObject({objectId:osk,representationId:randomUUID() as never,kind:"character",label:"Osk Tamrel"});
    const built=await s.say(writer(begin({just_build:true})).provider,"Surprise me");
    expect((await s.cards()).filter(c=>c.representation?.label==="Osk Tamrel").map(c=>c.objectId)).toEqual([osk]);
    expect((await s.repository.loadEntity(s.world,osk))!.body).toBe("My own steward.");
    await undoTask(s.world,s.owner,built.task.id);
    expect((await s.cards()).map(c=>c.representation?.label)).toEqual(["Osk Tamrel"]);
  });

  it("offers more ideas unlike the first, and mixes what the GM names",async()=>{
    const s=await scene();
    await s.say(writer(begin({size:"evening",questions:[]})).provider,"A one-shot about a road");
    const more=writer({chat:async use=>{await use("choose_idea",{do:"more",change:"Less talk of money"});}});
    await s.say(more.provider,"Something with less money in it");
    expect(more.turns[1]!.turn.ask).toContain("Less talk of money");
    expect(more.turns[1]!.turn.ask).toContain("Already offered");
    const open=(await s.open())!;
    expect(open.pitches).toHaveLength(6);
    const mix=writer({chat:async (use,turn)=>{expect(turn.brief).toContain(`2. ${open.pitches[1]!.title}`);await use("choose_idea",{do:"build",ideas:[1,2],change:"Set it in spring"});}});
    const built=await s.say(mix.provider,"Mix the first two but in spring");
    expect(mix.turns[1]!.turn.ask).toContain("Mixed with");
    expect(mix.turns[1]!.turn.ask).toContain("Set it in spring");
    expect(built.body).toContain("is ready");
  });

  it("changes the plan when asked, moves the clock on the canvas with it, and can be undone",async()=>{
    const s=await scene();
    await s.say(writer(begin({just_build:true})).provider,"Surprise me");
    const change=await s.say(writer({chat:async use=>{await use("change_plan",{powers:[{name:"The Menders",done:1}],truth:"The steward’s sister won the lawsuit, and the company never told a soul about any of it, not even its own menders."});}}).provider,"The bridge is closed now");
    expect((await runningCampaign(db(),s.world))!.plan).toMatchObject({truth:expect.stringContaining("sister"),powers:[{done:1}]});
    expect((await s.story()).story.pressures[0]).toMatchObject({filled:1,next:"They hold the winter stores."});
    expect(await undoTask(s.world,s.owner,change.task.id)).toMatchObject({reload:true});
    expect((await runningCampaign(db(),s.world))!.plan!.powers[0]!.done).toBe(0);
    expect((await s.story()).story.pressures[0]!.filled).toBe(0);
  });

  it("keeps history where it is when the story is saved afterwards",async()=>{
    const s=await scene();
    await s.say(writer(begin({just_build:true})).provider,"Surprise me");
    const open=await readStory(db(),s.world,""),event=open.doc.story.scenes.find(x=>x.title==="The Long Lawsuit")!;
    expect(event.text).toContain("Left behind");
    const next={...open.doc,story:{...open.doc.story,pressures:[]}};
    await saveStory(db(),s.world,diff(open.doc,next,open.revisions,open.canvasRevision)!);
    expect((await s.story()).layout.at[event.id]).toEqual(open.doc.layout.at[event.id]);
  });
});
