// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { aheadIn } from "@/lib/story/start";
import { addPiece, editWords, gatherThread, connect, fromShelf, joinToThread, takeOffThread, linkEntity, nameThread, placeOf, removeScenes, setColour, setCondition, setState, setThread, settleScene, toShelf } from "@/lib/story/actions";
import { diff, merge, readPatch } from "@/lib/story/canvas";
import { aheadBrief, storyContext } from "@/lib/librarian/story";
import { inkedBeats } from "@/lib/narrative/reconcile";
import { eventsOf } from "@/lib/story/events";
import { isLoose, threadsOf, TOP, type StoryDoc } from "@/lib/story/model";
import { arrangeTop, gatherThreads } from "@/lib/story/top";
import { describeArc, moveArc, planSession, redrawn, stretches } from "@/lib/story/arcs";
import { fitSession, prepareScene, prepareStretch } from "@/lib/story/prepare";
import { readStory, saveStory, saveStoryIn, type OpenStory } from "@/lib/story/store";
import { closeDb, db } from "@/lib/world/db";
import { asBeatId, asClaimId, asCompositionId, asSessionId, asWorldObjectId, type WorldId } from "@/lib/world/model";
import { PostgresDeskRepository } from "@/lib/world/postgres-store";
import { createWorld } from "@/lib/world/world-access";
import { MEMORY_REPOSITORY, must } from "./support";

afterAll(closeDb);
const id = () => randomUUID() as string;
const open = (world: WorldId) => readStory(db(), world, "The watch");
/** Through the same wire format the browser uses. */
async function save(world: WorldId, was: OpenStory, now: StoryDoc) {
  const patch = diff(was.doc, now, was.revisions, was.canvasRevision);
  if (!patch) throw new Error("nothing changed");
  const read = readPatch(JSON.parse(JSON.stringify(patch)));
  if (!read) throw new Error("patch unreadable");
  return saveStory(db(), world, read);
}
const joined = (doc: StoryDoc, from: string, to: string) => { const r = connect(doc, from, to); if (!r.doc) throw new Error(r.refused); return r.doc; };

