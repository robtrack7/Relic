// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { closeDb } from "@/lib/world/db";
import { sessionLine } from "@/lib/world/session";
import {
  asBeatId,
  asCaptureId,
  asCardId,
  asChecklistItemId,
  asCompositionId,
  asContextEntryId,
  asSceneId,
  asSessionId,
  asWorldId,
  emptyLayoutAt,
  type Prep,
  type WorldId,
  type WorldObjectId
} from "@/lib/world/model";
import type { DeskRepository } from "@/lib/world/repository";
import { contextObjects, moveRefusal, readiness, readinessLine, undoRemaining, UNDO_WINDOW_MS } from "@/lib/world/session";

import { must, testRepository } from "./support";

/**
 * Increment 2: the Session model (SES-001, PREP-005/006/007/010, STG-015).
 * Everything here is Session-local composition — none of it touches an object.
 */

let WORLD: WorldId;
let repo: DeskRepository;

beforeEach(() => {
  WORLD = asWorldId(randomUUID());
  repo = testRepository();
});

afterAll(async () => {
  await closeDb();
});

async function session(title = "Session"): Promise<Prep> {
  await repo.openDesk(WORLD);
  return must(await repo.createSession({
    worldId: WORLD,
    sessionId: asSessionId(randomUUID()),
    compositionId: asCompositionId(randomUUID()),
    title
  }), "create the session");
}

async function capture(body: string): Promise<WorldObjectId> {
  const desk = await repo.openDesk(WORLD);
  return must(await repo.captureCard({
    compositionId: desk.compositionId,
    cardId: asCardId(randomUUID()),
    objectId: randomUUID() as WorldObjectId,
    body,
    layout: emptyLayoutAt(0, 0),
    author: "gm"
  }), `capture ${body}`).objectId;
}

const reopen = async (prep: Prep) => (await repo.openPrep(prep.session.compositionId))!;

describe("Session number", () => {
  it("numbers a world's sessions 1, 2, 3 and starts again in another world", async () => {
    const first = await session("Under Oath");
    const second = await session("Letters from Valemark");
    expect([first.session.number, second.session.number]).toEqual([1, 2]);
    WORLD = asWorldId(randomUUID());
    expect((await session("Elsewhere")).session.number).toBe(1);
  });

  it("is on the workspace summary", async () => {
    await session();
    const workspace = await repo.openWorld(WORLD);
    expect(workspace.sessions[0]).toMatchObject({ number: 1, state: "planned" });
  });
});

