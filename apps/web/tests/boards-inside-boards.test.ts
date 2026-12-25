import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { FIRST_BOARD_LIMIT, firstBoard } from "@/lib/desk/first-board";
import { rectsIntersect } from "@/lib/desk/viewport";
import { asCardId, asClaimId, asWorldId, asWorldObjectId, type ObjectRef, type RepresentationKind } from "@/lib/world/model";
import { must, testRepository } from "./support";

const ref = (kind: RepresentationKind, n: number) => ({ objectId: asWorldObjectId(`${kind}-${n}`), label: `${kind} ${n}`, kind }) as ObjectRef;

/** A world with Norandell, someone and a faction who belong to it, and a map. */
async function world() {
  const repo = testRepository(), worldId = asWorldId(randomUUID()), desk = await repo.openDesk(worldId);
  const make = async (kind: RepresentationKind, label: string) => must(await repo.createEntity({ worldId, objectId: asWorldObjectId(randomUUID()), kind, label }), label).objectId;
  const place = await make("place", "Norandell"), person = await make("character", "Ilse"), faction = await make("faction", "The Wardens"), map = await make("note", "Map of Astalia");
  for (const [subjectId, claimKind, objectValue] of [[person, "location", place], [faction, "located-at", place]] as const)
    must(await repo.setClaim({ subjectId, claimId: asClaimId(randomUUID()), claimKind, value: "Norandell", objectValue, author: "gm" }), claimKind);
  return { repo, worldId, desk, place, person, faction, map };
}

describe("the first layout of a place's own board", () => {
  it("gives every kind a turn, stops at the limit, and overlaps nothing", () => {
    const linked = [...Array.from({ length: 40 }, (_, n) => ref("character", n)), ref("faction", 1), ref("place", 1), ref("place", 2)];
    const board = firstBoard(linked), rects = board.groups.flatMap(group => group.members.map(member => member.layout));
    expect(rects).toHaveLength(FIRST_BOARD_LIMIT);
    expect(board.groups.map(group => [group.title, group.members.length])).toEqual(expect.arrayContaining([["Factions", 1], ["Places", 2], ["People", 21]]));
    const all = [board.centre, ...rects];
    for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) expect(rectsIntersect(a, b)).toBe(false);
  });
});

describe("a place's own board", () => {
  it("is made once, laid out around the place, and found again after that", async () => {
    const { repo, worldId, place, person, faction } = await world();
    const [first, second] = await Promise.all([repo.openBoardFor({ worldId, objectId: place }), repo.openBoardFor({ worldId, objectId: place })]);
    const a = must(first, "first"), b = must(second, "second");
    expect(a.compositionId).toBe(b.compositionId);
    expect([a.created, b.created].filter(Boolean)).toHaveLength(1);
    const board = (await repo.openComposition(a.compositionId))!;
    expect(board.name).toBe("Norandell");
    expect(new Set(board.cards.map(card => card.objectId))).toEqual(new Set([place, person, faction]));
    expect(board.spatial!.collections.map(group => group.title).sort()).toEqual(["Factions", "People"]);
    expect((await repo.openWorld(worldId)).compositions.find(item => item.compositionId === a.compositionId)?.focus).toEqual({ objectId: place, kind: "place" });
  });

  it("keeps what is on the board it came from when something is taken off it", async () => {
    const { repo, worldId, desk, place, person } = await world();
    must(await repo.referenceObjects({ compositionId: desk.compositionId, placements: [{ cardId: asCardId(randomUUID()), objectId: person, layout: { x: 0, y: 0, width: 260, height: 160 } }] }), "on the Desk");
    const { compositionId } = must(await repo.openBoardFor({ worldId, objectId: place }), "board");
    const card = (await repo.openComposition(compositionId))!.cards.find(item => item.objectId === person)!;
    must(await repo.removeCards({ compositionId, cardIds: [card.cardId] }), "taken off");
    expect((await repo.openDesk(worldId)).cards.map(item => item.objectId)).toContain(person);
  });

  it("takes the place's new name", async () => {
    const { repo, worldId, place } = await world();
    const { compositionId } = must(await repo.openBoardFor({ worldId, objectId: place }), "board");
    const entity = (await repo.loadEntity(worldId, place))!;
    must(await repo.saveEntityIdentity({ worldId, objectId: place, observedVersion: entity.representation!.version, label: "New Norandell", fields: entity.representation!.fields }), "renamed");
    expect((await repo.openComposition(compositionId))!.name).toBe("New Norandell");
  });

  it("is never made for something without a name, or from another world", async () => {
    const { repo, worldId, desk, place } = await world(), objectId = asWorldObjectId(randomUUID());
    must(await repo.captureCard({ compositionId: desk.compositionId, cardId: asCardId(randomUUID()), objectId, body: "", layout: { x: 0, y: 0, width: 260, height: 160 }, author: "gm" }), "a blank card");
    expect((await repo.openBoardFor({ worldId, objectId })).state).toBe("refused");
    const other = await world();
    expect((await repo.openBoardFor({ worldId: other.worldId, objectId: place })).state).toBe("missing");
  });
});

describe("pins on a picture", () => {
  it("keep their place, move rather than double, and come out without touching the place", async () => {
    const { repo, worldId, place, map } = await world(), pinId = randomUUID();
    must(await repo.setPin({ worldId, pinId, pictureId: map, targetId: place, x: .25, y: .75 }), "pinned");
    must(await repo.setPin({ worldId, pinId: randomUUID(), pictureId: map, targetId: place, x: .5, y: .5 }), "moved");
    expect((await repo.openDesk(worldId)).pins).toEqual([expect.objectContaining({ id: pinId, pictureId: map, x: .5, y: .5, target: expect.objectContaining({ objectId: place, label: "Norandell", kind: "place" }) })]);
    must(await repo.removePin({ worldId, pinId }), "out");
    expect((await repo.openDesk(worldId)).pins).toEqual([]);
    expect(await repo.objectLifecycle(place)).toBe("active");
  });

  it("never cross from one world into another", async () => {
    const one = await world(), two = await world(), pinId = randomUUID();
    expect((await one.repo.setPin({ worldId: one.worldId, pinId, pictureId: one.map, targetId: two.place, x: .5, y: .5 })).state).toBe("missing");
    must(await one.repo.setPin({ worldId: one.worldId, pinId, pictureId: one.map, targetId: one.place, x: .5, y: .5 }), "pinned");
    expect((await one.repo.removePin({ worldId: two.worldId, pinId })).state).toBe("missing");
    expect((await two.repo.openDesk(two.worldId)).pins).toEqual([]);
  });
});
