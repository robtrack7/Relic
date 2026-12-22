// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { notesFor, readNotes, saveNotes } from "@/lib/librarian/notes";
import { closeDb, db } from "@/lib/world/db";
import { asCompositionId, asSessionId } from "@/lib/world/model";
import { createWorld, ownedWorlds, ownerDigest, replaceRecoveryKey, recoverWorkspace } from "@/lib/world/world-access";
import { scopedRepository } from "@/lib/world/scoped-repository";
import { MEMORY_REPOSITORY, must, testRepository } from "./support";

afterAll(closeDb);
it("does not treat world identifiers as workspace credentials", () => {
  expect(ownerDigest(randomUUID())).toBeNull();
  expect(ownerDigest(undefined)).toBeNull();
});

it.skipIf(MEMORY_REPOSITORY)("isolates two GMs and scopes the repository to the selected world", async () => {
  const sql = db();
  const token = randomBytes(32).toString("hex");
  const other = randomBytes(32).toString("hex");
  const first = await createWorld(sql, token, "Salt Coast");
  const second = await createWorld(sql, token, "Lantern Bay");
  const foreign = await createWorld(sql, other, "North Marsh");
  expect((await ownedWorlds(sql, token)).map(w => w.id).sort()).toEqual([first, second].sort());
  expect((await ownedWorlds(sql, other)).map(w => w.id)).toEqual([foreign]);
  expect(await ownedWorlds(sql)).toEqual([]);
  const raw = testRepository();
  const scoped = scopedRepository(raw, sql, async () => first);
  const desk = await scoped.openDesk(first);
  expect(desk.cards).toHaveLength(0);
  expect((await scoped.openComposition(desk.compositionId))?.worldId).toBe(first);
  for (const worldId of [second, foreign]) {
    const otherDesk = await raw.openDesk(worldId);
    expect(await scoped.openComposition(otherDesk.compositionId)).toBeNull();
    await expect(scoped.librarianHistory(worldId)).rejects.toThrow();
    await expect(scoped.renameWorld({ worldId, name: "Wrong world" })).rejects.toThrow();
    const sessionId = asSessionId(randomUUID());
    const prep = must(await raw.createSession({ worldId, sessionId, compositionId: asCompositionId(randomUUID()), title: "Market Day" }), "create");
    await expect(scoped.moveSession({ sessionId, observedVersion: prep.session.version, move: "start" })).rejects.toThrow();
    expect((await raw.openPrep(prep.session.compositionId))?.session.state).toBe("planned");
  }
});


it.skipIf(MEMORY_REPOSITORY)("rotates recovery keys and transfers browser access exactly once", async () => {
  const sql = db();
  const [token, first, second, next] = Array.from({length:4}, () => randomBytes(32).toString("hex")) as [string,string,string,string];
  const world = await createWorld(sql,token,"Bells");
  expect(await replaceRecoveryKey(sql,token,first)).toBe(true);
  expect(await replaceRecoveryKey(sql,token,second)).toBe(true);
  expect(await recoverWorkspace(sql,first,next)).toBe(false);
  const attempts = await Promise.all([recoverWorkspace(sql,second,next),recoverWorkspace(sql,second,next)]);
  expect(attempts.sort()).toEqual([false,true]);
  expect(await ownedWorlds(sql,token)).toHaveLength(0);
  expect((await ownedWorlds(sql,next))[0]?.id).toBe(world);
});

it.skipIf(MEMORY_REPOSITORY)("brings the GM's notes for the Librarian along with their worlds, and nobody else's", async () => {
  const sql = db();
  const [token, other, key, next] = Array.from({length:4}, () => randomBytes(32).toString("hex")) as [string,string,string,string];
  const world = await createWorld(sql,token,"Salt Coast"), foreign = await createWorld(sql,other,"North Marsh");
  const mine = {world:"No undead here.",everywhere:"We play three hours.",voice:"Dry and clipped."}, theirs = {world:"",everywhere:"Keep it short.",voice:""};
  await saveNotes(world,ownerDigest(token)!,mine);
  await saveNotes(foreign,ownerDigest(other)!,theirs);
  await replaceRecoveryKey(sql,token,key);
  expect(await recoverWorkspace(sql,key,next)).toBe(true);
  expect(await readNotes(world)).toEqual(mine);
  expect(await notesFor(world)).toContain("We play three hours.");
  // They can still be changed, and a new world gets the ones for every world.
  expect(await saveNotes(world,ownerDigest(next)!,{world:"Undead are fine."})).toEqual({...mine,world:"Undead are fine."});
  expect((await readNotes(await createWorld(sql,next,"Lantern Bay"))).everywhere).toBe(mine.everywhere);
  expect(await readNotes(foreign)).toEqual(theirs);
});
