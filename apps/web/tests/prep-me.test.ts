// @vitest-environment node
import {randomUUID} from "node:crypto";
import {afterAll,describe,expect,it,vi} from "vitest";
import {amendDraft,answersWhat,answersWhere,asksWhere,draftGaps,echoes,minutesIn,NO_DRAFT,saysReady,startsIn,wished} from "@/lib/librarian/ready";
import {undoTask} from "@/lib/librarian/tasks";
import {fixes,fixWords,lacks,readSheetValue} from "@/lib/prep/sheet";
import {addPlayer,readSheet,rewordSheet} from "@/lib/prep/store";
import {looksAhead,rememberPlayed,whereWeAre} from "@/lib/prep/where";
import {addPiece,connect,editWords} from "@/lib/story/actions";
import {diff} from "@/lib/story/canvas";
import type {StoryDoc} from "@/lib/story/model";
import {prepareScene} from "@/lib/story/prepare";
import {readStory,saveStory} from "@/lib/story/store";
import {closeDb,db} from "@/lib/world/db";
import {asBeatId,asCompositionId,asSceneId,asSessionId,type Prep} from "@/lib/world/model";
import {scene,writer,type Use} from "./campaign-support";
import {must} from "./support";
vi.setConfig({testTimeout:40_000});
afterAll(closeDb);

const OLD="The mill at dusk",GMS="My own scene";
const DRAFT={aim:"Will they pay the toll?",recap:"You crossed the ford and lost the cart.",opening:"The gate drops behind you.",
  scenes:[{title:GMS,how:"add",place:"The ford",cast:["Ilse Varn"],beats:["Ilse Varn cuts the rope.","The water rises to the axle."]},
    {title:"A price at the gate",how:"replace",instead:OLD,happens:"The keepers want a hostage.",place:"The ford",cast:["Ilse Varn"],beats:["Ilse Varn names a price.","A keeper opens the wrong door."]}],
  clues:[{clue:"The rope was cut from inside.",at:"The ford"}],pages:[{title:"Holding the ford",text:"Spend a store or lose a wall."}],
  places:[{name:"The ford",what:"A shallow crossing."}],people:[{name:"Ilse Varn",who:"She keeps the toll.",want:"The debt paid.",place:"The ford"}]};
const CLEAN={asked:[{thing:"a toll",there:"yes"}],fixes:[]};

async function table(){
  const s=await scene(),repo=s.repository,make=async(title:string)=>must(await repo.createSession({worldId:s.world,sessionId:asSessionId(randomUUID()),compositionId:asCompositionId(randomUUID()),title}),"session");
  const first=await make("The dead tower"),live=must(await repo.moveSession({sessionId:first.session.id,move:"start",observedVersion:first.session.version}),"start");
  must(await repo.moveSession({sessionId:first.session.id,move:"end",observedVersion:live.version}),"end");
  const next=await make("The toll"),add=async(title:string,author:"gm"|"librarian",body:string)=>{const sceneId=asSceneId(randomUUID());must(await repo.setScene({sessionId:next.session.id,sceneId,title,purpose:null,placeId:null}),"scene");must(await repo.setBeat({sessionId:next.session.id,sceneId,beatId:asBeatId(randomUUID()),body,refs:[],author}),"beat");return sceneId;};
  const old=await add(OLD,"librarian","The miller waits."),mine=await add(GMS,"gm","The GM wrote this.");
  const read=async():Promise<Prep>=>(await repo.openPrep(next.session.compositionId))!;
  return {...s,played:first.session.id,next:next.session,old,mine,read};
}
const full=(over:Partial<Record<"ready_session"|"read_back",(use:Use)=>Promise<unknown>>>={})=>writer({ready_session:async u=>{await (over.ready_session??(use=>use("ready_session",DRAFT)))(u);},read_back:async u=>{await (over.read_back??(use=>use("read_back",CLEAN)))(u);}});

