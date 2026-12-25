import { describe, expect, it } from "vitest";
import { addBeat, addPiece, setStanding, gatherThread, nameSaga, bridgeTo, connect, editWords, fillGap, addToStack, foldPast, foldScenes, renameFold, fromShelf, insertOnLink, liftOut, moveBeat, moveScenes, placeBeside, reconnect, removeBeat, removeScenes, resizeScene, setState, setThread, settleScene, takeWay, toShelf, type Outcome } from "@/lib/story/actions";
import { arrange } from "@/lib/story/arrange";
import { stepsOf } from "@/components/story/open-card";
import { canvasOf, diff, loops, merge, readCanvas, readPatch } from "@/lib/story/canvas";
import { commit, redo, startHistory, undo } from "@/lib/story/history";
import { hexToHsv, hsvToHex } from "@/lib/story/hsv";
import { CARD_HEIGHT, CARD_WIDTH, emptyDoc, lineState, textAfter, type Entity, type StoryDoc } from "@/lib/story/model";
import { fanSeats, gather, orbitSeats, springEasing } from "@/lib/story/orbit";
import { standBeats } from "@/lib/story/beats";
import { paysOffIn } from "@/lib/story/room";
import { ironshoreDoc, longStory } from "@/lib/story/samples";
import { sketchInto, type SketchPlan } from "@/lib/story/sketch";
import { boxFor, levelOf, makeWay, nowLine, stacksOf, toSettle } from "@/lib/story/view";

const ok = (o: Outcome): StoryDoc => { if (!o.doc) throw new Error(o.refused); return o.doc; };
const three = () => {
  const doc = ["a", "b", "c"].reduce((d, id, i) => addPiece(d, { id, title: id }, { x: i * 270, y: 0 }), emptyDoc());
  return ok(connect(ok(connect(doc, "a", "b")), "b", "c"));
};
const pairs = (doc: StoryDoc) => doc.story.links.map(l => l.id).sort();
const scene = (doc: StoryDoc, id: string) => doc.story.scenes.find(s => s.id === id)!;
const places = (doc: StoryDoc) => new Map(doc.story.scenes.map(s => [s.id, { ...doc.layout.at[s.id]!, width: CARD_WIDTH, height: CARD_HEIGHT }]));

