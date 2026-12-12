// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import type { LibrarianTool, Turn, Vantage, WireEvent } from "@/lib/librarian/model";
import { ScriptedLibrarian, type Step } from "@/lib/librarian/scripted";
import { runTurn } from "@/lib/librarian/turn";
import { closeDb } from "@/lib/world/db";
import {
  asBeatId,
  asCardId,
  asChecklistItemId,
  asCompositionId,
  asContextEntryId,
  asRepresentationId,
  asSceneId,
  asSessionId,
  asWorldId,
  asWorldObjectId,
  emptyLayoutAt,
  type CompositionId,
  type Prep,
  type SessionId,
  type WorldId
} from "@/lib/world/model";
import type { DeskRepository } from "@/lib/world/repository";

import { must, testRepository } from "./support";

/**
 * PREP-009: the Librarian inside a Session, on the ordinary Desk.
 *
 * Prepare is a state of the Desk rather than a composition of its own, so the
 * surface names the Session it is preparing. The server re-reads it, from this
 * world only — a Session id from elsewhere is as inert as a foreign card id.
 */

let WORLD: WorldId;
let repo: DeskRepository;

beforeEach(() => {
  WORLD = asWorldId(randomUUID());
  repo = testRepository();
});

afterAll(async () => {
  await closeDb();
});

/** A scripted Librarian that also keeps the turn it was handed. */
class Listening extends ScriptedLibrarian {
  turn: Turn | null = null;
  tools: readonly LibrarianTool[] = [];
  override converse(turn: Turn, tools: readonly LibrarianTool[]) {
    this.turn = turn;
    this.tools = tools;
    return super.converse(turn, tools);
  }
}

async function capture(compositionId: CompositionId, name: string) {
  const card = must(await repo.captureCard({
    compositionId,
    cardId: asCardId(randomUUID()),
    objectId: asWorldObjectId(randomUUID()),
    body: `${name}, written down.`,
    layout: emptyLayoutAt(0, 0),
    author: "gm"
  }), `capture ${name}`);
  must(await repo.representObject({
    objectId: card.objectId,
    representationId: asRepresentationId(randomUUID()),
    kind: "character",
    label: name
  }), `name ${name}`);
  return card;
}

async function createSession(world: WorldId, title: string): Promise<Prep> {
  await repo.openDesk(world);
  return must(await repo.createSession({
    worldId: world,
    sessionId: asSessionId(randomUUID()),
    compositionId: asCompositionId(randomUUID()),
    title
  }), `create ${title}`);
}

/** Session 1 · The Bell at Low Tide, prepared the way the rail prepares it. */
async function theBell() {
  const desk = await repo.openDesk(WORLD);
  const mara = await capture(desk.compositionId, "Mara Veyra");
  const kael = await capture(desk.compositionId, "Kael Durin");

  const created = await createSession(WORLD, "The Bell at Low Tide");
  const sessionId = created.session.id;
  must(await repo.editSession({
    sessionId,
    title: "The Bell at Low Tide",
    intent: "The drowned bell rings and the harbour has to answer for it.",
    observedVersion: created.session.version
  }), "brief");

  const harbour = asSceneId(randomUUID());
  must(await repo.setScene({ sessionId, sceneId: harbour, title: "Harbour Reopens", purpose: "The quay is crowded", placeId: null }), "scene");
  must(await repo.setBeat({ sessionId, sceneId: harbour, beatId: asBeatId(randomUUID()), body: "Mara refuses the toll", refs: [mara.objectId], author: "gm" }), "beat");

  const before = await repo.openDesk(WORLD);
  must(await repo.changeCollection({
    compositionId: before.compositionId,
    observedVersion: before.spatial?.version ?? 1,
    command: { kind: "create", id: "crew", title: "The crew", cardIds: [kael.cardId], collapsed: false }
  }), "section");
  must(await repo.setContextEntry({ sessionId, entryId: asContextEntryId(randomUUID()), target: { kind: "section", compositionId: desk.compositionId, sectionId: "crew" }, relevance: null }), "section entry");
  must(await repo.setContextEntry({ sessionId, entryId: asContextEntryId(randomUUID()), target: { kind: "object", objectId: mara.objectId }, relevance: "Owes the Guild" }), "mara entry");

  must(await repo.setChecklistItem({ sessionId, itemId: asChecklistItemId(randomUUID()), body: "Map of the quay", done: false, inStage: false }), "open item");
  must(await repo.setChecklistItem({ sessionId, itemId: asChecklistItemId(randomUUID()), body: "Bell stat block", done: true, inStage: false }), "done item");

  return { desk, sessionId, prepId: created.session.compositionId };
}

