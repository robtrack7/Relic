import { describe, expect, it } from "vitest";
import { hasReturned, noteMove, waysFrom, type Place } from "@/lib/desk/places";

const place = (id: string, world = "w"): Place => ({ id, name: `The ${id}`, world });
const entries = (...keys: string[]) => keys.map(key => ({ key, url: `http://x/${key}?a=1` }));

describe("arriving by Back", () => {
  it("is said once, and only of a page gone back or forward to", () => {
    noteMove("push"); expect(hasReturned()).toBe(false);
    noteMove("traverse"); expect(hasReturned()).toBe(true); expect(hasReturned()).toBe(false);
  });
});
describe("where Back and Forward lead", () => {
  it("goes through what was seen, nearest first", () => {
    const ways = waysFrom(entries("a", "b", "c", "d"), 2, { a: place("desk"), b: place("scene"), c: place("board"), d: place("saga") }, place("board"));
    expect(ways.back.map(s => s.id)).toEqual(["scene", "desk"]);
    expect(ways.forward.map(s => [s.id, s.key, s.path])).toEqual([["saga", "d", "/d"]]);
  });
  it("counts the same place twice in a row once, and keeps it when something came between", () => {
    const called = { a: place("scene"), b: place("desk"), c: place("desk"), d: place("scene"), e: place("scene") };
    expect(waysFrom(entries("a", "b", "c", "d", "e"), 4, called, place("scene")).back.map(s => s.key)).toEqual(["c", "a"]);
  });
  it("passes over pages with no name and other worlds", () => {
    expect(waysFrom(entries("a", "settings", "b", "c"), 3, { a: place("desk"), b: place("far", "other"), c: place("board") }, place("board")).back.map(s => s.id)).toEqual(["desk"]);
  });
});
