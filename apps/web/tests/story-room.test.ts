import { describe, expect, it } from "vitest";
import { addBeat, removeBeat } from "@/lib/story/actions";
import { beatLines, isDrawn, standBeats } from "@/lib/story/beats";
import { merge, readBeats, readCanvas, readPatch, canvasOf, diff } from "@/lib/story/canvas";
import type { Beat, StoryDoc } from "@/lib/story/model";
import { arrangeRoom, clearFromRoom, describeBeatLine, joinBeats, leaveBy, partBeats, planRoom, putInRoom, slotBeat, stepBeat, stopLeaving, tidyRoom } from "@/lib/story/room";
import { ironshoreDoc } from "@/lib/story/samples";

const A = "00000000-0000-4000-8000-00000000000a", B = "00000000-0000-4000-8000-00000000000b";
const scene = (id: string, beats: readonly Beat[]) => ({ id, kind: "scene" as const, title: id, text: "", state: "planned" as const, beats, entities: [] });
const story = (...ids: string[]): StoryDoc => ({ story: { name: "", scenes: [scene(A, ids.map(id => ({ id, title: id }))), scene(B, [])], links: [], threads: [], pressures: [] }, layout: { at: { [A]: { x: 0, y: 0 }, [B]: { x: 300, y: 0 } }, shelf: [], folds: [], cards: "mixed" } });
const beats = (doc: StoryDoc) => doc.story.scenes[0]!.beats;
const says = (doc: StoryDoc) => beatLines(beats(doc)).map(l => `${l.from}>${l.to}`).sort();
const did = (o: { doc?: StoryDoc; refused?: string }) => { expect(o.refused).toBeUndefined(); return o.doc!; };

describe("lines between beats", () => {
  it("follow the order until the GM draws one", () => {
    const doc = story("a", "b", "c");
    expect(says(doc)).toEqual(["a>b", "b>c"]);
    expect(says(addBeat(doc, A, { id: "d", title: "d" }))).toEqual(["a>b", "b>c", "c>d"]);
    expect(isDrawn(beats(addBeat(doc, A, { id: "d", title: "d" })))).toBe(false);
  });
  it("branch without having to come back, and come back where the GM says", () => {
    const branched = addBeat(story("a", "b", "c"), A, { id: "x", title: "x", from: "a" });
    expect(says(branched)).toEqual(["a>b", "a>x", "b>c"]);
    expect(beats(branched).find(b => b.id === "x")?.from).toBe("a");
    expect(beats(branched).find(b => b.id === "b")?.from).toBeUndefined();
    expect(says(did(joinBeats(branched, A, "x", "c")))).toEqual(["a>b", "a>x", "b>c", "x>c"]);
  });
  it("never loop", () => { expect(joinBeats(story("a", "b", "c"), A, "c", "a").refused).toMatch(/loop/); });
  it("keep a beat in line where it is added, and close up when one goes", () => {
    const doc = addBeat(addBeat(story("a", "b"), A, { id: "x", title: "x", from: "a" }), A, { id: "n", title: "n" }, "x");
    expect(says(doc)).toEqual(["a>b", "a>x", "x>n"]);
    expect(says(removeBeat(doc, A, "x"))).toEqual(["a>b", "a>n"]);
  });
  it("take in a beat dropped on one, and close behind it", () => {
    expect(says(did(slotBeat(story("a", "b", "c", "d"), A, "d", "a", "b")))).toEqual(["a>d", "b>c", "d>b"]);
  });
  it("move a beat a step either way", () => {
    expect(says(stepBeat(story("a", "b", "c", "d"), A, "c", "sooner")!)).toEqual(["a>c", "b>d", "c>b"]);
    expect(says(stepBeat(story("a", "b", "c", "d"), A, "b", "later")!)).toEqual(["a>c", "b>d", "c>b"]);
    expect(stepBeat(story("a", "b"), A, "a", "sooner")).toBeNull();
  });
  it("carry what the GM says of them, and survive a save", () => {
    const doc = describeBeatLine(story("a", "b"), A, "a", "b", { standing: "essential", condition: "Only if they pay" });
    expect(readBeats(JSON.parse(JSON.stringify(beats(doc))))).toEqual(beats(doc));
    expect(says(partBeats(doc, A, "a", "b"))).toEqual([]);
  });
  it("can stand alone, joined to nothing", () => { expect(says(addBeat(story("a", "b"), A, { id: "x", title: "x" }, { alone: true }))).toEqual(["a>b"]); });
  it("stand branches apart, and the way straight on level", () => {
    const stood = new Map(standBeats(beats(addBeat(story("a", "b", "c"), A, { id: "x", title: "x", from: "a" }))).map(s => [s.beat.id, s]));
    expect(stood.get("b")!.column).toBe(1); expect(stood.get("x")!.column).toBe(1); expect(stood.get("c")!.column).toBe(2);
    expect(["a", "b", "c", "x"].map(id => stood.get(id)!.row)).toEqual([0, 0, 0, 1]);
  });
});

