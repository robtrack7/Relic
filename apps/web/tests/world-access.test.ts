// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { notesFor, readNotes, saveNotes } from "@/lib/librarian/notes";
import { closeDb, db } from "@/lib/world/db";
import { asCompositionId, asSessionId } from "@/lib/world/model";
import { browserName, createWorld, linkBrowser, linkedBrowsers, makeLinkCode, ownedWorlds, ownerDigest, ownerOf, replaceRecoveryKey, recoverWorkspace, unlinkBrowser } from "@/lib/world/world-access";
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

it.skipIf(MEMORY_REPOSITORY)("opens the same worlds in a second browser, once per code, until it is removed", async () => {
  const sql = db();
  const [desk, laptop, stranger, key, next] = Array.from({ length: 5 }, () => randomBytes(32).toString("hex")) as [string, string, string, string, string];
  const world = await createWorld(sql, desk, "Astra"), own = await createWorld(sql, laptop, "Mine already"), foreign = await createWorld(sql, stranger, "Elsewhere");
  const old = (await makeLinkCode(sql, desk))!, code = (await makeLinkCode(sql, desk))!;
  expect(code).toMatch(/^[2-9A-Z]{5}-[2-9A-Z]{5}$/);
  expect(await linkBrowser(sql, old, stranger, "Firefox")).toBe(false);
  expect(await linkBrowser(sql, code.toLowerCase().replace("-", " "), laptop, browserName("Mozilla/5.0 (Windows NT 10.0) Chrome/140 Safari/537"))).toBe(true);
  expect(await linkBrowser(sql, code, stranger, "Firefox")).toBe(false);
  // It keeps its own worlds, and works in the other's as their owner.
  expect((await ownedWorlds(sql, laptop)).map(w => w.id).sort()).toEqual([world, own].sort());
  expect((await ownedWorlds(sql, desk)).map(w => w.id)).toEqual([world]);
  expect(await ownerOf(sql, laptop, world)).toBe(ownerDigest(desk));
  expect(await ownerOf(sql, laptop, foreign)).toBeNull();
  expect(await ownerOf(sql, stranger, world)).toBeNull();
  // Only the browser they belong to sees or removes the others.
  expect(await linkedBrowsers(sql, laptop)).toEqual([]);
  const [linked] = await linkedBrowsers(sql, desk);
  expect(linked).toMatchObject({ label: "Chrome on Windows" });
  expect(await unlinkBrowser(sql, stranger, linked!.id)).toBe(false);
  expect(await unlinkBrowser(sql, desk, linked!.id)).toBe(true);
  expect(await ownerOf(sql, laptop, world)).toBeNull();

  // A browser with nothing of its own makes new worlds beside the ones it was given. Recovery shuts every browser out.
  const tablet = randomBytes(32).toString("hex");
  expect(await linkBrowser(sql, (await makeLinkCode(sql, desk))!, tablet, "Safari")).toBe(true);
  const added = await createWorld(sql, tablet, "Added there");
  expect((await ownedWorlds(sql, desk)).map(w => w.id).sort()).toEqual([world, added].sort());
  const waiting = (await makeLinkCode(sql, desk))!;
  await replaceRecoveryKey(sql, desk, key);
  expect(await recoverWorkspace(sql, key, next)).toBe(true);
  expect(await ownedWorlds(sql, tablet)).toEqual([]);
  expect(await linkBrowser(sql, waiting, tablet, "Safari")).toBe(false);
  // A code that has run out opens nothing.
  const late = (await makeLinkCode(sql, next))!;
  await sql`update workspace_links set expires_at = now() - interval '1 second' where workspace_id = (select id from ai_workspaces where owner_digest = ${ownerDigest(next)})`;
  expect(await linkBrowser(sql, late, tablet, "Safari")).toBe(false);
});
