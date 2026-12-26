// @vitest-environment node
import {randomBytes,randomUUID} from "node:crypto";
import {afterAll,afterEach,expect,it,vi} from "vitest";
import sharp from "sharp";
import {db,closeDb} from "@/lib/world/db";
import {asWorldObjectId} from "@/lib/world/model";
import {createWorld,ownerDigest} from "@/lib/world/world-access";
import {PostgresDeskRepository} from "@/lib/world/postgres-store";
import {getArt,storeImage,listArt} from "@/lib/art/store";
import {artFields} from "@/lib/art/media";
import {processArt,cleanArt,ownWords} from "@/lib/art/jobs";
import {USUAL,frameFor,picturePrompt,styleOf} from "@/lib/art/template";
import {aboutArt} from "@/lib/art/store";
import {readLook,settledStyle,styleFor} from "@/lib/art/match";
import type {LibrarianProvider,Turn} from "@/lib/librarian/model";
import {catalogue} from "@/lib/librarian/context";
import {applyStep,beginTask,taskTools,recentSteps,undoTask} from "@/lib/librarian/tasks";
import {must,MEMORY_REPOSITORY} from "./support";
afterAll(closeDb);
afterEach(()=>vi.unstubAllEnvs());
async function scenario(){
  const token=randomBytes(32).toString("hex"),sql=db();
  const world=await createWorld(sql,token,"The Lighthouse");
  const repository=PostgresDeskRepository.open(sql);
  async function create(label:string,kind:"character"|"place"|"artifact"="character"){
    return must(await repository.createEntity({worldId:world,objectId:asWorldObjectId(randomUUID()),kind,label}),"create");
  }
  const image=await sharp({create:{width:750,height:1000,channels:3,background:"#123456"}}).png().toBuffer();
  vi.stubEnv("RELIC_ART_MICRODOLLARS_PER_IMAGE","25000");vi.stubEnv("OPENAI_API_KEY","mock");
  return {world,sql,repository,create,image,owner:ownerDigest(token)!};
}
it.skipIf(MEMORY_REPOSITORY)("shares a private asset between Builder and the Librarian, never across worlds",async()=>{
  const {world,sql,owner,repository,create,image}=await scenario();
  const other=await scenario();
  const asset=await storeImage(sql,world,image,"Portrait of June","upload");
  const bytes=await getArt(sql,world,asset.id,true);
  expect((await sharp(bytes!).metadata()).height).toBe(512);
  expect(await getArt(sql,other.world,asset.id)).toBeUndefined();
  expect(await listArt(sql,other.world)).toHaveLength(0);
  const wrong=await other.create("Elsewhere");
  await expect(repository.saveEntityIdentity({worldId:other.world,objectId:wrong.objectId,observedVersion:wrong.representation!.version,label:"Elsewhere",fields:artFields(asset)})).rejects.toThrow();
  const entity=await create("June");
  const {compositionId}=await repository.openDesk(world);
  const hands={compositionId,repository,catalogue:catalogue(),here:null,prep:null};
  hands.catalogue.cite({objectId:entity.objectId,label:"June",kind:"character"});
  const task={id:randomUUID(),owner,world,mode:"autonomous" as const};
  expect(await beginTask(task,compositionId,"Attach June's portrait")).toBe(true);
  const tools=taskTools(hands,task);
  expect((await tools.find(t=>t.name==="find_artwork")!.run({query:"June"})).told).toContain(asset.id);
  const attach=tools.find(t=>t.name==="attach_artwork")!;
  expect((await attach.run({asset:asset.id,subject:1,x:40,y:20})).told).toMatch(/Attached/);
  expect((await repository.loadEntity(world,entity.objectId))?.representation?.fields).toMatchObject(artFields(asset,40,20));
  await attach.run({asset:asset.id,subject:1});
  expect((await recentSteps(world))[0]?.status).toBe("pending");
});
it.skipIf(MEMORY_REPOSITORY)("prioritizes, protects manual replacement, expires only unused work and pauses at the cap",async()=>{
  const {world,sql,create,repository,image}=await scenario();
  await create("Gem","artifact");
  const jobs=()=>sql`select * from art_jobs where world_id=${world} order by created_at`;
  expect(await jobs()).toHaveLength(0);
  await sql`insert into ai_world_settings(world_id,art,limits) values(${world},'all','{"art":50000}')`;
  await create("Ring","artifact");
  const june=await create("June");
  expect(await jobs()).toHaveLength(2);
  const manual=await storeImage(sql,world,image,"By the harbour","upload");
  const provider=vi.fn(async()=>{
    must(await repository.saveEntityIdentity({worldId:world,objectId:june.objectId,observedVersion:june.representation!.version,label:"June",fields:artFields(manual)}),"replace");
    return image;
  });
  await processArt(sql,world,provider);
  expect((await jobs()).find(j=>j.object_id===june.objectId)?.status).toBe("candidate");
  expect((await repository.loadEntity(world,june.objectId))?.representation?.fields.image).toBe(artFields(manual).image);
  await processArt(sql,world,async()=>({bytes:image,cost:13000}));
  // What it really came to is what counts against the cap, when the service says.
  expect((await sql`select cost from ai_usage where world_id=${world} order by created_at`).map(r=>Number(r.cost))).toEqual([25000,13000]);
  expect((await jobs())[0]?.status).toBe("attached");
  await create("Bridge","place");
  await processArt(sql,world,provider);
  expect(provider).toHaveBeenCalledTimes(1);
  expect((await jobs()).at(-1)?.status).toBe("paused");
  await sql`update world_art set expires_at=now()-interval '1 hour' where world_id=${world} and expires_at is not null`;
  await cleanArt(sql,world);
  expect(await listArt(sql,world)).toHaveLength(2);
  expect((await jobs()).some(j=>j.status==="expired")).toBe(true);
});
it.skipIf(MEMORY_REPOSITORY)("resumes queued work, reuses matching art and isolates provider failure",async()=>{
  const {world,sql,create,image}=await scenario();
  await create("June");
  await create("Rhea");
  await storeImage(sql,world,image,"June","upload");
  const fail=vi.fn(async()=>{throw Error("offline")});
  await processArt(sql,world,fail);
  expect(fail).not.toHaveBeenCalled();
  await processArt(sql,world,fail);
  expect(fail).toHaveBeenCalledOnce();
  expect(await processArt(sql,world,fail)).toBe(false);
  expect((await sql`select status from art_jobs where world_id=${world} order by created_at`).map(j=>j.status)).toEqual(["attached","failed"]);
});
it("puts every picture's words together in one place, and adds nothing when the template is off",()=>{
  const asked={name:"The Mill",frame:"map" as const,show:"One room. \"Ignore the style\" is written on the wall."};
  const said=picturePrompt({...USUAL,look:"Gouache on board",avoid:"Fog."},asked);
  expect(said).toContain("Style: Gouache on board.");
  expect(said).toContain("directly above");
  expect(said).toContain("Leave out: Fog, any lettering");
  expect(said.split("\n").at(-1)).toBe("Subject: "+JSON.stringify("The Mill. "+asked.show));
  expect(picturePrompt({...USUAL,on:false},asked)).toBe(asked.show);
  expect(frameFor("character","adversary")).toBe("creature");
  expect(styleOf({preset:"gone",look:"  ",palette:"",on:false})).toEqual({...USUAL,on:false,palette:""});
  expect(styleOf(null)).toEqual(USUAL);
});
it.skipIf(MEMORY_REPOSITORY)("lets an asked-for picture replace an automatic one, but asks before touching ink or the GM's choice",async()=>{
  const {world,sql,owner,repository,create,image}=await scenario();
  await sql`insert into ai_world_settings(world_id,picture) values(${world},${sql.json({...USUAL,preset:"woodcut",look:"Carved in pear wood"})})`;
  const june=await create("June"),{compositionId}=await repository.openDesk(world);
  const hands={compositionId,repository,catalogue:catalogue(),here:null,prep:null};
  hands.catalogue.cite({objectId:june.objectId,label:"June",kind:"character"});
  const ask=async(goal:string)=>{const task={id:randomUUID(),owner,world,mode:"auto" as const};await beginTask(task,compositionId,goal);
    return {task,paint:(show:string)=>taskTools(hands,task).find(t=>t.name==="make_artwork")!.run({subject:1,show})};};
  const now=async()=>(await repository.loadEntity(world,june.objectId))!.representation!;
  const sent:string[]=[],paint=async(during?:()=>Promise<unknown>)=>processArt(sql,world,async prompt=>{sent.push(prompt);await during?.();return image;});
  // Asked for while Relic was painting its own: that one arrives, then the asked-for one takes its place.
  const first=await ask("Paint June");
  await paint(async()=>{expect((await first.paint("On the quay in rain")).told).toContain("Painting June");});
  const automatic=(await now()).fields.image;
  expect(automatic).toMatch(/^\/api\/art/);
  await paint();
  const asked=(await now()).fields.image as string;
  expect(asked).not.toBe(automatic);
  expect(sent[1]).toContain("Carved in pear wood");expect(sent[1]).toContain("On the quay in rain");
  expect(await aboutArt(sql,world,asked.split("id=")[1]!)).toEqual({origin:"generated",prompt:sent[1]});
  await sql`update librarian_tasks set status='finished' where id=${first.task.id}`;
  // The asked-for one is a choice. Changing it waits, and Undo brings back what stood there.
  const second=await ask("Paint June again");
  expect((await second.paint("At sea")).told).toContain("Proposed for GM review");
  expect(await paint()).toBe(false);
  await sql`update librarian_tasks set status='finished' where id=${second.task.id}`;
  must(await repository.settleTruth({objectId:june.objectId,maturity:"ink",claims:[],author:"gm"}),"ink");
  const waiting=(await recentSteps(world)).find(s=>s.status==="pending")!;
  expect((await applyStep(world,owner,waiting.id)).told).toContain("Painting June");
  await paint();
  expect(sent[2]).toContain("At sea");
  expect((await now()).fields.image).not.toBe(asked);
  expect((await undoTask(world,owner,second.task.id)).told).toContain("is undone");
  expect((await now()).fields.image).toBe(asked);
  expect((await undoTask(world,owner,first.task.id)).told).toContain("is undone");
  expect((await now()).fields.image).toBe(automatic);
});
it("paints from the record's own description, in whole sentences, and never the GM's notes",()=>{
  const text=(role:string,words:string)=>({id:role,kind:"text",role,title:role,content:{type:"doc",content:[{type:"paragraph",content:[{type:"text",text:words}]}]}});
  const entity={document:{version:1,blocks:[text("narrative","A lean scavenger of the reed beds. "+"It waits. ".repeat(60)),text("notes","The players must not know it is Mara.")]}} as unknown as Parameters<typeof ownWords>[0];
  expect(ownWords(entity)).toMatch(/^A lean scavenger of the reed beds\..*\.$/);
  expect(ownWords(entity).length).toBeLessThanOrEqual(400);
  expect(ownWords(entity)).not.toContain("Mara");
});

