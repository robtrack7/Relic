// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { makeNewcomer, settleNewcomer } from "@/lib/story/newcomer";
import { offerTies } from "@/lib/story/ties";
import { closeDb, db } from "@/lib/world/db";
import { asWorldObjectId } from "@/lib/world/model";
import { PostgresDeskRepository } from "@/lib/world/postgres-store";
import { createWorld } from "@/lib/world/world-access";
import { MEMORY_REPOSITORY, must } from "./support";

afterAll(closeDb);
const id = () => randomUUID() as string;

describe("offering connections for someone new", () => {
  const ford = { id: "ford", name: "The Ford", kind: "place" } as const, ilse = { id: "ilse", name: "Ilse", kind: "person" } as const, guild = { id: "guild", name: "The Guild", kind: "faction" } as const;
  it("puts the scene's place first and ticks only that", () => {
    const ties = offerTies({ id: "new", name: "Oren", kind: "person" }, [ilse, ford, guild]);
    expect(ties.map(t => [t.id, t.likely])).toEqual([["ford", true], ["ilse", false], ["guild", false]]);
    expect(ties[0]).toMatchObject({ from: "new", to: "ford", kind: "location" });
  });
  it("reads the right way round when the newcomer is what the others belong to", () => {
    expect(offerTies({ id: "new", name: "The Mill", kind: "place" }, [ilse])[0]).toMatchObject({ from: "ilse", to: "new", kind: "location", likely: false });
    expect(offerTies({ id: "new", name: "A key", kind: "thing" }, [ilse])[0]).toMatchObject({ from: "ilse", to: "new", kind: "owns" });
  });
});

describe.skipIf(MEMORY_REPOSITORY)("someone named on the Story canvas", () => {
  const fresh = () => createWorld(db(), randomBytes(32).toString("hex"), "The ford");
  const place = async (world: Awaited<ReturnType<typeof fresh>>, name: string) => { const object = id(); must(await PostgresDeskRepository.open(db()).createEntity({ worldId: world, objectId: asWorldObjectId(object), kind: "place", label: name }), name); return object; };

  it("joins the Library with their line, and the Desk with their connection drawn", async () => {
    const world = await fresh(), repo = PostgresDeskRepository.open(db()), ford = await place(world, "The Ford"), oren = id();
    expect(await makeNewcomer(db(), world, { id: oren, name: "Oren", kind: "person", line: "Keeps the ferry and the secrets." })).toBe(true);
    const made = await repo.loadEntity(world, asWorldObjectId(oren));
    expect(JSON.stringify(made?.document)).toContain("Keeps the ferry and the secrets.");
    expect(made?.maturity).not.toBe("ink");
    expect((await repo.openDesk(world)).cards).toHaveLength(0);

    expect(await settleNewcomer(db(), world, { id: ford, desk: true, ties: [] })).toBeNull();
    expect(await settleNewcomer(db(), world, { id: oren, desk: true, ties: [{ from: oren, to: ford, kind: "location" }] })).toBeNull();
    const cards = (await repo.openDesk(world)).cards, card = cards.find(c => c.objectId === oren);
    expect(cards).toHaveLength(2);
    expect(card?.presentation?.semanticEdges).toHaveLength(1);
    // Asked twice, the Desk still holds one card.
    await settleNewcomer(db(), world, { id: oren, desk: true, ties: [] });
    expect((await repo.openDesk(world)).cards).toHaveLength(2);
  });

  it("leaves a recorded location alone and says so", async () => {
    const world = await fresh(), ford = await place(world, "The Ford"), mill = await place(world, "The Mill"), oren = id();
    await makeNewcomer(db(), world, { id: oren, name: "Oren", kind: "person" });
    await settleNewcomer(db(), world, { id: oren, desk: false, ties: [{ from: oren, to: ford, kind: "location" }] });
    expect(await settleNewcomer(db(), world, { id: oren, desk: false, ties: [{ from: oren, to: mill, kind: "location" }] })).toBe("Oren is already at The Ford, so that was left alone.");
  });

  it("never reaches into another world", async () => {
    const world = await fresh(), other = await fresh(), theirs = await place(other, "Elsewhere"), oren = id();
    await makeNewcomer(db(), world, { id: oren, name: "Oren", kind: "person" });
    await settleNewcomer(db(), world, { id: oren, desk: false, ties: [{ from: oren, to: theirs, kind: "location" }] });
    expect((await PostgresDeskRepository.open(db()).loadEntity(world, asWorldObjectId(oren)))?.links).toHaveLength(0);
    expect(await settleNewcomer(db(), world, { id: theirs, desk: true, ties: [] })).toMatch(/no longer/);
  });
});
