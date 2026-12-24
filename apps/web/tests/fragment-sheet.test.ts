// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { groupName } from "@/lib/desk/group-name";
import { asCardId, asRepresentationId, asWorldId, asWorldObjectId, cardSheet, cardTitle, emptyLayoutAt, pictureName, type DeskCard } from "@/lib/world/model";
import { MemoryDeskRepository } from "@/lib/world/memory-store";
import { closeDb } from "@/lib/world/db";
import { cardSize, fitInto, isBackdrop, rowsAround } from "@/components/desk/picture-size";
import { promptsFor } from "@/components/librarian/prompts";
import { must, testRepository } from "./support";

afterAll(closeDb);
const PICTURE = "![Picture](/api/art?id=e3d7e0d5-fa81-4097-811e-15073d073ae6)";

describe.each([["the test store", testRepository], ["memory", () => new MemoryDeskRepository()]])("a fragment in %s", (_, open) => {
  it("keeps a name and fields of its own, and takes them along when it is given a type", async () => {
    const repo = open(), world = asWorldId(randomUUID()), objectId = asWorldObjectId(randomUUID());
    const { compositionId } = await repo.openDesk(world);
    must(await repo.captureCard({ compositionId, cardId: asCardId(randomUUID()), objectId, body: PICTURE, layout: emptyLayoutAt(0, 0), author: "gm" }), "capture");
    const save = (observedVersion: number, label: string) => repo.saveEntityIdentity({ worldId: world, objectId, observedVersion, label, fields: { role: "A trade route" } });
    const blank = cardSheet((await repo.loadEntity(world, objectId))!);
    must(await save(blank.version, "The Salt Road"), "name");
    // Someone else's older copy doesn't write over it.
    expect((await save(blank.version, "Older")).state).not.toBe("ok");
    const card = (await repo.openDesk(world)).cards[0]!;
    expect(card.representation).toBeNull();
    expect(cardTitle(card)).toBe("The Salt Road");
    expect(cardSheet(card).fields.role).toBe("A trade route");
    must(await repo.representObject({ objectId, representationId: asRepresentationId(randomUUID()), kind: "place", label: null }), "type");
    const typed = (await repo.loadEntity(world, objectId))!;
    expect(typed.representation).toMatchObject({ kind: "place", label: "The Salt Road", fields: { role: "A trade route" } });
  });
});

describe("pictures on the Desk", () => {
  it("takes a name from a file only when it is one", () => {
    expect(["Salt road map", "IMG 2041", "9f8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d", "image"].map(pictureName)).toEqual(["Salt road map", "", "", ""]);
  });
  it("lands at its own size and shape, however large, and is never stretched", () => {
    expect(fitInto({ width: 300, height: 200 }, { width: 900, height: 600 })).toEqual({ width: 300, height: 200 });
    expect(fitInto({ width: 4000, height: 2000 }, { width: 900, height: 600 })).toEqual({ width: 900, height: 450 });
    const huge = cardSize(9000, 4500, true);
    expect(huge.width / huge.height).toBeCloseTo(2, 2);
    expect(cardSize(9000, 4500).width).toBeLessThan(huge.width);
  });
  it("sets several out without overlapping", () => {
    const sizes = Array.from({ length: 5 }, (_, i) => ({ width: 200 + i * 40, height: 150 })), at = rowsAround(sizes, { x: 0, y: 0 });
    at.forEach((a, i) => at.slice(i + 1).forEach((b, j) => { const s = sizes[i]!, t = sizes[i + 1 + j]!; expect(Math.abs(a.x - b.x) >= (s.width + t.width) / 2 || Math.abs(a.y - b.y) >= (s.height + t.height) / 2).toBe(true); }));
  });
});

const card = (over: Partial<DeskCard>): DeskCard => ({ cardId: asCardId(randomUUID()), objectId: asWorldObjectId(randomUUID()), body: "", representation: null, links: [], claims: [], layout: { ...emptyLayoutAt(0, 0) }, ...over }) as unknown as DeskCard;
describe("a new group", () => {
  const typed = (label: string, kind: string) => card({ representation: { kind, label, fields: {}, version: 1 } as never });
  it("is named for what its cards share, and otherwise says it has no name", () => {
    const pictures = [card({ body: PICTURE }), card({ body: PICTURE })];
    expect(groupName(pictures)).toBe("Pictures");
    expect(groupName(pictures, ["Pictures"])).toBe("Pictures 2");
    expect(groupName([typed("Mara", "character"), typed("Osk", "character")])).toBe("Characters");
    expect(groupName([typed("Mara", "character"), typed("The Spire", "place")])).toBe("Unnamed group");
    const spire = typed("The Spire", "place"), link = { other: { objectId: spire.objectId, label: "The Spire" } } as never;
    expect(groupName([{ ...typed("Mara", "character"), links: [link] }, spire])).toBe("The Spire");
  });
  it("stands on a large picture, not on a small one", () => {
    expect([700, 260].map(width => isBackdrop(card({ body: PICTURE, layout: { ...emptyLayoutAt(0, 0), width } })))).toEqual([true, false]);
  });
});

it("suggests things to ask about what is in front of the GM", () => {
  expect(promptsFor({ chosen: [{ name: "Mara" }] })[0]).toContain("Mara");
  expect(promptsFor({ chosen: [{ name: "Mara" }, { name: "Osk" }] })[0]).toBe("What connects Mara and Osk?");
  expect(promptsFor({ chosen: [{ name: "", picture: true }, { name: "", picture: true }] })[0]).toContain("these 2 pictures");
  expect(promptsFor({ session: "Session 4" })[0]).toContain("Session 4");
});
