// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { catalogue } from "@/lib/librarian/context";
import { readSketches, saysGoAhead, saysJustDoIt } from "@/lib/librarian/sketch";
import { storyContext } from "@/lib/librarian/story";
import { applyStep, beginTask, recentSteps, saysUndo, taskTools, undoLast, undoTask, type Task } from "@/lib/librarian/tasks";
import { addPiece, connect, editWords } from "@/lib/story/actions";
import { diff, readPatch } from "@/lib/story/canvas";
import type { StoryDoc } from "@/lib/story/model";
import { namedIn, sketchInto } from "@/lib/story/sketch";
import { readStory, saveStory } from "@/lib/story/store";
import { closeDb, db } from "@/lib/world/db";
import { asWorldObjectId } from "@/lib/world/model";
import { PostgresDeskRepository } from "@/lib/world/postgres-store";
import { createWorld, ownerDigest } from "@/lib/world/world-access";
import { MEMORY_REPOSITORY, must } from "./support";

afterAll(closeDb);

it("only takes plain agreement as agreement", () => {
  for (const yes of ["Go ahead", "yes, build it", "Perfect. Do it!", "ok go for it please"]) expect(saysGoAhead(yes)).toBe(true);
  for (const no of ["Go ahead and change the ending", "don't build it", "what would it do if I build it?", "make it darker"]) expect(saysGoAhead(no)).toBe(false);
  expect(saysJustDoIt("Fill the middle, just do it")).toBe(true);
  expect(saysJustDoIt("Fill the middle")).toBe(false);
});

it("knows a plain undo from a request that mentions one", () => {
  for (const yes of ["Undo that", "undo", "No, undo it please.", "take that back", "Please undo your last change", "oops, undo", "undo the last thing you did"]) expect(saysUndo(yes)).toBe(true);
  for (const no of ["Undo the curse on Mara", "undo that and add a ghost instead", "How do I undo that?", "take back the mill", "Mara wants to undo it"]) expect(saysUndo(no)).toBe(false);
});

