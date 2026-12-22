// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { addPiece, linkEntity, takeUp, toShelf } from "@/lib/story/actions";
import { diff, readPatch } from "@/lib/story/canvas";
import type { StoryDoc } from "@/lib/story/model";
import { changeShelf, readShelf } from "@/lib/story/shelf-store";
import { readStory, saveStory, type WorldEvents } from "@/lib/story/store";
import { closeDb, db } from "@/lib/world/db";
import { asCardId, asWorldObjectId, emptyLayoutAt, type RepresentationKind, type WorldId } from "@/lib/world/model";
import { PostgresDeskRepository } from "@/lib/world/postgres-store";
import { createWorld } from "@/lib/world/world-access";
import { MEMORY_REPOSITORY, must } from "./support";

afterAll(closeDb);
const id = () => randomUUID() as string, NONE: WorldEvents = { placed: [], loose: [] };
const fresh = () => createWorld(db(), randomBytes(32).toString("hex"), "Shelf test");
const make = async (world: WorldId, kind: RepresentationKind, label: string) => { const made = id(); must(await PostgresDeskRepository.open(db()).createEntity({ worldId: world, objectId: asWorldObjectId(made), kind, label }), label); return made; };
async function save(world: WorldId, change: (doc: StoryDoc) => StoryDoc) {
  const was = await readStory(db(), world, "");
  expect(await saveStory(db(), world, readPatch(JSON.parse(JSON.stringify(diff(was.doc, change(was.doc), was.revisions, was.canvasRevision))))!)).toMatchObject({ saved: true });
}

describe.skipIf(MEMORY_REPOSITORY)("one shelf for every view", () => {
  it("shows an idea jotted on a board on the Story canvas, and the other way round", async () => {
    const world = await fresh(), here = id(), there = id();
    expect(await changeShelf(db(), world, NONE, { do: "jot", id: here, title: "A door nobody built" })).toMatchObject({ items: [{ id: here, title: "A door nobody built", is: "idea" }] });
    expect((await readStory(db(), world, "")).doc.layout.shelf).toEqual([here]);
    await save(world, doc => toShelf(addPiece(doc, { id: there, kind: "idea", title: "The ferryman’s ledger", state: "possible" }, { x: 0, y: 0 }), new Set([there])));
    expect((await readShelf(db(), world, NONE)).map(i => i.title)).toEqual(["A door nobody built", "The ferryman’s ledger"]);
  });

  it("turns an idea into a note card and takes it off the shelf", async () => {
    const world = await fresh(), idea = id();
    await changeShelf(db(), world, NONE, { do: "jot", id: idea, title: "Salt in the grain", image: "/world/salt.png" });
    const answer = await changeShelf(db(), world, NONE, { do: "take", id: idea });
    if (!("items" in answer) || !answer.placed) throw new Error("not placed");
    expect(answer.items).toEqual([]);
    expect(await db()`select kind,label,fields->>'image' as image from representations where object_id=${answer.placed}`).toMatchObject([{ kind: "note", label: "Salt in the grain", image: "/world/salt.png" }]);
    expect((await readStory(db(), world, "")).doc.story.scenes).toEqual([]);
  });

  it("won't flatten a whole scene into a note", async () => {
    const world = await fresh(), scene = id();
    await save(world, doc => toShelf(addPiece(doc, { id: scene, title: "The toll gate", beats: [{ id: "one", title: "They ask for a name" }] }, { x: 0, y: 0 }), new Set([scene])));
    expect(await changeShelf(db(), world, NONE, { do: "take", id: scene })).toEqual({ problem: "That is a whole scene. Its place is on the Story canvas." });
    expect((await readShelf(db(), world, NONE)).map(i => i.id)).toEqual([scene]);
  });

  it("keeps a card in the world, and links it to the scene it is dropped on", async () => {
    const world = await fresh(), scene = id(), who = await make(world, "character", "Ines Tarrow"), repo = PostgresDeskRepository.open(db()), desk = await repo.openDesk(world), jotted = id();
    must(await repo.captureCard({ cardId: asCardId(id()), objectId: asWorldObjectId(jotted), compositionId: desk.compositionId, body: "Who pays the ferry?\nNobody asks.", layout: emptyLayoutAt(0, 0), author: "gm" }), "capture");
    expect(await changeShelf(db(), world, NONE, { do: "aside", ids: [who, jotted] })).toMatchObject({ items: [{ id: who, title: "Ines Tarrow", is: "card", kind: "person" }, { id: jotted, title: "Who pays the ferry?", is: "card", kind: "clue" }] });
    // Its last card can go: the shelf is somewhere to be. So is a scene, afterwards.
    const [card] = await db()<{ id: string }[]>`select id from composition_items where object_id=${jotted}`;
    must(await repo.removeCards({ compositionId: desk.compositionId, cardIds: [asCardId(card!.id)] }), "remove");
    const standing = () => db()`select lifecycle from world_objects where id=${jotted}`;
    expect(await standing()).toMatchObject([{ lifecycle: "active" }]);
    await save(world, doc => takeUp(takeUp(linkEntity(linkEntity(addPiece(doc, { id: scene, title: "The crossing" }, { x: 0, y: 0 }), scene, { entityId: who }), scene, { entityId: jotted }), who), jotted));
    const { doc, entities } = await readStory(db(), world, "");
    expect(doc.layout.kept).toBeUndefined();
    expect(doc.story.scenes[0]?.entities.map(e => e.entityId).sort()).toEqual([who, jotted].sort());
    expect(entities.map(e => e.name)).toContain("Who pays the ferry?");
  });

  it("only takes what belongs there", async () => {
    const world = await fresh(), other = await make(await fresh(), "character", "Someone else"), thread = await make(world, "thread", "Who holds the pass"), event = await make(world, "event", "The pass closed");
    expect(await changeShelf(db(), world, NONE, { do: "aside", ids: [other] })).toHaveProperty("problem");
    expect(await changeShelf(db(), world, NONE, { do: "aside", ids: [thread] })).toHaveProperty("problem");
    expect(await changeShelf(db(), world, NONE, { do: "aside", ids: [event] })).toHaveProperty("problem");
    // The same event, waiting for its place in the story, is there already.
    const loose: WorldEvents = { placed: [], loose: [{ id: event, title: "The pass closed", settled: false, threadIds: [], with: [] }] };
    expect(await changeShelf(db(), world, loose, { do: "aside", ids: [event] })).toMatchObject({ items: [{ id: event, is: "event" }] });
    expect(await changeShelf(db(), world, loose, { do: "take", id: event })).toMatchObject({ placed: event, items: [{ id: event }] });
    expect(await changeShelf(db(), world, loose, { do: "drop", id: event })).toHaveProperty("problem");
  });

  it("lets a card go without touching the world", async () => {
    const world = await fresh(), who = await make(world, "place", "Low Ferry");
    await changeShelf(db(), world, NONE, { do: "aside", ids: [who] });
    expect(await changeShelf(db(), world, NONE, { do: "drop", id: who })).toMatchObject({ items: [] });
    expect(await db()`select lifecycle from world_objects where id=${who}`).toMatchObject([{ lifecycle: "active" }]);
  });
});