describe.skipIf(MEMORY_REPOSITORY)("the Story canvas in a world", () => {
  const fresh = () => createWorld(db(), randomBytes(32).toString("hex"), "The watch");

  it("keeps the scenes of a line that is only given a name later", async () => {
    const world = await fresh(), [thread, a, b] = [id(), id(), id()] as [string, string, string], start = await open(world);
    await save(world, start, setColour(joined(addPiece(addPiece(start.doc, { id: a, title: "One" }, { x: 0, y: 0 }), { id: b, title: "Two" }, { x: 300, y: 0 }), a, b), a, "blue", thread));
    const coloured = await open(world), on = (o: OpenStory) => [a, b].map(s => o.doc.story.scenes.find(x => x.id === s)?.thread);
    expect(on(coloured)).toEqual([thread, thread]);
    await save(world, coloured, nameThread(coloured.doc, { id: thread, name: "The toll keeper", colour: "blue" }));
    expect(on(await open(world))).toEqual([thread, thread]);
  });
  it("keeps every thread a scene is on, and where things stand at the top", async () => {
    const world = await fresh(), [bell, debt, a, b, saga] = [id(), id(), id(), id(), id()] as [string, string, string, string, string];
    const start = await open(world);
    let doc = [[bell, "Who rang the bell?"], [debt, "Mara’s debt"]].reduce((d, [t, name]) => nameThread(d, { id: t!, name: name!, colour: "blue" }), start.doc);
    doc = [a, b].reduce((d, s, i) => setThread(addPiece(d, { id: s, kind: "scene", title: `Scene ${i}`, state: "planned" }, { x: i * 300, y: 0 }), [s], { id: bell, name: "Who rang the bell?", colour: "blue" }), doc);
    doc = arrangeTop(gatherThreads(joinToThread(doc, [b], debt), [bell], { id: saga, name: "The coast" }), [[saga, { x: 40, y: 60 }]]);
    await save(world, start, doc);
    const once = await open(world), on = (o: OpenStory, s: string) => threadsOf(o.doc.story.scenes.find(x => x.id === s));
    expect([on(once, a), on(once, b)]).toEqual([[bell], [bell, debt]]);
    expect(once.doc.layout.rooms?.[TOP]).toEqual({ [saga]: { x: 40, y: 60 } });
    await save(world, once, takeOffThread(once.doc, [b], bell));
    expect(on(await open(world), b)).toEqual([debt]);
  });
  it("remembers what the Librarian drafted after the GM makes it theirs", async () => {
    const world = await fresh(), [drawn, mine, bare] = [id(), id(), id()] as [string, string, string], start = await open(world), of = (o: OpenStory, s: string) => o.doc.story.scenes.find(x => x.id === s)!;
    const by = async (was: OpenStory, now: StoryDoc) => db().begin(tx => saveStoryIn(tx, world, diff(was.doc, now, was.revisions, was.canvasRevision)!, "librarian"));
    await save(world, start, addPiece(addPiece(start.doc, { id: mine, title: "Mine", text: "My words." }, { x: 0, y: 0 }), { id: bare, title: "12345" }, { x: 300, y: 0 }));
    const two = await open(world);
    await by(two, editWords(editWords(addPiece(two.doc, { id: drawn, title: "Drawn" }, { x: 600, y: 0 }), mine, { title: "Mine", text: "Reworded." }), bare, { title: "A storm owed", text: "It comes due." }));
    const three = await open(world);
    expect([drawn, mine, bare].map(s => !!of(three, s).drafted)).toEqual([true, false, true]);
    expect(of(three, drawn).maker).toBe("librarian");
    await save(world, three, editWords(three.doc, drawn, { title: "Drawn, then mine", text: "" }));
    const last = of(await open(world), drawn);
    expect(last).toMatchObject({ title: "Drawn, then mine", drafted: true });
    expect(last.maker).toBeUndefined();
  });
  it("takes a condition that names a way out of a choice as that way", async () => {
    const world = await fresh(), [choice, a, b] = [id(), id(), id()] as [string, string, string], way = id(), start = await open(world);
    let doc = addPiece(start.doc, { id: choice, kind: "choice", title: "Who holds the key?", ways: [{ id: way, title: "Go below" }, { id: id(), title: "Take passage" }] }, { x: 0, y: 0 });
    doc = joined(joined(addPiece(addPiece(doc, { id: a, title: "Below" }, { x: 400, y: 0 }), { id: b, title: "Else" }, { x: 400, y: 300 }), choice, a), choice, b);
    doc = doc.story.links.reduce((d, l) => setCondition(d, l.id, l.to === a ? "Go below" : "the tide is out"), doc);
    await save(world, start, doc);
    const links = (await open(world)).doc.story.links;
    expect(links.find(l => l.to === a)).toMatchObject({ way });
    expect(links.find(l => l.to === a)!.condition).toBeUndefined();
    expect(links.find(l => l.to === b)).toMatchObject({ condition: "the tide is out" });
  });
  it("keeps scenes, lines, threads, places and who is in them", async () => {
    const world = await fresh(), repo = PostgresDeskRepository.open(db());
    const mara = id(), thread = id(), a = id(), b = id(), loose = id();
    must(await repo.createEntity({ worldId: world, objectId: asWorldObjectId(mara), kind: "character", label: "Mara" }), "mara");
    const start = await open(world);
    let doc = addPiece(start.doc, { id: a, title: "The lower door", text: "Salt on the hinges.", beats: [{ id: "one", title: "The door is open" }, { id: "two", title: "Someone waits", from: "one", entities: [{ entityId: mara, part: "Waiting" }] }] }, { x: 10, y: 20 });
    doc = joined(addPiece(doc, { id: b, title: "The bell rings" }, { x: 400, y: 20 }), a, b);
    doc = setCondition(linkEntity(doc, a, { entityId: mara, part: "Been here before" }), `${a}>${b}`, "Only if Kael kept his oath");
    doc = setColour(nameThread(setThread(doc, [a, b], { id: thread, name: "", colour: "teal" }), { id: thread, name: "The drowned bell", colour: "teal" }), a, "#336699", id());
    doc = addPiece(doc, { id: loose, title: "A door that opens inward", kind: "idea" }, { x: 0, y: 500 });
    doc = { ...doc, story: { ...doc.story, name: "Ironshore", pressures: [{ id: id(), name: "The tide", next: "The quay floods", filled: 2, steps: 4 }] } };
    doc = gatherThread(doc, thread, { id: id(), name: "The Norfell Coast" });
    expect(await save(world, start, doc)).toMatchObject({ saved: true, canvasRevision: 1 });

    const again = await open(world);
    const byId = (d: StoryDoc) => [...d.story.scenes].sort((x, y) => x.id.localeCompare(y.id));
    expect(byId(again.doc)).toEqual(byId(doc));
    expect(again.doc.story.links).toEqual(doc.story.links);
    expect(again.doc.story.threads).toEqual(doc.story.threads);
    expect(again.doc.layout).toEqual(doc.layout);
    expect(again.doc.story.pressures).toEqual(doc.story.pressures);
    expect(again.entities).toMatchObject([{ id: mara, name: "Mara", kind: "person" }]);
    // A loose idea is not something to prepare yet.
    expect(aheadIn(again.doc).scenes.map(s => s.title)).toEqual(["The lower door", "The bell rings"]);
    expect(diff(again.doc, again.doc, again.revisions, again.canvasRevision)).toBeNull();
  });

  it("says what each thread is tied to, by its links or by the board it was made on", async () => {
    const world = await fresh(), repo = PostgresDeskRepository.open(db());
    const place = asWorldObjectId(id()), linked = asWorldObjectId(id()), kept = asWorldObjectId(id()), bare = asWorldObjectId(id());
    must(await repo.createEntity({ worldId: world, objectId: place, kind: "place", label: "Norandell" }), "place");
    for (const [objectId, label] of [[linked, "The ruined bridge"], [kept, "The broken crossing"], [bare, "Nobody's thread"]] as const) must(await repo.createEntity({ worldId: world, objectId, kind: "thread", label }), label);
    must(await repo.setClaim({ subjectId: linked, claimId: asClaimId(id()), claimKind: "involved-with", value: "Norandell", objectValue: place, author: "gm" }), "link");
    const board = id();
    await db()`insert into compositions(id,world_id,name,kind,focus_object_id) values(${board},${world},'Norandell','board',${place})`;
    await db()`insert into composition_items(id,composition_id,object_id,x,y,width,height) values(${id()},${board},${kept},0,0,240,150)`;

    const { ties, entities } = await open(world);
    expect(ties?.[linked]).toEqual([place]);
    expect(ties?.[kept]).toEqual([place]);
    expect(ties?.[bare] ?? []).toEqual([]);
    expect(entities.map(e => e.name)).toContain("Norandell");
  });

  it("shelves the world's unplaced events, and remembers where the GM puts them without dating them", async () => {
    const world = await fresh(), repo = PostgresDeskRepository.open(db()), [bell, closed] = [id(), id()];
    for (const [objectId, label] of [[bell, "The bell is taken"], [closed, "The harbour closes"]] as const) must(await repo.createEntity({ worldId: world, objectId: asWorldObjectId(objectId), kind: "event", label }), label);
    const read = async () => readStory(db(), world, "The watch", eventsOf(await repo.openWorld(world), (await Promise.all([bell, closed].map(e => repo.loadEntity(world, asWorldObjectId(e))))).filter(e => e !== null)));
    const start = await read();
    expect([...start.doc.layout.shelf].sort()).toEqual([bell, closed].sort());
    expect(start.doc.layout.at).toEqual({});
    expect(start.doc.story.scenes.every(isLoose)).toBe(true);

    expect(await save(world, start, fromShelf(start.doc, bell, { x: 40, y: 60 }))).toMatchObject({ saved: true });
    const again = await read();
    expect(again.doc.layout).toMatchObject({ shelf: [closed], at: { [bell]: { x: 40, y: 60 } } });
    expect(await db()`select id from claims where subject_id=${bell} and story_order is not null`).toHaveLength(0);
    expect(await db()`select id from story_items where world_id=${world}`).toHaveLength(0);

    expect(await save(world, again, toShelf(again.doc, new Set([bell])))).toMatchObject({ saved: true });
    expect([...(await read()).doc.layout.shelf].sort()).toEqual([bell, closed].sort());
  });

  it("takes scenes away and brings them back exactly, lines and all", async () => {
    const world = await fresh(), [a, b, c] = [id(), id(), id()];
    const start = await open(world);
    const doc = joined(joined([a, b, c].reduce((d, s, i) => addPiece(d, { id: s, title: `Scene ${i}` }, { x: i * 270, y: 0 }), start.doc), a, b), b, c);
    await save(world, start, doc);
    const full = await open(world), without = removeScenes(full.doc, new Set([b]));
    expect(await save(world, full, without)).toMatchObject({ saved: true });
    const gap = await open(world);
    expect(gap.doc.story.scenes).toHaveLength(2);
    expect(gap.doc.story.links).toEqual([]);
    expect(await save(world, gap, full.doc)).toMatchObject({ saved: true });
    expect((await open(world)).doc.story.links.map(l => l.id).sort()).toEqual([`${a}>${b}`, `${b}>${c}`].sort());
  });

  it("never overwrites newer work, and merging keeps both", async () => {
    const world = await fresh(), a = id(), b = id();
    const start = await open(world);
    await save(world, start, addPiece(start.doc, { id: a, title: "The quay" }, { x: 0, y: 0 }));
    const one = await open(world), two = await open(world);
    await save(world, one, addPiece(one.doc, { id: b, title: "From another tab" }, { x: 300, y: 0 }));
    const mine = setState(two.doc, [a], "possible");
    expect(await save(world, two, { ...mine, layout: { ...mine.layout, at: { [a]: { x: 50, y: 50 } } } })).toEqual({ stale: true });
    const theirs = await open(world), both = merge(two.doc, { ...mine, layout: { ...mine.layout, at: { [a]: { x: 50, y: 50 } } } }, theirs.doc);
    expect(await save(world, theirs, both)).toMatchObject({ saved: true });
    const end = await open(world);
    expect(end.doc.story.scenes.map(s => [s.title, s.state]).sort()).toEqual([["From another tab", "planned"], ["The quay", "possible"]]);
    expect(placeOf(end.doc, a)).toEqual({ x: 50, y: 50 });
  });

  it("refuses loops and other worlds' scenes, and keeps nothing of a refused save", async () => {
    const world = await fresh(), other = await fresh(), [a, b] = [id(), id()];
    const start = await open(world);
    const doc = [a, b].reduce((d, s) => addPiece(d, { id: s, title: s }, { x: 0, y: 0 }), start.doc);
    const line = (from: string, to: string) => ({ id: `${from}>${to}`, from, to });
    expect(await save(world, start, { ...doc, story: { ...doc.story, links: [line(a, b), line(b, a)] } })).toHaveProperty("refused");
    expect((await open(world)).doc.story.scenes).toEqual([]);
    await save(world, start, doc);
    const far = await open(other);
    expect(await save(other, far, addPiece(far.doc, { id: a, title: "Stolen" }, { x: 0, y: 0 })).catch(() => "threw")).toBe("threw");
    expect((await open(world)).doc.story.scenes.find(s => s.id === a)?.title).toBe(a);
  });

  it("settles a scene in ink, keeping the plan it replaced, and stops offering it to Prepare", async () => {
    const world = await fresh(), a = id();
    const start = await open(world);
    await save(world, start, addPiece(start.doc, { id: a, title: "Kael opens the gate", text: "He keeps his oath." }, { x: 0, y: 0 }));
    const plan = await open(world);
    await save(world, plan, settleScene(plan.doc, a, 11, { title: "Mara breaks the gate", text: "Kael never came." }));
    const [scene] = (await open(world)).doc.story.scenes;
    expect(scene).toMatchObject({ state: "happened", session: 11, title: "Mara breaks the gate", was: { title: "Kael opens the gate", text: "He keeps his oath." } });
    expect(aheadIn((await open(world)).doc)).toMatchObject({ scenes: [], next: [], last: { id: a, session: 11 } });
    const history = await db()`select snapshot->>'title' as title from story_revisions where item_id=${a} order by revision`;
    expect(history.map(h => h.title)).toEqual(["Kael opens the gate", "Mara breaks the gate"]);
  });

  it("turns consequences planned on a thread into scenes without losing the session that uses one", async () => {
    const world = await fresh(), repo = PostgresDeskRepository.open(db()), thread = id(), [first, second] = [id(), id()];
    must(await repo.createEntity({ worldId: world, objectId: asWorldObjectId(thread), kind: "thread", label: "The tide" }), "thread");
    const plan = { threshold: 3, override: "auto", evidence: [], branches: [{ id: first, title: "The quay floods", from: "now", carried: true }, { id: second, title: "The bell sinks", from: first, carried: false }] };
    await db()`insert into thread_plans(thread_id,revision,plan) values(${thread},1,${db().json(plan)})`;
    const session = must(await repo.createSession({ worldId: world, sessionId: asSessionId(randomUUID()), compositionId: asCompositionId(randomUUID()), title: "High water" }), "session").session;
    must(await repo.setBeat({ sessionId: session.id, beatId: asBeatId(randomUUID()), body: "The quay floods", author: "gm", refs: [], storySource: `${thread}/${first}`, storyRevision: 1 }), "beat");
    const start = await open(world);
    expect(start.doc.story.scenes.map(s => [s.title, s.state, s.thread])).toEqual([["The quay floods", "planned", thread], ["The bell sinks", "possible", thread]]);
    expect(start.sessions[0]?.scenes).toEqual([first]);
    expect(await save(world, start, setState(start.doc, [second], "planned"))).toMatchObject({ saved: true });
    const after = await open(world);
    expect(after.doc.story.scenes.map(s => s.state)).toEqual(["planned", "planned"]);
    expect(after.doc.story.links).toEqual([{ id: `${first}>${second}`, from: first, to: second }]);
    const [beat] = (await repo.openPrep(session.compositionId))!.beats;
    expect(beat).toMatchObject({ storySource: first });
    expect(beat?.sourceChange).toBeUndefined();

    // Settling it on the canvas is enough: Settlement does not ask about it again.
    expect(await inkedBeats(db(), world, session.id)).toEqual({});
    await save(world, after, settleScene(after.doc, first, 1, { title: "The quay drowns", text: "" }));
    expect(await inkedBeats(db(), world, session.id)).toEqual({ [beat!.id]: "The quay drowns" });
  });
});

