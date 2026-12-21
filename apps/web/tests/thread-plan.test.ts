// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { db, closeDb } from "@/lib/world/db";
import { asWorldId, asWorldObjectId } from "@/lib/world/model";
import { emptyPlan, threadPressure, validPlan } from "@/lib/narrative/thread-plan";
import { readThreads, writePlan } from "@/lib/narrative/thread-store";
import { MEMORY_REPOSITORY, testRepository, must } from "./support";

afterAll(closeDb);
const root = {id:randomUUID(), title:"The ferry drifts", from:"now", carried:false};
const effect = {id:randomUUID(), title:"The guild intervenes", from:root.id, carried:true};
const plan = {...emptyPlan(),threshold:1, evidence:["gate"], branches:[root,effect]};
it("accepts only ordered causes and settled evidence, and respects an override", () => {
  const known = new Set(["gate"]);
  expect(validPlan(plan, known)).toBe(true);
  expect(validPlan({...plan,branches:[effect,root]}, known)).toBe(false);
  expect(validPlan(plan, new Set())).toBe(false);
  expect(threadPressure(plan,1)).toBe("escalating");
  expect(threadPressure(plan,0)).toBe("active");
  expect(threadPressure({...plan,override:"dormant"},9)).toBe("dormant");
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