describe("Scenes holding beats (PREP-005)", () => {
  it("orders the running order scene by scene, then the beats in no scene", async () => {
    const prep = await session();
    const sessionId = prep.session.id;
    const harbour = asSceneId(randomUUID());
    const spire = asSceneId(randomUUID());
    must(await repo.setScene({ sessionId, sceneId: harbour, title: "Harbour reopens", purpose: null, placeId: null }), "harbour");
    must(await repo.setScene({ sessionId, sceneId: spire, title: "Night at the Spire", purpose: "The bell cage is warm", placeId: null }), "spire");
    must(await repo.setBeat({ sessionId, sceneId: spire, beatId: asBeatId(randomUUID()), body: "The stair", refs: [], author: "gm" }), "stair");
    must(await repo.setBeat({ sessionId, beatId: asBeatId(randomUUID()), body: "Loose idea", refs: [], author: "gm" }), "loose");
    must(await repo.setBeat({ sessionId, sceneId: harbour, beatId: asBeatId(randomUUID()), body: "The chain comes down", refs: [], author: "gm" }), "chain");

    const after = await reopen(prep);
    expect(after.scenes.map(scene => scene.title)).toEqual(["Harbour reopens", "Night at the Spire"]);
    expect(after.beats.map(beat => beat.body)).toEqual(["The chain comes down", "The stair", "Loose idea"]);
    expect(after.beats.map(beat => beat.sceneId)).toEqual([harbour, spire, null]);

    must(await repo.reorderScenes({ sessionId, sceneIds: [spire, harbour] }), "reorder scenes");
    expect((await reopen(prep)).beats.map(beat => beat.body)).toEqual(["The stair", "The chain comes down", "Loose idea"]);
  });

  it("a scene may name where it happens, resolved to its name", async () => {
    const prep = await session();
    const spire = await capture("Watcher's Spire");
    const scene = must(await repo.setScene({ sessionId: prep.session.id, sceneId: asSceneId(randomUUID()), title: "Night", purpose: null, placeId: spire }), "scene");
    expect(scene.place?.objectId).toBe(spire);
  });

  it("reorders beats within one scene and refuses a list from another", async () => {
    const prep = await session();
    const sessionId = prep.session.id;
    const scene = asSceneId(randomUUID());
    must(await repo.setScene({ sessionId, sceneId: scene, title: "Spire", purpose: null, placeId: null }), "scene");
    const [a, b] = [asBeatId(randomUUID()), asBeatId(randomUUID())];
    must(await repo.setBeat({ sessionId, sceneId: scene, beatId: a, body: "A", refs: [], author: "gm" }), "a");
    must(await repo.setBeat({ sessionId, sceneId: scene, beatId: b, body: "B", refs: [], author: "gm" }), "b");
    const loose = asBeatId(randomUUID());
    must(await repo.setBeat({ sessionId, beatId: loose, body: "Loose", refs: [], author: "gm" }), "loose");

    expect((await repo.reorderBeats({ sessionId, sceneId: scene, beatIds: [b, a, loose] })).state).toBe("refused");
    const ordered = must(await repo.reorderBeats({ sessionId, sceneId: scene, beatIds: [b, a] }), "reorder");
    expect(ordered.map(beat => beat.body)).toEqual(["B", "A", "Loose"]);
  });

  it("moving a beat to another scene puts it at that scene's end; rewording keeps its place", async () => {
    const prep = await session();
    const sessionId = prep.session.id;
    const [one, two] = [asSceneId(randomUUID()), asSceneId(randomUUID())];
    must(await repo.setScene({ sessionId, sceneId: one, title: "One", purpose: null, placeId: null }), "one");
    must(await repo.setScene({ sessionId, sceneId: two, title: "Two", purpose: null, placeId: null }), "two");
    const moving = asBeatId(randomUUID());
    must(await repo.setBeat({ sessionId, sceneId: one, beatId: moving, body: "Moves", refs: [], author: "gm" }), "moving");
    must(await repo.setBeat({ sessionId, sceneId: two, beatId: asBeatId(randomUUID()), body: "Already there", refs: [], author: "gm" }), "there");

    must(await repo.setBeat({ sessionId, beatId: moving, body: "Moves, reworded", refs: [], author: "gm" }), "reword");
    expect((await reopen(prep)).beats.find(beat => beat.id === moving)?.sceneId).toBe(one);

    must(await repo.setBeat({ sessionId, sceneId: two, beatId: moving, body: "Moves, reworded", refs: [], author: "gm" }), "move");
    expect((await reopen(prep)).beats.map(beat => beat.body)).toEqual(["Already there", "Moves, reworded"]);
  });

  it("removing a scene retires its beats with it", async () => {
    const prep = await session();
    const sessionId = prep.session.id;
    const scene = asSceneId(randomUUID());
    must(await repo.setScene({ sessionId, sceneId: scene, title: "Cut", purpose: null, placeId: null }), "scene");
    must(await repo.setBeat({ sessionId, sceneId: scene, beatId: asBeatId(randomUUID()), body: "Gone too", refs: [], author: "gm" }), "beat");
    must(await repo.removeScene({ sceneId: scene }), "remove");
    const after = await reopen(prep);
    expect(after.scenes).toEqual([]);
    expect(after.beats).toEqual([]);
  });

  it("refuses a beat placed in another session's scene", async () => {
    const mine = await session("Mine");
    const theirs = await session("Theirs");
    const scene = asSceneId(randomUUID());
    must(await repo.setScene({ sessionId: theirs.session.id, sceneId: scene, title: "Theirs", purpose: null, placeId: null }), "scene");
    const result = await repo.setBeat({ sessionId: mine.session.id, sceneId: scene, beatId: asBeatId(randomUUID()), body: "Stray", refs: [], author: "gm" });
    expect(result.state).toBe("missing");
  });
});

