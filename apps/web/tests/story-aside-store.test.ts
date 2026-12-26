// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { addPiece, connect, linkEntity, setColour, setThread } from "@/lib/story/actions";
import { restoreScene, setAside, throwAwayAside, unplayedIn } from "@/lib/story/aside";
import { deleteScene } from "@/lib/story/delete-store";
import { decideUnplayed } from "@/lib/story/aside-store";
import { diff } from "@/lib/story/canvas";
import type { StoryDoc } from "@/lib/story/model";
import { playFrom } from "@/lib/story/play";
import { prepareScene } from "@/lib/story/prepare";
import { putInRoom } from "@/lib/story/room";
import { readStory, saveStory } from "@/lib/story/store";
import { closeDb, db } from "@/lib/world/db";
import { asCompositionId, asWorldObjectId, type SessionId, type WorldId } from "@/lib/world/model";
import { PostgresDeskRepository } from "@/lib/world/postgres-store";
import { createWorld } from "@/lib/world/world-access";
import { MEMORY_REPOSITORY, must } from "./support";

afterAll(closeDb);
const id = () => randomUUID() as string;
const open = (world: WorldId) => readStory(db(), world, "The coast");
async function change(world: WorldId, how: (doc: StoryDoc) => StoryDoc) {
  const was = await open(world), patch = diff(was.doc, how(was.doc), was.revisions, was.canvasRevision);
  expect(await saveStory(db(), world, patch!)).toHaveProperty("saved");
  return (await open(world)).doc;
}

