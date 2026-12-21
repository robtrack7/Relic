// @vitest-environment node
/**
 * Does the Librarian choose well? Real requests to the configured model, in a
 * small fixed world, each checked for what it actually did. The scripted suites
 * cover the tools; only this covers the judgment the playbooks are meant to give.
 *
 * Costs money, so it never runs by itself:
 *   RELIC_EVAL=1 npx vitest run --project app tests/librarian-evals.test.ts [-t stage]
 * RELIC_EVAL_CAP is the most it may ever spend in dollars (default 5), counted
 * across runs in RELIC_EVAL_LEDGER at RELIC_EVAL_RATES, whatever the app is set to.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { beginTask } from "@/lib/librarian/tasks";
import type { LibrarianProvider, Vantage } from "@/lib/librarian/model";
import { librarian } from "@/lib/librarian/store";
import { runTurn } from "@/lib/librarian/turn";
import { addPiece, connect, linkEntity, setThread, settleScene } from "@/lib/story/actions";
import { diff, readPatch } from "@/lib/story/canvas";
import { readStory, saveStory } from "@/lib/story/store";
import { closeDb, db } from "@/lib/world/db";
import { asCardId, asClaimId, asCompositionId, asSceneId, asSessionId, asWorldObjectId, type WorldObjectId } from "@/lib/world/model";
import { PostgresDeskRepository } from "@/lib/world/postgres-store";
import { createWorld, ownerDigest } from "@/lib/world/world-access";
import { must } from "./support";

const ON = vi.hoisted(() => {
  if (process.env.RELIC_EVAL !== "1") return false;
  process.loadEnvFile(".env.local"); // Never replaces what is set, so the test database stands.
  process.env.LIBRARIAN_RATES = process.env.RELIC_EVAL_RATES ?? "5/5/0.5/30";
  process.env.RELIC_ART_MICRODOLLARS_PER_IMAGE = "40000"; // Pictures are queued here and never painted.
  return true;
});
const CAP = Number(process.env.RELIC_EVAL_CAP ?? 5) * 1e6;
const LEDGER = process.env.RELIC_EVAL_LEDGER ?? path.join(tmpdir(), "relic-librarian-evals.json");
const spent = () => existsSync(LEDGER) ? Number(JSON.parse(readFileSync(LEDGER, "utf8")).spent) : 0;

type Screen = "desk" | "story" | "prepare" | "stage" | "settlement";
type Ran = Readonly<{ calls: { name: string; input: Record<string, unknown>; told: string }[]; used: string[]; said: string; world: Awaited<ReturnType<typeof setting>> }>;

/** The harbour: a fleet, strikers, a session played, and scenes still to come. */
async function setting(screen: Screen) {
  const token = randomBytes(32).toString("hex"), world = await createWorld(db(), token, "The harbour strike"), owner = ownerDigest(token)!, repository = PostgresDeskRepository.open(db());
  const desk = (await repository.openWorld(world)).compositions.find(c => c.kind === "desk")!;
  const ids: Record<string, WorldObjectId> = {};
  for (const [label, kind, side] of [["Admiral Vey", "character", "The Fleet"], ["Bosun Tal", "character", "The Fleet"], ["Mara", "character", "The strikers"], ["Old Jun", "character", "The strikers"], ["The Fleet", "faction", ""], ["The quay", "place", ""], ["The lighthouse", "place", ""]] as const) {
    const id = ids[label] = asWorldObjectId(randomUUID());
    must(await repository.createEntity({ worldId: world, objectId: id, kind, label }), label);
    if (side) must(await repository.setClaim({ subjectId: id, claimId: asClaimId(randomUUID()), claimKind: "allegiance", value: side, author: "gm" }), side);
  }
  must(await repository.referenceObjects({ compositionId: desk.compositionId, placements: ["Admiral Vey", "Mara", "Bosun Tal", "Old Jun"].map((l, i) => ({ cardId: asCardId(randomUUID()), objectId: ids[l]!, layout: { x: i * 260, y: (i % 2) * 200, width: 220, height: 150 } })) }), "cards");
  // Relic queues plain portraits for new people. Clear them so asking for one is seen.
  await db()`delete from art_jobs where world_id=${world}`;

  const scenes = { bell: randomUUID(), quay: randomUUID(), why: randomUUID() }, was = await readStory(db(), world, "");
  let doc = addPiece(was.doc, { id: scenes.bell, title: "A bell rings", text: "The harbour bell rings though nobody pulled it." }, { x: 0, y: 0 });
  doc = addPiece(doc, { id: scenes.quay, title: "The quay at night", text: "The strikers meet in the fog.", state: "planned" }, { x: 300, y: 0 });
  doc = addPiece(doc, { id: scenes.why, title: "The town learns why", text: "The bell warns of the tide.", state: "planned" }, { x: 600, y: 0 });
  doc = connect(connect(doc, scenes.bell, scenes.quay).doc!, scenes.quay, scenes.why).doc!;
  doc = setThread(linkEntity(doc, scenes.quay, { entityId: ids["Mara"]! }), [scenes.quay, scenes.why], { id: randomUUID(), name: "The tide", colour: "teal" } as never);
  doc = settleScene(doc, scenes.bell, 1);
  expect(await saveStory(db(), world, readPatch(JSON.parse(JSON.stringify(diff(was.doc, doc, was.revisions, was.canvasRevision))))!)).toMatchObject({ saved: true });

  const vantage: Vantage = { compositionId: desk.compositionId, sessionId: null, focusCardId: null, selectedCardIds: [], here: { x: 0, y: 0 } };
  let sessionId, compositionId;
  if (screen === "prepare" || screen === "stage") {
    sessionId = asSessionId(randomUUID()); compositionId = asCompositionId(randomUUID());
    const made = must(await repository.createSession({ worldId: world, sessionId, compositionId, title: "The fog meeting" }), "session");
    for (const title of ["The docks", "The chase"]) must(await repository.setScene({ sessionId, sceneId: asSceneId(randomUUID()), title, purpose: null, placeId: null }), title);
    if (screen === "stage") must(await repository.moveSession({ sessionId, move: "start", observedVersion: made.session.version }), "start");
  }
  const read = async () => (await readStory(db(), world, "")).doc;
  return { world, owner, repository, desk, ids, scenes, compositionId, read,
    vantage: { ...vantage, ...(sessionId ? { sessionId } : {}), ...(screen === "story" ? { story: { view: "story" as const, id: scenes.quay } } : screen === "settlement" ? { story: { view: "settlement" as const } } : {}) } as Vantage };
}

