// @vitest-environment node
import {afterAll,describe,expect,it,vi} from "vitest";
import {checkSteps,takeStep,untake} from "@/lib/librarian/campaign/after";
import {amendNext,behind,drawNext,nextGaps,nextSchema,nextSteps,NOTHING_NEXT,turnTo} from "@/lib/librarian/campaign/next";
import {amendPlan,EMPTY,tidy,type Plan} from "@/lib/librarian/campaign/plan";
import {asksNext,saysNext} from "@/lib/librarian/campaign/run";
import {sameName} from "@/lib/librarian/campaign/lay";
import {NEXT,WAY,WORLD} from "@/lib/librarian/campaign/samples";
import {runningCampaign} from "@/lib/librarian/campaign/store";
import {commonplaceName,IMAGES} from "@/lib/librarian/invention/habits";
import type {LibrarianEvent,LibrarianProvider,Turn} from "@/lib/librarian/model";
import {undoTask} from "@/lib/librarian/tasks";
import {acceptChange,afterPlay,beginReading,read,revertChange} from "@/lib/narrative/after-play-store";
import {isPlan,sayMutation,type PlanStep} from "@/lib/narrative/story-change";
import {addTranscript} from "@/lib/narrative/transcript-store";
import {closeDb,db} from "@/lib/world/db";
import {asSessionId} from "@/lib/world/model";
import {begin,scene,writer} from "./campaign-support";
import {emptyDoc,linkId,type StoryDoc} from "@/lib/story/model";
import {MEMORY_REPOSITORY,must} from "./support";
vi.setConfig({testTimeout:40_000});
afterAll(closeDb);

const base=tidy(amendPlan(amendPlan(EMPTY,WORLD),WAY));
const plan:Plan={...base,chapters:[...base.chapters,{title:"The Thaw",question:"Who rebuilds?",change:"The road moves.",ways:["The towns","The menders"],state:"ahead"}]};
const power=WORLD.powers[0]!,secret=WAY.secrets[0]!;

describe("a plan that follows play",()=>{
  const steps:PlanStep[]=[{kind:"clue",secret:secret.name,clue:secret.clues[0]!.clue},{kind:"clue",secret:secret.name,clue:secret.clues[2]!.clue},{kind:"move",power:power.name,move:power.moves[0]!},{kind:"moves",power:power.name,moves:["They sell the planks."]},{kind:"over",chapter:"Before the Snow"},
    {kind:"reshape",chapter:"The Thaw",question:"Who is left to rebuild?",change:"",ways:["a","b"]}];
  it("takes each step alone, and takes it back in any order",()=>{
    let now=plan;
    const marks=steps.map(step=>{const taken=takeStep(now,step);if("stuck" in taken)throw Error(taken.stuck);now=taken.plan;return taken.mark;});
    expect(now.powers[0]).toMatchObject({done:1,moves:[power.moves[0],"They sell the planks."]});
    expect(now.secrets[0]!.clues.map(c=>!!c.found)).toEqual([true,false,true]);
    expect(now.chapters).toMatchObject([{state:"done"},{question:"Who is left to rebuild?",change:"The road moves.",state:"ahead"}]);
    // The first clue goes back while the second stays found. A move with another built on it stays.
    expect(untake(now,[marks[0]!])!.secrets[0]!.clues.map(c=>!!c.found)).toEqual([false,false,true]);
    expect(untake(now,[marks[2]!])).toBeNull();
    expect(untake(now,marks)).toEqual(plan);
  });
  it("says why a step no longer fits",()=>{
    const once=takeStep(plan,steps[2]!);
    expect("plan" in once&&takeStep(once.plan,steps[2]!)).toEqual({stuck:"That is no longer the next move for The Menders."});
    expect(takeStep(plan,{kind:"over",chapter:"Nowhere"})).toHaveProperty("stuck");
  });
  it("keeps only what fits the plan, once each, and nothing already decided",()=>{
    const refs={powers:new Map([["F1",plan.powers[0]!]]),clues:new Map([["C1",{s:plan.secrets[0]!,c:plan.secrets[0]!.clues[0]!}]]),ahead:new Map([["K1",plan.chapters[1]!]]),now:plan.chapters[0]},changes=[{title:"x",evidence:["e1"]},{title:"y",evidence:["e2","e1"]}];
    const answer={powers:[{ref:"F1 The Menders",does:"next",why:"Nobody spoke to them.",changes:[2]},{ref:"F1",does:"next"},{ref:"F9",does:"next"}],clues:[{ref:"C1",found:"yes",changes:[1]},{ref:"C1",found:true},{ref:"C2",found:"no"},{ref:"C7",found:true}],chapter:{over:true,why:"The steward left.",changes:[1]},ahead:[{ref:"K1",question:"Q?",ways:["only one"]}]};
    const found=checkSteps(answer,{campaign:"c",plan,decided:[]},refs,changes);
    expect(found.map(f=>f.title)).toEqual(["The players found a clue.","Nobody spoke to them.","The steward left."]);
    expect(found.map(f=>f.evidence)).toEqual([["e1"],["e2","e1"],["e1"]]);
    expect(checkSteps(answer,{campaign:"c",plan,decided:[steps[2]!]},refs,changes).map(f=>f.title)).not.toContain("Nobody spoke to them.");
    for(const odd of [{},{powers:3,clues:[null],chapter:[],ahead:"x"},{powers:[{ref:"F1",does:"changed"}]},
      // What the players will do about someone is not that person's next move.
      {powers:[{ref:"F1",does:"changed",moves:[`Search the road for ${plan.powers[0]!.name}`]}]}])expect(checkSteps(odd,{campaign:"c",plan,decided:[]},refs,changes)).toEqual([]);
    expect(steps.map(step=>sayMutation({do:"plan",campaign:"c",step}).label)).toEqual(["Clue found","Clue found","Moves","Now plans","Chapter","Chapter ahead"]);
  });
  it("doesn't start a finished chapter over when the plan is tidied",()=>{
    expect(tidy({...base,chapters:[{...base.chapters[0]!,state:"done"}]}).chapters[0]!.state).toBe("done");
  });
});

