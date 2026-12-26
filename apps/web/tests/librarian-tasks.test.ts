// @vitest-environment node
import sharp from "sharp";
import {artFields} from "@/lib/art/media";
import {storeImage} from "@/lib/art/store";
import {randomBytes,randomUUID} from "node:crypto";
import {afterAll,it,expect,vi} from "vitest";
import {processArt} from "@/lib/art/jobs";
import {db,closeDb} from "@/lib/world/db";
import {createWorld,ownerDigest} from "@/lib/world/world-access";
import {PostgresDeskRepository} from "@/lib/world/postgres-store";
import {asBeatId,asCompositionId,asSceneId,asSessionId} from "@/lib/world/model";
import {changeDefinition,readDefinitions} from "@/lib/mechanics/definitions";
import {worldCardView} from "@/lib/world/world-card";
import {taskResponse} from "@/lib/librarian/task-response";
import {runTurn} from "@/lib/librarian/turn";
import {ScriptedLibrarian} from "@/lib/librarian/scripted";
import type {LibrarianEvent,LibrarianProvider,WireEvent} from "@/lib/librarian/model";
import {storyContext} from "@/lib/librarian/story";
import {readStoryItems} from "@/lib/narrative/story-store";
import {readThreads} from "@/lib/narrative/thread-store";
import {catalogue} from "@/lib/librarian/context";
import {resolveSagaName,beginTask,cancelTask,taskTools,askedToRoll,applyStep,undoTask,recentSteps,type Task} from "@/lib/librarian/tasks";
import {MEMORY_REPOSITORY} from "./support";
afterAll(closeDb);
it.skipIf(MEMORY_REPOSITORY)("undo respects subsequent GM edits and reverses a complete creation",async()=>{
  for(const changed of [false,true]){
    const {world,owner,repository,start,hands}=await scenario();
    const build=await start("auto");
    await build.run(stardust);
    await build.run({subject:1,notes:"Secret"});
    const [step]=await recentSteps(world);
    await db()`update librarian_tasks set status='finished' where id=${step!.task}`;
    const objectId=hands.catalogue.resolve(1)!.objectId;
    const entity=(await repository.loadEntity(world,objectId))!;
    // Saving again without changing anything is not an edit. New words are.
    await repository.saveEntityDocument({worldId:world,objectId,observedVersion:entity.document.version,document:entity.document});
    if(changed)await repository.saveEntityDocument({worldId:world,objectId,observedVersion:entity.document.version+1,document:{...entity.document,blocks:entity.document.blocks.map((b,i)=>i?b:{...b,title:"Mine"})}});
    const result=await undoTask(world,owner,step!.task);
    expect(result.told).toMatch(changed?/nothing was undone/:/is undone/);
    expect((await repository.openDesk(world)).cards).toHaveLength(changed?1:0);
  }
});
it.skipIf(MEMORY_REPOSITORY)("accepts a proposal after a record it only refers to was rewritten by an earlier Accept",async()=>{
  const {owner,world,start,hands}=await scenario();
  await (await start("auto")).run(stardust);
  const task:Task={id:randomUUID(),owner,world,mode:"auto"};
  await beginTask(task,hands.compositionId,"Build out the place");
  const tools=taskTools(hands,task),tool=(name:string)=>tools.find(t=>t.name===name)!;
  await tool("capture").run({text:"A causeway at low tide",name:"Bellwater Approach",kind:"place"});
  const place=hands.catalogue.sources().findIndex(r=>r.label==="Bellwater Approach")+1;
  const monster=hands.catalogue.sources().findIndex(r=>r.label==="Stardust")+1;
  await tool("rewrite").run({subject:place,text:"The temple's exposed front path."});
  await tool("assert").run({subject:monster,about:place,attribute:"encounter location",value:"Bellwater Approach"});
  const pending=(await recentSteps(world)).filter(s=>s.status==="pending");
  const rewrite=pending.find(s=>s.operation==="rewrite")!,assertion=pending.find(s=>s.operation==="assert")!;
  expect((await applyStep(world,owner,rewrite.id)).told).toContain("Rewritten");
  expect((await applyStep(world,owner,assertion.id)).told).toContain("Recorded");
  // The record a proposal writes must still be exactly as proposed.
  await tool("rewrite").run({subject:place,text:"A second reading."});
  await tool("rewrite").run({subject:place,text:"A third reading."});
  const [second,third]=(await recentSteps(world)).filter(s=>s.status==="pending").reverse();
  await applyStep(world,owner,second!.id);
  expect((await applyStep(world,owner,third!.id)).told).toContain("has changed since this was suggested");
});
it.skipIf(MEMORY_REPOSITORY)("Accept inks only the objects a proposal creates, and only when the GM chooses Ink",async()=>{
  for(const ink of [false,true]){
    const {world,owner,repository,start}=await scenario();
    const build=await start("collaborative");
    await build.run(stardust);
    const [step]=await recentSteps(world);
    expect(step!.status).toBe("pending");
    const outcome=await applyStep(world,owner,step!.id,undefined,undefined,undefined,0,ink);
    expect(outcome.effect?.kind).toBe("cards");
    if(outcome.effect?.kind==="cards")expect(outcome.effect.cards[0]!.maturity).toBe(ink?"ink":"pencil");
    const [card]=(await repository.openDesk(world)).cards;
    expect(card!.maturity).toBe(ink?"ink":"pencil");
    await db()`update librarian_tasks set status='finished' where id=${step!.task}`;
    expect((await undoTask(world,owner,step!.task)).told).toMatch(/is undone/);
  }
});
it.skipIf(MEMORY_REPOSITORY)("concurrent provider retries create one step per task, including proposals",async()=>{
  const {start,world,repository}=await scenario();
  for(const mode of ["auto","collaborative"] as const){
    const build=await start(mode);
    const input={...stardust,name:mode};
    const replies=await Promise.all([build.run(input,"retry"),build.run(input,"retry")]);
    expect(replies.filter(r=>r.told.includes("already received"))).toHaveLength(1);
  }
  expect(await recentSteps(world)).toHaveLength(2);
  expect((await repository.openDesk(world)).cards).toHaveLength(1);
});
it.skipIf(MEMORY_REPOSITORY)("stops new work, closes pending proposals and keeps committed changes reversible",async()=>{
  const {world,owner,repository,start}=await scenario();
  const other=await scenario();
  const build=await start("auto");
  await build.run(stardust);
  await build.run({subject:1,narrative:"Replace the existing narrative."});
  const [pending,saved]=await recentSteps(world);
  expect(pending!.status).toBe("pending");
  expect(await cancelTask(world,other.owner,pending!.task)).toBe(false);
  expect(await cancelTask(world,owner,pending!.task)).toBe(true);
  expect(await cancelTask(world,owner,pending!.task)).toBe(false);
  await expect(build.run(stardust)).rejects.toThrow("Inactive request");
  expect((await applyStep(world,owner,pending!.id)).effect).toBeUndefined();
  expect((await recentSteps(world)).map(s=>s.status)).toEqual(["skipped","saved"]);
  expect((await undoTask(world,owner,saved!.task)).told).toContain("is undone");
  expect((await repository.openDesk(world)).cards).toHaveLength(0);
});
const scenario=async()=>{
  const sql=db(),token=randomBytes(32).toString("hex"),owner=ownerDigest(token)!;
  const world=await createWorld(sql,token,"Moonfall"),repository=PostgresDeskRepository.open(sql);
  const {compositionId}=await repository.openDesk(world);
  const hands={compositionId,repository,catalogue:catalogue(),here:null,prep:null};
  async function start(mode:Task["mode"]){
    const task={world,id:randomUUID(),owner,mode};
    expect(await beginTask(task,compositionId,"Create Stardust")).toBe(true);
    expect(await beginTask(task,compositionId,"Duplicate")).toBe(false);
    return taskTools(hands,task).find(t=>t.name==="build_character")!;
  }
  return {owner,world,repository,start,hands};

};
it.skipIf(MEMORY_REPOSITORY)("reviews a second session with a duplicate title without allowing new targets",async()=>{
  const {owner,world,repository,start,hands}=await scenario();
  await (await start("auto")).run(stardust);
  const task:Task={id:randomUUID(),owner,world,mode:"auto"};
  await beginTask(task,hands.compositionId,"Prepare the next session");
  const prepare=taskTools(hands,task).find(t=>t.name==="prepare_session")!;
  const original={title:"The crossing",intent:"Reach the gate",reminders:["Bring the map"],
    scenes:[{title:"A gate",purpose:"Find the guard",beats:[{body:"A knock",subjects:[1]}]}]};
  expect((await prepare.run(original)).effect?.kind).toBe("session");
  expect((await prepare.run(original)).reviewTitles).toBe(true);
  const [step]=await recentSteps(world);
  expect(step!.source_labels[0]).toBe("Stardust");
  const revised={...original,title:"The gate",intent:"Convince the clerk",reminders:["Add to boardk"],
    scenes:[{...original.scenes[0]!,beats:[{body:"A sealed letter",subjects:[1]}]}]};
  const apply=()=>applyStep(world,owner,step!.id,undefined,undefined,revised);
  revised.scenes[0]!.beats[0]!.subjects=[2];
  expect((await apply()).told).toMatch(/Leave the links/);
  revised.scenes[0]!.beats[0]!.subjects=[1];
  expect((await apply()).effect?.kind).toBe("session");
  expect((await apply()).effect).toBeUndefined();
  const {sessions}=await repository.openWorld(world);
  expect(sessions).toHaveLength(2);
  for(const s of sessions){
    const prep=await repository.openPrep(s.compositionId);
    expect(prep!.beats[0]!.body).toBe(s.title===original.title?"A knock":"A sealed letter");
    expect(prep!.beats[0]!.refs[0]!.label).toBe("Stardust");
  }
});
it.skipIf(MEMORY_REPOSITORY)("fills a session that is only planned, in order, and takes just that back",async()=>{
  const {owner,world,repository,start,hands}=await scenario();
  await (await start("auto")).run(stardust);
  const sessionId=asSessionId(randomUUID()),compositionId=asCompositionId(randomUUID()),sceneId=asSceneId(randomUUID());
  await repository.createSession({worldId:world,sessionId,compositionId,title:"Session 2"});
  await repository.setScene({sessionId,sceneId,title:"The vault",purpose:"Chosen after play",placeId:null});
  await repository.setBeat({sessionId,sceneId,beatId:asBeatId(randomUUID()),body:"The key turns",refs:[],author:"gm"});
  const task:Task={id:randomUUID(),owner,world,mode:"auto"};
  await beginTask(task,hands.compositionId,"prepare session two from what happened");
  const outcome=await taskTools(hands,task).find(t=>t.name==="prepare_session")!.run({title:"session 2",intent:"Reach the vault",reminders:["Bring the map"],scenes:[
    {title:"The descent",purpose:"Go down",beats:[{body:"Cold water",subjects:[1]}]},
    {title:"The Vault",purpose:"Open it",beats:[{body:"Something wakes",subjects:[1]}]},
    {title:"The way out",purpose:"Leave",beats:[{body:"The river rises"}]}]});
  expect(outcome.effect).toMatchObject({kind:"session",sessionId});
  expect((await repository.openWorld(world)).sessions).toHaveLength(1);
  const now=(await repository.openPrep(compositionId))!;
  expect(now.session).toMatchObject({title:"Session 2",intent:"Reach the vault",state:"planned"});
  expect(now.scenes.map(s=>s.title)).toEqual(["The descent","The vault","The way out"]);
  expect(now.beats.filter(b=>b.sceneId===sceneId).map(b=>b.body)).toEqual(["The key turns","Something wakes"]);
  expect([now.context.length,now.checklist.length]).toEqual([1,1]);
  await db()`update librarian_tasks set status='finished' where id=${task.id}`;
  expect((await undoTask(world,owner,task.id)).told).toContain("is undone");
  const back=(await repository.openPrep(compositionId))!;
  expect(back.session.intent).toBeNull();
  expect(back.scenes.map(s=>s.title)).toEqual(["The vault"]);
  expect(back.beats.map(b=>b.body)).toEqual(["The key turns"]);
  expect([back.context.length,back.checklist.length]).toEqual([0,0]);
  const beat:Task={id:randomUUID(),owner,world,mode:"auto"};
  await beginTask(beat,compositionId,"add a beat");
  await taskTools({...hands,compositionId,prep:back},beat).find(t=>t.name==="plan")!.run({beat:"A bell under the water",scene:"The vault"});
  expect((await repository.openPrep(compositionId))!.beats).toHaveLength(2);
  await db()`update librarian_tasks set status='finished' where id=${beat.id}`;
  expect((await undoTask(world,owner,beat.id)).told).toContain("is undone");
  expect((await repository.openPrep(compositionId))!.beats.map(b=>b.body)).toEqual(["The key turns"]);
});
it.skipIf(MEMORY_REPOSITORY)("prepares a playable session once and rolls back every scene when one citation is invalid",async()=>{
  const {owner,world,repository,start,hands}=await scenario();
  await (await start("auto")).run(stardust);
  const task:Task={id:randomUUID(),owner,world,mode:"auto"};
  await beginTask(task,hands.compositionId,"Prepare the first session");
  const prepare=taskTools(hands,task).find(t=>t.name==="prepare_session")!;
  const draft={title:"The missing king",intent:"Decide whose memory survives",reminders:["Check the portrait"],scenes:[
    {title:"The gate",purpose:"Meet the guard",beats:[{body:"Ask about the king",subjects:[1]}]},
    {title:"The throne",purpose:"Break the spell",beats:[{body:"Choose a memory",subjects:[99]}]}
  ]};
  expect((await prepare.run(draft)).told).toMatch(/could not save/i);
  expect((await repository.openWorld(world)).sessions).toHaveLength(0);
  draft.scenes[1]!.beats[0]!.subjects=[1];
  expect((await prepare.run(draft)).effect?.kind).toBe("session");
  await prepare.run(draft);
  const {sessions}=await repository.openWorld(world);
  expect(sessions).toHaveLength(1);
  const prep=await repository.openPrep(sessions[0]!.compositionId);
  expect(prep?.session.state).toBe("ready");
  expect(prep?.beats.map(b=>b.body)).toEqual(["Ask about the king","Choose a memory"]);
  expect(prep?.context).toHaveLength(1);
  expect(prep?.checklist).toHaveLength(1);
  const attempt=async(goal:string)=>{
    const next={...task,id:randomUUID()};
    await beginTask(next,hands.compositionId,goal);
    return taskTools(hands,next).find(t=>t.name==="start_session")!.run({title:draft.title});
  };
  expect((await attempt("Prepare the first session")).told).toMatch(/review/);
  expect((await repository.openPrep(sessions[0]!.compositionId))?.session.state).toBe("ready");
  expect((await attempt("Start The missing king")).effect?.kind).toBe("session");
  expect((await attempt("Start The missing king")).effect).toBeUndefined();
  const live=await repository.openPrep(sessions[0]!.compositionId);
  expect(live?.session.state).toBe("in_play");
  expect(live?.stage.recording).toBeNull();
  await db()`update librarian_tasks set status='finished' where id=${task.id}`;
  expect((await undoTask(world,owner,task.id)).told).toContain("session has started");
  expect((await repository.openPrep(sessions[0]!.compositionId))?.session.state).toBe("in_play");
  const diceTask={...task,id:randomUUID()};
  await beginTask(diceTask,hands.compositionId,"Roll d20 + 4 adv");
  const dice=taskTools({...hands,prep:live},diceTask).find(t=>t.name==="roll_dice")!;
  expect((await dice.run({expression:"d100"})).told).toMatch(/review/);
  const request={expression:"d20 + 4 adv"};
  const outcome=await dice.run(request);
  expect(outcome.effect?.kind).toBe("roll");
  expect(outcome.told).toContain("(discarded)");
  expect((await dice.run(request)).told).toMatch(/Already rolled/);
  const saved=await repository.openPrep(sessions[0]!.compositionId);
  expect(saved?.stage.captures.map(c=>c.body)).toEqual([outcome.told]);
});
it("rolls at once only the dice the GM asked for",()=>{
  for(const [goal,dice] of [["Roll d20 + 4 adv","d20 + 4 adv"],["please roll d20+4!","d20+4"],["next turn. and roll d20+4 for rider two","1d20 + 4"],["Rider one takes 5, then roll 2d6 to see who runs","2d6"]] as const)expect(askedToRoll(goal,dice)).toBe(true);
  for(const [goal,dice] of [["Roll d20 + 4 adv","d100"],["don’t roll d20","d20"],["should I roll d20?","d20"],["Mara attacks","d20"],["roll d20+4","d20"]] as const)expect(askedToRoll(goal,dice)).toBe(false);
});
it.skipIf(MEMORY_REPOSITORY)("creates a reusable ability with the sheet and rejects conflicting names atomically",async()=>{
  const {start,world,hands}=await scenario();
  const build=await start("auto");
  const power={name:"Echo",kind:"ability",description:"Return a memory.",expression:"2d8+1"};
  expect((await build.run({...stardust,shared:[power]})).told).toMatch(/Saved/);
  const objectId=hands.catalogue.resolve(1)!.objectId;
  expect((await readDefinitions(db(),world,{objectId})).uses).toHaveLength(1);
  expect((await build.run({...stardust,name:"Mica",shared:[{...power,expression:"d20"}]})).told).toMatch(/could not save/i);
  // Words where dice belong can't be rolled or shared, but don't cost the GM the character.
  expect((await build.run({...stardust,name:"Bram",shared:[{name:"Baton",kind:"ability",description:"A close blow.",expression:"Might +2"}]})).told).toMatch(/Saved/);
  // The same name and dice, worded another way: theirs alone, and nothing shared is changed.
  expect((await build.run({...stardust,name:"Sorrel",shared:[{...power,description:"Return a scent."}]})).told).toMatch(/Saved/);
  expect((await readDefinitions(db(),world)).definitions.map(d=>[d.description,d.holders])).toEqual([["Return a memory.",["Stardust"]]]);
  expect((await build.run({...stardust,name:"Mica",shared:[power]})).told).toMatch(/Saved/);
  expect((await readDefinitions(db(),world)).definitions[0]!.holders.sort()).toEqual(["Mica","Stardust"]);
});