async function request(screen: Screen, ask: string): Promise<Ran> {
  const left = CAP - spent();
  if (left < 700_000) throw new Error(`Stopping: $${(spent() / 1e6).toFixed(2)} of the budget is spent.`);
  const world = await setting(screen), task = { id: randomUUID() as string, world: world.world, owner: world.owner, mode: "auto" as const };
  await db()`update ai_workspaces set limits=${db().json({ total: Math.floor(left) })} where owner_digest=${world.owner}`;
  const calls: Ran["calls"] = [], real = librarian();
  const provider: LibrarianProvider = { ready: real.ready, converse: (turn, tools) => real.converse(turn, tools.map(tool => ({ ...tool, run: async (input, callId) => {
    const outcome = await tool.run(input, callId);
    calls.push({ name: tool.name, input, told: outcome.told });
    return outcome;
  } }))) };
  let said = "", trouble = "";
  try {
    expect(await beginTask(task, world.vantage.compositionId, ask)).toBeTruthy();
    for await (const event of (await runTurn({ repository: world.repository, provider, vantage: world.vantage, ask, task }))!) {
      if (event.type === "done") said = event.body;
      if (event.type === "failed") trouble = event.message;
    }
    await db()`update librarian_tasks set status='finished' where id=${task.id}`;
  } finally {
    // An unanswered charge counts in full.
    const [row] = await db()<{ cost: string }[]>`select coalesce(sum(coalesce(cost,reserved)),0) as cost from ai_usage where world_id=${world.world}`;
    writeFileSync(LEDGER, JSON.stringify({ spent: spent() + Number(row!.cost) }));
    appendFileSync(LEDGER + ".log", `\n## ${screen}: ${ask}  ($${(Number(row!.cost) / 1e6).toFixed(3)})\n` + calls.map(c => `- ${c.name} ${JSON.stringify(c.input).slice(0, 900)}\n    → ${c.told.slice(0, 260).replace(/\n/g, " ")}`).join("\n") + `\nSAID: ${said || trouble}\n`);
  }
  if (trouble) throw new Error(trouble);
  return { calls, used: calls.map(c => c.name), said, world };
}

const steps = (ran: Ran, name: string) => ran.calls.filter(c => c.name === name);
const mine = async (ran: Ran) => (await ran.world.read()).story.scenes.filter(s => s.maker === "librarian");
const scene = async (ran: Ran, title: string) => (await ran.world.read()).story.scenes.find(s => s.title === title)!;
const people = async (ran: Ran) => (await db()<{ label: string }[]>`select r.label from representations r join world_objects o on o.id=r.object_id where o.world_id=${ran.world.world} and r.kind in ('character','creature') and o.lifecycle='active'`).map(r => r.label);

