// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import type { LibrarianEvent, LibrarianProvider, Turn } from "@/lib/librarian/model";
import { checkChanges, jsonIn, partsOf } from "@/lib/librarian/after-play";
import { tallness } from "@/lib/story/arrange";
import { acceptAll, acceptChange, afterPlay, beginReading, read, reviewOf, revertChange, rewordChange, setAside, takePath, toDesk } from "@/lib/narrative/after-play-store";
import { saveReview, readReviews } from "@/lib/narrative/review-store";
import { editChange, type Mutation } from "@/lib/narrative/story-change";
import { addTranscript, importedTranscripts, removeTranscript } from "@/lib/narrative/transcript-store";
import { addPiece, setThread } from "@/lib/story/actions";
import { diff, readPatch } from "@/lib/story/canvas";
import { readStory, saveStory } from "@/lib/story/store";
import { closeDb, db } from "@/lib/world/db";
import { asBeatId, asCardId, asClaimId, asCompositionId, asSessionId, asWorldObjectId } from "@/lib/world/model";
import { PostgresDeskRepository } from "@/lib/world/postgres-store";
import { createWorld } from "@/lib/world/world-access";
import { MEMORY_REPOSITORY, must } from "./support";

afterAll(closeDb);

const TALK = `GM: The sluice room is flooded to the knee.
Ana: Tarn lowers his crossbow. I tell him we never wanted the mill.
GM: He nods. Fine. He is with you now, and done with the Knives.
Rob: What if we burned the mill? Joking.
GM: The eel strikes. Tarn loses two fingers.
GM: A girl steps out of the reeds. She says her name is Wren.`;

/** Answers each request with the next reply, or fails when told to. */
class Told implements LibrarianProvider {
  readonly ready = true; readonly name = "scripted"; readonly model = "scripted"; asked: Turn[] = [];
  constructor(readonly replies: (object | string | Error)[]) {}
  async *converse(turn: Turn): AsyncIterable<LibrarianEvent> {
    this.asked.push(turn);
    const next = this.replies.shift();
    if (next instanceof Error) { yield { type: "failed", message: next.message }; return; }
    yield { type: "done", body: typeof next === "string" ? next : "Here it is:\n```json\n" + JSON.stringify(next) + "\n```" };
  }
}

async function played() {
  const sql = db(), world = await createWorld(sql, randomBytes(32).toString("hex"), "The mill"), repo = PostgresDeskRepository.open(sql), ids: Record<string, string> = {};
  for (const [label, kind] of [["Tarn", "character"], ["The Knives", "faction"], ["The Watch", "faction"], ["The Mill", "place"], ["The road east", "thread"]] as const) {
    const id = asWorldObjectId(randomUUID()); ids[label] = id;
    must(await repo.createEntity({ worldId: world, objectId: id, kind, label }), label);
  }
  const serves = asClaimId(randomUUID());
  must(await repo.setClaim({ subjectId: asWorldObjectId(ids.Tarn!), claimId: serves, claimKind: "allegiance", value: "The Knives", objectValue: asWorldObjectId(ids["The Knives"]!), author: "gm" }), "serves");
  const first = await readStory(sql, world, ""), scene = randomUUID(), pressure = randomUUID();
  let doc = addPiece(first.doc, { id: scene, title: "Ambush at the sluice", text: "The Knives spring a trap." }, { x: 40, y: 60 });
  doc = setThread(doc, [scene], { id: ids["The road east"]!, name: "The road east", colour: "blue" });
  doc = { ...doc, story: { ...doc.story, pressures: [{ id: pressure, name: "The river rises", next: "The mill falls", filled: 1, steps: 4 }] } };
  expect(await saveStory(sql, world, readPatch(JSON.parse(JSON.stringify(diff(first.doc, doc, first.revisions, first.canvasRevision))))!)).toHaveProperty("saved");
  const session = asSessionId(randomUUID()), made = must(await repo.createSession({ worldId: world, sessionId: session, compositionId: asCompositionId(randomUUID()), title: "Session 1" }), "session");
  const [source] = await sql<{ revision: number }[]>`select revision from current_story_sources where world_id=${world} and source=${scene}`;
  must(await repo.setBeat({ sessionId: session, beatId: asBeatId(randomUUID()), body: "Ambush at the sluice", refs: [], author: "gm", storySource: scene, storyRevision: source!.revision }), "beat");
  const live = must(await repo.moveSession({ sessionId: session, move: "start", observedVersion: (await repo.openPrep(made.session.compositionId))!.session.version }), "start");
  must(await repo.moveSession({ sessionId: session, move: "end", observedVersion: live.version }), "end");
  await sql`update sessions set started_at=now()-interval '3 hours',ended_at=now()-interval '5 minutes' where id=${session}`;
  return { sql, world, repo, ids, session, scene, serves, pressure };
}
const PART = (o: object = {}) => ({ told: "Tarn changed sides.", changes: [
  { title: "Tarn turned on the Knives and joined the party.", sources: [2, 3], about: "Tarn", scene: { ref: "S1", instead: "They talked, and nobody fought." }, end: ["T1"], begin: [{ from: "Tarn", kind: "is allied with", to: "N1" }], pressure: { ref: "P1", by: 2 } },
  { title: "The eel bit two fingers off Tarn’s hand.", sources: [5], about: "Tarn", facts: [{ of: "Tarn", name: "condition", value: "two fingers lost" }], thread: "H1" },
  { title: "A girl named Wren came out of the reeds.", sources: [6, 99], new: [{ ref: "N1", kind: "character", name: "Wren", summary: "A girl from the reeds." }], begin: [{ from: "N1", kind: "is at", to: "The Mill" }], about: "N1" }
], ...o });
const REST = { recap: "Tarn joined the party.", same: [], beats: [{ beat: 1, outcome: "changed", changes: [1], reason: "They talked instead." }],
  paths: [{ title: "Wren’s warning", text: "Wren leads them to the weir at dawn.", because: "They let her stay.", with: ["Tarn", "Wren"], after: 3, thread: "H1" }, { title: "The Knives answer", text: "Three riders come for Tarn.", because: "He left them.", with: ["Tarn"], after: 1 }] };