describe("Session context (PREP-006)", () => {
  it("holds objects and whole Sections, resolved to what the Section holds now", async () => {
    const prep = await session();
    const sessionId = prep.session.id;
    const kael = await capture("Kael Durin");
    const mara = await capture("Mara Veyra");
    const desk = await repo.openDesk(WORLD);
    const maraCard = desk.cards.find(card => card.objectId === mara)!;
    must(await repo.changeCollection({
      compositionId: desk.compositionId,
      observedVersion: desk.spatial?.version ?? 1,
      command: { kind: "create", id: "research", title: "Ironshore research", cardIds: [maraCard.cardId], collapsed: false }
    }), "section");

    must(await repo.setContextEntry({ sessionId, entryId: asContextEntryId(randomUUID()), target: { kind: "section", compositionId: desk.compositionId, sectionId: "research" }, relevance: null }), "section entry");
    must(await repo.setContextEntry({ sessionId, entryId: asContextEntryId(randomUUID()), target: { kind: "object", objectId: kael }, relevance: "Knows about the ledger" }), "kael entry");
    must(await repo.setContextEntry({ sessionId, entryId: asContextEntryId(randomUUID()), target: { kind: "object", objectId: mara }, relevance: null }), "mara entry");

    const after = await reopen(prep);
    expect(after.context.map(entry => entry.target.kind)).toEqual(["section", "object", "object"]);
    const section = after.context[0]!.target;
    expect(section.kind === "section" && section.title).toBe("Ironshore research");
    expect(section.kind === "section" && section.members.map(ref => ref.objectId)).toEqual([mara]);
    expect(after.context[1]!.relevance).toBe("Knows about the ledger");
    // Mara is in the Section and on her own: counted once.
    expect(contextObjects(after).map(ref => ref.objectId)).toEqual([mara, kael]);
  });

  it("bringing what is already there revises it instead of adding a twin", async () => {
    const prep = await session();
    const kael = await capture("Kael");
    const first = must(await repo.setContextEntry({ sessionId: prep.session.id, entryId: asContextEntryId(randomUUID()), target: { kind: "object", objectId: kael }, relevance: null }), "first");
    const again = must(await repo.setContextEntry({ sessionId: prep.session.id, entryId: asContextEntryId(randomUUID()), target: { kind: "object", objectId: kael }, relevance: "Expected at the Audience" }), "again");
    expect(again.id).toBe(first.id);
    expect((await reopen(prep)).context).toHaveLength(1);
  });

  it("removing from context never touches the object, and another world's object is refused", async () => {
    const prep = await session();
    const kael = await capture("Kael");
    const entry = must(await repo.setContextEntry({ sessionId: prep.session.id, entryId: asContextEntryId(randomUUID()), target: { kind: "object", objectId: kael }, relevance: null }), "entry");
    must(await repo.removeContextEntry({ entryId: entry.id }), "remove");
    expect((await reopen(prep)).context).toEqual([]);
    expect((await repo.loadEntity(WORLD, kael))).not.toBeNull();

    const home = WORLD;
    WORLD = asWorldId(randomUUID());
    const stranger = await capture("Stranger");
    WORLD = home;
    const refused = await repo.setContextEntry({ sessionId: prep.session.id, entryId: asContextEntryId(randomUUID()), target: { kind: "object", objectId: stranger }, relevance: null });
    expect(refused.state).toBe("missing");
  });
});