describe("building a story", () => {
  it("starts every new scene in pencil", () => {
    expect(three().story.scenes.every(s => s.state !== "happened")).toBe(true);
  });
  it("moves a card without touching the story", () => {
    const doc = three(), moved = moveScenes(doc, ["a"], 10, 20);
    expect(moved.story).toBe(doc.story);
    expect(moved.layout.at.a).toEqual({ x: 10, y: 20 });
  });
  it("resizes a story card as presentation state and round-trips it through the canvas", () => {
    const doc = three(), sized = resizeScene(doc, "b", 420, 260);
    expect(sized.story).toBe(doc.story);
    expect(sized.layout.sizes?.b).toEqual({ width: 420, height: 260 });
    expect(readCanvas(JSON.parse(JSON.stringify(canvasOf(sized)))).sizes?.b).toEqual({ width: 420, height: 260 });
  });
  it("refuses loops with a reason and ignores a repeated line", () => {
    const doc = three();
    expect(connect(doc, "c", "a").refused).toMatch(/loop/);
    expect(connect(doc, "a", "a").refused).toBeTruthy();
    expect(connect(doc, "a", "b").doc).toBe(doc);
  });
  it("slots a scene into a line and makes room for it", () => {
    const next = ok(insertOnLink(addPiece(three(), { id: "n", title: "n" }, { x: 200, y: 0 }), "a>b", "n")), { at } = next.layout;
    expect(pairs(next)).toEqual(["a>n", "b>c", "n>b"]);
    expect(at.n!.x).toBeGreaterThanOrEqual(at.a!.x + CARD_WIDTH);
    expect(at.b!.x).toBeGreaterThanOrEqual(at.n!.x + CARD_WIDTH);
    expect(at.c!.x - at.b!.x).toBe(270);
  });
  it("moves one end of a line, keeping the line when the new place would loop", () => {
    const doc = three();
    expect(pairs(ok(reconnect(doc, "a>b", "to", "c")))).toEqual(["a>c", "b>c"]);
    expect(reconnect(doc, "b>c", "to", "a").refused).toMatch(/loop/);
    expect(pairs(doc)).toEqual(["a>b", "b>c"]);
  });
  it("removes a scene with its lines and place", () => {
    const doc = removeScenes(three(), new Set(["b"]));
    expect(doc.story.links).toEqual([]);
    expect(Object.keys(doc.layout.at)).toEqual(["a", "c"]);
  });
  it("finds clear space beside a scene", () => {
    const at = placeBeside(three(), "a", "after");
    expect(at.x).toBe(270);
    expect(at.y).toBeGreaterThanOrEqual(CARD_HEIGHT);
  });
  it("leaves the story alone when an edit changes nothing", () => {
    const doc = three();
    expect(editWords(doc, "a", { title: "a", text: "" }).story.scenes.find(s => s.id === "a")).toBe(scene(doc, "a"));
  });
  it("carries a thread along a new line, but never repaints a scene that has one", () => {
    const red = { id: "red", name: "", colour: "red" }, blue = { id: "blue", name: "", colour: "blue" };
    const doc = addPiece(addPiece(setThread(three(), ["a", "b", "c"], red), { id: "n", title: "n" }, { x: 0, y: 300 }), { id: "m", title: "m" }, { x: 0, y: 600 });
    const next = ok(connect(ok(connect(setThread(doc, ["m"], blue), "c", "n")), "c", "m"));
    expect(scene(next, "n").thread).toBe("red");
    expect(scene(next, "m").thread).toBe("blue");
  });
  it("leaves a gap before an ending, and a scene dropped on it takes over its lines", () => {
    const doc = ok(bridgeTo(addPiece(three(), { id: "end", title: "The bell falls", kind: "anchor" }, { x: 900, y: 0 }), "end", "gap", "c"));
    expect(pairs(doc)).toEqual(["a>b", "b>c", "c>gap", "gap>end"]);
    const filled = ok(fillGap(addPiece(doc, { id: "n", title: "n" }, { x: 0, y: 500 }), "gap", "n"));
    expect(pairs(filled)).toEqual(["a>b", "b>c", "c>n", "n>end"]);
    expect(filled.layout.at.n).toEqual(doc.layout.at.gap);
  });
  it("shelves a scene off its lines and brings it back where it is dropped", () => {
    const shelved = toShelf(three(), new Set(["b"]));
    expect(shelved.layout.shelf).toEqual(["b"]);
    expect(pairs(shelved)).toEqual([]);
    const back = fromShelf(shelved, "b", { x: 5, y: 6 });
    expect(back.layout.shelf).toEqual([]);
    expect(back.layout.at.b).toEqual({ x: 5, y: 6 });
  });
  it("places scenes nobody has placed: in order, clear of each other", () => {
    const doc = three(), laid = arrange({ ...doc, layout: { ...doc.layout, at: {} } }, new Map([["a", 1], ["b", 2], ["c", 3]])), { at } = laid.layout;
    expect(at.a!.x).toBeLessThan(at.b!.x);
    expect(at.b!.x).toBeLessThan(at.c!.x);
    expect(arrange(laid, new Map())).toBe(laid);
  });
  it("puts what a session recorded before the plans, in order, without moving them", () => {
    const doc = three(), { at } = doc.layout;
    const told = ["h1", "h2"].reduce((d, id) => ({ ...d, story: { ...d.story, scenes: [...d.story.scenes, { ...scene(d, "a"), id, title: id, state: "happened" as const, session: 1 }] } }), doc);
    const laid = arrange(told, new Map([["h1", 1], ["h2", 2]])).layout.at;
    expect(laid).toMatchObject(at);
    expect(laid.h1!.x).toBeLessThan(laid.h2!.x);
    expect(laid.h2!.x + CARD_WIDTH).toBeLessThan(at.a!.x);
  });
  it("stands what a session recorded beneath the past when a plan follows close behind, so Now stays before it", () => {
    const doc = setState(setState(three(), ["a"], "happened", 1), ["b"], "happened", 1);
    const told = { ...doc, story: { ...doc.story, scenes: [...doc.story.scenes, { ...scene(doc, "a"), id: "h", title: "h", session: 1 }] } };
    const laid = arrange(told, new Map()), now = nowLine(laid.story.scenes, places(laid), [])!;
    expect(laid.layout.at.h!.y).toBeGreaterThan(doc.layout.at.b!.y);
    expect(now.x).toBeLessThan(doc.layout.at.c!.x);
  });
});