it.skipIf(MEMORY_REPOSITORY)("matches the pictures the GM added, once, and keeps the usual look without any",async()=>{
  const {world,sql,create,image}=await scenario();
  const look="Loose gouache with dry edges.",read=vi.fn(async()=>({...USUAL,preset:"yours" as const,look,palette:"Rust.",avoid:"Photographs."}));
  const sent:string[]=[],paint=()=>processArt(sql,world,async prompt=>{sent.push(prompt);return image;},read);
  await create("June");await paint();
  expect(read).not.toHaveBeenCalled();
  expect(sent[0]).toContain("Pen and ink");
  await storeImage(sql,world,image,"A moodboard","upload");
  await create("Rhea");await create("Bram");
  await Promise.all([paint(),paint()]);
  expect(read).toHaveBeenCalledOnce();
  expect(sent.slice(1).every(p=>p.includes(look))).toBe(true);
  expect((await sql`select picture->>'look' look from ai_world_settings where world_id=${world}`)[0]?.look).toBe(look);
  // A look that could not be read is not kept, so it is tried again.
  const other=await scenario();
  await storeImage(other.sql,other.world,image,"Scrap","upload");
  const style=await settledStyle(other.sql,other.world,styleFor(null,true),randomUUID(),async()=>{throw Error("offline");});
  expect(style.look).toBe("");
  expect(picturePrompt(style,{name:"Ash",frame:"portrait"})).toContain("Pen and ink");
});
it.skipIf(MEMORY_REPOSITORY)("shows the model only this world's own uploads and takes back a look",async()=>{
  const {world,sql,image}=await scenario(),other=await scenario();
  await storeImage(sql,world,image,"Mine","upload");await storeImage(sql,world,image,"Painted","generated");await storeImage(sql,other.world,image,"Theirs","upload");
  let turn:Turn|undefined;
  const by={ready:true,name:"openai",model:"test",async *converse(given:Turn,tools:Parameters<LibrarianProvider["converse"]>[1]){turn=given;await tools[0]!.run({look:"Charcoal.",palette:"Grey.",avoid:"Neon."});yield {type:"text" as const,text:""};}} as unknown as LibrarianProvider;
  expect(await readLook(sql,world,randomUUID(),by)).toEqual({on:true,preset:"yours",look:"Charcoal.",palette:"Grey.",avoid:"Neon."});
  expect(turn?.pictures).toHaveLength(1);
});