it.skipIf(MEMORY_REPOSITORY)("undo removes only the task's shared links and preserves later counter changes",async()=>{
  const power={name:"Vigil",kind:"ability" as const,description:"Recall a name.",expression:"d6"};
  for(const mode of ["new","existing","changed"]){
    const {start,world,hands,owner,repository}=await scenario();
    if(mode==="existing")await changeDefinition(db(),world,undefined,{action:"create",fields:power});
    const build=await start("auto");
    for(const name of ["Mara","Elise"])
      expect((await build.run({...stardust,name,shared:[power]})).told).toMatch(/Saved/);
    const [step]=await recentSteps(world);
    await db()`update librarian_tasks set status='finished' where id=${step!.task}`;
    expect((await recentSteps(world))[0]!.reversible).toBe(true);
    if(mode==="changed"){
      const holder={objectId:hands.catalogue.resolve(1)!.objectId};
      const use=(await readDefinitions(db(),world,holder)).uses[0]!;
      await changeDefinition(db(),world,holder,{action:"update",use:{...use,spent:1}});
    }
    const result=await undoTask(world,owner,step!.task);
    expect(result.told).toMatch(mode==="changed"?/nothing was undone/:/is undone/);
    const {definitions}=await readDefinitions(db(),world);
    expect(definitions).toHaveLength(mode==="new"?0:1);
    expect(definitions[0]?.holders.length??0).toBe(mode==="changed"?2:0);
    expect((await repository.openDesk(world)).cards).toHaveLength(mode==="changed"?2:0);
  }
});
it.skipIf(MEMORY_REPOSITORY)("uses the selected plan revision and ignores an injected target",async()=>{
  const {world,owner,hands}=await scenario();
  async function compose(mode:Task["mode"],storyTarget?:Task["storyTarget"]){
    const task={id:randomUUID(),owner,world,mode,storyTarget};
    await beginTask(task,hands.compositionId,"Develop the scene");
    return taskTools(hands,task).find(t=>t.name==="compose_story")!;
  }
  const draft={action:"create",kind:"beat",title:"Forgotten gate",summary:"Pay the guard",order:4};
  const tool=await compose("auto");
  const made=await tool.run(draft);
  expect(made.effect?.kind).toBe("story");
  const [item]=await readStoryItems(db(),world);
  const context=await storyContext(db(),world,{view:"story",id:item!.id});
  expect(context.brief).toContain("Pay the guard");
  const other=await scenario();
  expect((await storyContext(db(),other.world,{view:"story",id:item!.id})).brief).not.toContain("Pay the guard");
  const change={...draft,action:"revise",summary:"Offer a favour",target:randomUUID()};
  expect((await tool.run(change)).told).toMatch(/Select/);
  expect((await (await compose("auto",context.target)).run(change)).told).toMatch(/review/);
  const [pending]=await recentSteps(world);
  expect((await (await compose("autonomous",context.target)).run({...change,summary:"Keep the coin"})).effect?.kind).toBe("story");
  expect((await applyStep(world,owner,pending!.id)).told).toMatch(/changed/);
  expect(await readStoryItems(db(),world)).toMatchObject([{summary:"Keep the coin",metadata:{author:"librarian"}}]);
  const latest=await storyContext(db(),world,{view:"story",id:item!.id});
  const extend=await compose("auto",latest.target);
  expect((await extend.run({...draft,action:"extend",title:"Open the gate",order:5})).effect?.kind).toBe("story");
  const updated=await readStoryItems(db(),world);
  expect(updated[1]?.metadata.follows).toEqual([item!.id]);
  expect(updated[0]?.summary).toBe("Keep the coin");
  await db()`update librarian_tasks set status='finished' where world_id=${world}`;
  const saved=(await recentSteps(world)).filter(step=>step.status==="saved");
  expect(saved.map(step=>step.reversible)).toEqual([true,true,true]);
  expect((await undoTask(world,owner,saved[2]!.task)).told).toContain("nothing was undone");
  expect((await undoTask(world,owner,saved[0]!.task)).told).toContain("is undone");
  expect((await undoTask(world,owner,saved[1]!.task)).told).toContain("is undone");
  expect(await readStoryItems(db(),world)).toMatchObject([{summary:"Pay the guard",state:"planned"},{state:"retired"}]);
});
it.skipIf(MEMORY_REPOSITORY)("rolls back the entire undo when an earlier story has a new dependency",async()=>{
  const {world,owner,hands}=await scenario();
  const task={world,owner,id:randomUUID(),mode:"auto" as const};
  await beginTask(task,hands.compositionId,"Create two plans");
  const compose=taskTools(hands,task).find(t=>t.name==="compose_story")!;
  const draft={action:"create",kind:"beat",title:"The gate",summary:"Find the key",order:1};
  await compose.run(draft);
  await compose.run({...draft,title:"The tower",order:2});
  await db()`update librarian_tasks set status='finished' where id=${task.id}`;
  const [gate]=await readStoryItems(db(),world);
  const later={...task,id:randomUUID(),storyTarget:{id:gate!.id,revision:gate!.revision}};
  await beginTask(later,hands.compositionId,"Add a consequence");
  await taskTools(hands,later).find(t=>t.name==="compose_story")!.run({...draft,title:"The alarm",action:"extend",order:3});
  expect((await undoTask(world,owner,task.id)).told).toContain("built on it");
  expect((await readStoryItems(db(),world)).map(i=>[i.state,i.revision])).toEqual([["planned",0],["planned",0],["planned",0]]);
  expect((await recentSteps(world)).map(s=>s.status)).toEqual(["saved","saved","saved"]);
});
const saga={
  title:"The Forgetting",premise:"A kingdom slowly forgetting itself.",session:"The final census",reminders:["Bring blank name cards"],
  cast:[
    {name:"June",kind:"character",narrative:"A census clerk hiding the last list.",sheet:{notes:"Fears her own erasure.",resources:[{label:"Memory",current:3,max:3}],features:[{name:"Recall",description:"Restore one name."}]}},
    {name:"The Archive",kind:"place",narrative:"Ink drains from shelves."}
  ],
  threads:[
    {name:"The names",question:"Who keeps the list?",alternatives:["The guild takes the list","The city shares the list"]},
    {name:"The crown",question:"Who inherits?",alternatives:["The heir forgets","The crown is sold"]}
  ],
  scenes:[
    {title:"Knock",purpose:"Find the clerk",place:"The Archive",beats:[{title:"Find June",body:"Look behind the shelves",thread:"The names",subjects:["June"]}]},
    {title:"Choose",purpose:"Make a bargain",place:"The Archive",beats:[{title:"Speak the name",body:"Offer a memory",thread:"The crown",subjects:["June"]}]}
  ],
  future:[{title:"The succession",body:"Convene the council",thread:"The crown",subjects:["The Archive"]}]
};
it.skipIf(MEMORY_REPOSITORY).each(["auto","collaborative","autonomous"] as const)("builds linked saga once in %s mode",{timeout:20_000},async mode=>{
  const {owner,world,repository,hands}=await scenario();
  const task:Task={id:randomUUID(),owner,world,mode};
  await beginTask(task,hands.compositionId,saga.premise);
  const build=taskTools(hands,task).find(t=>t.name==="build_saga")!;
  if(mode==="auto"){
    expect((await build.run({...saga,scenes:[...saga.scenes,{title:"Nothing",purpose:"Nothing",place:"The Archive",beats:[]}]})).told).toMatch(/could not save this change: Each scene needs at least 1/i);
    expect(await readStoryItems(db(),world)).toHaveLength(0);
    expect((await repository.openDesk(world)).cards).toHaveLength(0);
    expect((await repository.openWorld(world)).sessions).toHaveLength(0);
  }
  let outcome=await build.run(saga);
  if(mode==="collaborative"){
    expect(outcome.told).toMatch(/review/);
    expect(await readStoryItems(db(),world)).toHaveLength(0);
    const [step]=await recentSteps(world);
    const tamper={...saga,cast:[{...saga.cast[0],reuse:99},saga.cast[1]]};
    expect((await applyStep(world,owner,step!.id,undefined,undefined,tamper)).effect).toBeUndefined();
    const revised={...saga,scenes:saga.scenes.map((s,i)=>i===0?{...s,title:"The locked door"}:s)};
    outcome=await applyStep(world,owner,step!.id,undefined,undefined,revised);
  }
  expect(outcome.told).toMatch(/Saved/);
  const workspace=await repository.openWorld(world);
  expect(workspace.compositions.find(c=>c.kind==="board")?.cardCount).toBe(4);
  const card=(await repository.openDesk(world)).cards.find(c=>c.representation?.label==="The names")!;
  expect(worldCardView(card,[],[])).toMatchObject({question:"Who keeps the list?",pressure:"active",progress:{established:0,total:3}});
  const prep=await repository.openPrep(workspace.sessions[0]!.compositionId);
  expect(prep?.session.state).toBe("ready");
  expect(prep?.scenes).toHaveLength(2);
  if(mode==="collaborative")expect(prep?.scenes[0]?.title).toBe("The locked door");
  expect(prep?.beats.every(b=>b.storySource&&b.refs[0]?.label==="June")).toBe(true);
  expect((await readStoryItems(db(),world)).map(i=>i.state)).toEqual(Array(4).fill("planned"));
  expect((await readThreads(db(),world)).map(t=>t.plan.branches.length)).toEqual([2,2]);
  const cards=(await repository.openDesk(world)).cards;
  expect(cards.find(c=>c.representation?.label==="June")?.representation?.mechanics?.resources[0]?.label).toBe("Memory");
  if(mode!=="collaborative")expect((await build.run(saga)).effect).toBeUndefined();
  expect((await repository.openWorld(world)).sessions).toHaveLength(1);
  await db()`update librarian_tasks set status='finished' where id=${task.id}`;
  const receipt=(await recentSteps(world)).find(s=>s.status==="saved")!;
  expect(receipt.reversible).toBe(true);
  expect(receipt.plans).toEqual([{session:saga.session,board:saga.title}]);
  if(mode==="auto"){
    await db()`update session_scenes set title='A later GM edit' where id=${prep!.scenes[0]!.id}`;
    expect((await undoTask(world,owner,task.id)).told).toContain("changed the scenes since");
    expect((await repository.openPrep(workspace.sessions[0]!.compositionId))?.scenes[0]?.title).toBe("A later GM edit");
    expect((await repository.openDesk(world)).cards).toHaveLength(4);
  }else if(mode==="autonomous"){
    await db()`update composition_items set x=x+60 where composition_id=${receipt.board_id}`;
    expect((await undoTask(world,owner,task.id)).told).toContain("Placements changed");
    expect((await repository.openWorld(world)).sessions).toHaveLength(1);
  }else{
    expect((await undoTask(world,owner,task.id)).told).toContain("is undone");
    expect((await repository.openWorld(world)).sessions).toHaveLength(0);
    expect((await repository.openWorld(world)).compositions.map(c=>c.kind)).toEqual(["desk"]);
    expect((await repository.openDesk(world)).cards).toHaveLength(0);
    expect(await readThreads(db(),world)).toHaveLength(0);
    expect((await readStoryItems(db(),world)).map(i=>i.state)).toEqual(Array(4).fill("retired"));
    expect((await recentSteps(world))[0]?.status).toBe("undone");
  }
});
it.skipIf(MEMORY_REPOSITORY)("undo retires only generated cast and abilities while retaining a reused location",async()=>{
  const {world,owner,hands,repository}=await scenario();
  const task:Task={id:randomUUID(),owner,world,mode:"auto"};
  const seed={...task,id:randomUUID()};
  await beginTask(seed,hands.compositionId,"Place the Archive");
  await taskTools(hands,seed).find(t=>t.name==="capture")!.run({kind:"place",name:"The Archive",text:"Ancient oak doors."});
  const [location]=(await repository.openDesk(world)).cards;
  const before=await repository.loadEntity(world,location!.objectId);
  await beginTask(task,hands.compositionId,saga.premise);
  const cast=[{...saga.cast[0],sheet:{shared:[{kind:"ability",name:"Recall",description:"Restore a name.",expression:"d20+3"}]}},
    {kind:"place",name:"The Archive",reuse:1}];
  const result=await taskTools(hands,task).find(t=>t.name==="build_saga")!.run({...saga,cast});
  expect(result.told).toContain("Saved");
  expect((await readDefinitions(db(),world)).definitions).toHaveLength(1);
  await db()`update librarian_tasks set status='finished' where id=${task.id}`;
  expect((await undoTask(world,owner,task.id)).told).toContain("is undone");
  expect((await readDefinitions(db(),world)).definitions).toHaveLength(0);
  expect((await repository.openDesk(world)).cards.map(c=>c.objectId)).toEqual([location!.objectId]);
  expect(await repository.loadEntity(world,location!.objectId)).toEqual(before);
});
it.skipIf(MEMORY_REPOSITORY)("keeps a whole campaign when a name in it was shortened, left out or too long",{timeout:20_000},async()=>{
  const {owner,world,repository,hands}=await scenario();
  const task:Task={id:randomUUID(),owner,world,mode:"auto"};
  await beginTask(task,hands.compositionId,saga.premise);
  const [knock,choose]=saga.scenes,long="The river remembers every name. ".repeat(60);
  const outcome=await taskTools(hands,task).find(t=>t.name==="build_saga")!.run({...saga,premise:long,
    cast:[...saga.cast,saga.cast[1],{name:"Lord Veyran Reedknife",kind:"character",narrative:long},{name:"The Sunken Crown",kind:"artifact",narrative:"Black gold."}],
    ties:[{from:"Veyran",kind:"covets",to:"Sunken Crown"},{from:"June",kind:"works at",to:"the archive"},{from:"June",kind:"fears",to:"Nobody we know"}],
    scenes:[{...knock,place:"Three-Reed Ford"},{...choose,beats:[{...choose!.beats[0],thread:"Something else",subjects:["Veyran","A stranger"]}]}]});
  expect(outcome.told).toContain("Saved The Forgetting");
  const workspace=await repository.openWorld(world),prep=(await repository.openPrep(workspace.sessions[0]!.compositionId))!,{cards}=await repository.openDesk(world);
  const named=(label:string)=>cards.find(c=>c.representation?.label===label)!;
  expect(cards.filter(c=>c.representation?.label==="The Archive")).toHaveLength(1);
  expect(named("Three-Reed Ford").representation?.kind).toBe("place");
  expect(prep.scenes[0]!.place?.objectId).toBe(named("Three-Reed Ford").objectId);
  expect(named("Three-Reed Ford").links.map(l=>[l.claimKind,l.other.label])).toEqual([["location","The Archive"]]);
  expect(prep.beats.at(-1)!.refs.map(r=>r.label)).toEqual(["Lord Veyran Reedknife"]);
  expect((await repository.loadEntity(world,named("Lord Veyran Reedknife").objectId))!.body.length).toBeGreaterThan(1500);
  expect((await repository.loadEntity(world,named("The Sunken Crown").objectId))!.links.map(l=>l.other.label)).toEqual(["Lord Veyran Reedknife"]);
  expect((await readStoryItems(db(),world)).find(i=>i.kind==="arc")!.summary).toMatch(/name\.$/);
  // More of the same request, and Relic's own pictures arriving on top of it, are not somebody's later edits.
  const cite=(label:string)=>hands.catalogue.cite({objectId:named(label).objectId,label,kind:named(label).representation!.kind});
  expect((await taskTools(hands,task).find(t=>t.name==="connect")!.run({ties:[{from:cite("June"),kind:"distrusts",to:cite("Lord Veyran Reedknife")}]})).effect).toBeDefined();
  expect((await taskTools(hands,task).find(t=>t.name==="arrange")!.run({how:"row",subjects:[cite("June"),cite("The Archive"),cite("Three-Reed Ford")]})).effect).toBeDefined();
  vi.stubEnv("OPENAI_API_KEY","mock");vi.stubEnv("RELIC_ART_MICRODOLLARS_PER_IMAGE","25000");
  const image=await sharp({create:{width:64,height:64,channels:3,background:"#444"}}).png().toBuffer();
  expect(await processArt(db(),world,async()=>image)).toBe(true);
  vi.unstubAllEnvs();
  expect((await repository.openDesk(world)).cards.filter(c=>c.representation?.fields.image)).toHaveLength(1);
  await db()`update librarian_tasks set status='finished' where id=${task.id}`;
  // A second request builds on the first. Once that is taken back, the first can be as well.
  const next:Task={id:randomUUID(),owner,world,mode:"autonomous"},use=async(name:string,input:Record<string,unknown>)=>expect((await taskTools(hands,next).find(t=>t.name===name)!.run(input)).effect,name).toBeDefined();
  await beginTask(next,hands.compositionId,"More at the ford");
  const ford=cite("Three-Reed Ford"),june=cite("June");
  await use("build_place",{name:"The ferry shed",within:ford,narrative:"Tar and rope."});
  await use("build_character",{name:"Pell",narrative:"Poles the ferry.",facts:[{attribute:"location",value:"Three-Reed Ford"}]});
  await use("build_place",{subject:ford,atmosphere:"Fog until noon."});
  await use("rewrite",{subject:june,text:"She has started to forget."});
  await use("connect",{ties:[{from:june,kind:"owes",to:cite("Lord Veyran Reedknife")}]});
  await use("arrange",{how:"column",subjects:[june,ford]});
  await db()`update librarian_tasks set status='finished' where id=${next.id}`;
  expect((await undoTask(world,owner,next.id)).told).toContain("is undone");
  expect((await undoTask(world,owner,task.id)).told).toContain("is undone");
  expect((await repository.openDesk(world)).cards).toHaveLength(0);
  expect(await db()`select 1 from claims c join world_objects o on o.id=c.subject_id where o.world_id=${world} and c.lifecycle='active'`).toHaveLength(0);
});
it.skipIf(MEMORY_REPOSITORY).each(["ambiguous","proposed","interrupted","failed","saved"] as const)("grounds saga answers in actual receipts when %s",async reason=>{
  const {world,owner,hands,repository,start}=await scenario();
  if(reason==="ambiguous")await (await start("auto")).run({name:"June",narrative:"A different clerk"});
  const task:Task={id:randomUUID(),owner,world,mode:reason==="proposed"?"collaborative":"auto"};
  await beginTask(task,hands.compositionId,saga.premise);
  const interrupted:LibrarianProvider={ready:true,async *converse(_turn,tools){
    const result=await tools.find(t=>t.name==="build_saga")!.run(saga,"first");
    if(result.effect)yield {type:"acted",effect:result.effect,note:result.told};
    throw Error("Simulated connection loss");
  }};
  const provider=reason==="interrupted"?interrupted:new ScriptedLibrarian([
    {use:"build_saga",input:reason==="failed"?{...saga,scenes:[]}:saga},
    {say:"I saved and started the campaign."}
  ]);
  // Nothing offers this any more, but proposals made with it are still accepted, retried and undone.
  const events:LibrarianEvent[]=[];
  for await(const event of taskResponse(provider,{worldId:world,soul:"",brief:"",history:[],ask:saga.premise},taskTools(hands,task)))events.push(event);
  expect(events.filter(e=>e.type==="text")).toHaveLength(0);
  const answer=events.find(e=>e.type==="done")?.body;
  expect(answer).not.toContain("started the campaign");
  expect(answer).toContain({ambiguous:"Which existing June",proposed:"1 suggestion is waiting in Review",
    saved:"The final census, ready to run.",interrupted:"Saved The Forgetting",failed:"Couldn’t save The Forgetting"}[reason]);
  expect((await repository.openWorld(world)).sessions.map(s=>s.state)).toEqual(reason==="interrupted"||reason==="saved"?["ready"]:[]);
  if(reason==="interrupted"){
    expect(answer).toContain("cut off");
    const retry=await taskTools(hands,task).find(t=>t.name==="build_saga")!.run(saga,"first");
    expect(retry.effect).toBeUndefined();
    expect((await repository.openWorld(world)).sessions).toHaveLength(1);
  }
});
it.skipIf(MEMORY_REPOSITORY)("keeps title conflicts editable across repeated reviews without duplicating the cast",async()=>{
  const {world,owner,repository,hands}=await scenario();
  const board=asCompositionId(randomUUID()),sessionId=asSessionId(randomUUID());
  await repository.createBoard({worldId:world,compositionId:board,name:saga.title.toUpperCase()});
  await repository.createSession({worldId:world,sessionId,compositionId:asCompositionId(randomUUID()),title:saga.session});
  const task:Task={id:randomUUID(),owner,world,mode:"auto"};
  await beginTask(task,hands.compositionId,saga.premise);
  const tool=taskTools(hands,task).find(t=>t.name==="build_saga")!;
  const result=await tool.run(saga,"campaign");
  expect(result.told).toMatch(/campaign title.*session title/);
  const [step]=await recentSteps(world);
  expect(step!.status).toBe("pending");
  const apply=(draft:typeof saga)=>applyStep(world,owner,step!.id,undefined,undefined,draft);
  const edited={...saga,title:"The lost archive",premise:"One last name remains."};
  expect((await apply({...edited,title:"x".repeat(121)})).effect).toBeUndefined();
  expect((await apply({...edited,premise:"x".repeat(501)})).told).toMatch(/Only the wording/);
  expect((await apply({...edited,threads:edited.threads.map(t=>({...t,alternatives:["x".repeat(181),"B"]}))})).told).toMatch(/Only the wording/);
  expect((await apply(edited)).told).toMatch(/^A session already/);
  const [review]=await recentSteps(world);
  expect(review!.proposal).toEqual(edited);
  expect(review!.status).toBe("pending");
  expect(await readStoryItems(db(),world)).toHaveLength(0);
  expect((await repository.openDesk(world)).cards).toHaveLength(0);
  const resolved={...review!.proposal,session:"The sealed registry"};
  expect((await apply(resolved)).effect?.kind).toBe("session");
  expect((await apply(resolved)).effect).toBeUndefined();
  const workspace=await repository.openWorld(world);
  expect(workspace.sessions.map(s=>s.title).sort()).toEqual([saga.session,resolved.session]);
  expect(workspace.compositions.filter(c=>c.kind==="board")).toHaveLength(2);
  expect((await repository.openDesk(world)).cards).toHaveLength(4);
  expect((await recentSteps(world))).toHaveLength(1);
});
it.skipIf(MEMORY_REPOSITORY).each(["rename","link","stale"])("resumes a blocked campaign without regenerating it · %s",async action=>{
  const {world,owner,hands,repository,start}=await scenario();
  await (await start("auto")).run({name:"June",narrative:"The original clerk."});
  const june=hands.catalogue.resolve(1)!.objectId;
  const original=(await repository.loadEntity(world,june))!;
  const task:Task={id:randomUUID(),owner,world,mode:"auto"};
  await beginTask(task,hands.compositionId,saga.premise);
  await taskTools(hands,task).find(t=>t.name==="build_saga")!.run(saga);
  const [step]=await recentSteps(world);
  expect(step!.status).toBe("pending");
  expect(step!.conflict.matches[0].id).toBe(june);
  const choose=(choice:object)=>resolveSagaName(world,owner,step!.id,{name:"June",...choice});
  expect((await choose({reuse:randomUUID()})).told).toMatch(/matching record/);
  expect((await resolveSagaName(world,"foreign",step!.id,{name:"June",reuse:june})).told).toMatch(/changed/);
  if(action==="stale"){
    await repository.saveEntityDocument({worldId:world,objectId:june,observedVersion:original.document.version,document:original.document});
    expect((await choose({reuse:june})).told).toMatch(/card has changed/);
    expect((await applyStep(world,owner,step!.id)).effect).toBeUndefined();
    expect((await repository.openWorld(world)).sessions).toHaveLength(0);
    return;
  }
  await choose(action==="link"?{reuse:june}:{rename:"Juno"});
  const [review]=await recentSteps(world);
  expect(review!.conflict).toBeNull();
  expect(review!.status).toBe("pending");
  expect((await repository.openWorld(world)).sessions).toHaveLength(0);
  if(action==="rename")expect(review!.proposal.scenes[1].beats[0].subjects).toEqual(["Juno"]);
  else expect(review!.proposal.cast[0].sheet).toBeUndefined();
  expect((await choose({rename:"Oops"})).told).toMatch(/changed/);
  expect((await applyStep(world,owner,step!.id)).effect?.kind).toBe("session");
  expect((await applyStep(world,owner,step!.id)).effect).toBeUndefined();
  expect((await repository.openWorld(world)).sessions).toHaveLength(1);
  expect(await repository.loadEntity(world,june)).toEqual(original);
  expect((await repository.openDesk(world)).cards).toHaveLength(action==="link"?4:5);
});
it.skipIf(MEMORY_REPOSITORY)("keeps pending choices reachable past the completed history window",async()=>{
  const {world,owner,start}=await scenario();
  await (await start("collaborative")).run({name:"June",narrative:"A clerk."});
  const [draft]=await recentSteps(world);
  await db()`insert into librarian_steps(id,task_id,operation,payload,status)
    select gen_random_uuid(),${draft!.task},'capture','{"input":{}}'::jsonb,'skipped' from generate_series(1,35)`;
  const history=await recentSteps(world);
  expect(history).toHaveLength(31);
  expect(history.at(-1)?.id).toBe(draft!.id);
  expect((await applyStep(world,owner,draft!.id)).effect?.kind).toBe("cards");
  expect(await recentSteps(world)).toHaveLength(30);
});
const stardust={name:"Stardust",narrative:"A ranger",goals:"Return home",template:"dnd5e-2024-pc",
  fields:[{label:"level",value:5},{label:"dex",value:16},{label:"Moon phase",value:"Waxing"}],
  features:[{name:"Moon trail",description:"Follow one lost star."}],resources:[{label:"Stars",current:2,max:3}],equipment:["Cloak"]};
