import { richText, type MechanicsProfile } from "@/lib/world/entity-document";
import { adaptMechanicsProfile, type MechanicsTemplate } from "./templates";

export type MechanicsCompendiumKind = "bestiary" | "equipment" | "spell";
export type MechanicsCompendiumEntry = Readonly<{
  id: string;
  kind: MechanicsCompendiumKind;
  name: string;
  description: string;
  tags: readonly string[];
  profile?: MechanicsProfile;
}>;

const profile = (fields: MechanicsProfile["fields"], features: MechanicsProfile["features"]): MechanicsProfile => ({
  schemaVersion: 1,
  system: "Rules-neutral",
  variant: "adversary",
  fields,
  resources: [],
  features,
  equipment: [],
  notes: richText("")
});
const field = (id: string, label: string, group: string, value: string | number = "") => ({ id, label, group, value });

/** Original, system-neutral seed entries. These are prompts, not imported rules content. */
export const MECHANICS_COMPENDIUM: readonly MechanicsCompendiumEntry[] = [
  {
    id: "relic-bestiary-salt-marrow-hound",
    kind: "bestiary",
    name: "Salt-Marrow Hound",
    description: "A shoreline predator that follows the sound of a remembered name.",
    tags: ["bestiary", "predator", "shoreline", "rules-neutral"],
    profile: profile([
      field("scale", "Scale", "Profile", "Lurker"), field("guard", "Guard", "Defenses", ""),
      field("speed", "Speed", "Movement", ""), field("signs", "Signs", "Reference", "salt in fresh water")
    ], [{ id: "feature-howl", name: "Name-howl", description: richText("It calls once with a voice the target recognises, then changes position while the table reacts.") }])
  },
  {
    id: "relic-bestiary-lantern-eel",
    kind: "bestiary",
    name: "Lantern Eel",
    description: "A small deep-water threat whose light reveals movement and hidden cost.",
    tags: ["bestiary", "aquatic", "threat", "rules-neutral"],
    profile: profile([
      field("scale", "Scale", "Profile", "Small"), field("pressure", "Pressure", "Profile", ""),
      field("weakness", "Weakness", "Reference", "its light must stay fed")
    ], [{ id: "feature-glimmer", name: "False glimmer", description: richText("A brief pulse makes one safe route look like the obvious one.") }])
  },
  { id: "relic-equipment-brasswick-lantern", kind: "equipment", name: "Brasswick lantern", description: "A hooded light with a narrow beam and a stubborn wick.", tags: ["equipment", "light", "shoreline"] },
  { id: "relic-equipment-tidemark-hook", kind: "equipment", name: "Tidemark hook", description: "A hooked tool for hauling wet rope, salvage, or a reluctant latch.", tags: ["equipment", "tool", "salvage"] },
  { id: "relic-spell-echo-thread", kind: "spell", name: "Echo thread", description: "Leave a spoken phrase in a place so it can answer once when the same danger returns.", tags: ["spell", "voice", "memory"] },
  { id: "relic-spell-siltwake", kind: "spell", name: "Siltwake", description: "Stir a settled trace into motion, revealing where something passed and what it carried.", tags: ["spell", "water", "evidence"] }
];

const normalise = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function searchMechanicsCompendium(query: string, kind?: MechanicsCompendiumKind): readonly MechanicsCompendiumEntry[] {
  const needle = normalise(query);
  return MECHANICS_COMPENDIUM.filter(entry => (!kind || entry.kind === kind) && (!needle || normalise([entry.name, entry.description, ...entry.tags].join(" ")).includes(needle)));
}

function asTemplate(entry: MechanicsCompendiumEntry): MechanicsTemplate | null {
  if (entry.kind !== "bestiary" || !entry.profile) return null;
  return { id: entry.id, name: entry.name, description: entry.description, system: entry.profile.system, variant: entry.profile.variant, tags: entry.tags, profile: entry.profile };
}

/** Applies a bestiary entry while retaining values that cannot map. */
export function applyBestiaryEntry(current: MechanicsProfile, entry: MechanicsCompendiumEntry): MechanicsProfile {
  const candidate = asTemplate(entry);
  return candidate ? adaptMechanicsProfile(current, candidate) : current;
}

/** Inserts a compendium item into the profile without creating global storage. */
export function insertMechanicsCompendiumEntry(current: MechanicsProfile, entry: MechanicsCompendiumEntry): MechanicsProfile {
  if (entry.kind === "bestiary") return applyBestiaryEntry(current, entry);
  if (entry.kind === "equipment") {
    if (current.equipment.some(item => item.id === `compendium:${entry.id}`)) return current;
    return { ...current, equipment: [...current.equipment, { id: `compendium:${entry.id}`, label: entry.name }] };
  }
  if (current.features.some(feature => feature.id === `compendium:${entry.id}`)) return current;
  return { ...current, features: [...current.features, { id: `compendium:${entry.id}`, name: entry.name, description: richText(entry.description) }] };
}
