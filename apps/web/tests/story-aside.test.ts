import { describe, expect, it } from "vitest";
import { addBeat, addPiece, connect, nameThread, setCondition, setState, setThread } from "@/lib/story/actions";
import { asideOf, deleteAside, deleteScenes, neverPlayed, restoreBeat, restoreScene, reuseBeat, reuseScene, setAside, setAsideBeats, throwAwayAside, throwAwayAsideBeat, unplayedIn } from "@/lib/story/aside";
import { beatLines, isDrawn } from "@/lib/story/beats";
import { diff, merge, readPatch } from "@/lib/story/canvas";
import { emptyDoc, type StoryDoc, type StorySession } from "@/lib/story/model";
import { joinBeats } from "@/lib/story/room";
import { toSettle } from "@/lib/story/view";
import { describeCanvas } from "@/lib/librarian/sketch";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [T, D, L, E] = [uuid(1), uuid(2), uuid(3), uuid(4)] as [string, string, string, string];
/** Tavern, docks, lighthouse, end: one after another. */
function road(): StoryDoc {
  let doc = [T, D, L, E].reduce((d, id, i) => addPiece(d, { id, title: ["Tavern", "Docks", "Lighthouse", "End"][i]!, beats: [1, 2, 3, 4].map(n => ({ id: `${i}-${n}`, title: `Beat ${n}` })) }, { x: i * 300, y: 0 }), emptyDoc("The coast"));
  for (const [a, b] of [[T, D], [D, L], [L, E]] as const) doc = connect(doc, a, b).doc!;
  return doc;
}
const lines = (doc: StoryDoc) => doc.story.links.map(l => l.id).sort();
const line = (a: string, b: string) => `${a}>${b}`;
const beats = (doc: StoryDoc, id = T) => doc.story.scenes.find(s => s.id === id)!.beats;
const steps = (doc: StoryDoc) => beatLines(beats(doc)).map(l => `${l.from}>${l.to}`).sort();
const same = (a: StoryDoc, b: StoryDoc) => { expect(lines(a)).toEqual(lines(b)); expect(new Set(a.story.scenes.map(s => JSON.stringify(s)))).toEqual(new Set(b.story.scenes.map(s => JSON.stringify(s)))); expect(a.layout.at).toEqual(b.layout.at); expect(a.story.aside).toBeUndefined(); };

