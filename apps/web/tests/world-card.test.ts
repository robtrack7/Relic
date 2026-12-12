import { beforeAll, describe, expect, it } from "vitest";

import { REFERENCE_WORLD_IDS } from "@/lib/fixtures/worlds/ids";
import { IRONSHORE_WORLD } from "@/lib/fixtures/worlds/ironshore";
import { seedWorld } from "@/lib/fixtures/worlds/seed";
import { MemoryDeskRepository } from "@/lib/world/memory-store";
import type { DeskCard, DeskView } from "@/lib/world/model";
import { projectObject } from "@/lib/world/object-projection";
import { threadBeads, worldCardView, type WorldCardView } from "@/lib/world/world-card";

/**
 * The World Card reads the world, not a fixture written for the card: seed
 * Ironshore through the port, open its Desk, and every family's face should
 * say what Figma 27:2 shows (except where the world has moved on since).
 */
let desk: DeskView;
const view = (title: string): WorldCardView => {
  const card = desk.cards.find(item => item.representation?.label === title || item.body.startsWith(title)) as DeskCard;
  const projected = projectObject(card);
  return worldCardView(card, projected.settledClaims, projected.settledLinks);
};

beforeAll(async () => {
  const repo = new MemoryDeskRepository();
  await seedWorld(repo, REFERENCE_WORLD_IDS.ironshore, IRONSHORE_WORLD);
  desk = await repo.openDesk(REFERENCE_WORLD_IDS.ironshore);
});

describe("World Card on Ironshore's Desk", () => {
  it("carries authored image and face preferences into the projected card", () => {
    const mara = view("Mara Veyra");
    expect(mara.composition).toBe("editorial");
    const focused = worldCardView({ ...desk.cards.find(item => item.representation?.label === "Mara Veyra")!, representation: { ...desk.cards.find(item => item.representation?.label === "Mara Veyra")!.representation!, fields: { ...desk.cards.find(item => item.representation?.label === "Mara Veyra")!.representation!.fields, composition: "full-art", imagePosition: "18% 72%" } } }, [], []);
    expect(focused.composition).toBe("full-art");
    if (focused.family !== "character") throw new Error("not a character");
    expect(focused.portrait?.position).toBe("18% 72%");
  });

  it("a player character: portrait, PC seal, who plays them, origin and status", () => {
    const kael = view("Kael Durin");
    expect(kael).toMatchObject({ family: "character", label: "Coastal ranger", pc: true, byline: "played by Sam · level 4", pencil: false });
    if (kael.family !== "character") throw new Error("not a character");
    expect(kael.portrait?.src).toBe("/world/kael-durin.png");
    expect(kael.facts).toEqual([{ label: "Origin", value: "Greyhaven" }, { label: "Status", value: "Wounded" }]);
    expect(kael.faces?.label).toBe("Relationships");
    expect(kael.faces?.faces.map(face => face.name)).toContain("Mara Veyra");
    expect(kael.faces?.faces.find(face => face.name === "Mara Veyra")?.image).toBe("/world/mara-veyra.png");
  });

  it("a character's faction comes from their affiliation, not a field", () => {
    const mara = view("Mara Veyra");
    if (mara.family !== "character") throw new Error("not a character");
    expect(mara.pc).toBe(false);
    expect(mara.byline).toBe("of House Seradine");
    expect(mara.facts).toEqual([{ label: "Faction", value: "House Seradine" }, { label: "Status", value: "Alive" }]);
  });

  it("a faction: emblem, motto and the characters tied to it", () => {
    const house = view("House Seradine");
    expect(house).toMatchObject({ family: "faction", emblem: "HS", label: "Crown house · Valemark", quote: "“We keep the letters, so the letters keep us.”" });
    if (house.family !== "faction") throw new Error("not a faction");
    expect(house.faces?.label).toBe("Members");
    expect(house.faces?.faces.map(face => face.name)).toEqual(expect.arrayContaining(["Mara Veyra", "Kael Durin"]));
  });

  it("an artifact is held by whoever holds it now — Marr since Session 11", () => {
    expect(view("The Tide Bell")).toMatchObject({ family: "artifact", quote: "“Rang once for every ship the sea kept.”", holder: "Captain Ysolde Marr" });
  });

  it("a source: scan, pages, confidence and the threads that cite it", () => {
    expect(view("Archivist’s Ledger")).toMatchObject({ family: "source", label: "Greyhaven Archives · Ledger", pages: "1 / 3", confidence: "High confidence", citedBy: 2, description: "Port entries and coastal notices, 1538–1544." });
  });

  it("an event: when and where", () => {
    expect(view("The Bell Rang at Low Tide")).toMatchObject({ family: "event", date: "Midsummer, 1542 AE", where: "Watcher’s Spire", description: "Witnesses disagree on the hour; the harbour log is silent." });
  });

  it("a thread: pressure, open question and its beads", () => {
    const thread = view("The Ironshore Incident");
    expect(thread).toMatchObject({ family: "thread", pressure: "escalating", question: "What happened the night the bell rang beneath the Watcher’s Spire?", progress: { established: 5, total: 8 }, movedIn: 11 });
    if (thread.family !== "thread" || !thread.progress) throw new Error("no progress");
    expect(threadBeads(thread.progress).filter(Boolean)).toHaveLength(5);
  });

  it("a place leads with its image and one sentence", () => {
    expect(view("Watcher’s Spire")).toMatchObject({ family: "place", label: "Norfell Coast · Watchtower", description: "A sentinel above the tides, where beacons burn against salt and storm." });
  });

  it("a fragment is its words, and who it came from", () => {
    expect(view("The bell rang after low tide.")).toMatchObject({ family: "fragment", text: "The bell rang after low tide.", context: "Dockhand · Session 9", pencil: false });
  });
});
