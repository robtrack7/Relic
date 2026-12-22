import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MechanicsStatBlock } from "@/components/entities/mechanics-stat-block";
import { patchSheet } from "@/lib/librarian/builder";
import { calculateMechanicsProfile } from "@/lib/mechanics/calculations";
import { MECHANICS_TEMPLATES, savedMechanicsTemplate } from "@/lib/mechanics/templates";
import { statLabel } from "@/lib/world/mechanics-presentation";
import { encounterReference } from "@/lib/world/encounter-reference";
import { richText, validMechanicsProfile, type EntitySnapshot } from "@/lib/world/entity-document";

afterEach(cleanup);

const sheet = (id: string) => MECHANICS_TEMPLATES.find(template => template.id === id)!.profile;
const someone = (mechanics = sheet("pf2e-remaster-pc")) => ({ representation: { mechanics } }) as unknown as EntitySnapshot;

describe("every starting sheet", () => {
  for (const template of MECHANICS_TEMPLATES) it(`${template.name} is sound and reads cleanly while blank`, () => {
    expect(validMechanicsProfile(template.profile)).toBe(true);
    expect(new Set(template.profile.fields.map(field => field.id)).size).toBe(template.profile.fields.length);
    expect(template.profile.fields.filter(field => /\(0/.test(field.label))).toEqual([]);
    const { container } = render(<MechanicsStatBlock profile={template.profile} depth="builder" foldEmpty onChange={() => undefined}/>);
    expect(container.querySelector("select[aria-label$=training]")).toBeNull();
    expect(screen.getByRole("button", { name: /^Fill in \d+ empty lines$/ })).toBeTruthy();
    cleanup();
    render(<MechanicsStatBlock profile={template.profile} depth="card"/>);
    expect(screen.queryByText(/training/i)).toBeNull();
  });
});

describe("a sheet in Focus", () => {
  it("opens its empty lines on request and offers training as words", async () => {
    const user = userEvent.setup(), onChange = vi.fn();
    render(<MechanicsStatBlock profile={sheet("pf2e-remaster-pc")} depth="builder" foldEmpty onChange={onChange}/>);
    await user.click(screen.getByRole("button", { name: /^Fill in/ }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Fortitude training" }), "Expert");
    expect(onChange.mock.lastCall![0].fields.find((field: { id: string }) => field.id === "fortitudeRank").value).toBe(4);
  });

  it("opens rules text for writing when it is clicked, or from the keyboard", async () => {
    const user = userEvent.setup();
    const profile = { ...sheet("relic-character"), features: [{ id: "a", name: "Bridgekeeper", description: richText("Halts the traffic.") }] };
    const { unmount } = render(<MechanicsStatBlock profile={profile} depth="builder" onChange={() => undefined}/>);
    await user.click(screen.getByText("Halts the traffic."));
    expect(screen.getByRole("textbox", { name: /Bridgekeeper/ })).toBeTruthy();
    unmount();
    render(<MechanicsStatBlock profile={profile} depth="builder" onChange={() => undefined}/>);
    screen.getByRole("button", { name: "Edit text: Bridgekeeper" }).focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("textbox", { name: /Bridgekeeper/ })).toBeTruthy();
  });

  it("reads an older sheet's labels without their number scale", () => {
    expect(statLabel("fortitude rank (0/2/4/6/8)")).toBe("Fortitude rank");
    expect(statLabel("STR trained (0/1)")).toBe("STR trained");
    expect(statLabel("Armor class")).toBe("Armor class");
  });
});

describe("running from a sheet", () => {
  it("shows the actions kept as lines, and never a question nobody answered", () => {
    const profile = sheet("pf2e-remaster-adversary");
    const filled = { ...profile, fields: profile.fields.map(field => field.id === "actions" ? { ...field, value: "Hooked spear +9, 1d8+4" } : field.id === "ac" ? { ...field, value: 18 } : field) };
    expect(encounterReference(filled, null).turn).toEqual([{ name: "Strikes and actions", rest: "Hooked spear +9, 1d8+4" }]);
    expect(encounterReference(sheet("relic-adversary"), null).turn).toEqual([]);
  });
  it("falls back to what the character can do, and keeps unanswered prompts out of Focus", () => {
    const profile = { ...sheet("relic-character"), features: [...sheet("relic-character").features, { id: "a", name: "Old Campaigner", description: richText("Reads an ambush.") }] };
    expect(encounterReference(profile, null).turn).toEqual([{ name: "Old Campaigner", rest: "Reads an ambush." }]);
    render(<MechanicsStatBlock profile={profile} depth="builder" foldEmpty onChange={() => undefined}/>);
    expect(screen.queryByText(/changes the shape of a scene/)).toBeNull();
    expect(screen.getByText("Reads an ambush.")).toBeTruthy();
  });
});

describe("the Librarian filling a sheet", () => {
  it("takes training as a word and calculates from it", () => {
    const next = patchSheet(someone(), { fields: [{ label: "Level", value: 3 }, { label: "CON modifier", value: 2 }, { label: "fortitude training", value: "expert" }] });
    expect(next.fields.find(field => field.id === "fortitudeRank")!.value).toBe(4);
    expect(next.fields.find(field => field.id === "fortitude")!.value).toBe(9);
    expect(calculateMechanicsProfile(next)).toEqual(next);
    expect(() => patchSheet(someone(), { fields: [{ label: "Fortitude training", value: "superb" }] })).toThrow(/one of untrained, trained/);
  });

  it("uses a template the GM built, by name, and says what exists when the name is wrong", () => {
    const own = [savedMechanicsTemplate({ id: "1", name: "Harbour d20", version: 1, profile: { ...sheet("relic-threat"), system: "Harbour" } })];
    expect(patchSheet(someone(sheet("relic-character")), { template: "harbour D20" }, own).system).toBe("Harbour");
    expect(() => patchSheet(someone(), { template: "Nope" }, own)).toThrow(/Harbour d20/);
  });
});
