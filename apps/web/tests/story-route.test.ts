import { describe, expect, it } from "vitest";
import type { Beat, Link, Scene } from "@/lib/story/model";
import { passedBy, wayBack, waysOn, type Route } from "@/lib/story/route";

const beats: Beat[] = [
  { id: "stair", title: "Find the stair", after: [] }, { id: "door", title: "The door is open", after: [{ from: "stair" }] },
  { id: "prints", title: "Follow the prints", after: [{ from: "door", condition: "They look down" }] }, { id: "wait", title: "Wait for low water", after: [{ from: "door" }] },
  { id: "hum", title: "Something hums", after: [{ from: "prints" }] }
];
const scene = (id: string, over: Partial<Scene> = {}): Scene => ({ id, kind: "scene", title: id, text: "", state: "planned", beats: [], entities: [], ...over });
const link = (from: string, to: string, over: Partial<Link> = {}): Link => ({ id: `${from}>${to}`, from, to, ...over });
const route: Route = { scenes: [scene("below", { beats }), scene("sea"), scene("bell"), scene("before", { state: "happened" })], links: [link("below", "sea"), link("below", "bell", { beats: ["wait"] }), link("sea", "bell", { condition: "The tide is out" }), link("below", "before")] };
const titles = (here: Parameters<typeof waysOn>[1]) => waysOn(route, here).map(w => w.title);

describe("the ways on from where the table is", () => {
  it("begins with the first beats, then follows the lines and their branches", () => {
    expect(titles({ scene: "below" })).toEqual(["Find the stair"]);
    expect(waysOn(route, { scene: "below", beat: "door" })).toEqual([{ scene: "below", beat: "prints", title: "Follow the prints", condition: "They look down" }, { scene: "below", beat: "wait", title: "Wait for low water" }]);
  });
  it("leaves for the next scene by the beats that lead there, or from where the scene ends", () => {
    expect(titles({ scene: "below", beat: "wait" })).toEqual(["bell"]);
    expect(titles({ scene: "below", beat: "hum" })).toEqual(["sea"]);
    expect(waysOn(route, { scene: "sea" })).toEqual([{ scene: "bell", title: "bell", condition: "The tide is out" }]);
  });
  it("offers nothing where the story doesn't go on, and starts again when a beat has been removed", () => {
    expect([titles({ scene: "bell" }), titles({ scene: "gone" })]).toEqual([[], []]);
    expect(titles({ scene: "below", beat: "removed" })).toEqual(["Find the stair"]);
  });
  it("follows the order when no lines are drawn", () => {
    const plain: Route = { scenes: [scene("a", { beats: [{ id: "one", title: "One" }, { id: "two", title: "Two" }] })], links: [] };
    expect(waysOn(plain, { scene: "a", beat: "one" }).map(w => w.beat)).toEqual(["two"]);
  });
  it("knows what play went past, and what is only still ahead", () => {
    expect([...passedBy(beats, "wait", new Set(["stair", "door", "wait"]))]).toEqual(["prints", "hum"]);
    expect([...passedBy(beats, "door", new Set(["stair", "door"]))]).toEqual([]);
    expect([...passedBy([...beats, { id: "loose", title: "Loose", after: [] }], "wait", new Set(["door", "wait"]))]).not.toContain("loose");
  });
  it("lists the ways on from the top of the board down", () => {
    expect(waysOn({ ...route, down: { prints: 90, wait: -20 } }, { scene: "below", beat: "door" }).map(w => w.beat)).toEqual(["wait", "prints"]);
  });
  it("goes back the way the table came", () => {
    expect(wayBack(route, { scene: "below", beat: "door" }, new Set(["stair"]))).toEqual({ scene: "below", beat: "stair" });
    expect(wayBack(route, { scene: "below", beat: "stair" }, new Set())).toEqual({ scene: "below" });
    expect(wayBack(route, { scene: "below" }, new Set())).toBeNull();
  });
});
