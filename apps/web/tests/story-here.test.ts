// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { addBeat, addPiece, linkEntity } from "@/lib/story/actions";
import { diff, readPatch } from "@/lib/story/canvas";
import { beginSceneWith, placesFor, sceneName, scenesWith } from "@/lib/story/here";
import { joinBeats, leaveBy, putInRoom } from "@/lib/story/room";
import { readStory, saveStory } from "@/lib/story/store";
import { closeDb, db } from "@/lib/world/db";
import { asWorldObjectId, type WorldId } from "@/lib/world/model";
import { PostgresDeskRepository } from "@/lib/world/postgres-store";
import { createWorld } from "@/lib/world/world-access";
import { MEMORY_REPOSITORY, must } from "./support";

afterAll(closeDb);
const place = async (world: WorldId, label: string) => { const id = asWorldObjectId(randomUUID()); must(await PostgresDeskRepository.open(db()).createEntity({ worldId: world, objectId: id, kind: "place", label }), label); return id; };

it.skipIf(MEMORY_REPOSITORY)("shows a place the scenes it is in, begins new ones, and keeps a scene's own board", async () => {
  const sql = db(), world = await createWorld(sql, randomBytes(32).toString("hex"), "Ironshore"), other = await createWorld(sql, randomBytes(32).toString("hex"), "Elsewhere");
  const gate = await place(world, "Norandell"), mill = await place(world, "The Mill");
  expect(await scenesWith(sql, world, gate)).toEqual([]);

  const toll = await beginSceneWith(sql, world, gate, "The toll at the gate");
  expect(await scenesWith(sql, world, gate)).toEqual([{ id: toll, title: "The toll at the gate", state: "planned" }]);
  // Another world's place can't be written about here, and its scenes can't be read from there.
  expect(await beginSceneWith(sql, other, gate, "Not here")).toBeNull();
  expect(await scenesWith(sql, other, gate)).toEqual([]);
  expect(await sceneName(sql, other, toll!)).toBeNull();
  expect(await sceneName(sql, world, toll!)).toBe("The toll at the gate");

  const open = await readStory(sql, world, "Ironshore"), [wall, ask, pay, refuse] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  let doc = addPiece(open.doc, { id: wall, title: "Over the wall" }, { x: 900, y: 0 });
  doc = addBeat(doc, toll!, { id: ask, title: "The guard asks for silver" });
  doc = addBeat(doc, toll!, { id: pay, title: "They pay" });
  doc = addBeat(doc, toll!, { id: refuse, title: "They refuse" }, { from: ask });
  doc = joinBeats(doc, toll!, refuse, pay).doc!;
  doc = leaveBy(doc, toll!, refuse, wall).doc!;
  doc = linkEntity(doc, toll!, { entityId: mill }, refuse);
  doc = putInRoom(doc, toll!, refuse, { x: 40, y: 260 });
  const patch = readPatch(JSON.parse(JSON.stringify(diff(open.doc, doc, open.revisions, open.canvasRevision))))!;
  await saveStory(sql, world, patch);

  const again = (await readStory(sql, world, "Ironshore")).doc, scene = again.story.scenes.find(s => s.id === toll)!;
  expect(scene.beats.find(b => b.id === pay)!.after!.map(l => l.from).sort()).toEqual([ask, refuse].sort());
  expect(again.story.links).toMatchObject([{ from: toll, to: wall, beats: [refuse] }]);
  expect(again.layout.rooms).toEqual({ [toll!]: { [refuse]: { x: 40, y: 260 } } });
  // Someone or something that is only in a beat is still in the scene.
  expect((await scenesWith(sql, world, mill)).map(s => s.id)).toEqual([toll]);
});

it.skipIf(MEMORY_REPOSITORY)("puts a new scene where the GM says, on a thread and after another scene", async () => {
  const sql = db(), world = await createWorld(sql, randomBytes(32).toString("hex"), "Ironshore"), gate = await place(world, "Norandell");
  const first = (await beginSceneWith(sql, world, gate, "The toll", { newThread: "The gate" }))!, { threads: [thread], start } = await placesFor(sql, world, gate);
  expect(thread).toMatchObject({ name: "The gate", scenes: [{ id: first, title: "The toll" }] });
  expect(start).toEqual({ thread: thread!.id, after: first });
  const second = (await beginSceneWith(sql, world, gate, "The guard talks", start))!, { doc } = await readStory(sql, world, "");
  expect(doc.story.links).toMatchObject([{ from: first, to: second }]);
  expect(doc.story.scenes.find(s => s.id === second)).toMatchObject({ thread: thread!.id, entities: [{ entityId: gate }] });
  expect(doc.layout.at[second]!.x).toBeGreaterThan(doc.layout.at[first]!.x);
  expect(await beginSceneWith(sql, world, gate, "Lost", { after: randomUUID() })).toBeNull();
});
