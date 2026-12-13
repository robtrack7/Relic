// @vitest-environment node
import {randomBytes,randomUUID} from "node:crypto";
import {afterAll,it,expect} from "vitest";
import {db,closeDb} from "@/lib/world/db";
import {createWorld,ownerDigest} from "@/lib/world/world-access";
import {PostgresDeskRepository} from "@/lib/world/postgres-store";
import {catalogue} from "@/lib/librarian/context";
import {beginTask,taskTools,applyStep,undoTask,recentSteps,type Task} from "@/lib/librarian/tasks";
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
    if(changed)await repository.saveEntityDocument({worldId:world,objectId,observedVersion:entity.document.version,document:entity.document});
    const result=await undoTask(world,owner,step!.task);
    expect(result.told).toMatch(changed?/preserved/:/undone/);
    expect((await repository.openDesk(world)).cards).toHaveLength(changed?1:0);
  }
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
  expect((await applyStep(world,owner,pending!.id)).told).toMatch(/no longer/);
  expect((await repository.openDesk(world)).cards).toHaveLength(1);
});