describe("a line the story depends on", () => {
  const doc = () => must(connect(must(connect(three(), "a", "b")), "b", "c"));
  const three = (): StoryDoc => ({ ...emptyDoc(), story: { ...emptyDoc().story, scenes: ["a", "b", "c"].map(id => ({ id, kind: "scene" as const, title: id, text: "", state: "planned" as const, beats: [], entities: [] })) } });
  const must = (outcome: ReturnType<typeof connect>) => { if (!("doc" in outcome) || !outcome.doc) throw new Error("refused"); return outcome.doc; };
  it("is planned until the GM says otherwise, and says nothing once it is put back", () => {
    const [first] = doc().story.links;
    expect(lineState(first!, "planned", "planned")).toBe("planned");
    const said = setStanding(doc(), first!.id, "essential").story.links[0]!;
    expect(lineState(said, "planned", "planned")).toBe("essential");
    expect(setStanding(setStanding(doc(), first!.id, "essential"), first!.id, "planned").story.links[0]!.standing).toBeUndefined();
  });
  it("is history once both its scenes were played", () => {
    expect(lineState({ standing: "essential" }, "happened", "happened")).toBe("happened");
    expect(lineState({ standing: "essential" }, "happened", "planned")).toBe("essential");
  });
  it("stays essential when a scene is put into it or an end is moved, and when it is saved", () => {
    const made = setStanding(doc(), doc().story.links[0]!.id, "essential");
    const moved = must(reconnect(made, made.story.links[0]!.id, "to", "c"));
    expect(moved.story.links.find(l => l.from === "a")?.standing).toBe("essential");
    expect(readCanvas({ links: [{ from: "a", to: "b", standing: "essential" }, { from: "b", to: "c", standing: "certain" }] }).links.map(l => l.standing)).toEqual(["essential", undefined]);
  });
});

describe("beats", () => {
  const beats = () => ["one", "two", "three"].reduce((d, id) => addBeat(d, "a", { id, title: id }), three());
  it("reorders, removes, and lifts one out as its own scene", () => {
    expect(scene(moveBeat(beats(), "a", "three", 0), "a").beats.map(b => b.id)).toEqual(["three", "one", "two"]);
    expect(scene(removeBeat(beats(), "a", "two"), "a").beats.map(b => b.id)).toEqual(["one", "three"]);
    const out = ok(liftOut(beats(), "a", "two", "new", { x: 0, y: 400 }));
    expect(scene(out, "new").title).toBe("two");
    expect(scene(out, "a").beats.map(b => b.id)).toEqual(["one", "three"]);
  });
  it("stands the ways a beat could go apart, then gathers them up again", () => {
    const stood = standBeats([{ id: "1", title: "1" }, { id: "2a", title: "a", from: "1" }, { id: "2b", title: "b", from: "1" }, { id: "3", title: "3" }]);
    const of = (id: string) => stood.find(s => s.beat.id === id)!;
    expect(of("2a").row).not.toBe(of("2b").row);
    expect(of("3").column).toBeGreaterThan(of("2a").column);
    expect([...of("3").from].sort()).toEqual(["2a", "2b"]);
  });
});

