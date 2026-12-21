import type { MechanicTemplateRecord } from "./modules";
import { richPlainText, richText, type EntitySnapshot, type MechanicsEdition, type MechanicsProfile } from "@/lib/world/entity-document";

/** A first-party mechanics starting point. The content is Relic-authored and intentionally rules-neutral. */
export type MechanicsTemplate = Readonly<{
  id: string;
  name: string;
  description: string;
  system: string;
  variant: MechanicsProfile["variant"];
  edition?: MechanicsEdition;
  tags: readonly string[];
  profile: MechanicsProfile;
}>;

const field = (id: string, label: string, group: string, value: string | number = "") => ({ id, label, group, value });
const emptyProfile = (system: string, variant: MechanicsProfile["variant"], fields: MechanicsProfile["fields"], features: MechanicsProfile["features"] = [], edition?: MechanicsEdition, resources: MechanicsProfile["resources"] = []): MechanicsProfile => ({
  schemaVersion: 1, system, variant, ...(edition ? { edition } : {}), fields, resources, features, equipment: [], notes: richText("")
});

const dndFields = (adversary = false): MechanicsProfile["fields"] => [
  field("level", adversary ? "Challenge level" : "Level", "Identity"), field("proficiency", "Proficiency bonus", "Derived"),
  field("hp", "Hit points", "Defenses"), field("ac", "Armor class", "Defenses"), field("speed", "Speed", "Movement"), field("initiative", "Initiative", "Derived"),
  field("str", "Strength", "Abilities"), field("strMod", "STR modifier", "Derived"), field("dex", "Dexterity", "Abilities"), field("dexMod", "DEX modifier", "Derived"),
  field("con", "Constitution", "Abilities"), field("conMod", "CON modifier", "Derived"), field("int", "Intelligence", "Abilities"), field("intMod", "INT modifier", "Derived"),
  field("wis", "Wisdom", "Abilities"), field("wisMod", "WIS modifier", "Derived"), field("cha", "Charisma", "Abilities"), field("chaMod", "CHA modifier", "Derived"),
  ...["str","dex","con","int","wis","cha"].flatMap(id=>[field(id+"Trained",id.toUpperCase()+" save training","Training",0),field(id+"Save",id.toUpperCase()+" save","Saves")]),
  ...(adversary ? [field("kind", "Size and type", "Identity")] : [field("class", "Class and subclass", "Identity"), field("species", "Species and background", "Identity"), field("hitDice", "Hit dice", "Defenses")]),
  field("skills", "Skills", "Reference"), field("senses", "Senses and passive perception", "Reference"), field("languages", "Languages", "Reference"), field("resistances", "Resistances and immunities", "Reference"),
  field("attacks", "Attacks", "Actions"), ...(adversary ? [field("reactions", "Reactions", "Actions"), field("legendary", "Legendary actions", "Actions")] : []), field("spells", "Spells", "Powers")
];
const pf2Fields = (adversary = false): MechanicsProfile["fields"] => [
  field("level", adversary ? "Creature level" : "Level", "Identity"), field("proficiencyRank", "Proficiency rank", "Derived"), field("proficiency", "Proficiency", "Derived"),
  field("hp", "Hit points", "Defenses"), field("ac", "Armor class", "Defenses"), field("perception", "Perception", "Defenses"), field("speed", "Speed", "Movement"), field("initiative", "Initiative", "Derived"),
  ...["str","dex","con","int","wis","cha"].map(id=>field(id,id.toUpperCase()+" modifier","Abilities")),
  ...["fortitude","reflex","will","perception"].map(id=>field(id+"Rank",id[0]!.toUpperCase()+id.slice(1)+" training","Training",0)),
  field("fortitude", "Fortitude", "Saves"), field("reflex", "Reflex", "Saves"), field("will", "Will", "Saves"),
  ...(adversary ? [field("traits", "Size, rarity and traits", "Identity")] : [field("class", "Class", "Identity"), field("ancestry", "Ancestry, heritage and background", "Identity"), field("classDc", "Class DC", "Defenses")]),
  field("skills", "Skills", "Reference"), field("senses", "Senses", "Reference"), field("languages", "Languages", "Reference"), field("resistances", adversary ? "Immunities, resistances and weaknesses" : "Resistances", "Reference"),
  field("actions", adversary ? "Strikes and actions" : "Actions", "Actions"), ...(adversary ? [field("reactions", "Reactions", "Actions")] : []), field("spells", "Spells", "Powers")
];
const rulesFeatures = (edition: MechanicsEdition) => [{ id: `${edition}:actions`, name: edition === "pf2e-remaster" ? "Three-action economy" : "Action economy", description: richText(edition === "pf2e-remaster" ? "Record actions, reactions, and free actions with their table-facing traits." : "Record actions, bonus actions, and reactions with their timing and usage.") }];