describe("what the GM says",()=>{
  it("hears that a session is about to start, and for how long they have",()=>{
    for(const ask of ["Prep me for Session 3.","prep me","Hey, I have a session starting in 20 minutes. Where are we and what do I need to do?","My game starts in half an hour, get me ready","can you get me into play"])expect(saysReady(ask),ask).toMatchObject({do:"ready"});
    for(const ask of ["Who runs the mill?","The session starts when they reach the gate","How did the last session end?","Add a beat to the ford"])expect(saysReady(ask),ask).toBeNull();
    expect(["in 20 minutes","in half an hour","in an hour","in two hours","soon"].map(minutesIn)).toEqual([20,30,60,120,undefined]);
    expect(fixes(fixWords("The “old” mill",["no beats","no place"]))).toBe("The “old” mill");
  });
  it("tells an answer about last time from a question or a refusal",()=>{
    const asked="Session 2, “The toll”, has no notes. What happened in it?\n\nA line or two is plenty.";
    expect(answersWhat(asked,"They paid the toll and slept at the mill.")).toMatchObject({happened:"They paid the toll and slept at the mill."});
    for(const no of ["go ahead","I don’t remember","skip it"])expect(answersWhat(asked,no),no).toEqual({do:"ready",unsaid:true});
    expect(answersWhat(asked,"Who was at the mill?")).toBeNull();
    expect(answersWhat("Anything else?","They paid the toll.")).toBeNull();
  });
  it("tells a plan for later from something that happened",()=>{
    expect(["planning for next session: the keepers appear","we'll need rules for building","remember to bring the map"].every(looksAhead)).toBe(true);
    expect(["The arch is broken and the stores are gone","They need no help, says the miller"].some(looksAhead)).toBe(false);
  });
});

describe("where the story is",()=>{
  it("keeps the GM’s notes, what they planned, and who plays whom",async()=>{
    const t=await table();
    expect((await whereWeAre(db(),t.world,t.next.number)).played.at(-1)).toMatchObject({number:1,empty:true});
    expect(await rememberPlayed(db(),t.world,t.played,"They drove the bird off.")).toBe(true);
    await rememberPlayed(db(),t.world,t.played,"For next session: a hook out of town.");
    expect(await rememberPlayed(db(),t.world,t.next.id,"Not played yet.")).toBe(false);
    expect(await addPlayer(db(),t.repository,t.world,"Mara","Jess")).toBeNull();
    expect(await addPlayer(db(),t.repository,t.world,"mara","Sam")).toBeNull();
    const where=await whereWeAre(db(),t.world,t.next.number);
    expect(where.played.at(-1)).toMatchObject({empty:false,notes:["They drove the bird off.","For next session: a hook out of town."]});
    expect(where.ahead.map(a=>a.body)).toEqual(["For next session: a hook out of town."]);
    expect(where.party).toMatchObject([{name:"Mara",player:"Sam"}]);
  });
  it("names what a scene lacks",async()=>{
    const t=await table(),prep=await t.read();
    expect(lacks(prep.scenes[0]!,prep.beats)).toEqual(["no place","nobody in it"]);
    expect(lacks(prep.scenes[0]!,[])).toEqual(["no beats","no place"]);
    expect(readSheetValue({recap:3,clues:[null,{clue:"x"}],pages:[{title:"only"}]})).toEqual({recap:"",opening:"",clues:[{clue:"x",at:""}],pages:[]});
  });
});

