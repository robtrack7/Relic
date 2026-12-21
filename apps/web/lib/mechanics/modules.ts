import { richText, type MechanicsModule, type MechanicsProfile } from "@/lib/world/entity-document";
import { statBlockLayout, type StatVital } from "@/lib/world/mechanics-presentation";
import { calculateMechanicsProfile } from "./calculations";

/**
 * The Template Builder's grid (MEC-004): modules snap to full, half or third
 * width and point at the profile's own fields, resources and features. A
 * profile without modules keeps the ruleset's standard layout, so sheets made
 * before templates had a grid read exactly as they did.
 */
export type ModuleKind = MechanicsModule["kind"];
export type ModuleWidth = MechanicsModule["width"];
export type MechanicTemplateRecord = Readonly<{ id: string; name: string; version: number; profile: MechanicsProfile }>;

/** What the GM can add, in the design's order. */
export const MODULE_PALETTE: readonly Readonly<{ kind: ModuleKind; label: string; hint: string; width: ModuleWidth }>[] = [
  { kind: "number", label: "Number", hint: "Armor class, speed, level", width: "third" },
  { kind: "text", label: "Text", hint: "Senses, languages, skills", width: "full" },
  { kind: "dice", label: "Dice", hint: "Hit dice, a damage roll", width: "third" },
  { kind: "abilities", label: "Ability row", hint: "Two to eight scores side by side", width: "full" },
  { kind: "track", label: "Track", hint: "Hit points, stress, spell slots", width: "half" },
  { kind: "actions", label: "Action list", hint: "What it does on its turn", width: "full" },
  { kind: "spells", label: "Spell list", hint: "Spells and their levels", width: "full" },
  { kind: "conditions", label: "Condition set", hint: "Conditions in effect", width: "full" }
];

/** The summary line has room for four values. */
export const SUMMARY_LIMIT = 4;
const SUMMARISABLE = new Set<ModuleKind>(["number", "text", "dice", "track"]);
export const canSummarise = (module: MechanicsModule) => SUMMARISABLE.has(module.kind) && module.items.length === 1;

const NAMES: Readonly<Record<ModuleKind, string>> = { number: "New number", text: "New text", dice: "Hit dice", abilities: "Abilities", fields: "Statistics", track: "New track", actions: "Actions", spells: "Spells", conditions: "Conditions" };
const DEFAULT_ABILITIES = ["Strength", "Dexterity", "Constitution", "Intelligence", "Wisdom", "Charisma"];

export function addModule(profile: MechanicsProfile, kind: ModuleKind, newId: () => string, at = profile.modules?.length ?? 0): MechanicsProfile {
  const label = NAMES[kind], id = newId();
  const width = MODULE_PALETTE.find(item => item.kind === kind)?.width ?? "full";
  let { fields, resources, features } = profile;
  let items = [id];
  if (kind === "abilities") {
    const row = DEFAULT_ABILITIES.map(name => ({ id: newId(), label: name, group: "Abilities", value: 0 }));
    fields = [...fields, ...row];
    items = row.map(field => field.id);
  } else if (kind === "track") resources = [...resources, { id, label, current: null, max: null }];
  else if (kind === "actions" || kind === "spells") features = [...features, { id, name: label, description: richText("") }];
  else fields = [...fields, { id, label, group: "Statistics", value: kind === "number" ? 0 : "" }];
  const modules = [...(profile.modules ?? [])];
  modules.splice(at, 0, { id: newId(), kind, label, width, items });
  return { ...profile, fields, resources, features, modules };
}

/** Takes the module and the values only it was holding. */
export function removeModule(profile: MechanicsProfile, moduleId: string): MechanicsProfile {
  const modules = (profile.modules ?? []).filter(module => module.id !== moduleId);
  const gone = new Set(profile.modules?.find(module => module.id === moduleId)?.items);
  for (const module of modules) for (const item of module.items) gone.delete(item);
  return { ...profile, modules, ...without(profile, gone) };
}