/** Original starter sheets. They provide structure and prompts, not imported game text. */
const editions = ["dnd5e-2014", "dnd5e-2024", "pf2e-remaster"] as const;
export const MECHANICS_TEMPLATES: readonly MechanicsTemplate[] = [
  ...editions.flatMap(edition => (["pc", "adversary"] as const).map(variant => {
    const pf = edition === "pf2e-remaster";
    const system = pf ? "Pathfinder 2e Remaster" : "D&D 5e " + edition.slice(-4);
    const adversary = variant === "adversary";
    return {
      id: edition + "-" + variant, edition, system, variant,
      name: system + (adversary ? " · Adversary" : " · Player"),
      description: "Editable test sheet with calculated modifiers and proficiency.",
      tags: [edition, variant, pf ? "PF2e" : "D&D"],
      profile: emptyProfile(system, variant, pf ? pf2Fields(adversary) : dndFields(adversary),
        rulesFeatures(edition), edition)
    };
  })),
  {
    id: "relic-character",
    name: "Character · core d20",
    description: "A flexible character sheet for level, defenses, abilities, and a few table-facing prompts.",
    system: "Generic d20",
    variant: "pc",
    tags: ["character", "player", "d20", "core"],
    profile: emptyProfile("Generic d20", "pc", [
      field("level", "Level", "Identity"), field("role", "Role", "Identity"), field("hp", "Vitality", "Defenses"), field("ac", "Guard", "Defenses"),
      field("str", "Might", "Abilities"), field("dex", "Agility", "Abilities"), field("con", "Endurance", "Abilities"),
      field("int", "Reason", "Abilities"), field("wis", "Awareness", "Abilities"), field("cha", "Presence", "Abilities"),
      field("skills", "Skills", "Reference"), field("languages", "Languages", "Reference")
    ], [{ id: "relic-signature", name: "Signature move", description: richText("What does this character do that changes the shape of a scene?") }])
  },
  {
    id: "relic-adversary",
    name: "Adversary · encounter frame",
    description: "A compact opponent sheet for defenses, a threat track, actions, and a reveal.",
    system: "Generic d20",
    variant: "adversary",
    tags: ["monster", "adversary", "encounter", "d20"],
    profile: emptyProfile("Generic d20", "adversary", [
      field("category", "Category", "Profile"), field("guard", "Guard", "Defenses"), field("speed", "Speed", "Movement"),
      field("might", "Might", "Abilities"), field("agility", "Agility", "Abilities"), field("awareness", "Awareness", "Abilities"),
      field("resistances", "Resistances", "Reference"), field("senses", "Senses", "Reference"), field("actions", "Actions", "Actions")
    ], [
      { id: "relic-tell", name: "Opening tell", description: richText("What does the table notice before the adversary commits? ") },
      { id: "feature-2", name: "Escalation", description: richText("What changes when the pressure track turns? ") }
    ])
  },
  {
    id: "relic-threat",
    name: "Threat · no fixed ruleset",
    description: "A rules-neutral frame for a creature or hazard when its exact system is still undecided.",
    system: "Rules-neutral",
    variant: "npc",
    tags: ["monster", "threat", "hazard", "system-neutral"],
    profile: emptyProfile("Rules-neutral", "npc", [
      field("scale", "Scale", "Profile"), field("pressure", "Pressure", "Profile"), field("weakness", "Weakness", "Reference"),
      field("signs", "Signs", "Reference"), field("response", "Response", "Actions")
    ], [{ id: "relic-complication", name: "Complication", description: richText("What gets worse if nobody responds? ") }])
  }
];

