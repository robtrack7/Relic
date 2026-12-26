// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { openPreparing } from "@/lib/prep/open";
import { addPiece, connect, editBeat, editWords, removeScenes, setState } from "@/lib/story/actions";
import { diff } from "@/lib/story/canvas";
import { emptyDoc, type Scene, type StoryDoc } from "@/lib/story/model";
import { matchStory } from "@/lib/story/match";
import { beatFrom, beatWords, keepInStory, prepareNew, prepareScene, type Spot } from "@/lib/story/prepare";
import { aheadIn, sameTitle } from "@/lib/story/start";
import { readStory, saveStory } from "@/lib/story/store";
import { closeDb, db } from "@/lib/world/db";
import { asBeatId, asCompositionId, asSceneId, asSessionId } from "@/lib/world/model";
import { PostgresDeskRepository } from "@/lib/world/postgres-store";
import { createWorld } from "@/lib/world/world-access";
import { MEMORY_REPOSITORY, must } from "./support";

afterAll(closeDb);
const id = () => randomUUID() as string;
type Piece = Partial<Scene> & { title: string };
const row = (doc: StoryDoc, pieces: readonly (Piece & { id: string })[], from = 0) => pieces.reduce((d, p, i) => addPiece(d, p, { x: (from + i) * 260, y: 0 }), doc);
const lines = (doc: StoryDoc, ...pairs: readonly (readonly [string, string])[]) => pairs.reduce((d, [a, b]) => connect(d, a, b).doc!, doc);

describe("where the next session could begin", () => {
  const names = (doc: StoryDoc) => aheadIn(doc).next;
  it("goes on from the last thing played, whatever stands further along", () => {
    const doc = lines(row(emptyDoc(), [{ id: "old", title: "Old", state: "happened", session: 1 }, { id: "tower", title: "Tower", state: "happened", session: 2 }, { id: "count", title: "Count" }, { id: "ledger", title: "Ledger" }, { id: "gate", title: "Gate" }, { id: "offer", title: "Offer" }, { id: "side", title: "Side" }]),
      ["old", "tower"], ["old", "side"], ["tower", "count"], ["tower", "ledger"], ["count", "gate"], ["ledger", "gate"], ["gate", "offer"]);
    expect(names(doc)).toEqual(["count", "ledger"]);
    expect(aheadIn(doc).last).toEqual({ id: "tower", title: "Tower", session: 2 });
    expect(aheadIn(doc).scenes.map(s => s.id)).toEqual(["count", "ledger", "gate", "offer", "side"]);
  });
  it("steps over what isn't known yet, and offers a possible scene only when nothing is planned", () => {
    const doc = lines(row(emptyDoc(), [{ id: "a", title: "A", state: "happened", session: 1 }, { id: "gap", title: "?", kind: "gap" }, { id: "b", title: "B", state: "possible" }, { id: "c", title: "C" }]), ["a", "gap"], ["gap", "b"], ["b", "c"]);
    expect(names(doc)).toEqual(["b"]);
    expect(names(connect(doc, "a", "c").doc!)).toEqual(["c"]);
  });
  it("opens at the beginning when nothing has been played, and past what has when nothing is joined", () => {
    const fresh = lines(row(emptyDoc(), [{ id: "loose", title: "Loose" }, { id: "a", title: "A" }, { id: "b", title: "B" }]), ["a", "b"]);
    expect(names(fresh)).toEqual(["a"]);
    expect(names(row(emptyDoc(), [{ id: "before", title: "Before" }, { id: "x", title: "X", state: "happened" }, { id: "y", title: "Y" }]))).toEqual(["y"]);
    expect(aheadIn(emptyDoc())).toEqual({ scenes: [], next: [] });
  });
  it("knows a name however it was typed", () => {
    expect(sameTitle("the raft count", "The Raft Count")).toBe(true);
    expect(sameTitle("The miller’s offer", "The Miller's Offer")).toBe(true);
    expect(sameTitle("The raft", "The Raft Count")).toBe(false);
    expect(sameTitle("…", "!")).toBe(false);
  });
});