describe("prep me",()=>{
  it("asks about a session with no notes before it spends anything, and keeps the answer",async()=>{
    const t=await table(),w=full(),first=await t.say(w.provider,"I have a session in 20 minutes, prep me");
    expect(first.body).toContain("has no notes. What happened in it?");
    expect(w.turns).toHaveLength(0);
    const then=await t.say(w.provider,"They crossed the ford and lost the cart.");
    expect(then.body).toContain("Session 2 is ready to run.");
    expect(w.turns[0]!.turn.ask).toContain("They crossed the ford and lost the cart.");
    // What was asked for is still known once the question is answered.
    expect(w.turns[0]!.turn.ask).toContain("The GM says: I have a session in 20 minutes, prep me");
    expect(w.turns[0]!.turn.ask).toContain("about 20 minutes");
    expect((await whereWeAre(db(),t.world,2)).played[0]!.notes).toEqual(["They crossed the ford and lost the cart."]);
  });
  it("fills the session, keeps the GM’s own words, and takes it all back with one Undo",async()=>{
    const t=await table();await rememberPlayed(db(),t.world,t.played,"They crossed the ford.");
    const w=full(),done=await t.say(w.provider,"Prep me for Session 2."),prep=await t.read();
    expect(done.body).toContain("Session 2 is ready to run.");
    expect(prep.scenes.map(s=>[s.title,s.place?.label])).toEqual([[GMS,"The ford"],["A price at the gate","The ford"]]);
    expect(prep.beats.filter(b=>b.sceneId===t.mine).map(b=>[b.body,b.author])).toEqual([["The GM wrote this.","gm"],["Ilse Varn cuts the rope.","librarian"],["The water rises to the axle.","librarian"]]);
    expect(prep.scenes.flatMap(s=>lacks(s,prep.beats))).toEqual([]);
    expect(prep.session.intent).toBe(DRAFT.aim);
    expect(await readSheet(db(),t.world,t.next.id)).toMatchObject({recap:DRAFT.recap,clues:DRAFT.clues,pages:DRAFT.pages});
    const undone=await undoTask(t.world,t.owner,done.task.id),back=await t.read();
    expect(undone).toMatchObject({reload:true});
    expect(back.scenes.map(s=>[s.title,s.place]).sort()).toEqual([[GMS,null],[OLD,null]]);
    expect(back.beats.map(b=>b.body).sort()).toEqual(["The GM wrote this.","The miller waits."]);
    expect(back.session.intent).toBeNull();
    expect(await readSheet(db(),t.world,t.next.id)).toBeNull();
  });
  it("never replaces a scene the GM wrote in",async()=>{
    const t=await table();await rememberPlayed(db(),t.world,t.played,"They crossed the ford.");
    await t.say(full({ready_session:u=>u("ready_session",{...DRAFT,scenes:[{...DRAFT.scenes[1],instead:GMS}]})}).provider,"Prep me");
    const prep=await t.read();
    expect(prep.scenes.map(s=>s.title)).toContain(GMS);
    expect(prep.beats.map(b=>b.body)).toContain("The GM wrote this.");
  });
  it("puts right what the reading back found, and changes nothing else",async()=>{
    const t=await table();await rememberPlayed(db(),t.world,t.played,"They crossed the ford.");
    let times=0;
    const w=full({read_back:u=>u("read_back",{asked:[{thing:"rules for the toll",there:"no"}],fixes:[{where:"opening",wrong:"Nothing happens.",instead:"Start with the gate."}]}),
      ready_session:u=>u("ready_session",times++?{opening:"The gate is already falling."}:DRAFT)});
    await t.say(w.provider,"Prep me");
    expect(w.turns.filter(x=>x.step==="ready_session")[1]!.turn.ask).toContain("rules for the toll");
    expect(await readSheet(db(),t.world,t.next.id)).toMatchObject({opening:"The gate is already falling.",recap:DRAFT.recap});
  });
  it("takes out what the reading back cut, and keeps what a second telling leaves out",()=>{
    const draft=amendDraft(NO_DRAFT,{...DRAFT,clues:[...DRAFT.clues,{clue:"Mud on the lock.",at:"The long wait"}],scenes:[...DRAFT.scenes,{title:"The long wait",how:"new",happens:"They wait.",place:"The ford",beats:["One.","Two."]}]});
    // An editor's fix can put three ways through into one beat. The last is not to be lost.
    const long=`${"Force the hatch, and the storm hears it. ".repeat(13)}Or use the glass.`;
    expect(amendDraft(draft,{scenes:[{title:"The long wait",how:"new",beats:[long,"Two."]}]}).scenes.find(s=>s.title==="The long wait")!.beats[0]).toBe(long);
    const mended=amendDraft(draft,{drop:["The long wait"],scenes:[{title:"A price at the gate",how:"new",beats:["Ilse Varn shuts the gate.","A keeper runs."]},{title:GMS,how:"keep"}]});
    expect(mended.scenes.map(s=>s.title)).toEqual([GMS,"A price at the gate"]);
    expect(mended.scenes[1]).toMatchObject({happens:"The keepers want a hostage.",place:"The ford",cast:["Ilse Varn"],beats:["Ilse Varn shuts the gate.","A keeper runs."]});
    expect(mended.scenes[0]).toEqual(draft.scenes[0]);
    expect(mended.clues.map(c=>c.at)).toEqual(["The ford"]);
    expect(draftGaps({...mended,recap:"Food __/3."},null,[]).join()).toContain("left blank");
  });
  it("writes up the people and places it brought in, without leaving them to be approved",async()=>{
    const t=await table();await rememberPlayed(db(),t.world,t.played,"They crossed the ford.");
    const {task}=await t.say(full().provider,"Prep me for Session 2.");
    const steps=await db()<{operation:string;status:string}[]>`select operation,status from librarian_steps where task_id=${task.id} and operation in ('build_place','build_character')`;
    expect(new Set(steps.map(s=>s.operation))).toEqual(new Set(["build_place","build_character"]));
    expect(steps.every(s=>s.status==="saved"),JSON.stringify(steps)).toBe(true);
  });
  it("does not say a scene’s own beats over again, and tells the GM what it did",async()=>{
    const own="The ferryman refuses to say why the northern lock is missing.";
    expect(echoes("The ferryman refuses to say why the lock is missing until he is paid.",own)).toBe(true);
    expect(echoes("The ferryman sells his boat to a stranger before the northern market opens.",own)).toBe(false);
    const t=await table();
    must(await t.repository.setBeat({sessionId:t.next.id,sceneId:t.mine,beatId:asBeatId(randomUUID()),body:own,refs:[],author:"gm"}),"beat");
    await rememberPlayed(db(),t.world,t.played,"They crossed the ford.");
    const again={...DRAFT,scenes:[{...DRAFT.scenes[0]!,beats:["The ferryman refuses to say why the lock is missing, unless paid.","Ilse Varn cuts the rope."]},DRAFT.scenes[1]!]};
    const done=await t.say(full({ready_session:async use=>{for(let i=0;i<3;i++)await use("ready_session",again);}}).provider,"Prep me for Session 2."),prep=await t.read();
    expect(prep.beats.filter(b=>b.sceneId===t.mine).map(b=>b.body)).toEqual(["The GM wrote this.",own,"Ilse Varn cuts the rope."]);
    expect(done.body).toContain(`“${GMS}” has 1 more beat. What it held already is untouched.`);
    expect(done.body).toContain(`“A price at the gate”, at The ford takes the place of “${OLD}”.`);
  });
  it("keeps the draft when it stops, and goes on from there",async()=>{
    const t=await table();await rememberPlayed(db(),t.world,t.played,"They crossed the ford.");
    const w=full({read_back:async()=>{throw Error("cut off");}}),stopped=await t.say(w.provider,"Prep me");
    const again=full(),done=await t.say(again.provider,"Prep me",{resume:stopped.task.id});
    expect(done.body).toContain("Session 2 is ready to run.");
    expect(again.turns.map(x=>x.step)).not.toContain("ready_session");
  });
  it("fills in one scene and leaves the rest alone",async()=>{
    const t=await table(),w=full({ready_session:u=>u("ready_session",{scenes:[DRAFT.scenes[0]],places:DRAFT.places,people:DRAFT.people})});
    const done=await t.say(w.provider,fixWords(GMS,["no place","nobody in it"])),prep=await t.read();
    expect(done.body).toContain("is filled in");
    expect(prep.scenes.map(s=>[s.title,s.place?.label??null]).sort()).toEqual([[GMS,"The ford"],[OLD,null]]);
    expect(await readSheet(db(),t.world,t.next.id)).toBeNull();
    expect(w.turns.map(x=>x.step)).toEqual(["ready_session"]);
  });
  it("lets the GM reword what is read aloud, in their own world only",async()=>{
    const t=await table(),other=await scene();
    expect(await rewordSheet(db(),t.world,t.next.id,{recap:"In my words."})).toMatchObject({recap:"In my words."});
    expect(await rewordSheet(db(),other.world,t.next.id,{recap:"Not theirs."})).toBeNull();
    expect(await readSheet(db(),other.world,t.next.id)).toBeNull();
  });
});