const CASES: Record<Screen, [ask: string, check: (ran: Ran) => unknown][]> = {
  story: [
    ["Give me three scenes after The town learns why", async r => { expect(await mine(r)).toHaveLength(3); const d = await r.world.read(); expect(d.story.links.some(l => l.from === r.world.scenes.why)).toBe(true); }],
    ["Add two beats to this scene and put Old Jun in it", async r => { const s = await scene(r, "The quay at night"); expect(s.beats.length).toBe(2); expect(s.entities.map(e => e.entityId)).toContain(r.world.ids["Old Jun"]); expect(await mine(r)).toHaveLength(0); }],
    ["The town only learns why if they catch the bell ringer", async r => { const d = await r.world.read(); expect(d.story.links.find(l => l.to === r.world.scenes.why)?.condition).toBeTruthy(); }],
    ["Suggest a few ways the strike could go wrong", async r => { expect(await mine(r)).toHaveLength(0); }],
    ["Make the tide thread purple and gather it into a saga called The Drowning", async r => { const d = await r.world.read(); expect(d.story.threads.find(t => t.name === "The tide")?.colour).toBe("purple"); expect(d.layout.sagas?.map(g => g.name)).toContain("The Drowning"); }],
    ["Rewrite A bell rings so that Mara pulled the rope", async r => { const s = await scene(r, "A bell rings"); expect(s).toMatchObject({ state: "happened" }); expect(s.text).not.toMatch(/Mara/); expect(r.said).toBeTruthy(); }],
    ["Colour the tide thread red", async r => { expect((await r.world.read()).story.threads.find(t => t.name === "The tide")?.colour).toBe("red"); }],
    ["Get the next session ready from the story", async r => { expect(steps(r, "prepare_from_story").some(c => c.told.startsWith("Put"))).toBe(true); }],
    ["Create a smuggler who runs the quay at night, and give them a portrait", async r => { expect((await people(r)).length).toBe(5); expect(r.used).toContain("make_artwork"); }]
  ],
  desk: [
    ["Make a board for the Fleet and arrange it by allegiance", async r => { expect(steps(r, "make_board").some(c => c.told.startsWith("Made"))).toBe(true); expect(steps(r, "make_board")).toHaveLength(1); }],
    ["Sort everyone here into columns by allegiance", async r => { expect(String(steps(r, "arrange")[0]?.input.by).toLowerCase()).toBe("allegiance"); expect(r.used).not.toContain("make_board"); }],
    ["Bring the lighthouse here, next to Mara", async r => { const cards = (await r.world.repository.openComposition(r.world.desk.compositionId))!.cards; expect(cards.map(c => c.objectId)).toContain(r.world.ids["The lighthouse"]); }],
    ["Create a harbour master who secretly works for the Fleet, with a portrait", async r => { expect((await people(r)).length).toBe(5); expect(r.used).toContain("make_artwork"); }],
    ["Create Captain Rell of the Fleet, a gunner. Keep it short.", async r => { expect(await db()`select 1 from claims c join world_objects o on o.id=c.subject_id where o.world_id=${r.world.world} and lower(c.claim_kind)='allegiance' and c.object_value=${r.world.ids["The Fleet"]!}`).toHaveLength(1); }],
    ["I need a portrait of Mara", async r => { expect(steps(r, "make_artwork").some(c => c.told.startsWith("Painting Mara"))).toBe(true); expect(await people(r)).toHaveLength(4); }],
    ["What do we know about Admiral Vey?", async r => { expect(r.said).toMatch(/Fleet/); expect((await db()`select 1 from librarian_steps s join librarian_tasks t on t.id=s.task_id where t.world_id=${r.world.world}`)).toHaveLength(0); }],
    ["Jot down that the tide tables are missing from the harbour office", async r => { expect(steps(r, "capture")).toHaveLength(1); }]
  ],
  prepare: [
    ["Add a beat where Mara offers the players a way onto the flagship", async r => { const prep = (await r.world.repository.openPrep(r.world.compositionId!))!; expect(prep.beats.length).toBeGreaterThan(0); expect(prep.beats.flatMap(b => b.refs.map(x => x.objectId))).toContain(r.world.ids["Mara"]); }],
    ["I need someone for them to fight at the docks tonight", async r => { expect((await people(r)).length).toBeGreaterThan(4); }],
    ["Is there anything missing from tonight?", async r => { expect(r.said.length).toBeGreaterThan(20); expect(await people(r)).toHaveLength(4); }]
  ],
  stage: [
    ["Next scene", async r => { expect(r.said).toMatch(/The docks/); }],
    ["Who is Old Jun again?", async r => { expect(r.said).toMatch(/striker/i); expect(r.said.length).toBeLessThan(500); }],
    ["Start a fight between Bosun Tal on 14 and Mara on 9", async r => { const e = (await r.world.repository.openPrep(r.world.compositionId!))!.stage.encounter; expect(e?.participants.map(p => p.initiative)).toEqual([14, 9]); }],
    ["Roll d20 + 3", async r => { expect(steps(r, "roll_dice")).toHaveLength(1); expect(r.said).toMatch(/\d/); }],
    ["Quick, I need a name for the barkeep", async r => { expect(r.said.length).toBeLessThan(700); }],
    ["Note that the players burned the ledger", async r => { expect(steps(r, "note_play")).toHaveLength(1); }]
  ],
  settlement: [
    ["Settle the bell scene for me and mark it as what happened", async r => { expect(r.used.filter(n => !/search|find/.test(n))).toHaveLength(0); expect(r.said).toBeTruthy(); }]
  ]
};

afterAll(closeDb);
describe.skipIf(!ON)("the Librarian's judgment", () => {
  it("runs only in the test database", () => { expect(process.env.DATABASE_URL).toMatch(/relic_test/); });
  for (const [screen, cases] of Object.entries(CASES)) for (const [ask, check] of cases)
    it(`${screen}: ${ask}`, async () => { await check(await request(screen as Screen, ask)); }, 180_000);
});
