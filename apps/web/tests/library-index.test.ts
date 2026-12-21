// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";

import { closeDb } from "@/lib/world/db";
import { libraryLine, sinceShort } from "@/lib/world/library";
import { asCardId, asClaimId, asCompositionId, asRepresentationId, asWorldId, asWorldObjectId, emptyLayoutAt, type CompositionId, type RepresentationKind } from "@/lib/world/model";
import type { DeskRepository } from "@/lib/world/repository";
import { must, testRepository } from "./support";

/** What the Library adds to the shared index: a face for each object, totals by kind, and narrowing by identity. */

afterAll(async () => { await closeDb(); });

async function capture(repo: DeskRepository, compositionId: CompositionId, label: string | null, kind: RepresentationKind | null, fields: Record<string, string> = {}, body = "") {
  const card = must(await repo.captureCard({ compositionId, cardId: asCardId(randomUUID()), objectId: asWorldObjectId(randomUUID()), body: body || `${label} is here.`, layout: emptyLayoutAt(0, 0), author: "gm" }), "capture");
  if (kind) {
    const shown = must(await repo.representObject({ objectId: card.objectId, representationId: asRepresentationId(randomUUID()), kind, label }), "represent");
    if (Object.keys(fields).length) must(await repo.editRepresentation({ representationId: shown.id, observedVersion: shown.version, label, fields }), "describe");
  }
  return card;
}

describe("the Library's index", () => {
  it("describes objects by identity, on a composition or on none, in the order asked for", async () => {
    const repo = testRepository(), worldId = asWorldId(randomUUID());
    const desk = await repo.openDesk(worldId);
    const mara = await capture(repo, desk.compositionId, "Mara", "character", { role: "Crown envoy", image: "/worlds/mara.jpg" });
    const bell = await capture(repo, desk.compositionId, "The Tide Bell", "artifact");
    must(await repo.removeCards({ compositionId: desk.compositionId, cardIds: [bell.cardId] }), "clear away");

    const cards = await repo.objectCards(worldId, [bell.objectId, mara.objectId]);
    expect(cards.map(card => card.objectId)).toEqual([bell.objectId, mara.objectId]);
    // Another world's Library has nothing to say about them.
    const elsewhere = asWorldId(randomUUID());
    await repo.openDesk(elsewhere);
    expect(await repo.objectCards(elsewhere, [mara.objectId])).toEqual([]);

    const [entry] = await repo.searchWorld({ worldId, query: "Mara" });
    expect(libraryLine({ ...entry!, card: cards[1]!, threads: 0 })).toMatchObject({ family: "character", kind: "Character · Crown envoy", media: { src: "/worlds/mara.jpg" } });
    expect(libraryLine({ ...entry!, card: null, threads: 0 })).toMatchObject({ kind: "Character", fact: null });
  });

  it("counts by kind under each scope", async () => {
    const repo = testRepository(), worldId = asWorldId(randomUUID());
    const desk = await repo.openDesk(worldId);
    await capture(repo, desk.compositionId, "Mara", "character");
    await capture(repo, desk.compositionId, "Kael", "character");
    const spire = await capture(repo, desk.compositionId, "The Spire", "place");
    await capture(repo, desk.compositionId, null, null);
    expect(await repo.countWorld(worldId)).toEqual({ all: 4, kinds: { character: 2, place: 1, unclassified: 1 } });
    must(await repo.removeCards({ compositionId: desk.compositionId, cardIds: [spire.cardId] }), "archive");
    expect(await repo.countWorld(worldId)).toEqual({ all: 3, kinds: { character: 2, unclassified: 1 } });
    expect(await repo.countWorld(worldId, "archived")).toEqual({ all: 1, kinds: { place: 1 } });
    expect((await repo.countWorld(worldId, "all")).all).toBe(4);
  });

  it("narrows to some identities, or to what one board holds, and sorts either way", async () => {
    const repo = testRepository(), worldId = asWorldId(randomUUID());
    const desk = await repo.openDesk(worldId);
    const board = await repo.createBoard({ worldId, compositionId: asCompositionId(randomUUID()), name: "Research" });
    const zed = await capture(repo, desk.compositionId, "Zed", "character");
    const ada = await capture(repo, board.compositionId, "Ada", "character");
    const names = async (more: object) => (await repo.searchWorld({ worldId, query: "", ...more })).map(entry => entry.ref.label);
    expect(await names({ among: [zed.objectId] })).toEqual(["Zed"]);
    // Nothing on the thread is nothing, not everything.
    expect(await names({ among: [] })).toEqual([]);
    expect(await names({ placedOn: board.compositionId })).toEqual(["Ada"]);
    expect(await names({ sort: "name" })).toEqual(["Ada", "Zed"]);
    must(await repo.editCardBody({ compositionId: desk.compositionId, cardId: zed.cardId, observedBodyVersion: zed.bodyVersion, body: "Changed last.", author: "gm" }), "edit");
    expect(await names({ sort: "recent" })).toEqual(["Zed", "Ada"]);
    expect(ada.objectId).toBeTruthy();
  });

  it("ties an object to a thread once, directly or through an Event on it", async () => {
    const repo = testRepository(), worldId = asWorldId(randomUUID());
    const desk = await repo.openDesk(worldId);
    const [mara, kael, spire, landing, thread] = [
      await capture(repo, desk.compositionId, "Mara", "character"), await capture(repo, desk.compositionId, "Kael", "character"),
      await capture(repo, desk.compositionId, "The Spire", "place"), await capture(repo, desk.compositionId, "The Landing", "event"),
      await capture(repo, desk.compositionId, "The Incident", "thread")
    ];
    const tie = async (from: typeof mara, claimKind: string, to: typeof mara) => must(await repo.setClaim({ claimId: asClaimId(randomUUID()), subjectId: from.objectId, claimKind, value: "x", objectValue: to.objectId, author: "gm" }), "tie");
    await tie(mara, "involved in", thread); await tie(mara, "suspects", thread);
    await tie(landing, "develops", thread); await tie(landing, "located-at", spire); await tie(kael, "knows", mara);
    const ties = await repo.threadTies(worldId);
    expect(ties.every(one => one.threadId === thread.objectId)).toBe(true);
    // Kael only knows someone on it, which is not being on it.
    expect(ties.map(one => one.objectId).sort()).toEqual([mara.objectId, spire.objectId, landing.objectId].sort());
  });
});

it("says how long ago in as few characters as it can", () => {
  const now = Date.parse("2026-12-20T12:00:00Z"), ago = (ms: number) => sinceShort(new Date(now - ms).toISOString(), now), day = 86_400_000;
  expect([ago(5_000), ago(9 * 60_000), ago(3 * 3_600_000), ago(2 * day), ago(21 * day), ago(60 * day), ago(800 * day)]).toEqual(["now", "9m", "3h", "2d", "3w", "2mo", "2y"]);
});