describe.skipIf(MEMORY_REPOSITORY)("a sketch on the Story canvas", () => {
  /** A beginning and an ending with a gap between them, and Mara. */
  async function scenario() {
    const token = randomBytes(32).toString("hex"), world = await createWorld(db(), token, "The watch"), owner = ownerDigest(token)!, repository = PostgresDeskRepository.open(db());
    const desk = (await repository.openWorld(world)).compositions.find(c => c.kind === "desk")!, mara = randomUUID() as string;
    must(await repository.createEntity({ worldId: world, objectId: asWorldObjectId(mara), kind: "character", label: "Mara" }), "mara");
    const bell = randomUUID() as string, end = randomUUID() as string, gap = randomUUID() as string;
    const read = () => readStory(db(), world, "The watch");
    const save = async (change: (doc: StoryDoc) => StoryDoc) => {
      const was = await read(), patch = readPatch(JSON.parse(JSON.stringify(diff(was.doc, change(was.doc), was.revisions, was.canvasRevision))));
      expect(await saveStory(db(), world, patch!)).toMatchObject({ saved: true });
    };
    const join = (doc: StoryDoc, a: string, b: string) => connect(doc, a, b).doc!;
    await save(doc => join(join(addPiece(addPiece(addPiece(doc, { id: bell, title: "A bell rings" }, { x: 0, y: 0 }), { id: gap, title: "Something happens here", kind: "gap" }, { x: 270, y: 0 }), { id: end, title: "The town learns why", kind: "anchor" }, { x: 540, y: 0 }), bell, gap), gap, end));
    const ask = async (goal = "Fill in the middle", mode: Task["mode"] = "auto") => {
      const sources = catalogue(); sources.cite({ objectId: asWorldObjectId(mara), label: "Mara", kind: "character" });
      const hands = { repository, compositionId: desk.compositionId, catalogue: sources, here: null, prep: null }, task: Task = { id: randomUUID(), world, owner, mode };
      await beginTask(task, desk.compositionId, goal);
      const finish = () => db()`update librarian_tasks set status='finished' where id=${task.id}`;
      return { task, finish, tool: (name: string) => taskTools(hands, task).find(t => t.name === name)! };
    };
    return { world, owner, mara, bell, end, gap, read, save, ask };
  }
  const middle = { title: "The middle", scenes: [
    { title: "Someone who knows", text: "Mara has heard it before.", after: [{ scene: "a bell rings" }], cast: [{ record: 1, why: "Heard it as a child" }], beats: ["She won’t say where"] },
    { title: "A cost to waiting", text: "The tide is early.", possible: true, after: [{ scene: "A bell rings", condition: "If they wait" }] },
    { title: "A way down", text: "Steps, under the quay.", after: [{ scene: "Someone who knows" }, { scene: "A cost to waiting" }], leads_to: ["The town learns why"] }
  ] };

  it("knows where an opening belongs, and won’t draw scenes joined back to front", async () => {
    const s = await scenario(), { tool } = await s.ask("Sketch the opening");
    expect((await storyContext(db(), s.world, { view: "story" })).brief).toContain('"begins":"A bell rings"');
    const back = await tool("sketch_story").run({ title: "Back", scenes: [{ title: "The toll", text: "A gate.", follows: [{ scene: "The bridge" }] }, { title: "The bridge", text: "It holds.", follows: [{ scene: "The bells" }] }, { title: "The bells", text: "Below.", follows: [{ scene: "A bell rings" }] }] });
    expect(back.told).toContain("back to front");
    expect(back.effect).toBeUndefined();
    await tool("sketch_story").run({ title: "On", scenes: [{ title: "The toll", text: "A gate.", follows: [{ scene: "A bell rings" }] }, { title: "The bridge", text: "It holds.", follows: [{ scene: "The toll" }], leads_to: ["The town learns why"] }] });
    const { doc } = await s.read(), x = (title: string) => doc.layout.at[doc.story.scenes.find(i => i.title === title)!.id]!.x;
    expect(x("The toll")).toBeLessThan(x("The bridge"));
    expect(x("The bridge")).toBeLessThan(x("The town learns why"));
  });

  it("puts whoever a scene names in it", async () => {
    const s = await scenario(), { tool } = await s.ask("Sketch a visit");
    await tool("sketch_story").run({ title: "On", scenes: [{ title: "Mara’s price", text: "She wants the bell.", follows: [{ scene: "A bell rings" }] }, { title: "Nobody home", text: "The door is open.", follows: [{ scene: "Mara’s price" }] }] });
    const scenes = (await s.read()).doc.story.scenes;
    expect(scenes.find(x => x.title === "Mara’s price")!.entities).toMatchObject([{ entityId: s.mara }]);
    expect(scenes.find(x => x.title === "Nobody home")!.entities).toEqual([]);
    const known = [{ id: "k", name: "Kestrel Rake" }, { id: "v", name: "Sister Caldris Vale" }, { id: "r", name: "River Vale" }, { id: "w", name: "The Drowned Warden" }];
    expect(namedIn("Kestrel’s riders close in.", known)).toEqual(["k"]);
    expect(namedIn("A sister crosses the vale; the Vale answers, and a warden sleeps.", known)).toEqual([]);
    expect(namedIn("Something wakes the Drowned Warden in River Vale.", known)).toEqual(["r", "w"]);
  });

  it("takes back a pressure and the scenes sketched after it together, and closes the room they made", async () => {
    const s = await scenario(), before = await s.read(), ask = await s.ask("Sketch the middle and track the tide");
    await ask.tool("shape_story").run({ pressures: [{ name: "The tide", next: "The quay floods", steps: 6 }] });
    await ask.tool("sketch_story").run({ title: "On", thread: "The tide", scenes: ["One", "Two", "Three"].map((title, i, all) => ({ title, text: "Wet.", follows: [{ scene: all[i - 1] ?? "A bell rings" }], ...(i === 2 ? { leads_to: ["The town learns why"] } : {}) })) });
    await ask.finish();
    expect((await s.read()).doc.layout.at[s.end]!.x).toBeGreaterThan(before.doc.layout.at[s.end]!.x);
    expect(await undoTask(s.world, s.owner, ask.task.id)).toMatchObject({ reload: true });
    const { doc } = await s.read();
    expect(doc.layout.at).toEqual(before.doc.layout.at);
    expect(doc.story.pressures).toEqual([]);
    expect(doc.story.scenes.map(x => x.title).sort()).toEqual(before.doc.story.scenes.map(x => x.title).sort());
  });

  it("keeps the rest of a change when one line can’t be drawn, and says so", async () => {
    const s = await scenario(), { tool } = await s.ask("Darken the start");
    const { told } = await tool("shape_story").run({ scenes: [{ scene: "A bell rings", text: "Twice, and nobody pulled it.", follows: [{ scene: "The town learns why" }] }] });
    expect(told).toContain("“A bell rings” already comes before “The town learns why”");
    expect((await s.read()).doc.story.scenes.find(x => x.id === s.bell)!.text).toBe("Twice, and nobody pulled it.");
  });

  it("takes back its last work when asked in words, and gives every way of a choice somewhere to go", async () => {
    const s = await scenario(), before = (await s.read()).doc.story, first = await s.ask("Add a choice");
    const choice = { title: "Climb or wait", text: "The rope is wet.", kind: "choice", ways: ["Climb", "Wait"], after: [{ scene: "A bell rings" }] };
    const lost = await first.tool("sketch_story").run({ title: "A branch", scenes: [choice, { title: "The top", text: "Wind.", after: [{ scene: "Climb or wait", way: "Climb" }] }] });
    expect(lost.effect).toBeUndefined();
    expect(lost.told).toContain("“Wait”");
    expect((await first.tool("sketch_story").run({ title: "A branch", scenes: [choice, { title: "The top", text: "Wind.", after: [{ scene: "Climb or wait", way: "Climb" }] }, { title: "The tide", text: "Water.", after: [{ scene: "Climb or wait", way: "Wait" }] }] })).effect).toMatchObject({ kind: "story" });
    await first.finish();
    const again = await s.ask("Undo that");
    expect(await undoLast(again.task)).toMatchObject({ reload: true, told: "Undone: “Add a choice”. Everything it changed is back as it was." });
    expect((await s.read()).doc.story.scenes.map(x => x.title)).toEqual(before.scenes.map(x => x.title));
    expect(await undoLast(again.task)).toEqual({ told: "There’s nothing of mine left to undo." });
  });

  it("takes back scenes it added and then shaped in the same request, but never later edits", async () => {
    const s = await scenario(), first = await s.ask("Fill in the middle on a thread"), titles = (await s.read()).doc.story.scenes.map(x => x.title).sort();
    await first.tool("sketch_story").run(middle);
    for (const shape of [{ scenes: [{ scene: "Someone who knows", thread: "The tide", text: "Mara knows." }] }, { scenes: [{ scene: "Someone who knows", text: "Mara won’t say." }, { scene: "A way down", thread: "The tide" }] }])
      expect((await first.tool("shape_story").run(shape)).effect).toMatchObject({ kind: "story" });
    await first.finish();
    const down = (await s.read()).doc.story.scenes.find(x => x.title === "A way down")!.id;
    await s.save(doc => editWords(doc, down, { title: "A way down", text: "The GM’s own words." }));
    expect((await undoTask(s.world, s.owner, first.task.id)).reload).toBeUndefined();
    expect((await s.read()).doc.story.scenes.find(x => x.id === down)!.text).toBe("The GM’s own words.");

    const next = await scenario(), again = await next.ask("Fill in the middle on a thread");
    await again.tool("sketch_story").run(middle);
    await again.tool("shape_story").run({ scenes: [{ scene: "Someone who knows", thread: "The tide", text: "Mara knows." }] });
    await again.tool("shape_story").run({ scenes: [{ scene: "Someone who knows", text: "Mara won’t say." }] });
    await again.finish();
    // The GM reworded a scene that request never touched.
    await next.save(doc => editWords(doc, next.bell, { title: "A bell rings", text: "Twice." }));
    expect(await undoTask(next.world, next.owner, again.task.id)).toMatchObject({ reload: true });
    const left = (await next.read()).doc.story.scenes;
    expect(left.map(x => x.title).sort()).toEqual(titles);
    expect(left.find(x => x.id === next.bell)!.text).toBe("Twice.");
  });

  it("puts new scenes on the thread the GM named, and one undo takes both back", async () => {
    const s = await scenario(), first = await s.ask("Fill in the middle on The tide"), titles = (await s.read()).doc.story.scenes.map(x => x.title).sort();
    expect((await first.tool("sketch_story").run({ ...middle, thread: "The tide" })).told).toMatch(/on The tide\.$/);
    const { doc } = await s.read(), tide = doc.story.threads.find(t => t.name === "The tide")!;
    expect(doc.story.scenes.filter(x => x.thread === tide.id).map(x => x.title).sort()).toEqual(expect.arrayContaining(["A cost to waiting", "A way down", "Someone who knows"]));
    await first.finish();
    expect((await readSketches(db(), s.world)).built).toMatchObject({ task: first.task.id });
    expect(await undoTask(s.world, s.owner, first.task.id)).toMatchObject({ reload: true });
    const left = (await s.read()).doc.story;
    expect(left.scenes.map(x => x.title).sort()).toEqual(titles);
    expect(left.threads.map(t => t.name)).not.toContain("The tide");
  });

  it("builds in pencil straight away when the GM asks for the thing itself", async () => {
    const s = await scenario(), { tool } = await s.ask("Fill in the middle");
    expect((await tool("sketch_story").run(middle)).effect).toMatchObject({ kind: "story", sketch: { items: [{}, {}, {}] } });
    expect((await readSketches(db(), s.world)).waiting).toBeNull();
    expect((await s.read()).doc.story.scenes.filter(x => x.maker === "librarian")).toHaveLength(3);
  });

  it("waits for the GM when asked for ideas, shows what it will build, then builds exactly that in pencil", async () => {
    const s = await scenario(), { tool } = await s.ask("Suggest something for the middle");
    const outcome = await tool("sketch_story").run(middle);
    expect(outcome.told).toMatch(/^Proposed for GM review/);
    expect(outcome.say).toContain("“Someone who knows”, “A cost to waiting” and “A way down”");
    expect(outcome.effect).toBeUndefined();
    const before = await s.read(), { waiting } = await readSketches(db(), s.world);
    expect(before.doc.story.scenes).toHaveLength(3);
    const shown = sketchInto(before.doc, waiting!.plan);
    if ("refused" in shown) throw new Error(shown.refused);

    expect((await applyStep(s.world, s.owner, waiting!.id, undefined, undefined, undefined, 0, true)).told).toContain("in pencil");
    const { doc } = await s.read(), ids = new Map(doc.story.scenes.map(x => [x.title, x]));
    expect(doc.story.scenes.map(x => x.title).sort()).toEqual(["A bell rings", "A cost to waiting", "A way down", "Someone who knows", "The town learns why"]);
    expect([...doc.story.links].map(l => l.id).sort()).toEqual([...shown.doc.story.links].map(l => l.id).sort());
    expect(doc.layout.at).toEqual(shown.doc.layout.at);
    expect(doc.story.scenes.some(x => x.state === "happened")).toBe(false);
    expect(ids.get("A cost to waiting")).toMatchObject({ state: "possible", maker: "librarian" });
    expect(ids.get("Someone who knows")).toMatchObject({ state: "planned", maker: "librarian", entities: [{ entityId: s.mara, part: "Heard it as a child" }], beats: [{ title: "She won’t say where" }] });
    expect(doc.story.links.find(l => l.to === ids.get("A cost to waiting")!.id)?.condition).toBe("If they wait");
    // Room was made, so nothing runs backwards.
    for (const l of doc.story.links) expect(doc.layout.at[l.to]!.x).toBeGreaterThan(doc.layout.at[l.from]!.x);
    expect((await readSketches(db(), s.world)).waiting).toBeNull();
  });

  it("takes the whole sketch out again, and puts back what it replaced", async () => {
    const s = await scenario(), { tool, task, finish } = await s.ask("Fill the middle, just do it"), was = await s.read();
    expect((await tool("sketch_story").run(middle)).effect).toMatchObject({ kind: "story", sketch: { items: [{}, {}, {}] } });
    await finish();
    expect((await recentSteps(s.world))[0]).toMatchObject({ operation: "sketch_story", reversible: true });
    expect((await undoTask(s.world, s.owner, task.id)).told).toContain("is undone");
    const now = await s.read(), shape = (d: StoryDoc) => [d.story.scenes.map(x => x.id).sort(), d.story.links.map(l => l.id).sort()];
    expect(shape(now.doc)).toEqual(shape(was.doc));
  });

  it("leaves everything alone once the GM has worked on it", async () => {
    const s = await scenario(), { tool, task, finish } = await s.ask("Just build it");
    await tool("sketch_story").run(middle);
    await finish();
    await s.save(doc => editWords(doc, doc.story.scenes.find(x => x.title === "A way down")!.id, { title: "A way further down", text: "" }));
    expect((await s.read()).doc.story.scenes.find(x => x.title === "A way further down")?.maker).toBeUndefined();
    expect((await undoTask(s.world, s.owner, task.id)).told).toMatch(/“A way further down” has changed/);
    expect((await s.read()).doc.story.scenes).toHaveLength(5);
  });

  it("keeps one sketch waiting, and builds that one when told to go ahead", async () => {
    const s = await scenario(), first = await s.ask("Suggest a middle"), second = await s.ask("Suggest something darker"), third = await s.ask("What would that cost?"), fourth = await s.ask("Yes, go ahead");
    await first.tool("sketch_story").run(middle);
    await second.tool("sketch_story").run({ title: "Darker", scenes: [{ title: "Nobody answers", text: "", after: [{ scene: "A bell rings" }] }] });
    expect((await recentSteps(s.world)).map(x => [x.status, x.receipt])).toEqual([["pending", null], ["skipped", "Replaced by a newer sketch."]]);
    const { brief } = await storyContext(db(), s.world, { view: "story", id: s.bell });
    expect(brief).toContain("Nobody answers");
    expect((await third.tool("build_sketch").run({})).effect).toBeUndefined();
    expect((await fourth.tool("build_sketch").run({})).told).toContain("“Nobody answers”");
    expect((await s.read()).doc.story.scenes.map(x => x.title)).toContain("Nobody answers");
  });

  it("refuses loops, unknown names and other worlds without saving", async () => {
    const s = await scenario(), { tool } = await s.ask("Just do it"), run = async (scenes: object[]) => (await tool("sketch_story").run({ title: "x", scenes })).told;
    expect(await run([{ title: "Before it all", text: "", after: [{ scene: "The town learns why" }], leads_to: ["A bell rings"] }])).toMatch(/loop/);
    expect(await run([{ title: "Lost", text: "", after: [{ scene: "A door" }] }])).toMatch(/“A door” isn’t a scene/);
    expect(await run([{ title: "Lost", text: "", cast: [{ record: 9 }] }])).toMatch(/citation/);
    expect(await recentSteps(s.world)).toHaveLength(0);
    const other = await scenario();
    await (await s.ask("Any ideas for the middle?")).tool("sketch_story").run(middle);
    const { waiting } = await readSketches(db(), s.world);
    expect((await applyStep(other.world, other.owner, waiting!.id)).told).toMatch(/already been answered/);
  });
});
