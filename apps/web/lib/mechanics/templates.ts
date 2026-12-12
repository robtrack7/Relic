import { richText, type EntitySnapshot, type MechanicsProfile } from "@/lib/world/entity-document";

/** A first-party mechanics starting point. The content is Relic-authored and intentionally rules-neutral. */
export type MechanicsTemplate = Readonly<{
  id: string;
  name: string;
  description: string;
  system: string;
  variant: MechanicsProfile["variant"];
  tags: readonly string[];
  profile: MechanicsProfile;
}>;

const field = (id: string, label: string, group: string, value: string | number = "") => ({ id, label, group, value });
const emptyProfile = (system: string, variant: MechanicsProfile["variant"], fields: MechanicsProfile["fields"], features: MechanicsProfile["features"] = []): MechanicsProfile => ({
  schemaVersion: 1, system, variant, fields, resources: [], features, equipment: [], notes: richText("")
});

/** Original starter sheets. They provide structure and prompts, not imported game text. */
export const MECHANICS_TEMPLATES: readonly MechanicsTemplate[] = [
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
    ], [{ id: "feature-1", name: "Signature move", description: richText("What does this character do that changes the shape of a scene?") }])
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
      { id: "feature-1", name: "Opening tell", description: richText("What does the table notice before the adversary commits? ") },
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
    ], [{ id: "feature-1", name: "Complication", description: richText("What gets worse if nobody responds? ") }])
  }
];

const normalise = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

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

export type TemplateMapping = Readonly<{
  unmatchedFields: readonly MechanicsProfile["fields"][number][];
  unmatchedResources: readonly MechanicsProfile["resources"][number][];
}>;

const matchKey = (id: string, label: string) => `${normalise(id)}|${normalise(label)}`;

/** Finds data that cannot be mapped by stable id or label before a template is applied. */
export function templateMapping(current: MechanicsProfile, next: MechanicsTemplate): TemplateMapping {
  const targetFields = new Set(next.profile.fields.flatMap(field => [matchKey(field.id, field.label), normalise(field.id), normalise(field.label)]));
  const targetResources = new Set(next.profile.resources.flatMap(resource => [matchKey(resource.id, resource.label), normalise(resource.id), normalise(resource.label)]));
  return {
    unmatchedFields: current.fields.filter(field => !targetFields.has(matchKey(field.id, field.label)) && !targetFields.has(normalise(field.id)) && !targetFields.has(normalise(field.label))),
    unmatchedResources: current.resources.filter(resource => !targetResources.has(matchKey(resource.id, resource.label)) && !targetResources.has(normalise(resource.id)) && !targetResources.has(normalise(resource.label)))
  };
}

/** Applies a template while retaining unmatched authored data at the end of the sheet. */
export function adaptMechanicsProfile(current: MechanicsProfile, next: MechanicsTemplate): MechanicsProfile {
  const byField = new Map(current.fields.flatMap(field => [[normalise(field.id), field], [normalise(field.label), field]]));
  const byResource = new Map(current.resources.flatMap(resource => [[normalise(resource.id), resource], [normalise(resource.label), resource]]));
  const fields = next.profile.fields.map(field => {
    const existing = byField.get(normalise(field.id)) ?? byField.get(normalise(field.label));
    return existing ? { ...field, value: existing.value } : { ...field };
  });
  const resources = next.profile.resources.map(resource => {
    const existing = byResource.get(normalise(resource.id)) ?? byResource.get(normalise(resource.label));
    return existing ? { ...resource, current: existing.current, max: existing.max } : { ...resource };
  });
  const mapping = templateMapping(current, next);
  return {
    ...next.profile,
    fields: [...fields, ...mapping.unmatchedFields.map(field => ({ ...field, group: `Previous · ${field.group}` }))],
    resources: [...resources, ...mapping.unmatchedResources],
    features: [...next.profile.features, ...current.features],
    equipment: [...current.equipment],
    notes: current.notes
  };
}