const standing = (compositionId: CompositionId, sessionId: SessionId | null): Vantage => ({
  compositionId,
  focusCardId: null,
  selectedCardIds: [],
  here: null,
  sessionId
});

async function speak(vantage: Vantage, script: Step[]) {
  const provider = new Listening(script);
  const stream = await runTurn({ repository: repo, provider, allowEdits: true, vantage, ask: "help me prepare" });
  if (!stream) throw new Error("no such composition");
  const events: WireEvent[] = [];
  for await (const event of stream) events.push(event);
  return { events, provider };
}

describe("the Librarian inside a Session on the Desk", () => {
  it("reads the Session it was told about: brief, scenes, context, and what is left to do", async () => {
    const { desk, sessionId } = await theBell();

    const { provider } = await speak(standing(desk.compositionId, sessionId), [{ say: "Ready." }]);
    const brief = provider.turn!.brief;

    expect(brief).toContain("# Tonight");
    expect(brief).toContain("Session 1 · “The Bell at Low Tide”");
    expect(brief).toContain("on the Desk");
    expect(brief).toContain("The brief: The drowned bell rings");
    expect(brief).toContain("intention, not record");
    expect(brief).toMatch(/Scene 1 · Harbour Reopens — The quay is crowded\n {2}1\. Mara refuses the toll — about \[\d+\] Mara Veyra/);
    expect(brief).toMatch(/Section “The crew”: \[\d+\] Kael Durin/);
    expect(brief).toMatch(/\[\d+\] Mara Veyra — Owes the Guild/);
    expect(brief).toContain("Still to do: Map of the quay.");
    expect(brief).not.toContain("Bell stat block");
    expect(provider.tools.some((tool) => tool.name === "plan")).toBe(true);
  });

  it("ignores a Session id from another world, silently", async () => {
    const desk = await repo.openDesk(WORLD);
    await capture(desk.compositionId, "Mara Veyra");
    const elsewhere = await createSession(asWorldId(randomUUID()), "Not Yours");

    const { events, provider } = await speak(standing(desk.compositionId, elsewhere.session.id), [
      { use: "plan", input: { beat: "Steal an evening" } },
      { say: "I am on the Desk." }
    ]);

    expect(provider.turn!.brief).not.toContain("# Tonight");
    expect(provider.turn!.brief).not.toContain("Not Yours");
    expect(provider.tools.some((tool) => tool.name === "plan")).toBe(false);
    expect(provider.heard).toContain("no tool called plan");
    expect(events.at(-1)?.type).toBe("done");
    expect((await repo.openPrep(elsewhere.session.compositionId))?.beats).toEqual([]);
  });

  it("places a beat into a scene named the way the GM sees it", async () => {
    const { desk, sessionId, prepId } = await theBell();
    const harbour = (await repo.openPrep(prepId))!.scenes[0]!;

    const { provider } = await speak(standing(desk.compositionId, sessionId), [
      { use: "plan", input: { beat: "The bell answers back", scene: "harbour reopens" } },
      { use: "plan", input: { beat: "Somebody drowns", scene: "The Spire" } },
      { say: "Planned." }
    ]);

    expect(provider.heard[0]).toContain("in “Harbour Reopens”");
    expect(provider.heard[1]).toContain("unplaced");

    const after = (await repo.openPrep(prepId))!;
    const placed = after.beats.find((beat) => beat.body === "The bell answers back");
    const stray = after.beats.find((beat) => beat.body === "Somebody drowns");
    expect(placed).toMatchObject({ sceneId: harbour.id, author: "librarian" });
    expect(stray?.sceneId).toBeNull();
    // The GM's own beat keeps its place; the Librarian's lands at the scene's end.
    expect(after.beats.filter((beat) => beat.sceneId === harbour.id).map((beat) => beat.body)).toEqual([
      "Mara refuses the toll",
      "The bell answers back"
    ]);
  });
});