describe("a beat that leads to another scene", () => {
  it("joins the two scenes, and parts them when it was the only way", () => {
    const led = did(leaveBy(story("a", "b"), A, "a", B));
    expect(led.story.links).toMatchObject([{ from: A, to: B, beats: ["a"] }]);
    const both = did(leaveBy(led, A, "b", B));
    expect(stopLeaving(both, A, "a", B).story.links).toMatchObject([{ beats: ["b"] }]);
    expect(stopLeaving(led, A, "a", B).story.links).toEqual([]);
  });
  it("is saved with the line", () => {
    const patch = diff(story("a"), did(leaveBy(story("a"), A, "a", B)), {}, 0)!;
    expect(readPatch(JSON.parse(JSON.stringify(patch)))!.scenes.find(s => s.scene.id === B)!.into).toEqual([{ from: A, beats: ["a"] }]);
  });
});

describe("where things stand on a scene's board", () => {
  it("is layout: the story does not change", () => {
    const doc = story("a"), moved = putInRoom(doc, A, "a", { x: 40.4, y: 9 });
    expect(moved.story).toBe(doc.story);
    expect(readCanvas(JSON.parse(JSON.stringify(canvasOf(moved)))).rooms).toEqual({ [A]: { a: { x: 40, y: 9 } } });
    expect(tidyRoom(moved, A).layout.rooms).toEqual({});
  });
  it("keeps both GMs' moves", () => {
    const base = story("a", "b"), both = merge(base, putInRoom(base, A, "a", { x: 1, y: 1 }), putInRoom(base, A, "b", { x: 2, y: 2 }));
    expect(both.layout.rooms).toEqual({ [A]: { a: { x: 1, y: 1 }, b: { x: 2, y: 2 } } });
  });
  it("leaves what the GM put, and lays the rest out clear of it", () => {
    const { beats } = ironshoreDoc().story.scenes.find(s => s.id === "door")!, home = planRoom(beats, []).beats.get("door-1")!;
    const plan = planRoom(beats, [], { "door-0": home });
    expect(plan.beats.get("door-0")).toEqual(home);
    const at = plan.beats.get("door-1")!;
    expect(Math.abs(at.x - home.x) >= 178 || Math.abs(at.y - home.y) >= 96).toBe(true);
  });
});

describe("the scenes next door", () => {
  const near = { into: [], out: [B] };
  it("stand outside the beats until the GM moves one", () => {
    const doc = story("a", "b"), at = planRoom(beats(doc), [], {}, near), last = Math.max(...[...at.beats.values()].map(p => p.x));
    expect(at.doors.get(B)!.x).toBeGreaterThan(last);
    const moved = arrangeRoom(doc, A, [[B, { x: 40, y: 500 }], ["a", { x: 5, y: 6 }]]);
    expect(planRoom(beats(moved), [], moved.layout.rooms![A], near).doors.get(B)).toEqual({ x: 40, y: 500 });
    expect(moved.story).toBe(doc.story);
  });
  it("are no longer joined once taken off the board, and stay in the story", () => {
    const base = story("a", "b"), doc = { ...base, story: { ...base.story, links: [{ id: `${A}>${B}`, from: A, to: B }] } }, cleared = clearFromRoom(doc, A, new Set([B, "a"]));
    expect(cleared.story.links).toEqual([]);
    expect(cleared.story.scenes.map(s => s.id)).toEqual([A, B]);
    expect(beats(cleared).map(b => b.id)).toEqual(["b"]);
  });
});
