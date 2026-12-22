// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import type { Sql } from "postgres";
import { closeDb, db } from "@/lib/world/db";
import { createWorld } from "@/lib/world/world-access";
import { richText, validMechanicsProfile, type MechanicsProfile } from "@/lib/world/entity-document";
import { addModule, editModule, moveModule, removeModule, sampleProfile, splitByModule, summaryVitals, withModules } from "@/lib/mechanics/modules";
import { adaptMechanicsProfile, MECHANICS_TEMPLATES, savedMechanicsTemplate } from "@/lib/mechanics/templates";
import { changeTemplate, readTemplates, type TemplateCommand } from "@/lib/mechanics/template-store";
import { MEMORY_REPOSITORY } from "./support";

afterAll(closeDb);
const blank: MechanicsProfile = { schemaVersion: 1, system: "", variant: "general", fields: [], resources: [], features: [], equipment: [], notes: richText(""), modules: [] };
const ids = () => { let n = 0; return () => `id-${++n}`; };

describe("the template grid", () => {
  it("adds, renames, reorders and removes sections with the values they hold", () => {
    const id = ids();
    let profile = addModule(addModule(addModule(blank, "number", id), "abilities", id), "track", id, 0);
    expect(profile.modules!.map(item => item.kind)).toEqual(["track", "number", "abilities"]);
    const number = profile.modules![1]!;
    profile = editModule(profile, number.id, { label: "Armor class", width: "half", summary: true });
    expect(profile.fields.find(field => field.id === number.items[0])!.label).toBe("Armor class");
    profile = moveModule(profile, number.id, 0);
    expect(profile.modules![0]!.id).toBe(number.id);
    expect(validMechanicsProfile(profile)).toBe(true);
    profile = removeModule(profile, profile.modules!.find(item => item.kind === "abilities")!.id);
    expect(profile.fields.map(field => field.label)).toEqual(["Armor class"]);
    expect(profile.resources).toHaveLength(1);
  });

  it("shows at most four values on the card", () => {
    const id = ids();
    let profile = blank;
    for (let index = 0; index < 5; index++) profile = addModule(profile, "number", id);
    for (const module of profile.modules!) profile = editModule(profile, module.id, { summary: true });
    expect(profile.modules!.filter(item => item.summary)).toHaveLength(4);
    expect(summaryVitals(profile)).toHaveLength(4);
  });

  it("lays every built-in template out without losing or repeating a value", () => {
    for (const template of MECHANICS_TEMPLATES) {
      const laid = withModules(template.profile, randomUUID);
      const held = laid.modules!.flatMap(item => item.items);
      expect(new Set(held).size, template.name).toBe(held.length);
      expect(held.length, template.name).toBe(laid.fields.length + laid.resources.length + laid.features.length);
      expect(validMechanicsProfile(laid), template.name).toBe(true);
      expect(validMechanicsProfile(sampleProfile(laid)), template.name).toBe(true);
    }
  });

  it("keeps values the new layout has no place for", () => {
    const id = ids(), sheet = { ...blank, modules: undefined, fields: [{ id: "luck", label: "Luck", group: "Statistics", value: 7 }] };
    const profile = editModule(addModule(blank, "number", id), "id-2", { label: "Armor class" });
    const next = adaptMechanicsProfile(sheet, savedMechanicsTemplate({ id: "t", name: "Mine", version: 1, profile }));
    const { modules, rest } = splitByModule(next);
    expect(modules).toHaveLength(1);
    expect(rest.fields).toEqual([expect.objectContaining({ label: "Luck", value: 7 })]);
  });
});

it.skipIf(MEMORY_REPOSITORY)("saves templates per world and refuses a stale edit", async () => {
  const sql = db();
  const world = await createWorld(sql, randomBytes(32).toString("hex"), "Ember"), other = await createWorld(sql, randomBytes(32).toString("hex"), "Other");
  const run = (command: TemplateCommand, scope: string = world) => sql.begin(tx => changeTemplate(tx as unknown as Sql, scope, command));
  const id = randomUUID(), profile = addModule(blank, "track", randomUUID);
  await run({ type: "save", id, version: null, name: "  Harbour d20 ", profile });
  expect(await readTemplates(sql, world)).toEqual([{ id, name: "Harbour d20", version: 1, profile: JSON.parse(JSON.stringify(profile)) }]);
  expect(await readTemplates(sql, other)).toEqual([]);
  await run({ type: "save", id, version: 1, name: "Harbour", profile });
  await expect(run({ type: "save", id, version: 1, name: "Stale", profile })).rejects.toThrow("changed somewhere else");
  await expect(run({ type: "remove", id, version: 2 }, other)).rejects.toThrow();
  await expect(run({ type: "save", id: randomUUID(), version: null, name: " ", profile })).rejects.toThrow("name");
  await expect(run({ type: "save", id: randomUUID(), version: null, name: "Bad", profile: { ...profile, modules: [{ kind: "script" }] } as unknown as MechanicsProfile })).rejects.toThrow();
  await run({ type: "remove", id, version: 2 });
  expect(await readTemplates(sql, world)).toEqual([]);
});
