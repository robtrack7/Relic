// @vitest-environment node
import {randomBytes} from "node:crypto";
import {afterAll,it,expect} from "vitest";
import {db,closeDb} from "@/lib/world/db";
import {createWorld} from "@/lib/world/world-access";
import {authorStory,type Draft} from "@/lib/narrative/author";
import {readStoryItems} from "@/lib/narrative/story-store";
import {PostgresDeskRepository} from "@/lib/world/postgres-store";
import {preparedPlans} from "@/lib/narrative/prepared-links";
import {asWorldObjectId,asBeatId,asCompositionId,asSessionId} from "@/lib/world/model";
import {randomUUID} from "node:crypto";
import {must,MEMORY_REPOSITORY} from "./support";
afterAll(closeDb);

it.skipIf(MEMORY_REPOSITORY)("brings unplaced cast into Prepare and refreshes only shared changes",async()=>{
  const sql=db(),repo=PostgresDeskRepository.open(sql);
  const world=await createWorld(sql,randomBytes(32).toString("hex"),"The watch");
  async function create(label:string,kind:"character"|"place"|"thread"){
    const objectId=asWorldObjectId(randomUUID());
    must(await repo.createEntity({worldId:world,objectId,kind,label}),"create "+label);
    return objectId;
  }
  const thread=await create("The gate","thread"),guard=await create("Guard","character"),
    clerk=await create("Clerk","character"),pier=await create("Pier","place"),extra=await create("Witness","character");
  const plan:Draft={title:"Cross the gate",kind:"beat",storyOrder:1,summary:"",arcId:null,threadIds:[thread],participants:[guard,pier],follows:[]};
  const source=(await authorStory(sql,world,plan))!;
  const [choice]=await preparedPlans(sql,world);
  expect(choice!.refs.map(r=>r.label)).toEqual(["The gate","Guard","Pier"]);
  expect((await repo.openDesk(world)).cards).toHaveLength(0);
  const session=must(await repo.createSession({worldId:world,sessionId:asSessionId(randomUUID()),compositionId:asCompositionId(randomUUID()),title:"Return"}),"create").session;
  const beat=must(await repo.setBeat({sessionId:session.id,beatId:asBeatId(randomUUID()),body:plan.title,author:"gm",
    storySource:source.id,storyRevision:source.revision,refs:choice!.refs.map(r=>r.objectId)}),"prepare");
  // The GM removes the pier for this session and adds a witness.
  must(await repo.setBeat({sessionId:session.id,beatId:beat.id,observedVersion:beat.version,body:"Wait until night",author:"gm",refs:[thread,guard,extra]}),"customize");
  const updated=(await authorStory(sql,world,{...plan,id:source.id,revision:source.revision,participants:[clerk,pier]}))!;
  const read=async()=>(await repo.openPrep(session.compositionId))!.beats[0]!;
  expect((await read()).refs.map(r=>r.objectId)).toEqual([thread,extra,clerk]);
  expect((await read()).body).toBe("Wait until night");
  const stale={sessionId:session.id,beatId:beat.id,body:"Earlier draft",author:"gm" as const,refs:[guard]};
  expect((await repo.setBeat(stale)).state).toBe("refused");
  expect((await repo.setBeat({...stale,observedVersion:beat.version})).state).toBe("refused");
  must(await repo.moveSession({sessionId:session.id,move:"start",observedVersion:session.version}),"start");
  await authorStory(sql,world,{...plan,id:source.id,revision:updated.revision,participants:[guard]});
  expect((await read()).refs.map(r=>r.objectId)).toEqual([thread,extra,clerk]);
});

it.skipIf(MEMORY_REPOSITORY)("orders simultaneous plans and safely undoes changes without cross-world links or cycles",async()=>{
  const sql=db(),token=randomBytes(32).toString("hex");
  const world=await createWorld(sql,token,"Lost Crown"),other=await createWorld(sql,token,"Elsewhere");
  const draft:Draft={title:"The Missing King",kind:"arc",storyOrder:1,summary:"",arcId:null,threadIds:[],participants:[],follows:[]};
  const arc=(await authorStory(sql,world,draft))!;
  const beat:Draft={...draft,title:"Find the guard",kind:"beat",arcId:arc.id};
  expect(await authorStory(sql,other,beat)).toBeNull();
  const first=(await authorStory(sql,world,beat))!;
  const second=(await authorStory(sql,world,{...beat,title:"Bribe the guard",follows:[first.id]}))!;
  const edit={...beat,id:first.id,revision:0};
  expect(await authorStory(sql,world,{...edit,follows:[second.id]})).toBeNull();
  expect(await authorStory(sql,world,{...edit,retire:true})).toBeNull();
  expect((await authorStory(sql,world,{...edit,title:"Meet the guard"}))?.revision).toBe(1);
  expect(await authorStory(sql,world,edit)).toBeNull();
  expect((await authorStory(sql,world,{...edit,revision:1,undo:true}))?.title).toBe(beat.title);
  expect(await readStoryItems(sql,world)).toHaveLength(3);
  const repo=PostgresDeskRepository.open(sql);
  const create=async()=>must(await repo.createSession({worldId:world,sessionId:asSessionId(randomUUID()),compositionId:asCompositionId(randomUUID()),title:"The watch"}),"prep").session;
  const a=await create(),b=await create();
  for(const session of [a,b]){
    const link=()=>repo.setBeat({sessionId:session.id,beatId:asBeatId(randomUUID()),storySource:first.id,storyRevision:2,body:beat.title,author:"gm",refs:[]});
    expect((await link()).state).toBe("ok");
    expect((await link()).state).toBe("refused");
  }
  await authorStory(sql,world,{...edit,revision:2,title:"At the gates"});
  const read=async(session:typeof a)=>(await repo.openPrep(session.compositionId))!.beats[0]!;
  expect((await read(a)).body).toBe("At the gates");
  expect((await read(b)).body).toBe("At the gates");
  const local=await read(b);
  must(await repo.setBeat({sessionId:b.id,beatId:local.id,observedVersion:local.version,body:"Night watch only",refs:[],author:"gm"}),"customize");
  must(await repo.moveSession({sessionId:a.id,move:"start",observedVersion:a.version}),"play");
  await authorStory(sql,world,{...edit,revision:3,title:"The hidden guard"});
  expect(await read(a)).toMatchObject({body:"At the gates",storyRevision:3,sourceChange:{revision:4,title:"The hidden guard"}});
  expect((await read(b)).sourceChange).toBeUndefined();
  expect(await read(b)).toMatchObject({body:"Night watch only",storyRevision:4,sourceTitle:"The hidden guard"});
  expect(await authorStory(sql,world,{...beat,id:second.id,revision:second.revision,title:second.title,follows:[]})).not.toBeNull();
  expect(await authorStory(sql,world,{...edit,revision:4,retire:true})).not.toBeNull();
  expect(await read(a)).toMatchObject({body:"At the gates",storyRevision:3,sourceChange:null});
  expect(await read(b)).toMatchObject({body:"Night watch only",storyRevision:4,sourceChange:null});
});