describe("Checklist (PREP-007)", () => {
  it("adds, completes, reopens and removes items in order", async () => {
    const prep = await session();
    const sessionId = prep.session.id;
    const map = asChecklistItemId(randomUUID());
    must(await repo.setChecklistItem({ sessionId, itemId: asChecklistItemId(randomUUID()), body: "Stat block: Drowned Bellringer", done: true, inStage: false }), "stat block");
    must(await repo.setChecklistItem({ sessionId, itemId: map, body: "Map of the Spire stair", done: false, inStage: true }), "map");
    const done = must(await repo.setChecklistItem({ sessionId, itemId: map, body: "Map of the Spire stair", done: true, inStage: true }), "complete");
    expect(done).toMatchObject({ done: true, inStage: true, position: 2 });

    must(await repo.setChecklistItem({ sessionId, itemId: map, body: "Map of the Spire stair", done: false, inStage: true }), "reopen");
    let after = await reopen(prep);
    expect(after.checklist.map(item => [item.body, item.done])).toEqual([["Stat block: Drowned Bellringer", true], ["Map of the Spire stair", false]]);

    must(await repo.removeChecklistItem({ itemId: map }), "remove");
    after = await reopen(prep);
    expect(after.checklist).toHaveLength(1);
  });
});

describe("Readiness (PREP-010)", () => {
  it("warns about sparse prep and never blocks", async () => {
    const prep = await session();
    const value = readiness(prep);
    expect(value.warnings).toEqual(["No brief yet", "No scenes or beats", "Nothing in context"]);
    // Sparse prep still enters Stage.
    const live = must(await repo.moveSession({ sessionId: prep.session.id, move: "start", observedVersion: prep.session.version }), "start sparse");
    expect(live.state).toBe("in_play");
  });

  it("counts open checklist items in its line", async () => {
    const prep = await session();
    for (const [body, done] of [["a", true], ["b", false], ["c", false]] as const) {
      must(await repo.setChecklistItem({ sessionId: prep.session.id, itemId: asChecklistItemId(randomUUID()), body, done, inStage: false }), body);
    }
    expect(readinessLine(readiness(await reopen(prep)))).toBe("2 open items");
  });
});

