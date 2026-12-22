// @vitest-environment node
import { readSketches } from "@/lib/librarian/sketch";
import sharp from "sharp";
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { processArt } from "@/lib/art/jobs";
import { catalogue } from "@/lib/librarian/context";
import { allTools, offered, screenOf } from "@/lib/librarian/registry";
import { beginTask, recentSteps, taskTools, undoTask, type Task } from "@/lib/librarian/tasks";
import { addPiece, connect } from "@/lib/story/actions";
import { diff, readPatch } from "@/lib/story/canvas";
import type { StoryDoc } from "@/lib/story/model";
import { readStory, saveStory } from "@/lib/story/store";
import { closeDb, db } from "@/lib/world/db";
import { asClaimId, asCompositionId, asSceneId, asSessionId, asWorldObjectId, type WorldObjectId } from "@/lib/world/model";
import { PostgresDeskRepository } from "@/lib/world/postgres-store";
import { createWorld, ownerDigest } from "@/lib/world/world-access";
import { MEMORY_REPOSITORY, must } from "./support";

afterAll(closeDb);

describe("the tools each screen offers", () => {
  const hands = { repository: {} as never, compositionId: "" as never, catalogue: catalogue(), here: null, prep: null };
  const names = (screen: Parameters<typeof offered>[0]) => offered(screen, allTools(hands, "" as never, db())).map(t => t.name);

  it("offers a screen's own tools and nothing that belongs elsewhere", () => {
    expect(names("stage")).toEqual(expect.arrayContaining(["cue", "next_scene", "encounter", "roll_dice", "capture"]));
    expect(names("stage")).not.toContain("sketch_story");
    expect(names("story")).toEqual(expect.arrayContaining(["sketch_story", "shape_story", "prepare_from_story", "make_artwork"]));
    expect(names("story")).not.toContain("arrange");
    expect(names("desk")).toEqual(expect.arrayContaining(["make_board", "arrange", "change_plan", "make_artwork"]));
    // A campaign is made by Relic, step by step, never in one reply.
    expect(names("desk")).not.toContain("build_saga");
    expect(names("desk")).not.toContain("encounter");
    expect(names("settlement")).not.toContain("capture");
  });

  it("knows which screen the GM is on", () => {
    expect(screenOf({ story: { view: "story" } } as never, null)).toBe("story");
    expect(screenOf({}, { session: { state: "in_play" } } as never)).toBe("stage");
    expect(screenOf({}, { session: { state: "planned" } } as never)).toBe("prepare");
    expect(screenOf({}, null)).toBe("desk");
  });
});