describe.skipIf(MEMORY_REPOSITORY)("preparing a scene", () => {
  it("starts the next session, brings the scene's place, people and beats, and does it only once", async () => {
    const world = await createWorld(db(), randomBytes(32).toString("hex"), "The watch"), repo = PostgresDeskRepository.open(db());
    const [mara, quay, a, b, c] = [id(), id(), id(), id(), id()];
    must(await repo.createEntity({ worldId: world, objectId: asWorldObjectId(mara), kind: "character", label: "Mara" }), "mara");
    must(await repo.createEntity({ worldId: world, objectId: asWorldObjectId(quay), kind: "place", label: "The quay" }), "quay");
    const start = await open(world);
    let doc = addPiece(start.doc, { id: a, title: "The tide turns", text: "Fog on the water.", state: "planned", beats: [{ id: "one", title: "A lantern", text: "It gutters." }] }, { x: 0, y: 0 });
    doc = addPiece(addPiece(linkEntity(linkEntity(doc, a, { entityId: mara }), a, { entityId: quay }), { id: b, title: "The ferry", state: "planned" }, { x: 300, y: 0 }), { id: c, title: "Maybe", state: "possible" }, { x: 600, y: 0 });
    await save(world, start, doc);

    const first = await prepareScene(db(), world, a);
    expect(first).toMatchObject({ started: true });
    if (!("sessionId" in first)) return;
    expect(await prepareScene(db(), world, a)).toMatchObject({ sessionId: first.sessionId, started: false });
    expect(await prepareScene(db(), world, b)).toMatchObject({ sessionId: first.sessionId, started: false });
    const [row] = await db()<{ composition_id: string }[]>`select composition_id from sessions where id=${first.sessionId}`;
    const prep = await repo.openPrep(asCompositionId(row!.composition_id));
    expect(prep!.scenes).toMatchObject([{ title: "The tide turns", purpose: "Fog on the water.", place: { label: "The quay" } }, { title: "The ferry" }]);
    const beats = prep!.beats.filter(x => x.sceneId === prep!.scenes[0]!.id);
    expect(beats.map(x => x.body)).toEqual(["The tide turns", "A lantern. It gutters."]);
    expect(beats[0]!.storySource).toBe(a);
    expect(prep!.context.map(x => x.target.kind === "object" && x.target.object.label).sort()).toEqual(["Mara", "The quay"]);
    expect((await open(world)).sessions.at(-1)?.scenes).toEqual(expect.arrayContaining([a, b]));
  });

  it("puts everything planned for a session into it, with its name and what it is for", async () => {
    const world = await createWorld(db(), randomBytes(32).toString("hex"), "The watch"), [a, b] = [id(), id()], start = await open(world);
    const drawn = addPiece(addPiece(start.doc, { id: b, title: "Second", state: "planned" }, { x: 400, y: 0 }), { id: a, title: "First", state: "planned" }, { x: 0, y: 0 });
    await save(world, start, describeArc(planSession(drawn, []), 1, { name: "Across the water", aim: "Let them meet the ferry crew." }));
    expect((await open(world)).doc.layout.arcs).toMatchObject([{ session: 1, name: "Across the water" }]);

    // The Librarian hears of it on every screen, and which scenes it holds on the canvas.
    expect(await aheadBrief(db(), world)).toContain('{"session":1,"name":"Across the water","wants":"Let them meet the ferry crew."}');
    expect((await storyContext(db(), world, { view: "story" })).brief).toContain('"plannedSessions":[{"session":1,"name":"Across the water","wants":"Let them meet the ferry crew.","scenes":["First","Second"]}]');

    expect(await prepareStretch(db(), world, 2)).toHaveProperty("problem");
    const made = await prepareStretch(db(), world, 1);
    expect(made).toMatchObject({ started: true });
    if (!("sessionId" in made)) return;
    expect((await db()`select title,intent from sessions where id=${made.sessionId}`)[0]).toEqual({ title: "Across the water", intent: "Let them meet the ferry crew." });
    expect((await db()`select title from session_scenes where session_id=${made.sessionId} order by position`).map(r => r.title)).toEqual(["First", "Second"]);
    await db()`update sessions set title='My own name',intent='My own words' where id=${made.sessionId}`;
    expect(await prepareStretch(db(), world, 1)).toMatchObject({ started: false });
    expect((await db()`select title,intent from sessions where id=${made.sessionId}`)[0]).toEqual({ title: "My own name", intent: "My own words" });
  });

  it("brings a session into line when the GM moves where it ends", async () => {
    const world = await createWorld(db(), randomBytes(32).toString("hex"), "The watch"), ids = [id(), id(), id()] as [string, string, string], [a, b, c] = ids, start = await open(world);
    const drawn = ids.reduce((d, scene, i) => addPiece(d, { id: scene, title: ["First", "Second", "Third"][i]!, state: i === 2 ? "possible" : "planned" }, { x: i * 400, y: 0 }), start.doc);
    await save(world, start, moveArc(planSession(drawn, []), [], 1, 760));
    expect(await prepareStretch(db(), world, 1)).toHaveProperty("sessionId");
    const before = await open(world), was = stretches(before.doc, before.sessions);
    expect(was[0]!.scenes).toEqual([a, b]);
    const wider = moveArc(before.doc, before.sessions, 1, 1200), [more] = redrawn(wider, was, stretches(wider, before.sessions));
    expect(more).toEqual({ session: 1, add: [c], out: [] });
    const narrow = moveArc(before.doc, before.sessions, 1, 350), [less] = redrawn(narrow, was, stretches(narrow, before.sessions));
    expect(less).toEqual({ session: 1, add: [], out: [b] });
    expect(await fitSession(db(), world, 1, [c], [b])).toHaveProperty("sessionId");
    const after = await open(world);
    expect([...after.sessions[0]!.scenes].sort()).toEqual([a, c].sort());
    expect(after.doc.story.scenes.map(s => s.id).sort()).toEqual([...ids].sort());
    expect(after.doc.story.scenes.find(s => s.id === c)!.state).toBe("planned");
    // One that can't go in leaves the session as it was.
    expect(await fitSession(db(), world, 1, [id()], [a])).toHaveProperty("problem");
    expect((await open(world)).sessions[0]!.scenes).toContain(a);
    expect(await fitSession(db(), world, 2, [b], [])).toHaveProperty("problem");
  });

  it("says why when it can't, and leaves nothing half made", async () => {
    const world = await createWorld(db(), randomBytes(32).toString("hex"), "The watch"), [maybe, done] = [id(), id()];
    const start = await open(world);
    await save(world, start, settleScene(addPiece(addPiece(start.doc, { id: maybe, title: "Maybe", kind: "gap" }, { x: 0, y: 0 }), { id: done, title: "Done" }, { x: 300, y: 0 }), done, 1));
    for (const s of [maybe, done, id()]) expect(await prepareScene(db(), world, s)).toHaveProperty("problem");
    expect(await db()`select 1 from sessions where world_id=${world}`).toHaveLength(0);
  });
});