/** Everything the reading noticed, with what no entry held. */
const MISSED = { told: "Tarn changed sides.", seen: [{ lines: [2, 3], what: "Tarn joined them" }, { lines: [5, 5], what: "Tarn lost two fingers" }, { lines: [6, 6], what: "Wren was met" }], changes: [PART().changes[0], { title: "The eel bit two fingers off Tarn’s hand.", sources: [5] }] };
const review = async (p: Awaited<ReturnType<typeof played>>, provider: LibrarianProvider, again = false) => {
  const begun = await beginReading(p.sql, p.world, p.session, again);
  if ("problem" in begun) throw Error(begun.problem);
  await read(p.sql, p.world, begun.run, { provider, world: p.world });
  return afterPlay(p.sql, p.world, p.session, true);
};
const entity = (p: Awaited<ReturnType<typeof played>>, id: string) => p.repo.loadEntity(p.world, asWorldObjectId(id));

describe.skipIf(MEMORY_REPOSITORY)("after play", () => {
  it("reads a transcript into changes that quote it, and changes nothing by itself", async () => {
    const p = await played();
    expect(await addTranscript(p.sql, p.world, p.session, TALK, "session-1.txt")).toMatchObject({ added: { name: "session-1.txt", passages: 6 } });
    expect(await addTranscript(p.sql, p.world, p.session, TALK, "again.txt")).toEqual({ problem: "This transcript is already here." });
    expect((await afterPlay(p.sql, p.world, p.session, true))).toMatchObject({ state: "none", unread: 6 });
    const provider = new Told([PART(), REST]), view = await review(p, provider);
    expect(view).toMatchObject({ state: "ready", unread: 0, parts: { total: 1, done: 1, failed: 0 }, recap: "Tarn joined the party." });
    expect(view.changes.map(c => [c.status, c.mutations.map(m => m.do)])).toEqual([["pending", ["scene", "new", "end", "tie", "pressure"]], ["pending", ["event", "fact"]], ["pending", ["event", "new", "tie"]]]);
    expect(view.quotes[view.changes[1]!.evidence[0]!]).toEqual({ who: "GM", text: "The eel strikes. Tarn loses two fingers." });
    expect(view.beats).toMatchObject([{ outcome: "changed", reason: "They talked instead." }]);
    // The brief carries short references, never the world's own identifiers.
    expect(provider.asked[0]!.brief).toContain("T1 Tarn · allegiance · The Knives");
    expect(provider.asked[0]!.brief).not.toContain(p.ids.Tarn);
    expect(await readReviews(p.sql, p.world)).toHaveLength(0);
    expect((await entity(p, p.ids.Tarn!))?.links).toHaveLength(1);
  });

  it("asks once more about what it noticed and left out, and puts it where it was said", async () => {
    const p = await played(), late = { changes: [PART().changes[2]!] };
    await addTranscript(p.sql, p.world, p.session, TALK, "");
    const provider = new Told([MISSED, late, REST]), view = await review(p, provider);
    expect(JSON.parse(provider.asked[1]!.brief)).toMatchObject({ seen: ["6-6 Wren was met"], entries: [{ sources: [2, 3] }, { sources: [5] }] });
    expect(view.changes.map(c => c.title)).toEqual(PART().changes.map(c => c.title));
    // The entry that named her before anyone had introduced her now has her.
    expect(view.changes[0]!.mutations).toContainEqual(expect.objectContaining({ do: "new", name: "Wren" }));
    // Nothing left out, nothing asked. And when the second look fails, the first still stands.
    const none = new Told([{ ...PART(), seen: MISSED.seen }, REST]);
    expect((await review(p, none, true)).changes).toHaveLength(3);
    expect(none.asked).toHaveLength(2);
    expect(await review(p, new Told([MISSED, Error("busy"), REST]), true)).toMatchObject({ state: "ready", parts: { failed: 0 }, changes: [{}, {}] });
  });

  it("lets a planned scene happen once, with everything else in it as events in order", async () => {
    const p = await played();
    await addTranscript(p.sql, p.world, p.session, TALK, "");
    const view = await review(p, new Told([PART({ changes: [
      { title: "Tarn joined the party.", sources: [2], scene: { ref: "S1" } },
      { title: "The eel bit Tarn.", sources: [5], about: "Tarn", scene: { ref: "S1" }, facts: [{ of: "Tarn", name: "condition", value: "bitten" }] },
      { title: "Wren came to the mill.", sources: [6], scene: { ref: "S1" } }] }), { ...REST, beats: [], paths: [] }]));
    expect(view.changes.map(c => c.mutations.map(m => m.do))).toEqual([["scene"], ["event", "fact"], ["event"]]);
    expect(view.changes[1]!.mutations[0]).toMatchObject({ about: { name: "Tarn" }, thread: { name: "The road east" } });
    expect(await acceptAll(p.sql, p.world, p.session, true)).toMatchObject({ saved: 3, left: 0 });
    const story = (await readStory(p.sql, p.world, "")).doc.story, settled = [p.scene, ...(await readReviews(p.sql, p.world))[0]!.entries.filter(e => e.decision === "accepted").sort((a, b) => a.order - b.order).map(e => e.id)];
    expect(story.scenes.find(s => s.id === p.scene)).toMatchObject({ state: "happened", text: "Tarn joined the party.", was: { text: "The Knives spring a trap." } });
    const orders = await p.sql<{ id: string; at: number }[]>`select id,story_order as at from story_items where world_id=${p.world}`, first = orders.find(o => o.id === p.scene)!.at;
    expect((await readReviews(p.sql, p.world))[0]!.entries.filter(e => e.decision === "accepted").every(e => e.order > first)).toBe(true);
    expect(settled).toHaveLength(3);
  });

  it("accepts a change whole and reverts it exactly", async () => {
    const p = await played();
    await addTranscript(p.sql, p.world, p.session, TALK, "");
    const before = { tarn: await entity(p, p.ids.Tarn!), story: await readStory(p.sql, p.world, "") };
    let view = await review(p, new Told([PART(), REST]));
    const [turned] = view.changes;
    expect(await acceptChange(p.sql, p.world, p.session, turned!.id, turned!.version, true)).toEqual({ ok: true });
    const tarn = (await entity(p, p.ids.Tarn!))!, wren = turned!.mutations.find(m => m.do === "new")!.object;
    expect(tarn.links.map(l => [l.claimKind, l.other.objectId, l.truthState])).toEqual([["allied-with", wren, "ink"]]);
    expect(JSON.stringify(tarn.former)).toContain("Session 1");
    expect(await entity(p, wren)).toMatchObject({ lifecycle: "active", maturity: "ink", representation: { label: "Wren" } });
    let story = (await readStory(p.sql, p.world, "")).doc.story;
    expect(story.scenes.find(s => s.id === p.scene)).toMatchObject({ state: "happened", session: 1, text: "Tarn turned on the Knives and joined the party. They talked, and nobody fought.", was: { text: "The Knives spring a trap." } });
    expect(story.pressures[0]).toMatchObject({ filled: 3 });

    // A second go from a page that hasn't caught up is told so, and saves nothing twice.
    expect(await acceptChange(p.sql, p.world, p.session, turned!.id, turned!.version, true)).toHaveProperty("problem");
    view = await afterPlay(p.sql, p.world, p.session, true);
    expect(view.changes[0]).toMatchObject({ status: "settled" });
    expect(await revertChange(p.sql, p.world, p.session, turned!.id, view.changes[0]!.version)).toEqual({ ok: true });
    const after = (await entity(p, p.ids.Tarn!))!;
    expect(after.links.map(l => [l.claimId, l.claimKind])).toEqual(before.tarn!.links.map(l => [l.claimId, l.claimKind]));
    expect(after.former ?? []).toHaveLength(0);
    expect((await entity(p, wren))?.lifecycle ?? "archived").toBe("archived");
    story = (await readStory(p.sql, p.world, "")).doc.story;
    expect(story.scenes).toEqual(before.story.doc.story.scenes);
    expect(story.pressures).toEqual(before.story.doc.story.pressures);

    // And it can be accepted again.
    view = await afterPlay(p.sql, p.world, p.session, true);
    expect(await acceptChange(p.sql, p.world, p.session, turned!.id, view.changes[0]!.version, true)).toEqual({ ok: true });
    expect(await entity(p, wren)).toMatchObject({ lifecycle: "active" });
  });

  it("accepts everything in the order it happened, and stops a revert something else stands on", async () => {
    const p = await played();
    await addTranscript(p.sql, p.world, p.session, TALK, "");
    let view = await review(p, new Told([PART(), REST]));
    // The last one first: the event before it still goes before it.
    expect(await acceptChange(p.sql, p.world, p.session, view.changes[2]!.id, view.changes[2]!.version, true)).toEqual({ ok: true });
    expect(await acceptAll(p.sql, p.world, p.session, true)).toEqual({ saved: 2, left: 0 });
    const events = (await reviewOf(p.sql, p.world, p.session)).entries.sort((a, b) => a.order - b.order);
    expect(events.map(e => e.title)).toEqual(["The eel bit two fingers off Tarn’s hand.", "A girl named Wren came out of the reeds."]);
    expect(new Set(events.map(e => e.order)).size).toBe(2);
    expect(events[0]).toMatchObject({ decision: "accepted", subjectId: p.ids.Tarn, evidence: [expect.stringMatching(/^voice:/)] });
    const story = (await readStory(p.sql, p.world, "")).doc;
    expect(story.story.scenes.find(s => s.id === events[0]!.id)).toMatchObject({ record: "review", thread: p.ids["The road east"] });
    expect(story.layout.at[p.scene]).toEqual({ x: 40, y: 60 });
    expect((await entity(p, p.ids.Tarn!))!.claims.find(c => c.claimKind === "condition")).toMatchObject({ value: "two fingers lost", truthState: "ink" });
    view = await afterPlay(p.sql, p.world, p.session, true);
    const wren = view.changes[2]!;
    expect(await revertChange(p.sql, p.world, p.session, wren.id, wren.version)).toEqual({ problem: expect.stringMatching(/^Wren is used elsewhere now/) });
    expect((await afterPlay(p.sql, p.world, p.session, true)).changes[2]).toMatchObject({ status: "settled", version: wren.version });
    // What the story cites can't be pulled out from under it.
    expect(await removeTranscript(p.sql, p.world, p.session, (await importedTranscripts(p.sql, p.world, p.session))[0]!.id)).toHaveProperty("problem");
  });

  it("saves none of a change when one part can’t be, and says why", async () => {
    const p = await played();
    await addTranscript(p.sql, p.world, p.session, TALK, "");
    let view = await review(p, new Told([PART(), REST]));
    must(await p.repo.removeClaim({ claimId: p.serves }), "removed meanwhile");
    const [turned] = view.changes;
    expect(await acceptChange(p.sql, p.world, p.session, turned!.id, turned!.version, true)).toHaveProperty("problem");
    view = await afterPlay(p.sql, p.world, p.session, true);
    expect(view.changes[0]).toMatchObject({ status: "attention", reason: expect.stringContaining("has been removed or reworded since") });
    expect((await readStory(p.sql, p.world, "")).doc.story.scenes.find(s => s.id === p.scene)).toMatchObject({ state: "planned" });
    expect(await entity(p, turned!.mutations.find(m => m.do === "new")!.object)).toBeNull();
    // Leaving that part out lets the rest through.
    const end = turned!.mutations.findIndex(m => m.do === "end");
    expect(await rewordChange(p.sql, p.world, p.session, turned!.id, view.changes[0]!.version, { title: "Tarn joined them.", keep: turned!.mutations.map((_, i) => i !== end) })).toEqual({ ok: true });
    view = await afterPlay(p.sql, p.world, p.session, true);
    expect(await acceptChange(p.sql, p.world, p.session, turned!.id, view.changes[0]!.version, true)).toEqual({ ok: true });
  });

  it("keeps the GM’s name for someone new wherever they appear, and honours pencil", async () => {
    const p = await played();
    await addTranscript(p.sql, p.world, p.session, TALK, "");
    let view = await review(p, new Told([PART(), REST]));
    const wren = view.changes[2]!, at = wren.mutations.findIndex(m => m.do === "new");
    await rewordChange(p.sql, p.world, p.session, wren.id, wren.version, { text: { [at]: "Wren Sedge" }, about: { [at]: "Keeper of the weir." } });
    view = await afterPlay(p.sql, p.world, p.session, true);
    expect(view.changes[0]!.mutations).toContainEqual(expect.objectContaining({ do: "tie", to: expect.objectContaining({ name: "Wren Sedge" }) }));
    expect(await acceptAll(p.sql, p.world, p.session, false)).toEqual({ saved: 3, left: 0 });
    expect(await entity(p, (wren.mutations[at] as Extract<Mutation, { do: "new" }>).object)).toMatchObject({ maturity: "pencil", representation: { label: "Wren Sedge" } });
  });

  it("covers the notes an event came from, and gives them back on revert", async () => {
    const p = await played(), note = randomUUID();
    await p.sql`insert into session_captures(id,session_id,kind,body,elapsed_ms,captured_at) values(${note},${p.session},'fragment','Tarn hurt his hand',1000,now())`;
    let view = await review(p, new Told([{ told: "", changes: [{ title: "Tarn hurt his hand.", sources: [1] }] }, REST]));
    expect(await acceptChange(p.sql, p.world, p.session, view.changes[0]!.id, 1, true)).toEqual({ ok: true });
    expect((await reviewOf(p.sql, p.world, p.session)).entries.map(e => e.decision)).toEqual(["declined", "accepted"]);
    view = await afterPlay(p.sql, p.world, p.session, true);
    expect(await revertChange(p.sql, p.world, p.session, view.changes[0]!.id, 2)).toEqual({ ok: true });
    expect((await reviewOf(p.sql, p.world, p.session)).entries).toMatchObject([{ id: note, decision: "pending" }]);
  });

  it("puts whoever the session brought in on the Desk beside what they belong with, and takes them off on revert", async () => {
    const p = await played(), desk = await p.repo.openDesk(p.world), at = { x: 400, y: 200, width: 220, height: 120 };
    must(await p.repo.referenceObjects({ compositionId: desk.compositionId, placements: [{ cardId: asCardId(randomUUID()), objectId: asWorldObjectId(p.ids["The Mill"]!), layout: at }] }), "mill");
    await addTranscript(p.sql, p.world, p.session, TALK, "");
    let view = await review(p, new Told([PART(), REST]));
    expect(view.offDesk).toEqual([]);
    const wren = view.changes[2]!;
    expect(await acceptChange(p.sql, p.world, p.session, wren.id, 1, true)).toEqual({ ok: true });
    expect((await afterPlay(p.sql, p.world, p.session, true)).offDesk).toMatchObject([{ name: "Wren" }]);
    expect(await toDesk(p.sql, p.world, p.session)).toEqual({ ok: true });
    expect(await toDesk(p.sql, p.world, p.session)).toEqual({ ok: true });
    view = await afterPlay(p.sql, p.world, p.session, true);
    expect(view.offDesk).toEqual([]);
    const cards = (await p.repo.openDesk(p.world)).cards;
    expect(cards).toHaveLength(2);
    const card = cards.find(c => c.objectId !== p.ids["The Mill"])!;
    expect(card.layout.x).toBeGreaterThan(at.x);
    expect(card.presentation?.semanticEdges).toEqual([card.links.find(l => l.other.objectId === p.ids["The Mill"])!.relationshipId]);
    expect(await revertChange(p.sql, p.world, p.session, wren.id, 2)).toEqual({ ok: true });
    expect((await p.repo.openDesk(p.world)).cards).toHaveLength(1);
  });

  it("covers the notes a played scene came from too", async () => {
    const p = await played(), note = randomUUID(), decisions = async () => (await reviewOf(p.sql, p.world, p.session)).entries.map(e => e.decision);
    await p.sql`insert into session_captures(id,session_id,kind,body,elapsed_ms,captured_at) values(${note},${p.session},'fragment','They talked at the sluice',1000,now())`;
    const provider = new Told([{ told: "They talked.", party: ["Ilva"], changes: [{ title: "The party talked Tarn round.", sources: [1], scene: { ref: "S1" } }] }, REST]);
    const view = await review(p, provider), [change] = view.changes;
    expect(JSON.parse(provider.asked[1]!.brief).told).toEqual(["They talked. (The players' own characters: Ilva.)"]);
    expect(await acceptChange(p.sql, p.world, p.session, change!.id, 1, true)).toEqual({ ok: true });
    expect(await decisions()).toEqual(["declined"]);
    expect((await afterPlay(p.sql, p.world, p.session, true)).changes[0]!.wrote).toEqual([note]);
    expect(await revertChange(p.sql, p.world, p.session, change!.id, 2)).toEqual({ ok: true });
    expect(await decisions()).toEqual(["pending"]);
  });

  it("shows what it could read when a part fails, and reads only that part again", async () => {
    const p = await played(), long = Array.from({ length: 700 }, (_, i) => `GM: Line ${i} of a long night on the river, with the wheel turning slowly.`).join("\n");
    await addTranscript(p.sql, p.world, p.session, long, "");
    const one = (title: string) => ({ told: title, changes: [{ title, sources: [1] }] });
    let view = await review(p, new Told([one("First."), new Error("down"), REST]));
    expect(view).toMatchObject({ state: "ready", parts: { total: 2, done: 1, failed: 1 } });
    expect(view.changes.map(c => c.title)).toEqual(["First."]);
    expect(await acceptChange(p.sql, p.world, p.session, view.changes[0]!.id, 1, true)).toEqual({ ok: true });
    const again = new Told([one("Second."), REST]);
    view = await review(p, again);
    expect(again.asked).toHaveLength(2);
    expect(view).toMatchObject({ parts: { total: 2, done: 2, failed: 0 } });
    expect(view.changes.map(c => [c.title, c.status])).toEqual([["First.", "settled"], ["Second.", "pending"]]);
  });

  it("puts one event seen twice together, and a new reading replaces only what was waiting", async () => {
    const p = await played(), filler = Array.from({ length: 700 }, (_, i) => `GM: Line ${i} of a long night on the river, with the wheel turning slowly.`).join("\n");
    await addTranscript(p.sql, p.world, p.session, `${TALK}\n${filler}`, "");
    const twice = { told: "", changes: [{ title: "Tarn came over to the party.", sources: [1], about: "Tarn", facts: [{ of: "Tarn", name: "mood", value: "relieved" }] }] };
    // 2 and 3 were found side by side in one part, so they are two events whatever it says.
    let view = await review(p, new Told([PART(), twice, { ...REST, same: [[1, 4], [2, 3], [3, 40]] }]));
    expect(view.changes).toHaveLength(3);
    expect(view.changes[0]!.mutations.map(m => m.do)).toEqual(["scene", "new", "end", "tie", "pressure", "fact"]);
    expect(view.changes[0]!.evidence).toHaveLength(3);
    await setAside(p.sql, p.world, p.session, view.changes[0]!.id, view.changes[0]!.version, true);
    await setAside(p.sql, p.world, p.session, view.changes[1]!.id, view.changes[1]!.version, true);
    expect(await acceptAll(p.sql, p.world, p.session, true)).toEqual({ saved: 1, left: 0 });
    const next = new Told([{ told: "", changes: [{ title: "A girl named Wren came out of the reeds.", sources: [6] }] }, { told: "", changes: [] }, REST]);
    view = await review(p, next, true);
    expect(view.changes.map(c => c.title)).toEqual(["A girl named Wren came out of the reeds."]);
    expect(next.asked[0]!.brief).toContain("A girl named Wren came out of the reeds.");
  });

  it("puts what a second reading finds where it was said, not at the end", async () => {
    const p = await played();
    await addTranscript(p.sql, p.world, p.session, TALK, "");
    let view = await review(p, new Told([{ told: "", changes: [{ title: "The eel bit Tarn.", sources: [5] }] }, REST]));
    expect(await acceptAll(p.sql, p.world, p.session, true)).toEqual({ saved: 1, left: 0 });
    view = await review(p, new Told([{ told: "", changes: [{ title: "Tarn spoke first.", sources: [2] }, { title: "Wren came out of the reeds.", sources: [6] }] }, REST]), true);
    const order = ["Tarn spoke first.", "The eel bit Tarn.", "Wren came out of the reeds."];
    expect(view.changes.map(c => c.title)).toEqual(order);
    expect(await acceptAll(p.sql, p.world, p.session, true)).toEqual({ saved: 2, left: 0 });
    expect((await reviewOf(p.sql, p.world, p.session)).entries.filter(e => e.decision === "accepted").sort((a, b) => a.order - b.order).map(e => e.title)).toEqual(order);
  });

  it("ends a tie the reading missed, once, with the change that ended it", async () => {
    const p = await played(), quiet = { told: "", changes: [{ title: "Tarn walked out on the Knives.", sources: [2], about: "Tarn" }, { title: "Rain fell on the mill.", sources: [5] }] };
    await addTranscript(p.sql, p.world, p.session, TALK, "");
    const told = new Told([quiet, { ...REST, over: [{ tie: "T1", change: 1 }, { tie: "T1", change: 2 }, { tie: "T9", change: 1 }, { tie: "T1", change: 40 }] }]);
    const view = await review(p, told);
    expect(view.changes.map(c => c.mutations.map(m => m.do))).toEqual([["event", "end"], ["event"]]);
    expect(await acceptAll(p.sql, p.world, p.session, true)).toEqual({ saved: 2, left: 0 });
    expect((await p.sql`select ended_at from claims where id=${p.serves}`)[0]!.ended_at).toBeTruthy();
  });

  it("says so when the reading fails, and tries again", async () => {
    const p = await played();
    expect(await beginReading(p.sql, p.world, p.session)).toEqual({ problem: expect.stringContaining("nothing to read") });
    await addTranscript(p.sql, p.world, p.session, TALK, "");
    expect(await review(p, new Told(["not json at all"]))).toMatchObject({ state: "failed", message: expect.stringContaining("Try again") });
    expect(await review(p, new Told([PART(), "no"]))).toMatchObject({ state: "ready", message: expect.stringContaining("paths"), paths: [] });
    expect((await review(p, new Told([REST]))).paths).toHaveLength(2);
  });

  it("puts a path on the canvas as a possibility, or into the next session", async () => {
    const p = await played();
    await addTranscript(p.sql, p.world, p.session, TALK, "");
    let view = await review(p, new Told([PART(), REST]));
    await acceptAll(p.sql, p.world, p.session, true);
    const [warning, answer] = view.paths;
    expect(await takePath(p.sql, p.world, p.session, warning!.id, "story")).toEqual({ ok: true });
    const { doc } = await readStory(p.sql, p.world, ""), wren = (await reviewOf(p.sql, p.world, p.session)).entries.find(e => e.title.includes("Wren"))!;
    expect(doc.story.scenes.find(s => s.id === warning!.id)).toMatchObject({ state: "possible", maker: "librarian", title: "Wren’s warning", thread: p.ids["The road east"] });
    expect(doc.story.scenes.find(s => s.id === warning!.id)!.entities).toHaveLength(2);
    expect(doc.story.links.map(l => [l.from, l.to])).toContainEqual([wren.id, warning!.id]);
    expect(await takePath(p.sql, p.world, p.session, answer!.id, "session")).toEqual({ ok: true });
    expect(await takePath(p.sql, p.world, p.session, warning!.id, "session")).toEqual({ ok: true });
    // Both begin where the session ended, one clear of the other however long its words.
    const { doc: drawn, sessions } = await readStory(p.sql, p.world, ""), spots = [warning!, answer!].map(x => ({ at: drawn.layout.at[x.id]!, tall: tallness(drawn.story.scenes.find(s => s.id === x.id)!) })).sort((a, b) => a.at.y - b.at.y);
    const past = drawn.story.scenes.filter(s => s.state === "happened"), end = past.sort((a, b) => b.order! - a.order!)[0]!;
    expect(drawn.story.links.filter(l => [warning!.id, answer!.id].includes(l.to)).map(l => l.from)).toEqual([end.id, end.id]);
    expect(spots[1]!.at.y).toBeGreaterThan(spots[0]!.at.y + spots[0]!.tall);
    // Settlement has this session, so the canvas doesn't ask about it too.
    expect(sessions.map(s => s.reviewed)).toEqual([true, false]);
    view = await afterPlay(p.sql, p.world, p.session, true);
    expect(view.paths.map(x => [x.taken, x.session?.name])).toEqual([["session", "Session 2"], ["session", "Session 2"]]);
    const next = (await p.repo.openWorld(p.world)).sessions.find(s => s.number === 2)!;
    expect((await p.repo.openPrep(next.compositionId))!.scenes.map(s => s.title)).toEqual(["The Knives answer", "Wren’s warning"]);
    expect(await takePath(p.sql, p.world, p.session, warning!.id, "dismissed")).toHaveProperty("problem");
  });

  it("removes a transcript added by mistake, and never reaches another world", async () => {
    const p = await played(), other = await played();
    const added = await addTranscript(p.sql, p.world, p.session, TALK, "");
    if ("problem" in added) throw Error(added.problem);
    expect(await removeTranscript(p.sql, other.world, p.session, added.added.id)).toHaveProperty("problem");
    expect(await addTranscript(p.sql, other.world, p.session, TALK, "")).toHaveProperty("problem");
    const view = await review(p, new Told([PART(), REST]));
    expect(await acceptChange(p.sql, other.world, other.session, view.changes[0]!.id, 1, true)).toHaveProperty("problem");
    expect(await removeTranscript(p.sql, p.world, p.session, added.added.id)).toEqual({ removed: true });
    expect((await afterPlay(p.sql, p.world, p.session, true)).changes).toHaveLength(0);
    // The GM's own review still works beside all this.
    expect(await saveReview(p.sql, p.world, p.session, 0, [{ id: `gm-${randomUUID()}`, title: "By hand", order: 1, decision: "accepted" }])).toEqual({ revision: 1 });
  });
});