describe("the next session",()=>{
  it("knows a place by its name, however it is written",()=>{
    expect([sameName("the smugglers' road","Smugglers’ Road"),sameName("The East Bridge","east bridge"),sameName("East Bridge","West Bridge"),sameName("The","the")]).toEqual([true,true,false,true]);
  });
  const done:Plan={...base,chapters:base.chapters.map(c=>({...c,state:"done"}))},played={titles:WAY.scenes.map(s=>s.title),unplayed:base.scenes.filter(s=>s.title==="The Locked Office")};
  const take=(was:Plan,input:Record<string,unknown>)=>amendNext(was,NOTHING_NEXT,input,()=>false);
  it("is whole, or says what is missing",()=>{
    expect(nextGaps(done,take(done,NEXT),played)).toEqual([]);
    const thin=take(done,{...NEXT,clues:[],scenes:[NEXT.scenes[0],{...NEXT.scenes[1],title:"The Last Cart",after:[]}],chapter:{...NEXT.chapter,ways:[]}});
    expect(nextGaps(done,thin,played).join("\n")).toMatch(/two ways through[\s\S]*scenes: there are two[\s\S]*“The Last Cart”: that title is taken/);
    // While a chapter is open, the session plays one of the plan's own.
    expect(nextGaps(plan,take(plan,NEXT),played).join()).toContain("exactly one of “Before the Snow”, “The Thaw”");
  });
  it("keeps what is still to come after what is drawn now, however far play has run",()=>{
    const scene=(id:string,state:"happened"|"possible",more={})=>({id,kind:state==="happened"?"scene" as const:"anchor" as const,state,title:id,text:"",beats:[],entities:[],...more});
    const doc:StoryDoc={...emptyDoc(),story:{...emptyDoc().story,scenes:[scene("played","happened",{session:1,order:9}),scene("thaw","possible"),scene("end","possible")],links:[{id:linkId("thaw","end"),from:"thaw",to:"end"}]},layout:{...emptyDoc().layout,at:{played:{x:2000,y:0},thaw:{x:300,y:0},end:{x:500,y:0}}}} as StoryDoc;
    const next=turnTo(plan,take(plan,{...NEXT,chapter:{...NEXT.chapter,title:"The Thaw"}}),{...played,unplayed:[]}),ahead:Plan={...next.plan,chapters:[...next.plan.chapters,{...plan.chapters[1]!,title:"The End"}]};
    const {doc:drawn,scenes}=drawNext(doc,ahead,{objects:{},scenes:{"The Thaw":"thaw","The End":"end"},pressures:{},next:{task:"t",after:1,chapter:"The Thaw",kept:[],fresh:[]}} as never);
    const at=(id:string)=>drawn.layout.at[id]!.x,fresh=NEXT.scenes.map(s=>at(scenes[s.title]!));
    expect(Math.min(...fresh)).toBeGreaterThan(2000);
    expect(at("end")).toBeGreaterThan(Math.max(...fresh));
    expect(at("played")).toBe(2000);
    // Undo puts the chapter back on the canvas, so which card it was isn't forgotten.
    expect(scenes["The Thaw"]).toBe("thaw");
  });
  it("leaves behind a chapter the players have already been through",()=>{
    expect(behind(plan,["The Thaw","Before the Snow"]).chapters.map(c=>c.state)).toEqual(["now","done"]);
  });
  it("turns the plan to the chapter it plays, and brings along what still fits",()=>{
    const next=turnTo(plan,take(plan,{...NEXT,chapter:{...NEXT.chapter,title:"the thaw"}}),played);
    expect(next).toMatchObject({chapter:"The Thaw",kept:["The Locked Office"],fresh:["Drovers Rest","Ilka Varn"]});
    expect(next.plan.chapters.map(c=>c.state)).toEqual(["done","now"]);
    expect(next.plan.chapters[1]!.question).toBe(NEXT.chapter.question);
    expect(next.plan.scenes.map(s=>s.title)).toEqual([...NEXT.scenes.map(s=>s.title),"The Locked Office"]);
    expect(next.plan.secrets[0]!.clues).toHaveLength(4);
    expect(turnTo(done,take(done,NEXT),played).plan.chapters.map(c=>`${c.title} ${c.state}`)).toEqual(["Before the Snow done","What the Road Owes now"]);
  });
  it("is asked for without a single story image or name to copy, and in plain words",()=>{
    const text=[nextSteps("full",true),nextSteps("evening",false),JSON.stringify(nextSchema([]))].join("\n");
    expect([...IMAGES.flatMap(i=>text.match(i.is)??[]),...text.split(/[^\p{L}]+/u).filter(w=>/^\p{Lu}/u.test(w)&&commonplaceName(w))]).toEqual([]);
    expect(["Prepare the next session","write my next chapter.","Plan next session please"].every(saysNext)).toBe(true);
    expect(["Prepare the next session with a feast","What is the next session?"].some(saysNext)).toBe(false);
    expect(["Prepare the next session with a feast","plan what comes next. they want to go after him","Ok, write what happens next","can you prep our next session?"].filter(a=>!asksNext(a))).toEqual([]);
    expect(["What happens next?","who comes next in the initiative","make the next guard a coward","Plan a feast","what should I write next"].filter(asksNext)).toEqual([]);
  });
});