describe.skipIf(MEMORY_REPOSITORY)("the Librarian's new hands", () => {
  async function scenario(name = "The quay") {
    const token = randomBytes(32).toString("hex"), world = await createWorld(db(), token, name), owner = ownerDigest(token)!, repository = PostgresDeskRepository.open(db());
    const desk = (await repository.openWorld(world)).compositions.find(c => c.kind === "desk")!;
    const make = async (label: string, kind: "character" | "place" | "faction") => {
      const id = asWorldObjectId(randomUUID());
      must(await repository.createEntity({ worldId: world, objectId: id, kind, label }), label);
      return id;
    };
    const ask = async (goal: string, cites: { objectId: WorldObjectId; label: string; kind: string }[] = [], prep: unknown = null) => {
      const sources = catalogue();
      for (const c of cites) sources.cite(c as never);
      const hands = { repository, compositionId: desk.compositionId, catalogue: sources, here: null, prep: prep as never }, task: Task = { id: randomUUID(), world, owner, mode: "auto" };
      await beginTask(task, desk.compositionId, goal);
      return { task, finish: () => db()`update librarian_tasks set status='finished' where id=${task.id}`, tool: (n: string) => taskTools(hands, task).find(t => t.name === n)! };
    };
    return { world, owner, repository, desk, make, ask };
  }

  it("shapes planned scenes in pencil, refuses history, and takes it all back with one undo", async () => {
    const s = await scenario(), mara = await s.make("Mara", "character");
    const bell = randomUUID(), plan = randomUUID();
    const read = () => readStory(db(), s.world, "");
    const save = async (change: (doc: StoryDoc) => StoryDoc) => {
      const was = await read(), patch = readPatch(JSON.parse(JSON.stringify(diff(was.doc, change(was.doc), was.revisions, was.canvasRevision))));
      expect(await saveStory(db(), s.world, patch!)).toMatchObject({ saved: true });
    };
    await save(doc => connect(addPiece(addPiece(doc, { id: bell, title: "A bell rings" }, { x: 0, y: 0 }), { id: plan, title: "The quay at night" }, { x: 300, y: 0 }), bell, plan).doc!);
    const before = await read();
    const { tool, task, finish } = await s.ask("Give the quay scene beats and Mara", [{ objectId: mara, label: "Mara", kind: "character" }]);
    const shaped = await tool("shape_story").run({ scenes: [{ scene: "the quay at night", add_beats: ["Lanterns go out", "Someone is waiting"], cast: [{ record: 1, why: "She knows the way" }], thread: "The tide", after: [{ scene: "A bell rings", condition: "If they follow the sound" }] }] });
    expect(shaped.told).toMatch(/^Shaped the story in pencil/);
    const now = (await read()).doc, scene = now.story.scenes.find(x => x.id === plan)!;
    expect(scene.beats.map(b => b.title)).toEqual(["Lanterns go out", "Someone is waiting"]);
    expect(scene.entities).toMatchObject([{ entityId: mara, part: "She knows the way" }]);
    expect(now.story.threads.find(t => t.id === scene.thread)?.name).toBe("The tide");
    expect(now.story.links.find(l => l.from === bell && l.to === plan)?.condition).toBe("If they follow the sound");
    expect((await readSketches(db(), s.world)).built).toMatchObject({ task: task.id, changed: true });
    expect((await tool("shape_story").run({ scenes: [{ scene: "Nowhere", title: "x" }] })).told).toMatch(/“Nowhere”/);
    await finish();
    expect((await recentSteps(s.world)).find(x => x.status === "saved")).toMatchObject({ operation: "shape_story", reversible: true });
    expect((await undoTask(s.world, s.owner, task.id)).told).toContain("is undone");
    const back = (await read()).doc.story.scenes.find(x => x.id === plan)!;
    expect(back.beats).toEqual(before.doc.story.scenes.find(x => x.id === plan)!.beats);
    expect(back.entities).toHaveLength(0);
  });

  it("prepares planned scenes from the story into the next session, in order, with both sides of a branch", async () => {
    const s = await scenario(), [a, b, c] = [randomUUID(), randomUUID(), randomUUID()];
    const was = await readStory(db(), s.world, "");
    let doc = addPiece(was.doc, { id: a, title: "The tide turns", state: "planned", beats: [{ id: "one", title: "A lantern", text: "" }] }, { x: 0, y: 0 });
    doc = addPiece(addPiece(doc, { id: b, title: "The ferry", state: "planned" }, { x: 300, y: 0 }), { id: c, title: "Maybe", state: "possible" }, { x: 600, y: 0 });
    doc = connect(addPiece(doc, { id: randomUUID(), title: "Something is missing", kind: "gap" }, { x: 900, y: 0 }), b, c, { condition: "If they pay" }).doc!;
    expect(await saveStory(db(), s.world, readPatch(JSON.parse(JSON.stringify(diff(was.doc, doc, was.revisions, was.canvasRevision))))!)).toMatchObject({ saved: true });
    const { tool, task, finish } = await s.ask("Prepare the next session from the story");
    expect((await tool("prepare_from_story").run({ scenes: ["The tide turns", "Nope"] })).told).toMatch(/“Nope” isn’t a scene/);
    // One that can't be prepared leaves nothing half done.
    expect((await tool("prepare_from_story").run({ scenes: ["The tide turns", "Something is missing"] })).told).toMatch(/Nothing was prepared/);
    expect(await db()`select id from sessions where world_id=${s.world}`).toHaveLength(0);
    expect((await tool("prepare_from_story").run({ title: "Low water", brief: "Get across before dark.", scenes: ["the tide turns", "The ferry"] })).told).toMatch(/Put “The tide turns”, “The ferry” into Low water/);
    const [row] = await db()<{ composition_id: string }[]>`select composition_id from sessions where world_id=${s.world}`;
    const prep = await s.repository.openPrep(asCompositionId(row!.composition_id));
    expect(prep!.scenes.map(x => x.title)).toEqual(["The tide turns", "The ferry"]);
    expect((await tool("prepare_from_story").run({ scenes: ["The ferry"] })).told).toMatch(/already in Low water/);
    // It is ready to run, and still only a possibility.
    expect((await tool("prepare_from_story").run({ brief: "Something else.", scenes: ["Maybe"] })).told).toMatch(/Put “Maybe” into Low water/);
    expect((await s.repository.openPrep(asCompositionId(row!.composition_id)))!.scenes[2]).toMatchObject({ title: "Maybe", purpose: "Only if they pay." });
    expect((await readStory(db(), s.world, "")).doc.story.scenes.find(x => x.id === c)).toMatchObject({ state: "possible" });
    // A brief is only filled in when there is none.
    expect((await s.repository.openPrep(asCompositionId(row!.composition_id)))!.session.intent).toBe("Get across before dark.");
    // One added later stands after the scene it follows, not at the end of the evening.
    await tool("sketch_story").run({ title: "On", scenes: [{ title: "The far bank", text: "Mud.", follows: [{ scene: "The tide turns" }] }] });
    await tool("prepare_from_story").run({ scenes: ["The far bank"] });
    expect((await s.repository.openPrep(asCompositionId(row!.composition_id)))!.scenes.map(x => x.title)).toEqual(["The tide turns", "The far bank", "The ferry", "Maybe"]);
    await finish();
    expect((await undoTask(s.world, s.owner, task.id)).told).toContain("is undone");
    expect(await db()`select id from sessions where world_id=${s.world}`).toHaveLength(0);
  });

  it("makes a board with its records in columns by kind", async () => {
    const s = await scenario(), cites = [
      { objectId: await s.make("Admiral Vey", "character"), label: "Admiral Vey", kind: "character" },
      { objectId: await s.make("The Fleet", "faction"), label: "The Fleet", kind: "faction" },
      { objectId: await s.make("Harbour", "place"), label: "Harbour", kind: "place" },
      { objectId: await s.make("Bosun Tal", "character"), label: "Bosun Tal", kind: "character" }];
    const { tool } = await s.ask("Make a board for the Fleet", cites);
    expect((await tool("make_board").run({ name: "The Fleet", subjects: [1, 9] })).told).toMatch(/citation/);
    const made = await tool("make_board").run({ name: "The Fleet", subjects: [1, 2, 3, 4] });
    expect(made.effect).toMatchObject({ kind: "board", name: "The Fleet" });
    const board = await s.repository.openComposition(asCompositionId((made.effect as { boardId: string }).boardId));
    expect(board?.cards).toHaveLength(4);
    const x = (id: WorldObjectId) => board!.cards.find(c => c.objectId === id)!.layout.x;
    // People first, then places, then factions; people share a column.
    expect(x(cites[0]!.objectId)).toBe(x(cites[3]!.objectId));
    expect(x(cites[0]!.objectId)).toBeLessThan(x(cites[2]!.objectId));
    expect(x(cites[2]!.objectId)).toBeLessThan(x(cites[1]!.objectId));
  });

  it("lays a board out by an attribute, and undoes a whole mixed request at once, or none of it", async () => {
    const s = await scenario(), vey = await s.make("Admiral Vey", "character"), tal = await s.make("Bosun Tal", "character"), mara = await s.make("Mara", "character");
    for (const [subjectId, value] of [[vey, "The Fleet"], [tal, "The Fleet"], [mara, "The strikers"]] as const)
      must(await s.repository.setClaim({ subjectId, claimId: asClaimId(randomUUID()), claimKind: "allegiance", value, author: "gm" }), value);
    const cites = [[vey, "Admiral Vey"], [tal, "Bosun Tal"], [mara, "Mara"]].map(([objectId, label]) => ({ objectId: objectId as WorldObjectId, label: label as string, kind: "character" }));
    const request = async () => {
      const { tool, task, finish } = await s.ask("Board, bring them here, tidy them, and a new deckhand", cites);
      const made = await tool("make_board").run({ name: "Sides", subjects: [1, 3, 2], by: "allegiance" });
      expect(made.told).toContain("in columns by allegiance: The Fleet, The strikers");
      await tool("place").run({ subjects: [1, 2, 3] });
      expect((await tool("capture").run({ name: "Wick", text: "Keeps the quay lamps.", kind: "character" })).effect?.kind).toBe("cards");
      expect((await tool("arrange").run({ subjects: [1, 2, 3, 4], by: "allegiance" })).told).toContain("Unknown");
      await finish();
      return { task, board: (made.effect as { boardId: string }).boardId };
    };
    const onDesk = async () => (await s.repository.openComposition(s.desk.compositionId))!.cards;

    const first = await request(), board = (await s.repository.openComposition(asCompositionId(first.board)))!;
    const x = (id: WorldObjectId) => board.cards.find(c => c.objectId === id)!.layout.x;
    expect(x(vey)).toBe(x(tal));
    expect(x(vey)).toBeLessThan(x(mara));
    expect((await recentSteps(s.world)).filter(r => r.task === first.task.id).every(r => r.reversible)).toBe(true);
    expect(await undoTask(s.world, s.owner, first.task.id)).toMatchObject({ reload: true, removedCompositions: [first.board] });
    expect(await onDesk()).toHaveLength(0);
    expect(await s.repository.openComposition(asCompositionId(first.board))).toBeNull();
    expect((await s.repository.loadEntity(s.world, vey))?.lifecycle).toBe("active");

    // The GM moves one card afterwards: everything stays, the board included.
    const second = await request(), card = (await onDesk())[0]!;
    must(await s.repository.moveCards({ compositionId: s.desk.compositionId, bringToFront: false, moves: [{ cardId: card.cardId, x: 5, y: 5, observedCardVersion: card.cardVersion }] }), "move");
    expect((await undoTask(s.world, s.owner, second.task.id)).told).toMatch(/preserved/);
    expect(await onDesk()).toHaveLength(4);
    expect(await s.repository.openComposition(asCompositionId(second.board))).not.toBeNull();
  });

  it("paints what the Librarian described, and takes the picture back with the character", async () => {
    const was = [process.env.OPENAI_API_KEY, process.env.RELIC_ART_MICRODOLLARS_PER_IMAGE];
    process.env.OPENAI_API_KEY ||= "test-key";
    process.env.RELIC_ART_MICRODOLLARS_PER_IMAGE = "40000";
    try {
      const s = await scenario(), { tool, task, finish } = await s.ask("A lamplighter, with a portrait");
      const made = (await tool("capture").run({ name: "Wick", text: "Keeps the quay lamps.", kind: "character" })).effect;
      const id = made?.kind === "cards" ? made.cards[0]!.objectId : asWorldObjectId("");
      expect((await tool("make_artwork").run({ subject: 1, show: "Sooty hands, a brass pole. ".repeat(20) })).told).toMatch(/Painting Wick/);
      await finish();
      const image = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#444" } }).png().toBuffer(), asked: string[] = [];
      expect(await processArt(db(), s.world, async description => { asked.push(description); return image; })).toBe(true);
      expect(asked[0]).toMatch(/Subject: "Wick\. Sooty hands/);
      expect(asked[0]!.length).toBeLessThanOrEqual(1500);
      expect((await s.repository.loadEntity(s.world, id))?.representation?.fields.image).toMatch(/^\/api\/art/);
      expect((await undoTask(s.world, s.owner, task.id)).told).toContain("is undone");
      expect((await s.repository.loadEntity(s.world, id))?.lifecycle).not.toBe("active");
      expect(await db()`select status from art_jobs where object_id=${id}`).toMatchObject([{ status: "candidate" }]);
    } finally {
      for (const [i, name] of ["OPENAI_API_KEY", "RELIC_ART_MICRODOLLARS_PER_IMAGE"].entries()) if (was[i] === undefined) delete process.env[name]; else process.env[name] = was[i];
    }
  });

  it("uses a plan already on the canvas instead of sketching it twice", async () => {
    const s = await scenario(), { tool } = await s.ask("The bridge, then what?");
    await tool("sketch_story").run({ title: "The road", scenes: [{ title: "The bridge", text: "It is out." }] });
    expect((await tool("sketch_story").run({ title: "On", scenes: [{ title: "the bridge", text: "Again." }, { title: "The far bank", text: "Mud.", after: [{ scene: "the bridge" }] }] })).told).toContain("already on the canvas as a plan");
    await tool("sketch_story").run({ title: "On", scenes: [{ title: "The far bank", text: "Mud.", after: [{ scene: "The bridge" }] }] });
    const { doc } = await readStory(db(), s.world, "");
    expect(doc.story.scenes.map(x => x.title)).toEqual(["The bridge", "The far bank"]);
    expect(doc.story.links).toHaveLength(1);
  });

  it("tracks what the GM asked for as pressures beside new scenes, and takes both back together", async () => {
    const s = await scenario(), read = () => readStory(db(), s.world, ""), before = await read();
    const { tool, task, finish } = await s.ask("Two scenes, and track the bandits' grip");
    await tool("sketch_story").run({ title: "The road", scenes: [{ title: "The toll", text: "A gate.", kind: "choice" }, { title: "The bridge", text: "It is out.", after: [{ scene: "The toll" }] }] });
    expect((await tool("shape_story").run({ pressures: [{ name: "Grip on the road", next: "The road closes", steps: 40 }, { name: "The thaw" }] })).told).toContain("started tracking Grip on the road; started tracking The thaw");
    expect((await tool("shape_story").run({ pressures: [{ name: "the thaw", filled: 2 }] })).told).toContain("changed the pressure The thaw");
    const { doc } = await read();
    expect(doc.story.pressures).toMatchObject([{ name: "Grip on the road", next: "The road closes", steps: 10, filled: 0 }, { name: "The thaw", steps: 6, filled: 2 }]);
    // With nowhere to go, it was never really a choice.
    expect(doc.story.scenes.map(x => [x.title, x.kind])).toEqual([["The toll", "scene"], ["The bridge", "scene"]]);
    await finish();
    expect((await undoTask(s.world, s.owner, task.id)).told).toContain("is undone");
    expect((await read()).doc.story).toMatchObject({ pressures: before.doc.story.pressures, scenes: [] });
  });

  it("leaves a place the GM made alone when someone tied to it is taken back", async () => {
    const s = await scenario(), here = s.desk.compositionId;
    const cards = async () => (await s.repository.openDesk(s.world)).cards;
    const first = await s.ask("A weir, and who tends it");
    // Made by an earlier request, so it was here before this one, with a tie of its own.
    await first.tool("build_place").run({ name: "The Weir", narrative: "Slow water." });
    await first.tool("build_character").run({ name: "Ansel", narrative: "Counts the gates.", facts: [{ attribute: "location", value: "The Weir" }] });
    await first.finish();
    const weir = (await cards()).find(c => c.representation?.label === "The Weir")!;
    const second = await s.ask("Someone who lives there", [{ objectId: weir.objectId, label: "The Weir", kind: "place" }]);
    await second.tool("build_character").run({ name: "Ors", narrative: "Lives below.", facts: [{ attribute: "location", value: "The Weir" }] });
    await second.tool("build_character").run({ name: "Mire", narrative: "Swims below.", facts: [{ attribute: "location", value: "The Weir" }] });
    await second.finish();
    expect((await undoTask(s.world, s.owner, second.task.id)).told).toContain("is undone");
    expect((await cards()).map(c => c.representation?.label).sort()).toEqual(["Ansel", "The Weir"]);
    expect((await s.repository.loadEntity(s.world, weir.objectId))!.links.map(l => l.other.label)).toEqual(["Ansel"]);
    // And the earlier request, which made both, still takes both away.
    expect((await undoTask(s.world, s.owner, first.task.id)).told).toContain("is undone");
    expect((await s.repository.openComposition(here))!.cards).toHaveLength(0);
  });

  it("records what the GM said about someone new, linked to the world, and never about someone who exists", async () => {
    const s = await scenario(), fleet = await s.make("The Fleet", "faction"), vey = await s.make("Admiral Vey", "character");
    const { tool, task, finish } = await s.ask("Create Rell, a gunner of the Fleet", [{ objectId: vey, label: "Admiral Vey", kind: "character" }]);
    const made = await tool("build_character").run({ name: "Rell", narrative: "A gunner.", facts: [{ attribute: "Allegiance", value: "the fleet" }, { attribute: "occupation", value: "Gunner" }] });
    expect(made.say).toContain("Noted allegiance: the fleet; occupation: Gunner.");
    const id = made.effect?.kind === "cards" ? made.effect.cards[0]!.objectId : vey, rell = (await s.repository.loadEntity(s.world, id))!;
    expect(rell.claims.every(c => c.truthState === "pencil" && c.provenance.authoredBy === "librarian")).toBe(true);
    expect(rell.links.map(l => l.other.objectId)).toEqual([fleet]);
    expect((await tool("build_character").run({ subject: 1, goals: "Win.", facts: [{ attribute: "allegiance", value: "Nobody" }] })).effect).toBeUndefined();
    expect((await s.repository.loadEntity(s.world, vey))!.claims).toHaveLength(0);
    await finish();
    expect((await undoTask(s.world, s.owner, task.id)).told).toContain("is undone");
    expect((await s.repository.loadEntity(s.world, fleet))!.links).toHaveLength(0);
  });

  it("asks for a picture only for a record without one, and only once", async () => {
    const s = await scenario(), vey = await s.make("Admiral Vey", "character");
    // Making a character queues a plain picture in the background; the Librarian’s brief replaces it.
    const was = process.env.OPENAI_API_KEY, rate = process.env.RELIC_ART_MICRODOLLARS_PER_IMAGE;
    process.env.OPENAI_API_KEY ||= "test-key";
    process.env.RELIC_ART_MICRODOLLARS_PER_IMAGE = "40000";
    try {
      const { tool } = await s.ask("Paint Vey", [{ objectId: vey, label: "Admiral Vey", kind: "character" }]);
      const first = await tool("make_artwork").run({ subject: 1, show: "Weathered, grey coat, lantern light" });
      expect(first.told).toMatch(/Painting Admiral Vey/);
      const [job] = await db()<{ description: string; priority: boolean }[]>`select description,priority from art_jobs where object_id=${vey} and status='queued'`;
      expect(job).toMatchObject({ priority: true });
      expect(job!.description).toContain("lantern light");
      await db()`update art_jobs set status='working' where object_id=${vey} and status='queued'`;
      expect((await tool("make_artwork").run({ subject: 1, show: "Again" })).told).toMatch(/already on its way/);
    } finally {
      if (was === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = was;
      if (rate === undefined) delete process.env.RELIC_ART_MICRODOLLARS_PER_IMAGE; else process.env.RELIC_ART_MICRODOLLARS_PER_IMAGE = rate;
      await db()`delete from art_jobs where object_id=${vey}`;
    }
  });

  it("runs Stage: moves on, starts a fight, takes turns, sets hit points and ends it", async () => {
    const s = await scenario(), vey = await s.make("Admiral Vey", "character"), tal = await s.make("Bosun Tal", "character");
    const sessionId = asSessionId(randomUUID()), compositionId = asCompositionId(randomUUID());
    const made = must(await s.repository.createSession({ worldId: s.world, sessionId, compositionId, title: "Session 1" }), "session");
    for (const title of ["The docks", "The chase"]) must(await s.repository.setScene({ sessionId, sceneId: asSceneId(randomUUID()), title, purpose: null, placeId: null }), title);
    must(await s.repository.moveSession({ sessionId, move: "start", observedVersion: made.session.version }), "start");
    const prep = async () => (await s.repository.openPrep(compositionId))!;
    const cites = [{ objectId: vey, label: "Admiral Vey", kind: "character" }, { objectId: tal, label: "Bosun Tal", kind: "character" }];
    const stage = async (goal: string) => (await s.ask(goal, cites, await prep())).tool;

    expect((await (await s.ask("Next scene", cites, null)).tool("next_scene").run({})).told).toMatch(/session in play/);
    // Play opens on the first scene.
    expect((await prep()).scenes.find(x => x.title === "The docks")!.id).toBe((await prep()).stage.sceneId);
    expect((await (await stage("Move on"))("next_scene").run({})).told).toBe("Now on “The chase”.");
    expect((await (await stage("Move on"))("next_scene").run({})).told).toMatch(/last prepared scene/);

    const fight = await stage("Start a fight");
    expect((await fight("encounter").run({ action: "start", participants: [{ record: 1, initiative: 18, hp: 30 }, { record: 2, initiative: 12 }] })).told).toContain("Admiral Vey, Bosun Tal");
    expect((await (await stage("again"))("encounter").run({ action: "start", participants: [{ record: 1 }] })).told).toMatch(/already running/);
    expect((await (await stage("next"))("encounter").run({ action: "next" })).told).toMatch(/Bosun Tal’s turn/);
    expect((await (await stage("hurt"))("encounter").run({ action: "set", who: 1, hp: 21 })).told).toContain("21/30");
    expect((await (await stage("hurt again"))("encounter").run({ action: "set", who: 2, hp: 6, max_hp: 11 })).told).toContain("6/11");
    const live = (await prep()).stage.encounter!;
    expect(live.participants.find(p => p.subject.kind === "object" && p.subject.object.objectId === vey)?.hp).toEqual({ current: 21, max: 30 });
    expect((await (await stage("end"))("encounter").run({ action: "end" })).told).toBe("Ended the encounter.");
    expect((await prep()).stage.encounter).toBeNull();

    // What happened is captured for Settlement, and comes out again with one undo while play goes on.
    const noted = await s.ask("Note that they burned the ledger", cites, await prep());
    expect((await noted.tool("note_play").run({ text: "The players burned the ledger." })).effect).toMatchObject({ kind: "roll", capture: { kind: "fragment" } });
    expect((await prep()).stage.captures.map(c => c.body)).toEqual(["The players burned the ledger."]);
    await noted.finish();
    expect((await undoTask(s.world, s.owner, noted.task.id)).told).toContain("is undone");
    expect((await prep()).stage.captures).toHaveLength(0);
  });
});