describe("a scene set aside", () => {
  it("leaves the path whole, and comes back exactly", () => {
    const doc = road(), away = setAside(doc, [D], 4);
    expect(away.story.scenes.map(s => s.id)).toEqual([T, L, E]);
    expect(lines(away)).toEqual([line(T, L), line(L, E)].sort());
    expect(asideOf(away)[0]).toMatchObject({ id: D, session: 4 });
    same(restoreScene(away, D), doc);
  });
  it.each([[[D, L], [D, L]], [[D, L], [L, D]], [[L, D], [D, L]], [[L, D], [L, D]]])("several, set aside %# and brought back in any order", (out, back) => {
    const doc = road(), away = out.reduce((d, id) => setAside(d, [id]), doc);
    expect(lines(away)).toEqual([line(T, E)]);
    const [first, second] = back as [string, string], half = restoreScene(away, first);
    expect(lines(half)).toEqual([line(T, first), line(first, E)].sort());
    same(restoreScene(half, second), doc);
  });
  it("is kept when it is deleted, unless there was nothing in it", () => {
    const blank = uuid(9), doc = addPiece(road(), { id: blank, title: "" }, { x: 0, y: 900 }), away = deleteScenes(doc, [D, blank]);
    expect(away.story.scenes.map(s => s.id)).toEqual([T, L, E]);
    expect(asideOf(away)).toMatchObject([{ id: D, deleted: true }]);
    same(restoreScene(away, D), deleteScenes(doc, [blank]));
    expect(asideOf(deleteAside(setAside(road(), [D]), D))).toMatchObject([{ id: D, deleted: true }]);
  });
  it("adds no line where another way already leads", () => {
    const doc = connect(road(), T, L, { condition: "They take the cliff path" }).doc!, away = setAside(doc, [D]);
    expect(away.story.links.find(l => l.id === line(T, L))?.condition).toBe("They take the cliff path");
    same(restoreScene(away, D), doc);
  });
  it("keeps what the GM says of the line that stands in, while it is needed", () => {
    const away = setCondition(setAside(road(), [D]), line(T, L), "By boat");
    expect(setAside(away, [E]).story.links.find(l => l.id === line(T, L))?.condition).toBe("By boat");
  });
  it("is only ever a plan", () => {
    const doc = setState(road(), [T], "happened", 3);
    expect(setAside(doc, [T])).toBe(doc);
  });
  it("can be thrown away, and the path stays joined", () => {
    const gone = throwAwayAside(setAside(road(), [D]), D);
    expect(gone.story.aside).toBeUndefined();
    expect(lines(gone)).toEqual([line(T, L), line(L, E)].sort());
    expect(lines(throwAwayAside(setAside(road(), [D, L]), D))).toEqual([line(T, E)]);
  });
  it("comes back clear of whatever took its place, and off a thread that has gone", () => {
    const on = setThread(road(), [D], { id: uuid(9), name: "Smugglers", colour: "red" }), away = setAside(on, [D]);
    const back = restoreScene(addPiece({ ...away, story: { ...away.story, threads: [] } }, { id: uuid(7), title: "New" }, { x: 300, y: 0 }), D);
    expect(back.layout.at[D]!.y).toBeGreaterThan(0);
    expect(back.story.scenes.at(-1)!.thread).toBeUndefined();
  });
  it("is reused as a copy with beats of its own", () => {
    const other = nameThread(setAside(road(), [D]), { id: uuid(8), name: "The mountain", colour: "blue" });
    let n = 0;
    const doc = reuseScene(other, D, { id: uuid(20), newId: () => `new-${n++}` }, { x: 9, y: 9 }, uuid(8)), copy = doc.story.scenes.at(-1)!;
    expect(copy).toMatchObject({ title: "Docks", thread: uuid(8), state: "planned" });
    expect(copy.beats.map(b => b.id)).toEqual(["new-0", "new-1", "new-2", "new-3"]);
    expect(asideOf(doc)).toHaveLength(1);
  });
});

describe("beats set aside", () => {
  const all = ["0-1", "0-2", "0-3", "0-4"];
  it.each([[["0-2", "0-3"], ["0-3", "0-2"]], [["0-3", "0-2"], ["0-3", "0-2"]], [["0-2", "0-3"], ["0-2", "0-3"]], [["0-1", "0-2"], ["0-2", "0-1"]]])("come back in their own places, whatever the order %#", (out, back) => {
    const doc = road(), away = out.reduce((d, id) => setAsideBeats(d, T, [id]), doc);
    expect(beats(away).map(b => b.id)).toEqual(all.filter(id => !out.includes(id)));
    expect(isDrawn(beats(away))).toBe(false);
    const whole = back.reduce((d, id) => restoreBeat(d, T, id), away);
    expect(beats(whole)).toEqual(beats(doc));
    expect(whole.story.scenes[0]!.aside).toBeUndefined();
  });
  it("keep the branches the GM drew", () => {
    const doc = addBeat(road(), T, { id: "x", title: "They run", from: "0-1" }), joined = joinBeats(doc, T, "x", "0-4").doc!;
    for (const id of ["x", "0-2", "0-1"]) {
      const away = setAsideBeats(joined, T, [id]);
      expect(beats(away).some(b => b.id === id)).toBe(false);
      expect(steps(restoreBeat(away, T, id))).toEqual(steps(joined));
    }
  });
  it("can be thrown away or copied elsewhere", () => {
    const away = setAsideBeats(road(), T, ["0-2"]), copied = reuseBeat(away, T, "0-2", L, "copy");
    expect(beats(copied, L).at(-1)).toEqual({ id: "copy", title: "Beat 2" });
    expect(steps(throwAwayAsideBeat(away, T, "0-2"))).toEqual(["0-1>0-3", "0-3>0-4"]);
  });
});

