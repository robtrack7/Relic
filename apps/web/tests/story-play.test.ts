// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { addPiece, connect, editBeat, linkEntity, setState } from "@/lib/story/actions";
import { diff } from "@/lib/story/canvas";
import type { StoryDoc } from "@/lib/story/model";
import { playFrom } from "@/lib/story/play";
import { prepareScene } from "@/lib/story/prepare";
import { hereIn, reachedIn } from "@/lib/story/route";
import { readStory, saveStory } from "@/lib/story/store";
import { closeDb, db } from "@/lib/world/db";
import { asBeatId, asCompositionId, asWorldObjectId, type SessionId, type WorldId } from "@/lib/world/model";
import { PostgresDeskRepository } from "@/lib/world/postgres-store";
import { createWorld } from "@/lib/world/world-access";
import { MEMORY_REPOSITORY, must } from "./support";

afterAll(closeDb);
const id = () => randomUUID() as string;
const open = (world: WorldId) => readStory(db(), world, "The watch");
async function change(world: WorldId, how: (doc: StoryDoc) => StoryDoc) {
  const was = await open(world), patch = diff(was.doc, how(was.doc), was.revisions, was.canvasRevision);
  expect(await saveStory(db(), world, patch!)).not.toHaveProperty("refused");
}

describe.skipIf(MEMORY_REPOSITORY)("playing from a scene", () => {
  async function begin() {
    const world = await createWorld(db(), randomBytes(32).toString("hex"), "The watch"), repo = PostgresDeskRepository.open(db());
    const [mara, a, b, maybe] = [id(), id(), id(), id()] as [string, string, string, string];
    must(await repo.createEntity({ worldId: world, objectId: asWorldObjectId(mara), kind: "character", label: "Mara" }), "mara");
    await change(world, doc => {
      let next = addPiece(doc, { id: a, title: "The lower door", state: "planned", beats: [{ id: "one", title: "A lantern", text: "It gutters." }, { id: "two", title: "The door" }] }, { x: 0, y: 0 });
      next = addPiece(addPiece(next, { id: b, title: "The ferry", state: "planned", beats: [{ id: "deck", title: "On deck" }] }, { x: 300, y: 0 }), { id: maybe, title: "Maybe", state: "possible" }, { x: 600, y: 0 });
      return connect(linkEntity(next, b, { entityId: mara }), a, b).doc!;
    });
    const made = await prepareScene(db(), world, a) as { sessionId: SessionId };
    const [row] = await db()<{ composition_id: string; version: number }[]>`select composition_id,version from sessions where id=${made.sessionId}`;
    const read = async () => (await repo.openPrep(asCompositionId(row!.composition_id)))!;
    const start = async () => must(await repo.moveSession({ sessionId: made.sessionId, move: "start", observedVersion: (await read()).session.version }), "start");
    const play = async (scene: string, beat?: string, unplayed?: boolean) => { const done = await playFrom(db(), world, made.sessionId, { scene, ...(beat ? { beat } : {}) }, unplayed); if ("problem" in done) throw new Error(done.problem); return done.prep; };
    return { world, repo, a, b, maybe, read, start, play, session: made.sessionId };
  }

  it("opens on the first scene, and keeps when the table got to each beat", async () => {
    const { a, start, read, play } = await begin();
    await start();
    const first = await read();
    expect(hereIn(first)).toEqual({ scene: a });
    expect([...reachedIn(first)]).toEqual([a]);
    const on = await play(a, "one"), when = on.beats.find(x => x.storyBeat === "one")!.reachedAt;
    expect(hereIn(on)).toEqual({ scene: a, beat: "one" });
    expect(when).toBeTruthy();
    await play(a, "two");
    const back = await play(a, "one");
    expect(back.beats.find(x => x.storyBeat === "one")!.reachedAt).toBe(when);
    expect([...reachedIn(back)].sort()).toEqual([a, "one", "two"].sort());
  });

  it("brings in a scene nobody prepared, once, with who is in it", async () => {
    const { a, b, maybe, start, play } = await begin();
    await start();
    const there = await play(b);
    expect(hereIn(there)).toEqual({ scene: b });
    expect(there.scenes.map(s => s.title)).toEqual(["The lower door", "The ferry"]);
    expect(there.context.map(c => c.target.kind === "object" && c.target.object.label)).toEqual(["Mara"]);
    await play(a);
    expect((await play(b, "deck")).scenes).toHaveLength(2);
    expect((await play(maybe)).scenes.map(s => s.title)).toContain("Maybe");
  });

  it("takes in what changed on the board since, and leaves the GM's own wording", async () => {
    const { world, repo, a, start, read, play, session } = await begin();
    const two = (await read()).beats.find(x => x.storyBeat === "two")!;
    must(await repo.setBeat({ sessionId: session, beatId: asBeatId(two.id), body: "My own words", refs: [], author: "gm" }), "reword");
    await start();
    await change(world, doc => {
      const next = editBeat(editBeat(doc, a, "one", { text: "It goes out." }), a, "two", { title: "The door, ajar" });
      return { ...next, story: { ...next.story, scenes: next.story.scenes.map(s => s.id === a ? { ...s, beats: [s.beats[0]!, { id: "new", title: "Footsteps" }, s.beats[1]!] } : s) } };
    });
    await play(a, "one"); await play(a, "new");
    expect((await play(a, "two")).beats.map(x => x.body)).toEqual(["The lower door", "A lantern. It goes out.", "Footsteps", "My own words"]);
  });

  it("takes a beat back, and returns to where the table was", async () => {
    const { a, start, play } = await begin();
    await start(); await play(a, "one"); await play(a, "two");
    const back = await play(a, "two", true);
    expect(hereIn(back)).toEqual({ scene: a, beat: "one" });
    expect(reachedIn(back).has("two")).toBe(false);
    expect(hereIn(await play(a, "one", true))).toEqual({ scene: a });
  });

  it("recognises beats prepared before they knew where they came from", async () => {
    const { a, start, read, play, session } = await begin();
    await db()`update session_beats set story_beat=null,story_words=null where session_id=${session}`;
    await start();
    expect((await play(a, "one")).beats).toHaveLength((await read()).beats.length);
    expect((await read()).beats.map(x => x.storyBeat)).toEqual([undefined, "one", undefined]);
  });

  it("says why when it can't, and changes nothing", async () => {
    const { world, a, start, read, session } = await begin(), before = await read();
    expect(await playFrom(db(), world, session, { scene: a })).toEqual({ problem: "That session isn’t being played." });
    await start();
    const other = await createWorld(db(), randomBytes(32).toString("hex"), "Elsewhere");
    expect(await playFrom(db(), other, session, { scene: a })).toHaveProperty("problem");
    expect(await playFrom(db(), world, session, { scene: a, beat: "gone" })).toHaveProperty("problem");
    await change(world, doc => setState(doc, [a], "happened"));
    expect(await playFrom(db(), world, session, { scene: a })).toHaveProperty("problem");
    expect((await read()).scenes).toHaveLength(before.scenes.length);
  });
});