describe("what happened", () => {
  it("draws Now between the past and what is planned, and nowhere before anything happened", () => {
    const doc = three();
    expect(nowLine(doc.story.scenes, places(doc), [])).toBeNull();
    const after = settleScene(setState(doc, ["b", "c"], "planned"), "a", 4);
    const now = nowLine(after.story.scenes, places(after), [])!;
    expect(now.session).toBe(4);
    expect(now.x).toBeGreaterThan(CARD_WIDTH);
    expect(now.x).toBeLessThan(after.layout.at.b!.x);
  });
  it("asks after a session once, about what it used and nobody has answered", () => {
    const doc = setState(three(), ["a", "b", "c"], "planned"), session = { id: "s", number: 2, title: "Two", state: "played" as const, scenes: ["a", "b"] };
    expect(toSettle(doc, [session])!.scenes.map(s => s.id)).toEqual(["a", "b"]);
    expect(toSettle(settleScene(doc, "a", 2), [session])!.scenes.map(s => s.id)).toEqual(["b"]);
    expect(toSettle({ ...doc, layout: { ...doc.layout, asked: 2 } }, [session])).toBeNull();
    expect(toSettle(doc, [{ ...session, reviewed: true }])).toBeNull();
  });
  it("folds the past into one stack for each session", () => {
    let n = 0;
    const doc = foldPast(settleScene(settleScene(three(), "a", 1), "b", 1), () => `f${++n}`);
    expect(stacksOf(doc).map(s => [s.fold.name, s.scenes.length])).toEqual([["Session 1", 2]]);
    const each = foldPast(settleScene(settleScene(three(), "a", 1), "b", 2), () => `f${++n}`);
    expect(stacksOf(each).map(s => [s.fold.name, s.scenes.length])).toEqual([["Session 1", 1], ["Session 2", 1]]);
    expect(readCanvas(JSON.parse(JSON.stringify(canvasOf(each)))).folds).toHaveLength(2);
  });
  it("puts a scene at the end of a stack, which stays where it is and keeps its own name", () => {
    const stacked = foldScenes(three(), { id: "f", name: "2 scenes", members: ["b", "c"] }), more = addToStack(stacked, "f", new Set(["a"]));
    expect(more.layout.folds).toEqual([{ id: "f", name: "3 scenes", members: ["b", "c", "a"] }]);
    expect(stacksOf(more)[0]!.at).toEqual(stacksOf(stacked)[0]!.at);
    expect(stacksOf(more)[0]!.scenes.map(s => s.id)).toEqual(["b", "c", "a"]);
    expect(addToStack(renameFold(stacked, "f", "The Spire"), "f", new Set(["a"])).layout.folds[0]!.name).toBe("The Spire");
    expect(addToStack(stacked, "gone", new Set(["a"]))).toBe(stacked);
  });
  it("keeps one way of a choice and leaves the others as they might have been", () => {
    const base = addPiece(three(), { id: "pick", title: "Which way?", kind: "choice", ways: [{ id: "l", title: "Left" }, { id: "r", title: "Right" }] }, { x: 0, y: 400 });
    const doc = setState(ok(connect(ok(connect(base, "pick", "a", { way: "l" })), "pick", "c", { way: "r" })), ["a", "c"], "possible");
    const took = takeWay(doc, "pick", "l");
    expect(scene(took, "a").state).toBe("planned");
    expect(scene(took, "c").state).toBe("possible");
  });
  it("finds where a clue matters again", () => {
    const doc = ironshoreDoc(), { story } = doc;
    for (const s of story.scenes) for (const e of s.entities) {
      const hit = paysOffIn(story, s, e.entityId);
      if (hit) expect(scene(doc, hit.id).entities.some(x => x.entityId === e.entityId)).toBe(true);
    }
  });
});

describe("looking from further away", () => {
  it("turns cards into titles and then points around the same centre", () => {
    expect([1, 0.5, 0.2].map(levelOf)).toEqual(["cards", "titles", "points"]);
    const at = { x: 100, y: 50 }, centres = (["cards", "titles", "points"] as const).map(l => { const b = boxFor(l, 0.4, at); return [b.x + b.width / 2, b.y + b.height / 2]; });
    for (const c of centres) expect(c).toEqual([100 + CARD_WIDTH / 2, 50 + CARD_HEIGHT / 2]);
  });
  it("holds a long campaign without a loop", () => {
    const { doc } = longStory();
    expect(doc.story.scenes.length).toBeGreaterThan(300);
    expect(loops(doc.story.links)).toBe(false);
  });
});

describe("undo", () => {
  it("undoes, redoes and drops redo after a new change", () => {
    let h = commit(commit(startHistory(0), 1), 2);
    h = undo(h); expect(h.present).toBe(1);
    h = redo(h); expect(h.present).toBe(2);
    h = commit(undo(h), 5); expect(redo(h).present).toBe(5);
    expect(undo(undo(undo(h))).present).toBe(0);
  });
  it("joins repeated nudges into one step", () => {
    expect(undo(commit(commit(startHistory(0), 1, "nudge"), 2, "nudge")).present).toBe(0);
  });
});