describe.skipIf(MEMORY_REPOSITORY)("plans set aside, in the world", () => {
  async function begin() {
    const world = await createWorld(db(), randomBytes(32).toString("hex"), "The coast"), repo = PostgresDeskRepository.open(db());
    const [mara, a, b, c, smugglers, tint] = [id(), id(), id(), id(), id(), id()] as [string, string, string, string, string, string];
    must(await repo.createEntity({ worldId: world, objectId: asWorldObjectId(mara), kind: "character", label: "Mara" }), "mara");
    const doc = await change(world, doc => {
      let next = addPiece(doc, { id: a, title: "The tavern", beats: [{ id: "one", title: "Rumours" }, { id: "two", title: "A brawl" }, { id: "three", title: "The map" }] }, { x: 0, y: 0 });
      next = addPiece(addPiece(next, { id: b, title: "The docks", text: "Ambush.", beats: [{ id: "deck", title: "On deck" }] }, { x: 300, y: 0 }), { id: c, title: "The lighthouse", beats: [{ id: "lamp", title: "The lamp" }] }, { x: 600, y: 0 });
      next = connect(connect(linkEntity(next, b, { entityId: mara, part: "Waiting" }, "deck"), a, b, { condition: "They follow the map" }).doc!, b, c).doc!;
      return putInRoom(setColour(setThread(next, [b], { id: smugglers, name: "Smugglers", colour: "red" }), c, "blue", tint), b, "deck", { x: 40, y: 50 });
    });
    return { world, repo, doc, mara, a, b, c, tint };
  }

  it("keeps a scene deleted from a board until the GM brings it back", async () => {
    const { world, doc, b } = await begin(), other = await begin();
    expect(await deleteScene(db(), other.world, b)).toBe(false);
    expect(await deleteScene(db(), world, b)).toBe(true);
    expect(await deleteScene(db(), world, b)).toBe(true);
    const gone = (await open(world)).doc;
    expect(gone.story.scenes.map(s => s.id)).not.toContain(b);
    expect(gone.story.aside).toMatchObject([{ id: b, deleted: true }]);
    expect(await deleteScene(db(), world, b, true)).toBe(true);
    const back = (await open(world)).doc, was = (d: StoryDoc) => d.story.scenes.find(s => s.id === b)!;
    expect(was(back)).toMatchObject({ title: was(doc).title, text: was(doc).text, beats: was(doc).beats, entities: was(doc).entities });
    expect(back.story.links.map(l => l.id).sort()).toEqual(doc.story.links.map(l => l.id).sort());
  });
  it("keeps a scene whole across a reload, out of the story until it is brought back", async () => {
    const { world, doc, b, c } = await begin();
    const away = await change(world, d => setAside(d, [b, c], 4));
    expect(away.story.scenes.map(s => s.title)).toEqual(["The tavern"]);
    expect(away.story.aside!.map(x => x.scene.title).sort()).toEqual(["The docks", "The lighthouse"]);
    // Nothing that reads the world's plans finds it.
    expect(await db()`select 1 from current_story_sources where world_id=${world} and source=any(${[b, c]})`).toHaveLength(0);
    await change(world, d => restoreScene(d, c));
    const back = await change(world, d => restoreScene(d, b));
    const plain = (d: StoryDoc) => ({ scenes: Object.fromEntries(d.story.scenes.map(s => [s.id, s])), links: [...d.story.links].sort((x, y) => x.id.localeCompare(y.id)), at: d.layout.at, rooms: d.layout.rooms, aside: d.story.aside });
    expect(plain(back)).toEqual(plain(doc));
  });

  it("goes for good when it is thrown away", async () => {
    const { world, b } = await begin();
    await change(world, d => setAside(d, [b]));
    expect((await change(world, d => throwAwayAside(d, b))).story.aside).toBeUndefined();
    const [row] = await db()<{ state: string; aside: boolean }[]>`select state,metadata ? 'aside' as aside from story_items where id=${b}`;
    expect(row).toEqual({ state: "retired", aside: false });
  });

  it("knows what a session missed, and sets it aside from the review", async () => {
    const { world, repo, a, b, c } = await begin();
    const made = await prepareScene(db(), world, a) as { sessionId: SessionId };
    await prepareScene(db(), world, b); await prepareScene(db(), world, c);
    const [row] = await db()<{ composition_id: string }[]>`select composition_id from sessions where id=${made.sessionId}`;
    const version = async () => (await repo.openPrep(asCompositionId(row!.composition_id)))!.session.version;
    must(await repo.moveSession({ sessionId: made.sessionId, move: "start", observedVersion: await version() }), "start");
    for (const [scene, beat] of [[a, "one"], [a, "three"], [c, "lamp"]] as const) expect(await playFrom(db(), world, made.sessionId, { scene, beat })).toHaveProperty("prep");
    must(await repo.moveSession({ sessionId: made.sessionId, move: "end", observedVersion: await version() }), "end");
    const story = await open(world), missed = unplayedIn(story.doc, story.sessions[0]!);
    expect(missed.scenes.map(s => s.id)).toEqual([b]);
    expect(missed.beats.map(x => [x.scene.id, x.beats.map(y => y.id)])).toEqual([[a, ["two"]]]);

    const ask = (items: { scene: string; beat?: string }[], aside: boolean) => decideUnplayed(db(), world, made.sessionId, items, aside);
    expect(await ask([{ scene: b }, { scene: a, beat: "two" }], true)).toEqual({ saved: true });
    const after = (await open(world)).doc;
    expect(after.story.aside![0]).toMatchObject({ id: b, session: 1 });
    expect(after.story.scenes.find(s => s.id === a)!.aside![0]).toMatchObject({ id: "two", session: 1 });
    // What the evening's own record says stays as it was.
    expect(await db()`select 1 from session_beats where session_id=${made.sessionId} and story_beat='two' and lifecycle='active'`).toHaveLength(1);
    expect(await ask([{ scene: b }, { scene: a, beat: "two" }], false)).toEqual({ saved: true });
    expect((await open(world)).doc.story.aside).toBeUndefined();
    expect(await ask([{ scene: a }], true)).toHaveProperty("problem");
    expect(await ask([{ scene: id() }], true)).toHaveProperty("problem");
  });

  it("refuses to set aside what has been played", async () => {
    const { world, a } = await begin(), was = await open(world);
    await db()`update story_items set state='established',revision=revision+1 where id=${a}`;
    // Even from a page that has caught up with everything but the state.
    expect(await saveStory(db(), world, diff(was.doc, setAside(was.doc, [a]), (await open(world)).revisions, was.canvasRevision)!)).toHaveProperty("refused");
  });
});