describe("checking what the model says", () => {
  it("finds the object in a reply, and gives up on none", () => {
    expect(jsonIn("Sure!\n{\"a\":{\"b\":1}}\nDone")).toEqual({ a: { b: 1 } });
    expect(jsonIn("nothing")).toBeNull();
    expect(jsonIn("{broken")).toBeNull();
  });
  it("splits long evidence without cutting a speech, and folds in a short tail", () => {
    const rows = Array.from({ length: 21 }, (_, i) => ({ id: String(i), said: "x".repeat(94) }));
    expect(partsOf(rows, 1000).map(p => p.length)).toEqual([10, 11]);
    expect(partsOf([], 1000)).toEqual([]);
  });
  it("believes the name when a reference's number points at someone else", () => {
    const things = new Map([["W1", { id: "a", name: "Tarn", kind: "character", about: "", facts: [] }], ["W2", { id: "b", name: "The Old Mill", kind: "place", about: "", facts: [] }]]), refs = { things, ties: new Map(), scenes: new Map(), threads: new Map(), pressures: new Map() };
    const ties = (...begin: object[]) => checkChanges([{ title: "It happened.", sources: [1], new: [{ ref: "N1", kind: "character", name: "Wren", summary: "" }], begin }], refs, [{ id: "voice:1", said: "GM: So." }], new Map())[0]!.mutations.flatMap(m => m.do === "tie" ? [`${m.from.name} ${m.kind} ${m.to.name}`] : []);
    expect(ties({ from: "W2 Tarn", kind: "guards", to: "W1 The Old Mill" })).toEqual(["Tarn guards The Old Mill"]);
    expect(ties({ from: "W1", kind: "guards", to: "N1: Wren" }, { from: "Tarn", kind: "feeds", to: "W2 (the mill)" })).toEqual(["Tarn guards Wren", "Tarn feeds The Old Mill"]);
    expect(ties({ from: "W1 the river", kind: "holds shut", to: "W2 The Old Mill" })).toEqual([]);
  });
  it("drops what has no evidence, and keeps what is left of an entry", () => {
    const refs = { things: new Map(), ties: new Map(), scenes: new Map(), threads: new Map(), pressures: new Map() };
    const found = checkChanges([{ title: "No source", sources: [9] }, { title: "Kept", sources: [1], begin: [{ from: "W9", kind: "knows", to: "W8" }], scene: { ref: "S9" }, facts: "no" }, null, 4], refs, [{ id: "e", said: "" }], new Map());
    expect(found).toEqual([{ title: "Kept", detail: "", evidence: ["e"], mutations: [{ do: "event" }] }]);
  });
  it("lets the GM reword and leave parts out, and adds nothing else", () => {
    const wren = { id: "w", name: "Wren" }, change = { title: "Met Wren", mutations: [{ do: "event", about: wren }, { do: "new", object: "w", kind: "character", name: "Wren", summary: "" }, { do: "tie", from: wren, kind: "knows", to: { id: "t", name: "Tarn" } }] as Mutation[] };
    expect(editChange(change, { keep: [true, false] })).toEqual({ title: "Met Wren", mutations: [{ do: "event", about: undefined }] });
    expect(editChange(change, { title: " " })).toBeNull();
    expect(editChange(change, { keep: [false, false, false] })).toBeNull();
    expect(editChange(change, { mutations: [{ do: "fact" }], title: "Met her" })).toEqual({ ...change, title: "Met her" });
  });
});