describe("what was never played", () => {
  const session = (more: Partial<StorySession>): StorySession => ({ id: "s", number: 4, title: "", state: "played", scenes: [T, D, L], beats: all4(0), reached: [T, "0-1", "0-3", L], ...more });
  const all4 = (n: number) => [1, 2, 3, 4].map(i => `${n}-${i}`);
  it("is what was prepared and missed", () => {
    const { scenes, beats } = unplayedIn(road(), session({}));
    expect(scenes.map(s => s.id)).toEqual([D]);
    expect(beats.map(b => [b.scene.id, b.beats.map(x => x.id)])).toEqual([[T, ["0-2", "0-4"]]]);
  });
  it("counts what play went straight past, prepared or not, and nothing still ahead", () => {
    expect(unplayedIn(road(), session({ scenes: [T, L] })).scenes.map(s => s.id)).toEqual([D]);
  });
  it("claims nothing when nobody said where the table was", () => {
    expect(unplayedIn(road(), session({ reached: [T] }))).toEqual({ scenes: [], beats: [] });
    expect(unplayedIn(road(), session({ reached: undefined }))).toEqual({ scenes: [], beats: [] });
  });
  it("is still said of a beat left in a scene that was played", () => {
    const doc = setState(road(), [T], "happened", 4);
    expect([...neverPlayed(doc.story.scenes[0]!, [session({})])]).toEqual(["0-2", "0-4"]);
  });
});

describe("what the Librarian is told", () => {
  it("never calls a missed plan something that happened", () => {
    const session: StorySession = { id: "s", number: 4, title: "", state: "played", scenes: [T, D], beats: ["0-1", "0-2"], reached: [T, "0-1", "0-3", "0-4"] };
    const told = describeCanvas(setAside(setState(road(), [T], "happened", 4), [D]), new Map(), null, T, [session]);
    expect(told.scenes.map(s => s.title)).not.toContain("Docks");
    expect(told).toMatchObject({ setAsideNeverHappened: ["Docks"], selected: { beats: ["Beat 1", "Beat 3", "Beat 4"], plannedButNeverPlayed: ["Beat 2"] } });
  });
});

describe("settling", () => {
  it("still asks about plans when every prepared scene is settled, until they have been answered", () => {
    const session: StorySession = { id: "s", number: 4, title: "", state: "played", scenes: [T], beats: ["0-1", "0-2"], reached: [T, "0-1"] }, doc = setState(road(), [T], "happened", 4);
    expect(toSettle(doc, [session])).toMatchObject({ scenes: [], unplayed: { beats: [{ beats: [{ id: "0-2" }] }] } });
    expect(toSettle({ ...doc, layout: { ...doc.layout, asked: 4 } }, [session])).toBeNull();
    expect(toSettle(setAsideBeats(doc, T, ["0-2"], 4), [session])).toBeNull();
  });
});

describe("saving and joining changes", () => {
  it("reads back what it wrote", () => {
    const doc = road(), away = setAsideBeats(setAside(doc, [D], 4), T, ["0-2"], 4), patch = diff(doc, away, {}, 0)!;
    expect(patch.removed).toEqual([]);
    expect(patch.aside!.map(a => a.id)).toEqual([D]);
    const read = readPatch(JSON.parse(JSON.stringify(patch)))!;
    expect(read.aside).toEqual(JSON.parse(JSON.stringify(patch.aside)));
    expect(read.scenes.find(s => s.scene.id === T)!.scene.aside).toEqual(JSON.parse(JSON.stringify(away.story.scenes[0]!.aside)));
  });
  it("keeps a scene once when it was changed here and set aside there", () => {
    const doc = road(), mine = addBeat(doc, D, { id: "more", title: "More" }), both = merge(doc, mine, setAside(doc, [D]));
    expect(both.story.scenes.filter(s => s.id === D)).toHaveLength(1);
    expect(both.story.aside).toBeUndefined();
    expect(merge(doc, addBeat(doc, L, { id: "more", title: "More" }), setAside(doc, [D])).story.aside).toHaveLength(1);
  });
});