describe("saving", () => {
  it("sends nothing when nothing changed", () => {
    const doc = ironshoreDoc();
    expect(diff(doc, doc, {}, 1)).toBeNull();
  });
  it("keeps what two windows did to the same story, and the latest word where they clash", () => {
    const base = three();
    const mine = editWords(moveScenes(base, ["a"], 0, 50), "b", { title: "mine", text: "" });
    const theirs = editWords(editWords(base, "b", { title: "theirs", text: "" }), "c", { title: "kept", text: "" });
    const both = merge(base, mine, theirs);
    expect(scene(both, "b").title).toBe("mine");
    expect(scene(both, "c").title).toBe("kept");
    expect(both.layout.at.a).toEqual({ x: 0, y: 50 });
  });
  it("gathers threads into a saga without touching the story, and lets them go again", () => {
    const base = ironshoreDoc(), one = gatherThread(base, "who", { id: "saga", name: "The Norfell Coast" }), both = gatherThread(one, "owed", { id: "saga", name: "The Norfell Coast" });
    expect(both.layout.sagas).toEqual([{ id: "saga", name: "The Norfell Coast", threads: ["who", "owed"] }]);
    expect(both.story).toBe(base.story);
    expect(readCanvas(JSON.parse(JSON.stringify(canvasOf(both)))).sagas).toEqual(both.layout.sagas);
    expect(diff(base, both, {}, 1)?.canvas?.sagas).toEqual(both.layout.sagas);
    const moved = gatherThread(both, "who", { id: "other", name: "The Deep" });
    expect(moved.layout.sagas!.map(s => s.threads)).toEqual([["owed"], ["who"]]);
    expect(gatherThread(gatherThread(both, "who", undefined), "owed", undefined).layout.sagas).toEqual([]);
    expect(nameSaga(both, "saga", " ").layout.sagas).toEqual([]);
    expect(merge(base, both, moveScenes(base, ["rings"], 5, 5)).layout.sagas).toEqual(both.layout.sagas);
    expect(gatherThread(base, "nobody", { id: "saga", name: "x" })).toBe(base);
  });
  it("turns away anything that is not a change to a story", () => {
    for (const bad of [null, 4, "x", {}, { canvas: 1 }]) expect(readPatch(bad)).toBeNull();
  });
});

describe("the orbit", () => {
  const apart = (seats: readonly { x: number; y: number }[]) => { for (const [i, s] of seats.entries()) for (const o of seats.slice(i + 1)) expect(Math.hypot(s.x - o.x, s.y - o.y)).toBeGreaterThan(50); };
  it.each([1, 2, 3, 4, 5, 6, 7, 8])("seats %i clear of the card and of each other", count => {
    const card = { width: CARD_WIDTH, height: CARD_HEIGHT }, seats = orbitSeats(count, card);
    expect(seats).toHaveLength(count);
    for (const s of seats) expect(Math.hypot(Math.max(0, Math.abs(s.x) - card.width / 2), Math.max(0, Math.abs(s.y) - card.height / 2))).toBeGreaterThan(26);
    apart(seats);
  });
  it.each([2, 3, 4])("fans %i beneath a beat without overlap", count => apart(fanSeats(count)));
  it("gathers a crowd by kind, keeping people", () => {
    const of = (kind: Entity["kind"], n: number) => Array.from({ length: n }, (_, i) => ({ id: `${kind}${i}`, name: `${kind} ${i}`, kind }));
    expect(gather([...of("person", 4), ...of("place", 3), ...of("thing", 5)]).map(o => o.name)).toEqual(["person 0", "person 1", "person 2", "person 3", "3 places", "5 things"]);
    expect(gather(of("person", 12))).toHaveLength(7);
    expect(gather(of("person", 12)).at(-1)?.name).toBe("6 more people");
  });
  it("springs a little past its place and settles on it", () => {
    const values = springEasing(0.35).slice(7, -1).split(",").map(v => Number(v.trim().split(" ")[0]));
    expect(values[0]).toBe(0);
    expect(values.at(-1)).toBe(1);
    expect(Math.max(...values)).toBeGreaterThan(1.02);
  });
});

it("mixes a colour there and back", () => {
  for (const hex of ["#336699", "#000000", "#ffffff", "#c8651b"]) expect(hsvToHex(hexToHsv(hex)!)).toBe(hex);
  expect(hexToHsv("blue")).toBeNull();
});

