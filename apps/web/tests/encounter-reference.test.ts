import { beforeAll, describe, expect, it } from "vitest";

import { REFERENCE_WORLD_IDS } from "@/lib/fixtures/worlds/ids";
import { IRONSHORE_WORLD } from "@/lib/fixtures/worlds/ironshore";
import { seedWorld } from "@/lib/fixtures/worlds/seed";
import { fixtureId } from "@/lib/fixtures/worlds/ids";
import type { MechanicsProfile } from "@/lib/world/entity-document";
import { legacyMechanicsProfile } from "@/lib/world/mechanics-presentation";
import { diceSpans, encounterReference } from "@/lib/world/encounter-reference";
import { MemoryDeskRepository } from "@/lib/world/memory-store";
import { asWorldObjectId } from "@/lib/world/model";

/** The Drowned Bellringer as the seeded world holds it, read as Figma 63:260 shows it. */
let profile: MechanicsProfile;

beforeAll(async () => {
  const repo = new MemoryDeskRepository();
  const world = REFERENCE_WORLD_IDS.ironshore;
  await seedWorld(repo, world, IRONSHORE_WORLD);
  const entity = (await repo.loadEntity(world, asWorldObjectId(fixtureId(world, "object", "drowned-bellringer"))))!;
  profile = entity.representation?.mechanics ?? legacyMechanicsProfile(entity);
});

describe("Encounter Reference (STG-013)", () => {
  it("reads challenge, vitals, turn and defences from the creature's mechanics", () => {
    const reference = encounterReference(profile, null);
    expect(reference.challenge).toBe("CR 3");
    expect(reference.vitals).toEqual([{ label: "AC", value: "13" }, { label: "Speed", value: "30 / swim 30" }, { label: "Init", value: "+0" }]);
    expect(reference.turn.map(line => line.name)).toEqual(["Tolling Dread", "Hand Bell", "Undertow"]);
    expect(reference.turn[1]!.rest).toBe("×2 +5, 1d6 + 3 bludg. + 1d6 thunder");
    expect(reference.defences).toBe("Resist necrotic · immune poisoned · darkvision 60");
  });

  it("shows the encounter's live hit points, not the sheet's", () => {
    expect(encounterReference(profile, null).hp).toEqual({ current: 45, max: 45 });
    expect(encounterReference(profile, { current: 32, max: 45 }).hp).toEqual({ current: 32, max: 45 });
  });

  it("finds the dice in a line", () => {
    expect(diceSpans("×2 +5, 1d6 + 3 bludg. + 1d6 thunder").filter(span => span.dice).map(span => span.text)).toEqual(["1d6 + 3", "1d6"]);
  });
});