describe.skipIf(MEMORY_REPOSITORY)("preparing from the story", () => {
  async function begin(...pieces: Piece[]) {
    const world = await createWorld(db(), randomBytes(32).toString("hex"), "The spire"), repo = PostgresDeskRepository.open(db()), ids = pieces.map(id);
    const open = () => readStory(db(), world, "The spire");
    const change = async (how: (doc: StoryDoc) => StoryDoc) => { const was = await open(), patch = diff(was.doc, how(was.doc), was.revisions, was.canvasRevision); expect(await saveStory(db(), world, patch!)).toHaveProperty("saved"); };
    await change(doc => lines(row(doc, pieces.map((p, i) => ({ id: ids[i]!, ...p }))), ...ids.slice(1).map((to, i) => [ids[i]!, to] as const)));
    const session = must(await repo.createSession({ worldId: world, sessionId: asSessionId(id()), compositionId: asCompositionId(id()), title: "Next" }), "session").session;
    const put = async (scene: string, spot: Spot = {}) => { const done = await prepareScene(db(), world, scene, { session: session.id, ...spot }); if ("problem" in done) throw Error(done.problem); return done.scene as string; };
    const read = async () => (await openPreparing(db(), repo, world, { sessionId: session.id, compositionId: session.compositionId, number: session.number }))!.prep;
    const titles = async () => (await read()).scenes.map(s => s.title), said = async (title: string) => { const p = await read(), at = p.scenes.find(s => s.title === title)?.id; return p.beats.filter(b => b.sceneId === at).map(b => b.body); };
    return { world, repo, ids, open, change, session, put, read, titles, said };
  }
  const story = (): Piece[] => [{ title: "Tower", state: "happened", session: 1 }, { title: "Count", beats: [{ id: "one", title: "The scales" }, { id: "two", title: "The short sack" }] }, { title: "Gate" }, { title: "Offer" }];

  it("puts a scene before what it leads to, and starts the session wherever the GM says", async () => {
    const t = await begin(...story()), [, count, gate, offer] = t.ids as [string, string, string, string];
    const last = await t.put(offer);
    await t.put(count);
    expect(await t.titles()).toEqual(["Count", "Offer"]);
    await t.put(gate);
    expect(await t.titles()).toEqual(["Count", "Gate", "Offer"]);
    expect((await t.open()).sessions.at(-1)?.starts).toBe(count);
    await t.put(gate, { first: true });
    expect(await t.titles()).toEqual(["Gate", "Count", "Offer"]);
    expect((await t.open()).sessions.at(-1)?.starts).toBe(gate);
    await t.put(count, { before: last });
    await t.put(gate, { before: null });
    expect(await t.titles()).toEqual(["Count", "Offer", "Gate"]);
    expect((await t.read()).scenes.map(s => s.position)).toEqual([1, 2, 3]);
  });

  it("starts the next session when none is waiting, and never touches one that has begun", async () => {
    const t = await begin(...story()), [, count] = t.ids as [string, string];
    const live = must(await t.repo.moveSession({ sessionId: t.session.id, move: "start", observedVersion: t.session.version }), "start");
    expect(await prepareScene(db(), t.world, count, { session: live.id })).toEqual({ problem: "That session has already started." });
    expect(await prepareScene(db(), t.world, count, { first: true })).toMatchObject({ started: true });
  });

  it("knows a scene the GM typed by name is the one in the story, and keeps what they wrote in it", async () => {
    const t = await begin(...story()), [, count, gate] = t.ids as [string, string, string], typed = asSceneId(id());
    must(await t.repo.setScene({ sessionId: t.session.id, sceneId: typed, title: "the count", purpose: null, placeId: null }), "typed");
    must(await t.repo.setScene({ sessionId: t.session.id, sceneId: asSceneId(id()), title: "count", purpose: null, placeId: null }), "typed");
    const mine = asSceneId((await t.read()).scenes[1]!.id);
    must(await t.repo.setBeat({ sessionId: t.session.id, sceneId: mine, beatId: asBeatId(id()), body: "My own beat", refs: [], author: "gm" }), "beat");
    await t.put(gate, { before: mine });
    await t.put(count);
    expect(await t.titles()).toEqual(["the count", "Gate", "Count"]);
    expect(await t.said("Count")).toEqual(["Count", "The scales", "The short sack", "My own beat"]);
  });

  it("puts a new scene in the story as well, after the one before it, and never makes a second of the same name", async () => {
    const t = await begin(...story()), [tower, count] = t.ids as [string, string];
    await t.put(count);
    expect(await prepareNew(db(), t.world, "The bandit camp", { session: t.session.id })).toHaveProperty("scene");
    expect(await prepareNew(db(), t.world, "A new way in", { session: t.session.id, first: true })).toHaveProperty("scene");
    const { doc } = await t.open(), of = (title: string) => doc.story.scenes.find(s => s.title === title)!, from = (title: string) => doc.story.links.filter(l => l.to === of(title).id).map(l => l.from);
    expect([of("The bandit camp").state, from("The bandit camp"), from("A new way in")]).toEqual(["planned", [count], [tower]]);
    expect(await t.titles()).toEqual(["A new way in", "Count", "The bandit camp"]);
    const many = doc.story.scenes.length;
    await prepareNew(db(), t.world, "  gate ", { session: t.session.id });
    expect((await t.open()).doc.story.scenes).toHaveLength(many);
    expect(await t.titles()).toContain("Gate");
    expect(await prepareNew(db(), t.world, "  ")).toHaveProperty("problem");
  });

  it("follows the story until the session starts, and leaves the GM's own words alone", async () => {
    const t = await begin(...story()), [, count] = t.ids as [string, string];
    await t.put(count);
    const beat = async (body: string) => (await t.read()).beats.find(b => b.body === body)!;
    const short = await beat("The short sack");
    must(await t.repo.setBeat({ sessionId: t.session.id, beatId: asBeatId(short.id), body: "My version", refs: [], author: "gm" }), "reword");
    await t.change(doc => {
      const next = editWords(editBeat(doc, count, "one", { title: "The rigged scales" }), count, { title: "The raft count", text: "Food for nine days." });
      return { ...next, story: { ...next.story, scenes: next.story.scenes.map(s => s.id === count ? { ...s, beats: [s.beats[0]!, { id: "new", title: "A child watches" }, s.beats[1]!] } : s) } };
    });
    expect(await t.said("The raft count")).toEqual(["The raft count", "The rigged scales", "A child watches", "My version"]);
    expect((await t.read()).scenes[0]!.purpose).toBe("Food for nine days.");
    // What the GM took out of the session stays out. What went from the story goes, and comes back with it.
    must(await t.repo.removeBeat({ beatId: asBeatId((await beat("A child watches")).id) }), "remove");
    const kept = (await t.open()).doc.story.scenes.find(s => s.id === count)!.beats;
    const beats = (to: Scene["beats"]) => t.change(doc => ({ ...doc, story: { ...doc.story, scenes: doc.story.scenes.map(s => s.id === count ? { ...s, beats: to } : s) } }));
    await beats(kept.slice(1));
    expect(await t.said("The raft count")).toEqual(["The raft count", "My version"]);
    await beats(kept);
    expect((await t.said("The raft count")).sort()).toEqual(["My version", "The raft count", "The rigged scales"]);
    expect(await matchStory(db(), t.world)).toBe(false);
  });

  it("goes on following the story while it is played, and keeps everything the table has been to", async () => {
    const t = await begin(...story()), [, count, gate, offer] = t.ids as [string, string, string, string];
    for (const s of [count, gate, offer]) await t.put(s);
    const live = must(await t.repo.moveSession({ sessionId: t.session.id, move: "start", observedVersion: t.session.version }), "start");
    const at = await t.read(), scales = at.beats.find(b => b.body === "The scales")!;
    must(await t.repo.setStagePosition({ sessionId: live.id, sceneId: at.scenes[0]!.id, beatId: asBeatId(scales.id) }), "there");
    await t.change(doc => {
      const next = editWords(editWords(editBeat(doc, count, "two", { title: "The empty sack" }), gate, { title: "The keepers’ gate", text: "They ask for the key." }), count, { title: "The raft count", text: "" });
      return removeScenes({ ...next, story: { ...next.story, scenes: next.story.scenes.map(s => s.id === count ? { ...s, beats: [...s.beats.slice(1), { id: "new", title: "A child watches" }] } : s) } }, new Set([offer]));
    });
    expect(await t.titles()).toEqual(["The raft count", "The keepers’ gate"]);
    expect((await t.said("The raft count")).sort()).toEqual(["A child watches", "The empty sack", "The raft count", "The scales"]);
    const now = await t.read();
    expect(now.scenes[1]!.purpose).toBe("They ask for the key.");
    expect(now.stage).toMatchObject({ sceneId: at.scenes[0]!.id, beatId: scales.id });
    expect(now.beats.every(b => b.sourceChange === undefined)).toBe(true);
    expect(await matchStory(db(), t.world)).toBe(false);
    // Taking the scene being played out of the story leaves the table where it is. Once the session is over, its record stands.
    await t.change(doc => removeScenes(doc, new Set([count])));
    expect(await t.titles()).toContain("The raft count");
    must(await t.repo.moveSession({ sessionId: live.id, move: "end", observedVersion: live.version }), "end");
    await t.change(doc => editWords(doc, gate, { title: "Renamed since", text: "" }));
    expect(await t.titles()).toContain("The keepers’ gate");
  });

  it("lets go of a scene that leaves the story, brings it back with Undo, and keeps one the GM wrote in", async () => {
    const t = await begin(...story()), [, count, gate, offer] = t.ids as [string, string, string, string];
    for (const s of [count, gate, offer]) await t.put(s);
    const mine = (await t.read()).scenes[2]!;
    must(await t.repo.setBeat({ sessionId: t.session.id, sceneId: mine.id, beatId: asBeatId(id()), body: "Mine", refs: [], author: "gm" }), "mine");
    const before = await t.open();
    await t.change(doc => removeScenes(setState(doc, [gate], "happened", 1), new Set([count, offer])));
    expect(await t.titles()).toEqual(["Offer"]);
    const now = await t.open(), back = { ...now.doc, story: { ...now.doc.story, scenes: before.doc.story.scenes, links: before.doc.story.links }, layout: before.doc.layout };
    await t.change(() => back);
    expect(await t.titles()).toEqual(["Count", "Gate", "Offer"]);
    expect(await t.said("Count")).toEqual(["Count", "The scales", "The short sack"]);
  });

  it("keeps a scene only the session had, beats and all, and follows it from then on", async () => {
    const t = await begin(...story()), [, count] = t.ids as [string, string], camp = asSceneId(id());
    await t.put(count);
    must(await t.repo.setScene({ sessionId: t.session.id, sceneId: camp, title: "The bandit camp", purpose: "They want a way out.", placeId: null }), "camp");
    must(await t.repo.setBeat({ sessionId: t.session.id, sceneId: camp, beatId: asBeatId(id()), body: "A boy throws down his bow.", refs: [], author: "librarian" }), "beat");
    const made = await db().begin(tx => keepInStory(tx, t.world, t.session.id, camp, "librarian")) as string;
    const scene = async () => (await t.open()).doc.story.scenes.find(s => s.id === made)!;
    expect(await scene()).toMatchObject({ title: "The bandit camp", text: "They want a way out.", state: "planned", maker: "librarian", beats: [{ title: "A boy throws down his bow." }] });
    expect((await t.open()).doc.story.links).toContainEqual(expect.objectContaining({ from: count, to: made }));
    expect(await t.said("The bandit camp")).toEqual(["The bandit camp", "A boy throws down his bow."]);
    await t.change(doc => editBeat(doc, made, doc.story.scenes.find(s => s.id === made)!.beats[0]!.id, { title: "A boy throws down his knife." }));
    expect(await t.said("The bandit camp")).toEqual(["The bandit camp", "A boy throws down his knife."]);
  });

  it("makes a whole scene of a plan that was once added as a single beat", async () => {
    const t = await begin(...story()), [, count] = t.ids as [string, string], revision = (await t.open()).revisions[count]!;
    must(await t.repo.setBeat({ sessionId: t.session.id, sceneId: null, beatId: asBeatId(id()), body: "Count", refs: [], author: "gm", storySource: count, storyRevision: revision }), "loose");
    expect(await t.titles()).toEqual(["Count"]);
    expect((await t.read()).beats.every(b => b.sceneId)).toBe(true);
    expect(await t.said("Count")).toEqual(["Count", "The scales", "The short sack"]);
  });

  it("turns a line of the running order into a beat and back without changing a word", () => {
    const long = "Tovren counts the sacks aloud, and stops one short of the number on the tally board. Nobody at the table will say who signed for it.";
    expect(beatWords(beatFrom(long))).toBe(long);
    expect(beatFrom(long).title).toMatch(/tally board$/);
    expect(beatWords(beatFrom("Who goes there? "))).toBe("Who goes there?");
    expect(beatWords({ title: "Who goes there?", text: "A lantern lifts." })).toBe("Who goes there? A lantern lifts.");
  });
});