it.skipIf(MEMORY_REPOSITORY)("saves a complete sheet atomically, preserves custom work and pauses rewrites",async()=>{
  const {world,repository,start,owner,hands}=await scenario();
  const build=await start("auto");
  expect((await build.run({...stardust,resources:[{label:"Stars",current:7,max:3}]})).told).toMatch(/could not save/i);
  expect((await repository.openDesk(world)).cards).toHaveLength(0);
  expect((await build.run(stardust)).told).toMatch(/Saved/);
  const id=hands.catalogue.resolve(1)!.objectId;
  const read=()=>repository.loadEntity(world,id);
  const entity=(await read())!;
  expect(entity.document.blocks.some(b=>b.kind==="text"&&b.role==="goals")).toBe(true);
  expect(entity.representation?.mechanics?.fields.find(f=>f.id==="dexMod")?.value).toBe(3);
  expect(entity.representation?.mechanics?.resources[0]?.current).toBe(2);
  expect((await build.run({subject:1,notes:"A secret"})).told).toMatch(/Saved/);
  expect((await build.run({subject:1,narrative:"Changed"})).told).toMatch(/review/);
  expect((await read())?.body).toBe("A ranger");
  const [pending]=await recentSteps(world);
  expect((await applyStep(world,owner,pending!.id)).told).toMatch(/Saved/);
  expect((await read())?.body).toBe("Changed");
  expect((await read())?.representation?.mechanics?.fields.some(f=>f.label==="Moon phase")).toBe(true);
  expect((await repository.openDesk(world)).cards).toHaveLength(1);
});
it.skipIf(MEMORY_REPOSITORY)("requires Collaborative approval, isolates worlds and rejects repeat approval",async()=>{
  const {world,owner,repository,start}=await scenario();
  const guest=await scenario();
  expect((await (await start("collaborative")).run(stardust)).told).toMatch(/review/);
  const [pending]=await recentSteps(world);
  await applyStep(guest.world,guest.owner,pending!.id);
  expect((await repository.openDesk(world)).cards).toHaveLength(0);
  expect((await applyStep(world,owner,pending!.id)).told).toMatch(/Saved/);
  expect((await applyStep(world,owner,pending!.id)).told).toMatch(/already been answered/);
  expect((await repository.openDesk(world)).cards).toHaveLength(1);
});
/** A picture lands on a record the way a finished art job leaves it. */
async function paint(repository:PostgresDeskRepository,world:Task["world"],objectId:Parameters<PostgresDeskRepository["loadEntity"]>[1]){
  const rep=(await repository.loadEntity(world,objectId))!.representation!;
  const image=await sharp({create:{width:75,height:100,channels:3,background:"#123456"}}).png().toBuffer();
  const asset=await storeImage(db(),world,image,"A temple","generated");
  const saved=await repository.saveEntityIdentity({worldId:world,objectId,observedVersion:rep.version,label:rep.label,fields:artFields(asset)});
  expect(saved.state).toBe("ok");
}
it.skipIf(MEMORY_REPOSITORY)("a picture that arrives first never throws away the writing asked for beside it",async()=>{
  const {owner,world,repository,start,hands}=await scenario();
  await start("auto");
  const task:Task={id:randomUUID(),owner,world,mode:"auto"};
  await beginTask(task,hands.compositionId,"Build out the drowned temple, with an image");
  const tool=(name:string)=>taskTools(hands,task).find(t=>t.name===name)!;
  await tool("capture").run({text:"A temple.",name:"The drowned temple",kind:"place"});
  await db()`delete from art_jobs where world_id=${world}`;
  const id=hands.catalogue.resolve(1)!.objectId;
  const second:Task={id:randomUUID(),owner,world,mode:"auto"};
  await beginTask(second,hands.compositionId,"Its history");
  expect((await taskTools(hands,second).find(t=>t.name==="rewrite")!.run({subject:1,text:"It was raised as a covenant-house."})).told).toMatch(/review/);
  await paint(repository,world,id);
  const [pending]=(await recentSteps(world)).filter(s=>s.status==="pending");
  expect((await applyStep(world,owner,pending!.id)).told).toContain("Rewritten");
  await db()`update librarian_tasks set status='finished' where id=${second.id}`;
  // Undo takes back the words, and leaves a picture that came from somewhere else.
  expect((await recentSteps(world)).find(s=>s.operation==="rewrite")?.reversible).toBe(true);
  expect(await undoTask(world,owner,second.id)).toMatchObject({told:expect.stringMatching(/is undone/),reload:true});
  const now=(await repository.loadEntity(world,id))!;
  expect(now.body).toBe("A temple.");
  expect(now.representation!.fields.image).toMatch(/^\/api\/art/);
});
it.skipIf(MEMORY_REPOSITORY)("treats a record's own name beside its citation as an update, and keeps facts already recorded",async()=>{
  const {world,repository,start,hands}=await scenario();
  await (await start("auto")).run({...stardust,facts:[{attribute:"allegiance",value:"The Watch"}]});
  const update=await (await start("autonomous")).run({subject:1,name:"stardust",notes:"A secret",facts:[{attribute:"Allegiance",value:"The Tide"},{attribute:"occupation",value:"Ranger"}]});
  expect(update.told).toMatch(/Saved .*occupation: Ranger.*Left as recorded: allegiance: The Watch/);
  const entity=(await repository.loadEntity(world,hands.catalogue.resolve(1)!.objectId))!;
  expect(entity.claims.map(c=>[c.claimKind,c.value]).sort()).toEqual([["allegiance","The Watch"],["occupation","Ranger"]]);
  const other=await (await start("autonomous")).run({subject:1,name:"Someone Else",notes:"x"});
  expect(other.told).toMatch(/\[1\] is Stardust\. To update them, leave out name/);
  expect(other.say).toBe("Couldn’t save the changes to Stardust. Nothing was altered. Ask again to retry.");
});
it.skipIf(MEMORY_REPOSITORY)("changes ink only when the GM accepts it, in every mode",async()=>{
  for(const mode of ["auto","autonomous"] as const){
    const {world,owner,repository,start,hands}=await scenario();
    await (await start("auto")).run(stardust);
    const id=hands.catalogue.resolve(1)!.objectId;
    expect((await repository.settleTruth({objectId:id,maturity:"ink",claims:[],author:"gm"})).state).toBe("ok");
    const outcome=await (await start(mode)).run({subject:1,notes:"A secret"});
    expect(outcome.told).toMatch(/Proposed for GM review/);
    const [pending]=(await recentSteps(world)).filter(s=>s.status==="pending");
    expect((await applyStep(world,owner,pending!.id)).told).toMatch(/Saved/);
    const entity=(await repository.loadEntity(world,id))!;
    expect(entity.maturity).toBe("ink");
    expect(JSON.stringify(entity.document)).toContain("A secret");
  }
});
it.skipIf(MEMORY_REPOSITORY)("accepts two proposals about one person from the same request, in either order",async()=>{
  for(const order of [["rewrite","build_character"],["build_character","rewrite"]]){
    const {world,owner,repository,start,hands}=await scenario();
    await (await start("auto")).run(stardust);
    const task:Task={id:randomUUID(),owner,world,mode:"auto"};
    await beginTask(task,hands.compositionId,"Rewrite Stardust, add a secret and an allegiance");
    const tool=(name:string)=>taskTools(hands,task).find(t=>t.name===name)!;
    await tool("rewrite").run({subject:1,text:"A ranger who has lost her star."});
    await tool("build_character").run({subject:1,notes:"She hid it herself.",facts:[{attribute:"allegiance",value:"The Watch"}]});
    const steps=(await recentSteps(world)).filter(s=>s.status==="pending");
    for(const name of order)expect((await applyStep(world,owner,steps.find(s=>s.operation===name)!.id,undefined,undefined,undefined,0,true)).told,name).toMatch(/^(Saved|Rewritten)/);
    const entity=(await repository.loadEntity(world,hands.catalogue.resolve(1)!.objectId))!;
    expect(entity.body).toBe("A ranger who has lost her star.");
    expect(JSON.stringify(entity.document)).toContain("She hid it herself.");
    expect(entity.claims).toHaveLength(1);
    // One undo takes back both, whichever was accepted first.
    await db()`update librarian_tasks set status='finished' where id=${task.id}`;
    expect((await undoTask(world,owner,task.id)).told).toMatch(/is undone/);
    const back=(await repository.loadEntity(world,entity.objectId))!;
    expect(back.body).toBe("A ranger");
    expect(JSON.stringify(back.document)).not.toContain("She hid it herself.");
    expect(back.claims).toHaveLength(0);
  }
});