describe("Lifecycle (SES-001, STG-015)", () => {
  it("planned → ready → in play → played, with stamps", async () => {
    const prep = await session();
    const sessionId = prep.session.id;
    const ready = must(await repo.moveSession({ sessionId, move: "ready", observedVersion: prep.session.version }), "ready");
    expect(ready).toMatchObject({ state: "ready" });
    expect(ready.readyAt).not.toBeNull();

    const live = must(await repo.moveSession({ sessionId, move: "start", observedVersion: ready.version }), "start");
    expect(live.state).toBe("in_play");
    expect(live.startedAt).not.toBeNull();

    const ended = must(await repo.moveSession({ sessionId, move: "end", observedVersion: live.version }), "end");
    expect(ended.state).toBe("played");
    expect(ended.endedAt).not.toBeNull();
    expect(ended.readyAt).toBe(ready.readyAt);
  });

  it("Undo inside the window puts the Session back in play", async () => {
    const prep = await session();
    const sessionId = prep.session.id;
    const live = must(await repo.moveSession({ sessionId, move: "start", observedVersion: prep.session.version }), "start");
    const ended = must(await repo.moveSession({ sessionId, move: "end", observedVersion: live.version }), "end");
    const back = must(await repo.moveSession({ sessionId, move: "undo_end", observedVersion: ended.version }), "undo");
    expect(back).toMatchObject({ state: "in_play", endedAt: null });
  });

  it("explicitly confirming the end closes the undo window without changing when play ended", async () => {
    const prep = await session();
    const live = must(await repo.moveSession({ sessionId: prep.session.id, move: "start", observedVersion: prep.session.version }), "start");
    const ended = must(await repo.moveSession({ sessionId: prep.session.id, move: "end", observedVersion: live.version }), "end");
    const confirmed = must(await repo.moveSession({ sessionId: prep.session.id, move: "confirm_end", observedVersion: ended.version }), "confirm end");
    expect(confirmed.endedAt).toBe(ended.endedAt);
    expect(confirmed.settlementConfirmedAt).not.toBeNull();
    expect(undoRemaining(confirmed, Date.now())).toBe(0);
  });

  it("backs out of a session started too soon, keeping what was written down", async () => {
    const prep = await session();
    const sessionId = prep.session.id, sceneId = asSceneId(randomUUID()), beatId = asBeatId(randomUUID());
    must(await repo.setScene({ sessionId, sceneId, title: "The gate", purpose: null, placeId: null }), "scene");
    must(await repo.setBeat({ sessionId, sceneId, beatId, body: "It opens.", refs: [], author: "gm" }), "beat");
    expect((await repo.moveSession({ sessionId, move: "unstart", observedVersion: prep.session.version })).state).toBe("refused");
    const live = must(await repo.moveSession({ sessionId, move: "start", observedVersion: prep.session.version }), "start");
    expect((await reopen(prep)).beats[0]!.reachedAt).toBeTruthy();
    must(await repo.capture({ sessionId, captureId: asCaptureId(randomUUID()), kind: "roll", body: "d20 = 4", sceneId: null }), "capture");
    const back = must(await repo.moveSession({ sessionId, move: "unstart", observedVersion: live.version }), "back");
    expect(back).toMatchObject({ state: "ready", startedAt: null, endedAt: null });
    const now = await reopen(prep);
    expect(now.stage).toMatchObject({ sceneId: null, beatId: null });
    expect(now.beats[0]!.reachedAt).toBeFalsy();
    expect(now.stage.captures).toHaveLength(1);
    // It is out of the way of another session, and can be started again.
    expect(must(await repo.moveSession({ sessionId, move: "start", observedVersion: back.version }), "again").state).toBe("in_play");
  });

  it("the undo window closes after a minute", () => {
    const endedAt = "2026-11-21T20:00:00.000Z";
    const ended = { state: "played" as const, endedAt };
    const at = Date.parse(endedAt);
    expect(undoRemaining(ended, at + 2_000)).toBe(UNDO_WINDOW_MS - 2_000);
    expect(moveRefusal(ended, "undo_end", at + 59_000)).toBeNull();
    expect(moveRefusal(ended, "undo_end", at + UNDO_WINDOW_MS)).toMatch(/passed/);
  });

  it("refuses moves the lifecycle does not have, and stale versions", async () => {
    const prep = await session();
    const sessionId = prep.session.id;
    expect((await repo.moveSession({ sessionId, move: "end", observedVersion: prep.session.version })).state).toBe("refused");
    expect((await repo.moveSession({ sessionId, move: "undo_end", observedVersion: prep.session.version })).state).toBe("refused");
    expect((await repo.moveSession({ sessionId, move: "ready", observedVersion: prep.session.version + 5 })).state).toBe("refused");
    const ready = must(await repo.moveSession({ sessionId, move: "ready", observedVersion: prep.session.version }), "ready");
    const back = must(await repo.moveSession({ sessionId, move: "unready", observedVersion: ready.version }), "unready");
    expect(back).toMatchObject({ state: "planned", readyAt: null });
  });

  it("a world has one session in play at a time", async () => {
    const first = await session("First");
    const second = await session("Second");
    must(await repo.moveSession({ sessionId: first.session.id, move: "start", observedVersion: first.session.version }), "first live");
    const refused = await repo.moveSession({ sessionId: second.session.id, move: "start", observedVersion: second.session.version });
    expect(refused).toMatchObject({ state: "refused" });
  });
});

it("keeps the session number once in a manually named heading", () => {
  expect(sessionLine({ number: 2, title: "Session 2 · The Lower Tide", state: "planned" })).toBe("Session 2 · The Lower Tide · Planned");
});
