import { describe, expect, it } from "vitest";
import { richText, type MechanicsProfile } from "@/lib/world/entity-document";
import { applyBestiaryEntry, insertMechanicsCompendiumEntry, searchMechanicsCompendium } from "@/lib/mechanics/compendium";

const current: MechanicsProfile = {
  schemaVersion: 1,
  system: "Rules-neutral",
  variant: "general",
  fields: [{ id: "custom", label: "Debt", group: "Campaign", value: "remembered" }],
  resources: [],
  features: [{ id: "gm-note", name: "GM note", description: richText("Keep this") }],
  equipment: [],
  notes: richText("")
};

describe("mechanics compendium", () => {
  it("searches original bestiary, equipment, and spells by kind or text", () => {
    expect(searchMechanicsCompendium("bestiary").every(entry => entry.kind === "bestiary")).toBe(true);
    expect(searchMechanicsCompendium("echo", "spell").map(entry => entry.name)).toEqual(["Echo thread"]);
    expect(searchMechanicsCompendium("hook", "equipment").map(entry => entry.name)).toEqual(["Tidemark hook"]);
  });

  it("applies a creature while retaining unmatched authored mechanics", () => {
    const creature = searchMechanicsCompendium("salt marrow")[0]!;
    const next = applyBestiaryEntry(current, creature);
    expect(next.fields.some(field => field.id === "custom" && field.group === "Previous · Campaign")).toBe(true);
    expect(next.features.map(feature => feature.id)).toEqual(expect.arrayContaining(["gm-note", "feature-howl"]));
  });

  it("inserts equipment and spells idempotently", () => {
    const equipment = searchMechanicsCompendium("brasswick")[0]!;
    const spell = searchMechanicsCompendium("echo thread")[0]!;
    const withEquipment = insertMechanicsCompendiumEntry(current, equipment);
    const withSpell = insertMechanicsCompendiumEntry(withEquipment, spell);
    expect(withSpell.equipment).toEqual([{ id: `compendium:${equipment.id}`, label: equipment.name }]);
    expect(withSpell.features.at(-1)).toMatchObject({ id: `compendium:${spell.id}`, name: spell.name });
    expect(insertMechanicsCompendiumEntry(withSpell, equipment).equipment).toHaveLength(1);
  });
});
