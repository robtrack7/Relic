import { describe, expect, it } from "vitest";
import { align } from "@/lib/canvas/tidy";
import { rectsIntersect } from "@/lib/desk/viewport";
import { addPiece } from "@/lib/story/actions";
import { describeArc, dropArc, firstAhead, moveArc, planSession, standing, stretches } from "@/lib/story/arcs";
import { canvasOf, merge, readCanvas } from "@/lib/story/canvas";
import { emptyDoc, type StoryDoc, type StorySession } from "@/lib/story/model";
import { reorder, tidyStory } from "@/lib/story/tidy";

const played: StorySession[] = [{ id: "s1", number: 1, title: "One", state: "played", scenes: ["past"] }];
/** One scene behind, six ahead in a row, 400 apart. */
const story = (nudge = (_: number) => ({ x: 0, y: 0 })): StoryDoc => ["past", "a", "b", "c", "d", "e", "f"].reduce((doc, id, i) =>
  addPiece(doc, { id, title: id, ...(i ? { state: "planned" as const } : { state: "happened" as const, session: 1 }) }, { x: i * 400 + nudge(i).x, y: nudge(i).y }), emptyDoc("Test"));
const held = (doc: StoryDoc, sessions = played) => stretches(doc, sessions).map(s => [s.session, s.scenes.join("")]);

describe("sessions planned on the canvas", () => {
  it("marks out the next few steps, one session after another", () => {
    const one = planSession(story(), played), two = planSession(one, played);
    expect(firstAhead(played)).toBe(2);
    expect(held(one)).toEqual([[2, "abc"]]);
    expect(held(two)).toEqual([[2, "abc"], [3, "def"]]);
  });
  it("plans past the session being played now", () => {
    expect(held(planSession(story(), [...played, { id: "s2", number: 2, title: "Two", state: "in_play", scenes: ["a"] }]))).toEqual([[3, "abc"]]);
  });
  it("covers what is already prepared for a session, and a line put down by hand", () => {
    expect(held(planSession(story(), [...played, { id: "s2", number: 2, title: "Two", state: "planned", scenes: ["a", "d"] }]))).toEqual([[2, "abcd"]]);
    expect(held(planSession(story(), played, {}, 750))).toEqual([[2, "a"]]);
  });
  it("works before the first session, and with nothing on the canvas", () => {
    expect(held(planSession(addPiece(emptyDoc("New"), { id: "x", title: "x", state: "planned" }, { x: 900, y: 0 }), []), [])).toEqual([[1, "x"]]);
    expect(held(planSession(emptyDoc("New"), []), [])).toEqual([[1, ""]]);
  });
  it("keeps a line between its neighbours", () => {
    const two = planSession(planSession(story(), played), played), [first, second] = stretches(two, played);
    expect(stretches(moveArc(two, played, 2, 99999), played)[0]!.to).toBeLessThan(second!.to);
    expect(stretches(moveArc(two, played, 3, -99999), played)[1]!.to).toBeGreaterThan(first!.to);
  });
  it("hands a removed session's scenes to the next, and moves later numbers up", () => {
    const two = describeArc(planSession(planSession(story(), played), played), 3, { name: " The ferry ", aim: "Get them across." });
    expect(stretches(two, played)[1]).toMatchObject({ name: "The ferry", aim: "Get them across." });
    expect(stretches(dropArc(two, 2), played)).toMatchObject([{ session: 2, name: "The ferry", scenes: ["a", "b", "c", "d", "e", "f"] }]);
  });
  it("lets a session go once it is played", () => {
    const two = planSession(planSession(story(), played), played), after = [...played, { id: "s2", number: 2, title: "Two", state: "played" as const, scenes: [] }];
    expect(stretches(two, after).map(s => s.session)).toEqual([3]);
  });
  it("is saved with the canvas, and two people's changes meet", () => {
    const base = planSession(planSession(story(), played), played), mine = describeArc(base, 2, { name: "Mine" }), theirs = moveArc(base, played, 3, 2300);
    expect(readCanvas(JSON.parse(JSON.stringify(canvasOf(mine)))).arcs).toEqual(mine.layout.arcs);
    const both = merge(base, mine, theirs);
    expect(both.layout.arcs).toMatchObject([{ session: 2, name: "Mine" }, { session: 3, x: 2300 }]);
    expect(readCanvas({ arcs: [{ session: "x", x: 1 }, { session: 2, x: 5, name: 3 }] }).arcs).toEqual([{ session: 2, x: 5 }]);
  });
});

describe("tidying the story", () => {
  const messy = () => planSession(story(i => ({ x: (i * 37) % 23, y: (i * 53) % 31 })), played);
  it("lines scenes up without moving any of them across Now or into another session", () => {
    const was = messy(), now = tidyStory(was, played);
    expect(now).not.toBe(was);
    expect(held(now)).toEqual(held(was));
    expect(new Set(Object.values(now.layout.at).map(p => p.y)).size).toBe(1);
    const rects = [...standing(now).values()];
    for (const [i, a] of rects.entries()) for (const b of rects.slice(i + 1)) expect(rectsIntersect(a, b)).toBe(false);
    expect(tidyStory(now, played)).toBe(now);
  });
  it("arranges only what is selected", () => {
    const was = messy(), now = reorder(was, played, items => align(items, "top"), {}, new Set(["a", "b"]));
    expect(now.layout.at.a!.y).toBe(now.layout.at.b!.y);
    expect(now.layout.at.c).toEqual(was.layout.at.c);
  });
});
