// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { db, closeDb } from "@/lib/world/db";
import { asWorldId, asWorldObjectId } from "@/lib/world/model";
import { applyPlans, emptyPlan, validPlan } from "@/lib/narrative/thread-plan";
import { readThreads, writePlan } from "@/lib/narrative/thread-store";
import type { Saga } from "@/lib/narrative/model";
import { MEMORY_REPOSITORY, testRepository, must } from "./support";

afterAll(closeDb);
const saga: Saga = {
  worldName:"Harbor", source:"world", sessionsPlayed:1, now:{order:4,label:"Flood"},
  arcs:[{id:"A1",numeral:"",name:"Flood",span:"",state:"current"}], threads:[{id:"session-log",name:"Notes",pressure:"active"}],
  beats:[{id:"gate",title:"Gate opened",arcId:"A1",order:4,weight:1,state:"established",threadIds:["session-log"],objectIds:[]}],
  objects:[], forks:[], possibilities:[], pressures:[]
};
const root = {id:randomUUID(), title:"The ferry drifts", from:"now", carried:false};
const effect = {id:randomUUID(), title:"The guild intervenes", from:root.id, carried:true};
const plan = {...emptyPlan(),threshold:1, evidence:["gate"], branches:[root,effect]};
it("links causes, advances pressure and respects an override without moving Now", () => {
  const known = new Set(["gate"]);
  expect(validPlan(plan, known)).toBe(true);
  expect(validPlan({...plan,branches:[effect,root]}, known)).toBe(false);
  expect(validPlan(plan, new Set())).toBe(false);
  const thread = {id:"ferry",name:"Strike",revision:1,plan};
  const result = applyPlans(saga,[thread]);
  expect(result.threads).toEqual([{id:"ferry",name:"Strike",pressure:"escalating"}]);
  expect(result.beats[1]).toMatchObject({state:"planned", order:6, threadIds:["ferry"]});
  expect(result.now).toEqual(saga.now);
  expect(applyPlans(saga,[{...thread,plan:{...plan,override:"dormant"}}]).threads[0]?.pressure).toBe("dormant");
});

it.skipIf(MEMORY_REPOSITORY)("persists revisions on a real Thread and rejects stale and foreign edits", async () => {
  const sql = db(), world = asWorldId(randomUUID()), id = asWorldObjectId(randomUUID());
  const repo = testRepository();
  await repo.openDesk(world);
  must(await repo.createEntity({worldId:world,objectId:id,kind:"thread",label:"Strike"}),"create thread");
  const draft = {...plan,evidence:[]};
  expect(await writePlan(sql, world,id,0,plan)).toBe(false);
  expect(await writePlan(sql, world,id,0,draft)).toBe(true);
  expect(await writePlan(sql, world,id,0,draft)).toBe(false);
  expect(await writePlan(sql,asWorldId(randomUUID()),id,1,draft)).toBe(false);
  expect(await readThreads(sql,world)).toEqual([{id,name:"Strike",revision:1,plan:draft}]);
});