const PROMPTS = new Set(MECHANICS_TEMPLATES.flatMap(template => template.profile.features.map(feature => richPlainText(feature.description).trim())));
/** A starting sheet's own question, which nobody has answered yet. It helps while writing and is never content. */
export const unanswered = (feature: MechanicsProfile["features"][number]) => PROMPTS.has(richPlainText(feature.description).trim());

const normalise = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function searchMechanicsTemplates(query: string, templates: readonly MechanicsTemplate[] = MECHANICS_TEMPLATES): readonly MechanicsTemplate[] {
  const needle = normalise(query);
  if (!needle) return templates;
  return templates.filter(template => normalise([template.name, template.description, template.system, ...template.tags].join(" ")).includes(needle));
}

/** Projects an existing GM-authored entity into a reusable mechanics template.
 * The entity remains the source of truth; this is a transient builder option,
 * not a second template record or global library entry.
 */
export function mechanicsTemplateFromEntity(entity: EntitySnapshot): MechanicsTemplate | null {
  const profile = entity.representation?.mechanics;
  if (!profile) return null;
  const label = entity.representation.label?.trim() || "Untitled entity";
  return {
    id: `world:${entity.objectId}`,
    name: `${label} · GM template`,
    description: `Reuse the mechanics authored on ${label}. Existing values map by field identity.`,
    system: profile.system,
    variant: profile.variant,
    tags: ["gm-authored", "world entity", profile.variant, profile.system],
    profile
  };
}

/** A layout the GM built in Settings, offered beside Relic's own. */
export function savedMechanicsTemplate(record: MechanicTemplateRecord): MechanicsTemplate {
  return { id: `saved:${record.id}`, name: record.name, description: "Your template.", system: record.profile.system, variant: record.profile.variant, ...(record.profile.edition ? { edition: record.profile.edition } : {}), tags: ["your template", record.profile.variant, record.profile.system], profile: record.profile };
}

export type TemplateMapping = Readonly<{
  unmatchedFields: readonly MechanicsProfile["fields"][number][];
  unmatchedResources: readonly MechanicsProfile["resources"][number][];
}>;

// Consume each source once. Reserve exact identities before matching labels, so
// two fields named "Level" cannot overwrite one another during adaptation.
function matchRows<T extends { id: string; label: string }>(source: readonly T[], target: readonly T[]) {
  const unused = new Set(source);
  const matches = target.map(row => {
    const exact = source.find(candidate => candidate.id === row.id);
    if (exact) unused.delete(exact);
    return exact;
  });
  target.forEach((row, index) => {
    if (matches[index] || !normalise(row.label)) return;
    const match = [...unused].find(candidate => normalise(candidate.label) === normalise(row.label));
    if (match) { matches[index] = match; unused.delete(match); }
  });
  return { matches, remaining: [...unused] };
}

export function templateMapping(current: MechanicsProfile, next: MechanicsTemplate): TemplateMapping {
  return {
    unmatchedFields: matchRows(current.fields, next.profile.fields).remaining,
    unmatchedResources: matchRows(current.resources, next.profile.resources).remaining
  };
}

function mergeById<T extends {id: string}>(existing: readonly T[], additions: readonly T[]) {
  const rows = new Map(existing.map(row => [row.id, row]));
  for (const row of additions) if (!rows.has(row.id)) rows.set(row.id, row);
  return [...rows.values()];
}

export function adaptMechanicsProfile(current: MechanicsProfile, next: MechanicsTemplate): MechanicsProfile {
  const fields = matchRows(current.fields, next.profile.fields);
  const resources = matchRows(current.resources, next.profile.resources);
  return {
    ...next.profile,
    fields: [
      ...next.profile.fields.map((field, i) => ({ ...field, value: fields.matches[i]?.value ?? field.value })),
      ...fields.remaining.map(field => ({ ...field, group: field.group.startsWith("Previous · ") ? field.group : `Previous · ${field.group}` }))
    ],
    resources: [...next.profile.resources.map((resource, i) => {
      const existing = resources.matches[i];
      return existing ? { ...resource, current: existing.current, max: existing.max } : resource;
    }), ...resources.remaining],
    features: mergeById(current.features, next.profile.features),
    equipment: mergeById(current.equipment, next.profile.equipment),
    notes: current.notes
  };
}
