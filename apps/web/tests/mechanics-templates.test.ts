import { describe, expect, it } from "vitest";
import { richText, type MechanicsProfile } from "@/lib/world/entity-document";
import { adaptMechanicsProfile, mechanicsTemplateFromEntity, searchMechanicsTemplates, templateMapping } from "@/lib/mechanics/templates";

const current: MechanicsProfile = {
  schemaVersion: 1,
  system: "Old rules",
  variant: "general",
  fields: [
    { id: "hp", label: "Vitality", group: "Defenses", value: 7 },
    { id: "custom", label: "Debt", group: "Campaign", value: "The ferryman remembers" }
  ],
  resources: [{ id: "stress", label: "Stress", current: 2, max: 6 }],
  features: [{ id: "old-feature", name: "Old feature", description: richText("Keep this text") }],
  equipment: [{ id: "old-item", label: "Brass token" }],
  notes: richText("Keep the GM note")
};

describe("mechanics templates", () => {
  it("searches first-party templates by name and tags", () => {
    expect(searchMechanicsTemplates("monster").map(template => template.id)).toContain("relic-adversary");
    expect(searchMechanicsTemplates("does not exist")).toHaveLength(0);
  });

  it("reports unmapped authored fields before an assignment", () => {
    const candidate = searchMechanicsTemplates("adversary")[0]!;
    const mapping = templateMapping(current, candidate);
    expect(mapping.unmatchedFields.map(field => field.id)).toContain("custom");
    expect(mapping.unmatchedResources.map(resource => resource.id)).toContain("stress");
  });

  it("adapts matching values and retains unmatched mechanics", () => {
    const candidate = searchMechanicsTemplates("character")[0]!;
    const next = adaptMechanicsProfile(current, candidate);
    expect(next.system).toBe("Generic d20");
    expect(next.fields.find(field => field.id === "hp")?.value).toBe(7);
    expect(next.fields.find(field => field.id === "custom")?.group).toBe("Previous · Campaign");
    expect(next.resources.find(resource => resource.id === "stress")?.current).toBe(2);
    expect(next.features.map(feature => feature.id)).toContain("old-feature");
    expect(next.equipment.map(item => item.id)).toContain("old-item");
  });

  it("projects a GM-authored entity as a transient reusable template", () => {
    const entity = { objectId: "entity-authored", representation: { label: "Harbour warden", mechanics: current } } as Parameters<typeof mechanicsTemplateFromEntity>[0];
    expect(mechanicsTemplateFromEntity(entity)).toMatchObject({ id: "world:entity-authored", name: "Harbour warden · GM template", profile: current });
    expect(mechanicsTemplateFromEntity({ objectId: "without-mechanics", representation: { label: "Fragment" } } as Parameters<typeof mechanicsTemplateFromEntity>[0])).toBeNull();
  });
});

it("retains distinct fields with identical labels and is stable on reapplication", () => {
  const template = searchMechanicsTemplates("character")[0]!;
  const sheet = {...current, fields:[...current.fields, {id:"reserve", label:"Vitality",group:"Spare",value:4}]};
  const next = adaptMechanicsProfile(sheet,template);
  expect(next.fields.find(f => f.id === "hp")?.value).toBe(7);
  expect(next.fields.find(f => f.id === "reserve")?.value).toBe(4);
  expect(adaptMechanicsProfile(next,template)).toEqual(next);
});