/** Answers each reading of a session in turn. */
const told=(replies:object[]):LibrarianProvider&{asked:Turn[]}=>{const asked:Turn[]=[];return {ready:true,name:"scripted",model:"scripted",asked,async *converse(turn:Turn):AsyncIterable<LibrarianEvent>{asked.push(turn);yield {type:"done",body:JSON.stringify(replies.shift()??{})};}} as never;};

describe.skipIf(MEMORY_REPOSITORY)("a campaign after its first session",()=>{
  async function play(){
    const s=await scene(),sql=db();
    await s.say(writer(begin({just_build:true})).provider,"Surprise me");
    const [row]=await sql<{id:string;composition_id:string}[]>`select id,composition_id from sessions where world_id=${s.world}`,session=asSessionId(row!.id);
    const opened=await s.repository.openPrep(row!.composition_id as never);
    const live=must(await s.repository.moveSession({sessionId:session,move:"start",observedVersion:opened!.session.version}),"start");
    must(await s.repository.moveSession({sessionId:session,move:"end",observedVersion:live.version}),"end");
    // Long enough ago for undo to have passed, and still after the campaign was made.
    await sql`update campaigns set created_at=now()-interval '1 day' where world_id=${s.world}`;
    await sql`update sessions set started_at=now()-interval '3 hours',ended_at=now()-interval '5 minutes' where id=${session}`;
    await addTranscript(sql,s.world,session,"GM: The gate goes up.\nAna: We let the steward run.\nGM: He is gone before the snow.\nRob: And the receipt?\nGM: You keep it.\nAna: Then we find somewhere warm.","t.txt");
    return {...s,sql,session};
  }
  const settle=async(s:Awaited<ReturnType<typeof play>>,replies:object[])=>{
    const begun=await beginReading(s.sql,s.world,s.session);
    if("problem" in begun)throw Error(begun.problem);
    const provider=told(replies);
    await read(s.sql,s.world,begun.run,{provider,world:s.world});
    return {provider,view:await afterPlay(s.sql,s.world,s.session,true)};
  };
  const PART={told:"The steward got away.",changes:[{title:"The party let Osk Tamrel run.",sources:[2,3],scene:{ref:"S1"}}]},REST={recap:"The steward ran, and the party kept the receipt.",beats:[],paths:[]};
  const STEPS={powers:[{ref:"F1",does:"next",why:"Nobody went to the bridge."}],clues:[{ref:"C1",found:"yes",changes:[1]}],chapter:{over:true,why:"The steward left the road to whoever wants it.",changes:[1]}};

  it("proposes what changes in the plan, and each part can be accepted and taken back",async()=>{
    const s=await play(),{provider,view}=await settle(s,[PART,REST,STEPS]);
    // The clock of a power is decided with the plan, not a second time as a pressure.
    expect(JSON.parse(provider.asked[0]!.brief).world.pressures).toEqual([]);
    expect(provider.asked).toHaveLength(3);
    const steps=view.changes.filter(isPlan);
    expect(steps.map(c=>c.title)).toEqual(["The players found a clue.","Nobody went to the bridge.","The steward left the road to whoever wants it."]);
    expect(steps[0]!.evidence.length).toBeGreaterThan(0);
    for(const c of steps)expect(await acceptChange(s.sql,s.world,s.session,c.id,c.version,false)).toEqual({ok:true});
    const now=(await runningCampaign(s.sql,s.world))!.plan!;
    expect(now).toMatchObject({powers:[{done:1}],chapters:[{state:"done"}]});
    expect(now.secrets[0]!.clues[0]!.found).toBe(true);
    expect((await s.story()).story.pressures[0]).toMatchObject({filled:1});
    // Nothing of it is in the story.
    expect((await s.story()).story.scenes.filter(x=>x.state==="happened"&&x.session)).toEqual([]);

    const move=(await afterPlay(s.sql,s.world,s.session,true)).changes.find(c=>c.title==="Nobody went to the bridge.")!;
    expect(await revertChange(s.sql,s.world,s.session,move.id,move.version)).toEqual({ok:true});
    expect((await runningCampaign(s.sql,s.world))!.plan).toMatchObject({powers:[{done:0}],chapters:[{state:"done"}]});
    expect((await s.story()).story.pressures[0]).toMatchObject({filled:0});
  });

  it("writes the next session from what happened, joined to it, and can be undone",async()=>{
    const s=await play(),{view}=await settle(s,[PART,REST,STEPS]);
    for(const c of view.changes)expect(await acceptChange(s.sql,s.world,s.session,c.id,c.version,false)).toEqual({ok:true});
    const before={cards:(await s.cards()).map(c=>[c.objectId,c.layout.x,c.layout.y]),story:(await s.story()).story,plan:(await runningCampaign(s.sql,s.world))!.plan};
    const model=writer(),next=await s.say(model.provider,"Prepare the next session");
    expect(model.turns[0]!.step).toBe("next_session");
    const asked=model.turns[0]!.turn.ask;
    expect(asked).toContain("The steward ran, and the party kept the receipt.");
    expect(asked).toContain("The party let Osk Tamrel run.");
    expect(asked).toContain("Every chapter in the plan has been played");
    expect(asked).toMatch(/never played:\n(?!- Stopped at the Gate)[\s\S]*- The Locked Office/);
    expect(next.body).toContain("“What the Road Owes” is ready to run, starting with “Snow at the Stable”.");
    expect(next.body).toContain("“The Locked Office” still fits");
    expect(next.body).not.toContain("Review");
    // Only the two that are new are made and written up. Everyone else stays where the GM has them.
    const cards=await s.cards();
    expect(cards.map(c=>c.representation?.label)).toEqual(expect.arrayContaining(["Drovers Rest","Ilka Varn"]));
    expect(cards).toHaveLength(before.cards.length+2);
    for(const [id,x,y] of before.cards)expect(cards.find(c=>c.objectId===id)!.layout).toMatchObject({x,y});
    const ilka=(await s.repository.loadEntity(s.world,cards.find(c=>c.representation?.label==="Ilka Varn")!.objectId))!;
    expect(JSON.stringify(ilka.document.blocks)).toContain("in full");
    expect(ilka.links.map(l=>l.other.label)).toEqual(expect.arrayContaining(["Drovers Rest","Pell Dunnic"]));
    const {story}=await s.story(),id=(title:string)=>story.scenes.find(x=>x.title===title)!.id,happened=story.scenes.find(x=>x.state==="happened"&&x.session)!;
    expect(story.links.some(l=>l.from===happened.id&&l.to===id("Snow at the Stable"))).toBe(true);
    expect(story.links.find(l=>l.to===id("Tracks Over the Pass"))!.condition).toBe("they follow him");
    const [session]=await s.sql<{title:string;intent:string;scenes:number}[]>`select title,intent,(select count(*)::int from session_scenes p where p.session_id=s.id and p.lifecycle='active') as scenes from sessions s where world_id=${s.world} and state='planned'`;
    expect(session).toEqual({title:"What the Road Owes",intent:NEXT.chapter.question,scenes:4});
    // It isn't written twice before it is played.
    const again=await s.say(writer().provider,"Prepare the next session");
    expect(again.body).toContain("already prepared");

    expect(await undoTask(s.world,s.owner,next.task.id)).toMatchObject({reload:true});
    expect(await s.cards()).toHaveLength(before.cards.length);
    expect((await s.story()).story.scenes.map(x=>x.title).sort()).toEqual(before.story.scenes.map(x=>x.title).sort());
    expect((await runningCampaign(s.sql,s.world))!.plan).toEqual(before.plan);
    expect(await s.sql`select 1 from sessions where world_id=${s.world} and state='planned'`).toHaveLength(0);
    // And asked for again, it is written again.
    const redone=await s.say(writer().provider,"Prepare the next session");
    expect(redone.body).toContain("ready to run");
    expect(redone.body).not.toContain("Review");
  });

  it("carries on after a stop, and waits until something has been played",async()=>{
    const fresh=await scene();
    await fresh.say(writer(begin({just_build:true})).provider,"Surprise me");
    const early=writer();
    expect((await fresh.say(early.provider,"Prepare the next session")).body).toContain("hasn’t been played yet");
    expect(early.turns).toHaveLength(0);

    const s=await play(),broken=writer({chat:async use=>{await use("prepare_next_session",{wants:"More of the carters"});}},"next_session");
    const first=await s.say(broken.provider,"What if the carters matter more next time? Write it up");
    expect(first.body).toContain("Press Continue");
    // Nobody has settled the session, so the GM's own words are all there is. The chapter is still open.
    const model=writer({next_session:async use=>{await use("next_session",{...NEXT,chapter:{...NEXT.chapter,title:"Before the Snow"}});}});
    const done=await s.say(model.provider,"Continue",{resume:first.task.id});
    expect(model.turns[0]!.step).toBe("next_session");
    expect(done.body).toContain("ready to run");
    expect((await runningCampaign(s.sql,s.world))!.plan!.chapters).toMatchObject([{title:"Before the Snow",state:"now",question:NEXT.chapter.question}]);
  });
});