describe("where the session starts",()=>{
  /** A story with two ways on from the last scene played, and nothing in the session yet. */
  async function road(){
    const s=await scene(),repo=s.repository,id=()=>randomUUID() as string,[tower,count,ledger,gate,offer]=[id(),id(),id(),id(),id()] as [string,string,string,string,string];
    const make=async(title:string)=>must(await repo.createSession({worldId:s.world,sessionId:asSessionId(randomUUID()),compositionId:asCompositionId(randomUUID()),title}),"session");
    const first=await make("The dead tower"),live=must(await repo.moveSession({sessionId:first.session.id,move:"start",observedVersion:first.session.version}),"start");
    must(await repo.moveSession({sessionId:first.session.id,move:"end",observedVersion:live.version}),"end");
    await rememberPlayed(db(),s.world,first.session.id,"The tower went dark.");
    const next=(await make("The toll")).session,open=()=>readStory(db(),s.world,"");
    const change=async(how:(doc:StoryDoc)=>StoryDoc)=>{const was=await open();expect(await saveStory(db(),s.world,diff(was.doc,how(was.doc),was.revisions,was.canvasRevision)!)).toHaveProperty("saved");};
    await change(doc=>[[tower,count],[tower,ledger],[count,gate],[ledger,gate],[gate,offer]].reduce((d,[a,b])=>connect(d,a!,b!).doc!,
      [{id:tower,title:"The tower goes dark",state:"happened" as const,session:1},{id:count,title:"The raft count"},{id:ledger,title:"The ledger",beats:[{id:id(),title:"Two sets of figures"},{id:id(),title:"A torn page"}]},{id:gate,title:"The keepers at the gate",text:"They want a hostage.",beats:[{id:id(),title:"The keepers knock"},{id:id(),title:"A name is read out"}]},{id:offer,title:"The offer"}].reduce((d,p,i)=>addPiece(d,p,{x:i*260,y:0}),doc)));
    const read=async()=>(await repo.openPrep(next.compositionId))!,titles=async()=>(await read()).scenes.map(x=>x.title),planned=async()=>(await open()).doc.story.scenes.map(x=>x.title).sort();
    return {...s,next,ids:{tower,count,ledger,gate,offer},open,change,read,titles,planned};
  }
  const NEW="A price at the ford",MINE={...DRAFT,clues:[],scenes:[{title:"The ledger",how:"add",place:"The ford",beats:["Ilse Varn hides a page."],cast:["Ilse Varn"]},{title:"The keepers at the gate",how:"story",place:"The ford",beats:[],cast:[]},{...DRAFT.scenes[1],title:NEW,how:"new",instead:""}]};
  const told=(over=MINE)=>full({ready_session:async u=>{await u("ready_session",over);}});

  it("hears which scene the GM means",()=>{
    const asked=asksWhere(2,["The raft count","The ledger"]),at=(ask:string)=>answersWhere(asked,ask)?.at;
    expect([at("2"),at("the second one"),at("ledger"),at("The Raft Count!"),at("go ahead"),at("The offer")]).toEqual(["The ledger","The ledger","The ledger","The raft count","The raft count","The offer"]);
    expect(answersWhere(asked,"Who keeps the ledger?")).toBeNull();
    expect(answersWhere("Anything else?","2")).toBeNull();
    const ahead={next:[],scenes:["The ledger","The ledger room"].map(title=>({id:title,title,state:"planned" as const,beats:0,after:[]}))};
    expect(startsIn("Prep me for Session 3, we start in the ledger room",ahead)?.title).toBe("The ledger room");
    expect(startsIn("Prep me. They never found the ledger",ahead)).toBeUndefined();
    expect(wished([{speaker:"gm",body:"Hello"},{speaker:"librarian",body:"Hello."},{speaker:"gm",body:"Prep me, 20 minutes"},{speaker:"librarian",body:"Session 1, “The mill”, has no notes. What happened in it?"},{speaker:"gm",body:"It burned."},{speaker:"librarian",body:asked}])).toBe("Prep me, 20 minutes");
  });
  it("asks which way on, starts there, and uses what the story has planned before it writes anything",async()=>{
    const t=await road(),w=told(),first=await t.say(w.provider,"Prep me for Session 2.");
    expect(first.body).toContain("Where does Session 2 start?\n\n1. The raft count\n2. The ledger");
    expect(w.turns).toHaveLength(0);
    const done=await t.say(w.provider,"the second one"),ask=w.turns[0]!.turn.ask;
    expect(ask).toContain("The GM says: Prep me for Session 2.");
    expect(ask).toContain("The last scene played: “The tower goes dark”, in Session 1.");
    expect(ask).toContain("The session starts at “The ledger”.");
    expect(ask).toMatch(/“The keepers at the gate”, after “The raft count” and “The ledger”[^\n]*They want a hostage\.\n {2}- The keepers knock/);
    expect(await t.titles()).toEqual(["The ledger","The keepers at the gate",NEW]);
    expect(done.body).toContain("It starts at “The ledger”.");
    expect(done.body).toContain("“The keepers at the gate” comes in from your story.");
    // What it wrote itself is in the story too, in pencil, after the scene before it.
    const {doc}=await t.open(),mine=doc.story.scenes.find(s=>s.title===NEW)!;
    expect(mine).toMatchObject({state:"planned",maker:"librarian",text:"The keepers want a hostage."});
    expect(mine.beats.map(b=>b.title)).toEqual(["Ilse Varn names a price.","A keeper opens the wrong door."]);
    expect(doc.story.links).toContainEqual(expect.objectContaining({from:t.ids.gate,to:mine.id}));
    expect((await undoTask(t.world,t.owner,done.task.id)).reload).toBe(true);
    expect(await t.titles()).toEqual([]);
    expect(await t.planned()).toEqual(["The keepers at the gate","The ledger","The offer","The raft count","The tower goes dark"]);
  });
  it("starts where the GM has put it, however far along that is, and sends back a draft that starts elsewhere",async()=>{
    const t=await road();
    await prepareScene(db(),t.world,t.ids.offer,{first:true});
    const answers:string[]=[],w=full({ready_session:async u=>{answers.push(await u("ready_session",{...MINE,scenes:[MINE.scenes[2]!]}),await u("ready_session",{scenes:[{title:"The offer",how:"add",place:"The ford",beats:["Ilse Varn waits.","The ink runs."]}]}));}});
    await t.say(w.provider,"Prep me for Session 2.");
    expect(answers[0]).toContain("the session starts at “The offer”. Put that scene first.");
    expect(w.turns[0]!.turn.ask).toContain("The session starts at “The offer”.");
    // Naming a scene in the same breath moves the start.
    const again=await t.say(told().provider,"Prep me for Session 2, starting at the ledger");
    expect((await t.titles())[0]).toBe("The ledger");
    expect(again.body).toContain("It starts at “The ledger”.");
  });
  it("puts something better in place of its own scene, in the story as well, but never one the GM has changed",async()=>{
    const t=await road(),better="The ferryman’s fee",swap={...MINE,scenes:[{title:"The ledger",how:"keep"},{...MINE.scenes[2]!,title:better,how:"replace",instead:NEW}]};
    await t.say(told().provider,"Prep me, starting at the ledger");
    const second=await t.say(full({ready_session:u=>u("ready_session",swap)}).provider,"Prep me for Session 2.");
    expect(await t.planned()).toContain(better);
    expect(await t.planned()).not.toContain(NEW);
    expect((await undoTask(t.world,t.owner,second.task.id)).reload).toBe(true);
    expect(await t.planned()).toContain(NEW);
    expect(await t.planned()).not.toContain(better);
    expect(await t.titles()).toEqual(["The ledger","The keepers at the gate",NEW]);
    const made=(await t.open()).doc.story.scenes.find(s=>s.title===NEW)!;
    await t.change(doc=>editWords(doc,made.id,{title:NEW,text:"In my words."}));
    await t.say(full({ready_session:u=>u("ready_session",swap)}).provider,"Prep me for Session 2.");
    expect(await t.planned()).toContain(NEW);
    expect(await t.titles()).toContain(NEW);
  });
  it("moves the start when asked in the chat, and one Undo moves it back",async()=>{
    const t=await road(),answers:string[]=[];
    await prepareScene(db(),t.world,t.ids.offer,{first:true});
    const chat=(title:string)=>writer({chat:async u=>{answers.push(await u("start_next_session_at",{scene:title}));}}).provider;
    const moved=await t.say(chat("the raft count"),"Actually we’re only at the raft count");
    expect(answers.at(-1)).toBe("Session 2 starts at “The raft count”.");
    expect(await t.titles()).toEqual(["The raft count","The offer"]);
    await t.say(chat("The tower goes dark"),"Start at the tower");
    expect(answers.at(-1)).toMatch(/has been played already.*Next in the story: “The raft count”, “The ledger”/);
    const back=await t.say(chat("The offer"),"No, the offer");
    expect(await t.titles()).toEqual(["The offer","The raft count"]);
    await undoTask(t.world,t.owner,back.task.id);
    expect(await t.titles()).toEqual(["The raft count","The offer"]);
    await undoTask(t.world,t.owner,moved.task.id);
    expect(await t.titles()).toEqual(["The offer"]);
  });
});
