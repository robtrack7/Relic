import { expect, it } from "vitest";
import { mentionsOf } from "@/lib/world/mentions";

const names = [{ id: "arch", name: "The Leaning Stair", kind: "place" }, { id: "sch", name: "Ferrin Holt", kind: "character" }, { id: "keep", name: "Lamp Wardens", kind: "faction" }, { id: "salt", name: "Salt", kind: "item" },
  { id: "m1", name: "Mara Venn", kind: "character" }, { id: "m2", name: "Mara Oake", kind: "character" }, { id: "elder", name: "Miller’s Landing", kind: "place" }, { id: "ford", name: "The ford", kind: "place" }, { id: "t1", name: "The Tower", kind: "place" }, { id: "t2", name: "Tower", kind: "place" }];
const find = mentionsOf(names), links = (text: string, self?: string) => find(text, self).flatMap(p => typeof p === "string" ? [] : [`${p.text}>${p.id}`]);

it("finds names in ordinary writing, and puts the text back exactly as it was", () => {
  const text = "Under the leaning stair, Ferrin’s offer reaches the Lamp Wardens of Miller's Landing.";
  expect(links(text)).toEqual(["leaning stair>arch", "Ferrin>sch", "Lamp Wardens>keep", "Miller's Landing>elder"]);
  expect(find(text).map(p => typeof p === "string" ? p : p.text).join("")).toBe(text);
});
it("leaves alone what could be somebody or something else", () => {
  expect(links("They trade salt. Salt is dear. Saltworks close.")).toEqual(["Salt>salt"]);
  expect(links("Mara waits. Mara Oake doesn’t.")).toEqual(["Mara Oake>m2"]);
  expect(links("The Tower falls.")).toEqual([]);
  expect(links("They ford the river at the ford.")).toEqual(["the ford>ford"]);
  expect(links("Ferrin Holt waits by the stair.", "sch")).toEqual([]);
  expect(mentionsOf([])("Nobody here.")).toEqual(["Nobody here."]);
});