export function moveModule(profile: MechanicsProfile, moduleId: string, to: number): MechanicsProfile {
  const modules = [...(profile.modules ?? [])], from = modules.findIndex(module => module.id === moduleId);
  if (from < 0) return profile;
  const [moved] = modules.splice(from, 1);
  modules.splice(Math.max(0, Math.min(modules.length, to)), 0, moved!);
  return { ...profile, modules };
}

/** A module's own settings. A single value carries its module's name, so there is one label to edit. */
export function editModule(profile: MechanicsProfile, moduleId: string, patch: Partial<Pick<MechanicsModule, "label" | "width" | "summary">>): MechanicsProfile {
  const module = profile.modules?.find(item => item.id === moduleId);
  if (!module) return profile;
  if (patch.summary && !module.summary && (profile.modules ?? []).filter(item => item.summary).length >= SUMMARY_LIMIT) return profile;
  const next = { ...profile, modules: profile.modules!.map(item => item.id === moduleId ? { ...item, ...patch } : item) };
  return patch.label !== undefined && module.items.length === 1 && module.kind !== "abilities" && module.kind !== "fields" ? renameItem(next, module.items[0]!, patch.label) : next;
}

export function renameItem(profile: MechanicsProfile, itemId: string, label: string): MechanicsProfile {
  return {
    ...profile,
    fields: profile.fields.map(field => field.id === itemId ? { ...field, label } : field),
    resources: profile.resources.map(resource => resource.id === itemId ? { ...resource, label } : resource),
    features: profile.features.map(feature => feature.id === itemId ? { ...feature, name: label } : feature)
  };
}

/** Ability rows and field groups hold several values. */
export function addItem(profile: MechanicsProfile, moduleId: string, newId: () => string): MechanicsProfile {
  const id = newId(), module = profile.modules?.find(item => item.id === moduleId);
  if (!module) return profile;
  return {
    ...profile,
    fields: [...profile.fields, { id, label: module.kind === "abilities" ? "New ability" : "New field", group: module.kind === "abilities" ? "Abilities" : module.label, value: module.kind === "abilities" ? 0 : "" }],
    modules: profile.modules!.map(item => item.id === moduleId ? { ...item, items: [...item.items, id] } : item)
  };
}

export function removeItem(profile: MechanicsProfile, moduleId: string, itemId: string): MechanicsProfile {
  return { ...profile, ...without(profile, new Set([itemId])), modules: (profile.modules ?? []).map(item => item.id === moduleId ? { ...item, items: item.items.filter(id => id !== itemId) } : item) };
}

const without = (profile: MechanicsProfile, gone: ReadonlySet<string>) => ({
  fields: profile.fields.filter(field => !gone.has(field.id)),
  resources: profile.resources.filter(resource => !gone.has(resource.id)),
  features: profile.features.filter(feature => !gone.has(feature.id)),
  ...(profile.overrides ? { overrides: profile.overrides.filter(override => !gone.has(override.fieldId)) } : {})
});

/** Lays an existing template out on the grid, in the order its sheet already reads. */
export function withModules(profile: MechanicsProfile, newId: () => string): MechanicsProfile {
  if (profile.modules) return profile;
  const { vitals, attributes, groups } = statBlockLayout(profile, { includeEmpty: true });
  const modules: MechanicsModule[] = [
    ...vitals.map((vital, index): MechanicsModule => {
      const item = vital.kind === "field" ? vital.field : vital.resource;
      return { id: newId(), kind: vital.kind === "field" ? "number" : "track", label: item.label, width: "third", items: [item.id], ...(index < SUMMARY_LIMIT ? { summary: true } : {}) };
    }),
    ...(attributes.length ? [{ id: newId(), kind: "abilities", label: "Abilities", width: "full", items: attributes.map(item => item.field.id) } as const] : []),
    ...groups.map((group): MechanicsModule => group.fields.length === 1
      ? { id: newId(), kind: "text", label: group.fields[0]!.label, width: "full", items: [group.fields[0]!.id] }
      : { id: newId(), kind: "fields", label: group.label || "Statistics", width: "full", items: group.fields.map(field => field.id) }),
    ...profile.features.map((feature): MechanicsModule => ({ id: newId(), kind: /spell/i.test(feature.name) ? "spells" : "actions", label: feature.name, width: "full", items: [feature.id] }))
  ];
  return { ...profile, modules };
}

