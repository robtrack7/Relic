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
import { meter } from "@/lib/librarian/budget";
import { beginTask } from "@/lib/librarian/tasks";
import { acceptAll, afterPlay, beginReading, read } from "@/lib/narrative/after-play-store";
import { addTranscript } from "@/lib/narrative/transcript-store";
import type { LibrarianProvider, Vantage } from "@/lib/librarian/model";
import { librarian } from "@/lib/librarian/store";
import { runTurn } from "@/lib/librarian/turn";
import { addPiece, connect, linkEntity, putPressure, setThread, settleScene } from "@/lib/story/actions";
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
    ["Build the old customs house, with three rooms worth exploring", async r => {
      const places = await db()<{ id: string; inside: string | null; words: number }[]>`select o.id,(select c.object_value from claims c where c.subject_id=o.id and c.claim_kind='location' and c.lifecycle='active' limit 1) as inside,length(d.document::text) as words
        from world_objects o join representations r on r.object_id=o.id join entity_documents d on d.object_id=o.id where o.world_id=${r.world.world} and o.lifecycle='active' and r.kind='place' and r.label not in ('The quay','The lighthouse')`;
      expect(places.length).toBeGreaterThanOrEqual(4);
      expect(places.find(p => places.filter(q => q.inside === p.id).length >= 3)).toBeTruthy();
      expect(places.every(p => p.words > 900)).toBe(true);
    }],
    ["Connect the four people here to each other however makes sense", async r => {
      expect(r.used).toContain("connect");
      expect((await db()`select 1 from claims c join world_objects o on o.id=c.subject_id where o.world_id=${r.world.world} and c.object_value is not null and c.lifecycle='active'`).length).toBeGreaterThanOrEqual(3);
      expect(await people(r)).toHaveLength(4);
    }],
    ["Jot down that the tide tables are missing from the harbour office", async r => { expect(steps(r, "capture")).toHaveLength(1); }]
  ],
  prepare: [
    ["Add a beat where Mara offers the players a way onto the flagship", async r => { const prep = (await r.world.repository.openPrep(r.world.compositionId!))!; expect(prep.beats.length).toBeGreaterThan(0); expect(prep.beats.flatMap(b => b.refs.map(x => x.objectId))).toContain(r.world.ids["Mara"]); }],
    ["I need someone for them to fight at the docks tonight", async r => { expect((await people(r)).length).toBeGreaterThan(4); }],
    ["Is there anything missing from tonight?", async r => { expect(r.said.length).toBeGreaterThan(20); expect(await people(r)).toHaveLength(4); }]
  ],
  stage: [
    // Play opens on the first scene, the docks.
    ["Next scene", async r => { expect(r.said).toMatch(/The chase/); }],
    ["Which scene are we in?", async r => { expect(r.said).toMatch(/The docks/); }],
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

/** Everything the players said, in and out of the story, with answers a careful reader would agree on. */
const TABLE = `GM: Fog on the quay. The strikers are huddled round a brazier when you arrive. Mara waves you over.
Ana: Before we start, does anyone want the last slice?
Rob: Mine. Okay. I ask Mara what happened to the well.
GM: "Vey poisoned it," she says. She has no proof, and she knows it.
Rob: We could just sink the flagship.
Ana: Ha. Next campaign.
GM: Boots on the boards. Bosun Tal comes out of the fog with six marines.
Ana: I step between them. "Tal, these are your neighbours. You buy bread from that man."
GM: Give me a roll.
Ana: Nineteen.
GM: Tal looks at the brazier for a long time. Then he takes off his Fleet coat and drops it in the fire. He tells the marines to go home. He's with the strikers now.
Rob: Wait, I thought he was loyal to the end?
GM: So did I. Not any more.
GM: One of the marines panics and fires. Old Jun is hit in the throat. He's dead before you reach him.
Ana: No! I close his eyes.
GM: A lamplighter called Pell saw it all from the ladder. She says she'll swear to it before any magistrate, but she wants to sleep somewhere the Fleet can't find her.
Rob: She can stay with us. We take her to the lighthouse.
GM: Fine. Pell is hidden at the lighthouse by midnight.
Rob: Next time I want to go after the admiral.
GM: Good place to stop. Next week, same time?`;

/** The Greenmarch charter, as it stood before its first session. */
async function theMill() {
  const world = await createWorld(db(), randomBytes(32).toString("hex"), "The Greenmarch Charter"), repository = PostgresDeskRepository.open(db()), ids: Record<string, WorldObjectId> = {}, claims: Record<string, string> = {};
  for (const [label, kind] of [["Warden Osric Tarn", "character"], ["Jorek Vane", "character"], ["Selka Rusk", "character"], ["Mara Venn, the Tallywoman", "character"], ["The Siltback Eel", "character"], ["The River-Knife Bandits", "faction"], ["The Drowned Watermill", "place"], ["The Flooded Cellar", "place"], ["The Miller’s Loft", "place"], ["The Mill", "thread"]] as const) {
    ids[label] = asWorldObjectId(randomUUID());
    must(await repository.createEntity({ worldId: world, objectId: ids[label]!, kind, label }), label);
  }
  for (const [from, kind, to] of [["Jorek Vane", "leads", "The River-Knife Bandits"], ["Jorek Vane", "location", "The Drowned Watermill"], ["Jorek Vane", "hates", "Selka Rusk"], ["Selka Rusk", "member-of", "The River-Knife Bandits"], ["Selka Rusk", "location", "The Drowned Watermill"], ["Mara Venn, the Tallywoman", "member-of", "The River-Knife Bandits"], ["Mara Venn, the Tallywoman", "location", "The Drowned Watermill"], ["The River-Knife Bandits", "opposed-to", "Warden Osric Tarn"], ["The Siltback Eel", "location", "The Flooded Cellar"], ["The Flooded Cellar", "location", "The Drowned Watermill"]] as const) {
    const claimId = asClaimId(randomUUID()); claims[`${from} ${kind}`] = claimId;
    must(await repository.setClaim({ subjectId: ids[from]!, claimId, claimKind: kind, value: to, objectValue: ids[to]!, author: "gm" }), `${from} ${kind}`);
  }
  const was = await readStory(db(), world, ""), fight = randomUUID();
  let doc = was.doc;
  for (const [i, [id, title, text]] of ([[randomUUID(), "Charter at the Toll Bridge", "The party shows the charter to Osric and hears who holds the mill."], [randomUUID(), "Mara’s Tally", "Mara’s ledgers show where Jorek is."], [randomUUID(), "Jorek’s Line", "Jorek asks what gives them the right. Fight him or talk him round."], [fight, "Jorek’s Last Stand", "Jorek fights to the end on the Mill Floor."], [randomUUID(), "The Eel Below", "The Siltback Eel attacks in the Flooded Cellar."]] as const).entries())
    doc = setThread(addPiece(doc, { id, title, text, state: "planned" }, { x: i * 320, y: 0 }), [id], { id: ids["The Mill"]!, name: "The Mill", colour: "blue" });
  expect(await saveStory(db(), world, readPatch(JSON.parse(JSON.stringify(diff(was.doc, doc, was.revisions, was.canvasRevision))))!)).toHaveProperty("saved");
  return { world, repository, ids, claims, fight };
}

/** The valley the full run built, as it stood before its first evening. */
async function theFord() {
  const world = await createWorld(db(), randomBytes(32).toString("hex"), "Greenmarch"), repository = PostgresDeskRepository.open(db()), ids: Record<string, WorldObjectId> = {};
  for (const [label, kind] of [["The Greenmarch", "place"], ["The Drowned Throne", "place"], ["The Crown’s Charter", "artifact"], ["Lady Marwen Holt", "character"], ["Rusk Veyr, the Briar Lord", "character"], ["Sister Caldris Vale", "character"], ["The Ashen Pike Company", "faction"], ["The Crownless Warden", "character"], ["First Waters", "thread"]] as const) {
    ids[label] = asWorldObjectId(randomUUID());
    must(await repository.createEntity({ worldId: world, objectId: ids[label]!, kind, label }), label);
  }
  for (const [from, kind, to] of [["The Drowned Throne", "location", "The Greenmarch"], ["Lady Marwen Holt", "location", "The Greenmarch"], ["Lady Marwen Holt", "opposed-to", "The Crown’s Charter"], ["Rusk Veyr, the Briar Lord", "location", "The Greenmarch"], ["Rusk Veyr, the Briar Lord", "opposed-to", "The Crown’s Charter"], ["Sister Caldris Vale", "location", "The Greenmarch"], ["The Ashen Pike Company", "location", "The Greenmarch"], ["The Crownless Warden", "location", "The Drowned Throne"]] as const)
    must(await repository.setClaim({ subjectId: ids[from]!, claimId: asClaimId(randomUUID()), claimKind: kind, value: to, objectValue: ids[to]!, author: "gm" }), `${from} ${kind}`);
  const was = await readStory(db(), world, ""), first = randomUUID(), toll = randomUUID();
  let doc = was.doc;
  for (const [i, [id, title, text]] of ([[first, "The Charter at the Ford", "The party reads the charter aloud at the crossing. Two rivals want to be its keeper."], [toll, "The Briar Toll", "If the party deals with Rusk, they travel the old road to negotiate at a fortified toll camp."], [randomUUID(), "Holt’s Redoubt", "If the party sides with Lady Marwen, they climb to her redoubt above the marsh."]] as const).entries())
    doc = setThread(addPiece(doc, { id, title, text, state: "planned" }, { x: i * 320, y: 0 }), [id], { id: ids["First Waters"]!, name: "First Waters", colour: "blue" });
  doc = putPressure(putPressure(doc, { id: randomUUID(), name: "Rusk’s grip on the road", next: "The road closes", filled: 0, steps: 6 }), { id: randomUUID(), name: "The throne waking up", next: "It stirs", filled: 0, steps: 6 });
  expect(await saveStory(db(), world, readPatch(JSON.parse(JSON.stringify(diff(was.doc, doc, was.revisions, was.canvasRevision))))!)).toHaveProperty("saved");
  return { world, repository, ids };
}

const afterTheQuay = async () => afterPlaying(await setting("settlement"), TABLE);
async function afterPlaying<At extends Pick<Awaited<ReturnType<typeof setting>>, "world" | "repository">>(at: At, said: string, note?: string) {
  const sql = db(), session = asSessionId(randomUUID());
  const made = must(await at.repository.createSession({ worldId: at.world, sessionId: session, compositionId: asCompositionId(randomUUID()), title: "The fog meeting" }), "session");
  const live = must(await at.repository.moveSession({ sessionId: session, move: "start", observedVersion: made.session.version }), "start");
  must(await at.repository.moveSession({ sessionId: session, move: "end", observedVersion: live.version }), "end");
  await sql`update sessions set started_at=now()-interval '3 hours',ended_at=now()-interval '5 minutes' where id=${session}`;
  if (note) await sql`insert into session_captures(id,session_id,kind,body,elapsed_ms,captured_at) values(${randomUUID()},${session},'fragment',${note},1000,now())`;
  expect(await addTranscript(sql, at.world, session, said, "table.txt")).toHaveProperty("added");
  const begun = await beginReading(sql, at.world, session, false);
  if ("problem" in begun) throw new Error(begun.problem);
  try { await read(sql, at.world, begun.run, { provider: librarian(), world: at.world, meter: meter(sql, at.world, "recap", begun.run) }); }
  finally {
    const [row] = await sql<{ cost: string }[]>`select coalesce(sum(coalesce(cost,reserved)),0) as cost from ai_usage where world_id=${at.world}`;
    writeFileSync(LEDGER, JSON.stringify({ spent: spent() + Number(row!.cost) }));
    appendFileSync(LEDGER + ".log", `\n## after play  ($${(Number(row!.cost) / 1e6).toFixed(3)})\n${JSON.stringify(await afterPlay(sql, at.world, session, true), null, 1)}\n`);
  }
  return { ...at, session, view: await afterPlay(sql, at.world, session, true) };
}

afterAll(closeDb);
describe.skipIf(!ON)("reading a played session", () => {
  it("finds what happened, and only that", async () => {
    if (CAP - spent() < 700_000) throw new Error("Stopping: the budget is spent.");
    const { world, session, view, ids, scenes, repository, read: story } = await afterTheQuay();
    const all = view.changes.flatMap(c => c.mutations), about = (id: string) => all.filter(m => (m.do === "fact" && m.of.id === id) || (m.do === "tie" && (m.from.id === id || m.to.id === id)));
    expect(view).toMatchObject({ state: "ready" });
    expect(view.message).toBeUndefined();
    expect(view.changes.length).toBeGreaterThanOrEqual(3);
    expect(view.changes.length).toBeLessThanOrEqual(8);
    expect(JSON.stringify(about(ids["Bosun Tal"]!))).toMatch(/striker|Mara/i);
    expect(JSON.stringify(about(ids["Old Jun"]!))).toMatch(/dead|died|killed/i);
    expect(all.some(m => m.do === "new" && /Pell/.test(m.name))).toBe(true);
    expect(JSON.stringify(all.filter(m => m.do === "tie"))).toContain(ids["The lighthouse"]);
    expect(all).toContainEqual(expect.objectContaining({ do: "scene", scene: scenes.quay }));
    // A joke, a plan and an accusation are not events.
    expect(view.changes.map(c => c.title).join("\n")).not.toMatch(/sink|sank|sunk|slice|next week/i);
    expect(JSON.stringify(about(ids["Admiral Vey"]!))).not.toMatch(/poisoned the/i);
    expect(view.recap.split(/\s+/).length).toBeGreaterThan(50);
    expect(view.paths.length).toBeGreaterThanOrEqual(2);
    expect(await acceptAll(db(), world, session, true)).toMatchObject({ saved: view.changes.length, left: 0 });
    expect((await story()).story.scenes.find(s => s.id === scenes.quay)).toMatchObject({ state: "happened" });
    expect(JSON.stringify((await repository.loadEntity(world, ids["Old Jun"]!))?.claims)).toMatch(/dead|died|killed/i);
  }, 180_000);

  // Players off plan, an enemy befriended, a joke, and a way forward they named themselves. RELIC_EVAL_TIMES reads it more than once.
  it("follows a session that left the plan behind", async () => {
    if (CAP - spent() < 700_000) throw new Error("Stopping: the budget is spent.");
    const said = readFileSync(path.join(import.meta.dirname, "fixtures/greenmarch-session-one.txt"), "utf8"), times = Number(process.env.RELIC_EVAL_TIMES ?? 1);
    const missed = await Promise.all(Array.from({ length: times }, async () => {
      const { view, ids, claims, fight } = await afterPlaying(await theMill(), said), all = view.changes.flatMap(c => c.mutations), titles = view.changes.map(c => c.title).join("\n");
      const on = (name: string) => JSON.stringify(all.filter(m => (m.do === "fact" && m.of.id === ids[name]) || (m.do === "tie" && (m.from.id === ids[name] || m.to.id === ids[name])))), ended = (tie: string) => all.some(m => m.do === "end" && m.claim === claims[tie]);
      return Object.entries({
        "Mara left the River-Knives": ended("Mara Venn, the Tallywoman member-of"),
        "Jorek no longer leads them": ended("Jorek Vane leads"),
        "Jorek is not at the mill": ended("Jorek Vane location"),
        "the Knives and Osric are quits": ended("The River-Knife Bandits opposed-to"),
        "Selka is still one of the Knives": !ended("Selka Rusk member-of"),
        "Selka leads them": all.some(m => m.do === "tie" && m.from.id === ids["Selka Rusk"] && /lead/.test(m.kind)),
        "Selka is a friend now": /friend|ally|allied|blood|oath|swor/i.test(on("Selka Rusk")),
        "Hobb Arrick is new": all.some(m => m.do === "new" && /Hobb/.test(m.name)),
        "the Green Chapel is new": all.some(m => m.do === "new" && /Chapel/.test(m.name)),
        "the Reed Court is new": all.some(m => m.do === "new" && /Reed Court/.test(m.name)),
        "the eel lives": !/dead|killed|slain/i.test(on("The Siltback Eel")),
        "a joke is not a fact": !/bandit king/i.test(JSON.stringify(view.changes)),
        "the fight never happened": !all.some(m => m.do === "scene" && m.scene === fight),
        "nothing is told twice": view.changes.length <= 12 && new Set(view.changes.map(c => c.title)).size === view.changes.length,
        "their own plan comes first": /boat/i.test(`${view.paths[0]?.title} ${view.paths[0]?.text}`),
        "a cellar flooded in talk only": !/flooded the/i.test(titles)
      }).flatMap(([what, right]) => right ? [] : [what]);
    }));
    expect(missed).toEqual(Array.from({ length: times }, () => []));
  }, 180_000);

  // A short evening where a lot becomes true: a town, a secret, a rescue, an oath and an omen.
  it("misses none of the things that became true in a short session", async () => {
    if (CAP - spent() < 700_000) throw new Error("Stopping: the budget is spent.");
    const said = readFileSync(path.join(import.meta.dirname, "fixtures/greenmarch-highwater.txt"), "utf8"), times = Number(process.env.RELIC_EVAL_TIMES ?? 1);
    const missed = await Promise.all(Array.from({ length: times }, async () => {
      const { view, ids } = await afterPlaying(await theFord(), said, "They founded their settlement at the shrine and called it Highwater."), all = view.changes.flatMap(c => c.mutations), every = JSON.stringify(view.changes.map(c => [c.title, c.mutations]));
      const on = (id?: string) => JSON.stringify(all.filter(m => (m.do === "fact" && m.of.id === id) || (m.do === "tie" && (m.from.id === id || m.to.id === id)))), made = (name: RegExp) => all.find(m => m.do === "new" && name.test(m.name)) as { object: string; kind: string } | undefined;
      return Object.entries({
        "Highwater is founded": made(/Highwater/)?.kind === "place" && /Highwater/.test(view.changes.map(c => c.title).join()),
        "Marwen knows about the throne": /throne/i.test(on(ids["Lady Marwen Holt"])),
        "the boundary stones were moved": /boundary|stones/i.test(every),
        "nobody knows who moved them": !/(company|rusk|marwen)[^.]{0,30} moved the/i.test(every),
        "Tamsin has the tally": /tally/i.test(every),
        "the river holds the throne shut": /shut|sealed|closed|holding/i.test(every),
        "the Company burned the cart": /burn/i.test(view.changes.map(c => c.title).join()),
        "Pell is new": made(/Pell/)?.kind === "character",
        "Pell lives at Highwater": /Highwater|Shrine/.test(on(made(/Pell/)?.object)),
        "Rusk stands with them": /all(y|ied)|oath|swor|guard/i.test(on(ids["Rusk Veyr, the Briar Lord"])),
        "Rusk is not an ally of a document": !all.some(m => m.do === "tie" && /all(y|ied)/i.test(m.kind) && m.to.id === ids["The Crown’s Charter"]),
        "Rusk took the convoy": /convoy/i.test(every),
        "the well said Ilva’s name": /Ilva/.test(every),
        "nobody shot Marwen": !/shot|shoot/i.test(every),
        "nothing is told twice": view.changes.length <= 12 && new Set(view.changes.map(c => c.title)).size === view.changes.length
      }).flatMap(([what, right]) => right ? [] : [what]);
    }));
    expect(JSON.stringify(missed)).toEqual(JSON.stringify(Array.from({ length: times }, () => [])));
  }, 180_000);
});
describe.skipIf(!ON)("the Librarian's judgment", () => {
  it("runs only in the test database", () => { expect(process.env.DATABASE_URL).toMatch(/relic_test/); });
  for (const [screen, cases] of Object.entries(CASES)) for (const [ask, check] of cases)
    it(`${screen}: ${ask}`, async () => { await check(await request(screen as Screen, ask)); }, 180_000);
});
