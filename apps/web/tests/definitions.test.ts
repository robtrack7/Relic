// @vitest-environment node
import {randomBytes,randomUUID} from "node:crypto";
import {afterAll,it,expect} from "vitest";
import {db,closeDb} from "@/lib/world/db";
import {createWorld} from "@/lib/world/world-access";
import {asWorldObjectId} from "@/lib/world/model";
import {PostgresDeskRepository} from "@/lib/world/postgres-store";
import {changeDefinition,readDefinitions,type DefinitionFields} from "@/lib/mechanics/definitions";
import type {Sql} from "postgres";
import {MEMORY_REPOSITORY} from "./support";
afterAll(closeDb);
it.skipIf(MEMORY_REPOSITORY)("shares one spell, protects impact review and isolates holders and worlds",async()=>{
  const sql=db(),repo=PostgresDeskRepository.open(sql);
  const world=await createWorld(sql,randomBytes(32).toString("hex"),"Ember");
  const other=await createWorld(sql,randomBytes(32).toString("hex"),"Other");
  const make=async(label:string)=>{
    const objectId=asWorldObjectId(randomUUID());
    expect((await repo.createEntity({objectId,worldId:world,label,kind:"character"})).state).toBe("ok");
    return {objectId};
  };
  const a=await make("June"),b=await make("River");
  const fields:DefinitionFields={kind:"spell",name:"Light",description:"Illuminates a room",expression:"2d6+1"};
  const run=(holder:typeof a|undefined,cmd:Parameters<typeof changeDefinition>[3],scope=world)=>
    sql.begin(tx=>changeDefinition(tx as unknown as Sql,scope,holder,cmd));
  const id=await run(a,{action:"create",fields});
  const initial=await readDefinitions(sql,world,a);
  await run(b,{action:"link",id});
  await expect(run(undefined,{action:"edit",id,version:initial.definitions[0]!.version,fields})).rejects.toThrow();
  const use={...initial.uses[0]!,quantity:4,spent:2,override_roll:"d8"};
  await run(a,{action:"update",use});
  await expect(run(a,{action:"update",use})).rejects.toThrow();
  await expect(run(a,{action:"create",fields},other)).rejects.toThrow();
  await expect(run(a,{action:"create",fields:{...fields,expression:"eval(1)"}})).rejects.toThrow();
  const current=await readDefinitions(sql,world,b);
  expect(current.definitions[0]!.holders.sort()).toEqual(["June","River"]);
  expect(current.uses[0]).toMatchObject({quantity:1,spent:0,override_roll:""});
  await run(undefined,{action:"edit",id,version:current.definitions[0]!.version,fields:{...fields,name:"Moonlight"}});
  const saved=await readDefinitions(sql,world,a);
  expect(saved.uses[0]).toMatchObject({quantity:4,spent:2,override_roll:"d8"});
  expect(saved.definitions.map(d=>d.name)).toEqual(["Moonlight"]);
  expect((await readDefinitions(sql,other)).definitions).toEqual([]);
});