describe("drawing the Librarian's sketch", () => {
  const offer = (id: string, from: string[], onto: string[] = []): SketchPlan["scenes"][number] => ({ scene: { id, kind: "scene", title: id, text: "", state: "planned", maker: "librarian", beats: [], entities: [] }, into: from.map(f => ({ from: f })), onto });
  const draw = (doc: StoryDoc, scenes: SketchPlan["scenes"]) => { const r = sketchInto(doc, { title: "", scenes }); if ("refused" in r) throw new Error(r.refused); return r; };

  it("stands new scenes in line and makes room for what follows", () => {
    const { doc, cut } = draw(three(), [offer("x", ["a"]), offer("y", ["x"], ["b"])]);
    expect(cut.map(l => l.id)).toEqual(["a>b"]);
    expect(["a", "x", "y", "b", "c"].map(id => doc.layout.at[id]!.y)).toEqual([0, 0, 0, 0, 0]);
    const xs = ["a", "x", "y", "b", "c"].map(id => doc.layout.at[id]!.x);
    expect(xs.every((x, i) => !i || x - xs[i - 1]! >= CARD_WIDTH)).toBe(true);
    expect(pairs(doc)).toEqual(["a>x", "b>c", "x>y", "y>b"]);
  });
  it("closes the gap it fills and carries the thread on", () => {
    const { doc, closed } = draw(ironshoreDoc(), [offer("x", ["door"], ["silent"])]);
    expect(closed).toEqual(["down"]);
    expect(scene(doc, "x").thread).toBe("who");
    expect(new Set([...places(doc).values()].map(p => `${p.x},${p.y}`)).size).toBe(doc.story.scenes.length);
  });
  it("draws nothing twice, and never a loop", () => {
    const once = draw(three(), [offer("x", ["c"])]).doc;
    expect(draw(once, [offer("x", ["c"])])).toMatchObject({ doc: once, added: [] });
    expect(sketchInto(three(), { title: "", scenes: [offer("x", ["c"], ["a"])] })).toHaveProperty("refused");
  });
});

describe("opening a scene in place", () => {
  const open = { x: 0, y: 0, width: 180, height: 100 }, grown = { width: 400, height: 380 };
  it("moves its neighbours together, and only as far as the nearest needs", () => {
    const by = makeWay(open, grown, [["beside", { x: 270, y: 0, width: 180, height: 100 }], ["further", { x: 540, y: 40, width: 180, height: 100 }], ["beneath", { x: 0, y: 320, width: 180, height: 80 }], ["lower", { x: 20, y: 500, width: 180, height: 80 }], ["before", { x: -270, y: 0, width: 180, height: 100 }]]);
    expect(Object.fromEntries(by)).toEqual({ beside: { x: 194, y: 0 }, further: { x: 194, y: 0 }, beneath: { x: 0, y: 90 }, lower: { x: 0, y: 90 } });
  });
  it("leaves alone what is already clear of it", () => {
    expect(makeWay(open, grown, [["away", { x: 900, y: 0, width: 180, height: 100 }], ["far below", { x: 0, y: 900, width: 180, height: 100 }]]).size).toBe(0);
  });
});

describe("the beats of an opened scene", () => {
  const beat = (id: string, from?: string) => ({ id, title: id, ...(from ? { from } : {}) });
  const at = (beats: Parameters<typeof stepsOf>[0]) => stepsOf(beats).map(s => `${s.beat.id} ${s.depth ? "right" : "left"} ${s.row}`);
  it("sets each branch beside the beat it leaves and keeps the rest running down", () => {
    expect(at([beat("stair"), beat("open"), beat("prints", "open"), beat("wait", "open"), beat("hums")])).toEqual(["stair left 0", "open left 1", "prints right 1", "wait right 2", "hums left 2"]);
  });
  it("never lets two beats' branches run into each other", () => {
    const steps = stepsOf([beat("a"), beat("a1", "a"), beat("a2", "a"), beat("a2x", "a2"), beat("b"), beat("b1", "b")]);
    const rows = steps.filter(s => s.depth).map(s => s.row);
    expect(new Set(rows).size).toBe(rows.length);
    expect(steps.find(s => s.beat.id === "b")).toMatchObject({ row: 3, up: 3 });
    expect(steps.find(s => s.beat.id === "a2x")).toMatchObject({ depth: 2, up: 1 });
  });
  it("carries an account on from its name instead of saying it twice", () => {
    expect(textAfter({ title: "The party found…", text: "The party found the weir open." })).toBe("…the weir open.");
    expect(textAfter({ title: "The weir", text: "The weir is open." })).toBe("The weir is open.");
    expect(textAfter({ title: "And then…", text: "Nobody knows." })).toBe("Nobody knows.");
  });
});