const only = (profile: MechanicsProfile, ids: ReadonlySet<string>): MechanicsProfile => ({
  ...profile, equipment: [], notes: richText(""),
  fields: profile.fields.filter(field => ids.has(field.id)),
  resources: profile.resources.filter(resource => ids.has(resource.id)),
  features: profile.features.filter(feature => ids.has(feature.id))
});

/** Everything a module holds, and everything no module does. Nothing on a sheet is ever dropped by its layout. */
export function splitByModule(profile: MechanicsProfile): Readonly<{ modules: readonly Readonly<{ module: MechanicsModule; part: MechanicsProfile }>[]; rest: MechanicsProfile }> {
  if (!profile.modules?.length) return { modules: [], rest: profile };
  const held = new Set(profile.modules.flatMap(module => module.items));
  return {
    modules: profile.modules.map(module => ({ module, part: only(profile, new Set(module.items)) })),
    rest: { ...profile, ...without(profile, held) }
  };
}

const SAMPLES: readonly (readonly [RegExp, string | number])[] = [
  [/^(ac|armou?r class|armou?r|defen[cs]e|evasion)$/i, 15], [/^(hp|hit points)$/i, 27], [/speed|move/i, "30 ft."], [/initiative/i, 2],
  [/trained/i, 1], [/rank/i, 2], [/level|challenge/i, 3], [/sense/i, "darkvision 60 ft."], [/language/i, "Common, Old Coastal"], [/skill/i, "Perception +4, Stealth +6"], [/condition/i, "Poisoned"], [/dice|damage/i, "1d8 + 3"]
];

/** Example values for the preview only. They are never saved with the template. */
export function sampleProfile(profile: MechanicsProfile): MechanicsProfile {
  const abilities = new Set(statBlockLayout(profile, { includeEmpty: true }).attributes.map(item => item.field.id));
  const kinds = new Map(profile.modules?.flatMap(module => module.items.map(id => [id, module.kind] as const)));
  // Pathfinder records modifiers where D&D records scores.
  const scores = profile.edition === "pf2e-remaster" ? [4, 2, 3, 0, 1, -1] : [16, 14, 13, 10, 12, 8];
  let ability = 0;
  return calculateMechanicsProfile({
    ...profile,
    fields: profile.fields.map(field => {
      if (field.value !== "" && field.value !== 0) return field;
      if (abilities.has(field.id) || kinds.get(field.id) === "abilities") return { ...field, value: scores[ability++ % scores.length]! };
      if (kinds.get(field.id) === "dice") return { ...field, value: "3d8" };
      const known = SAMPLES.find(([pattern]) => pattern.test(field.label));
      return { ...field, value: known ? known[1] : field.value === 0 || kinds.get(field.id) === "number" ? 3 : "Example" };
    }),
    resources: profile.resources.map(resource => resource.max === null && resource.current === null ? { ...resource, current: 21, max: 27 } : resource),
    features: profile.features.map(feature => ({ ...feature, description: kinds.get(feature.id) === "spells"
      ? richText("**1st** cure wounds, hunter's mark. **2nd** silence.")
      : richText("**Hand Bell.** +5 to hit, reach 5 ft. 1d6 + 3 bludgeoning.\n\n**Multiattack.** Two attacks with its hand bell.") }))
  });
}

/** The template's own choice of summary values, or the ruleset's when it has made none. */
export function summaryVitals(profile: MechanicsProfile): readonly StatVital[] {
  const chosen = (profile.modules ?? []).filter(module => module.summary).flatMap(module => module.items);
  if (!chosen.length) return statBlockLayout(profile).vitals;
  return chosen.flatMap((id): StatVital[] => {
    const resource = profile.resources.find(item => item.id === id);
    if (resource) return resource.current === null && resource.max === null ? [] : [{ kind: "resource", resource }];
    const field = profile.fields.find(item => item.id === id);
    return field && String(field.value).trim() !== "" ? [{ kind: "field", field }] : [];
  });
}
