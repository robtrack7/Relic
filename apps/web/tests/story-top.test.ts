import { describe, expect, it } from "vitest";
import { joinToThread, linkThread, takeOffThread } from "@/lib/story/actions";
import { canvasOf, diff, merge, readCanvas, readPatch } from "@/lib/story/canvas";
import { linkId, threadsOf, TOP, type Scene, type StoryDoc } from "@/lib/story/model";
import { castOf, joinThread, openThreads, threadAlone } from "@/lib/story/threads";
import { arrangeTop, gatherThreads, hasSagas, partSaga, planTop, REST } from "@/lib/story/top";

const A = "00000000-0000-4000-8000-00000000000a", B = "00000000-0000-4000-8000-00000000000b", C = "00000000-0000-4000-8000-00000000000c", X = "00000000-0000-4000-8000-0000000000f1", Y = "00000000-0000-4000-8000-0000000000f2", Z = "00000000-0000-4000-8000-0000000000f3", S = "00000000-0000-4000-8000-0000000000e1";
const scene = (id: string, thread?: string, more: Partial<Scene> = {}): Scene => ({ id, kind: "scene", title: id, text: "", state: "planned", beats: [], entities: [], ...(thread ? { thread } : {}), ...more });
const doc = (): StoryDoc => ({
  story: { name: "Story", scenes: [scene(A, X), scene(B, Y), scene(C)], links: [{ id: linkId(A, B), from: A, to: B }], pressures: [], threads: [{ id: X, name: "Bell", colour: "blue" }, { id: Y, name: "Debt", colour: "purple" }, { id: Z, name: "Harbour", colour: "teal" }] },
  layout: { at: { [A]: { x: 0, y: 0 }, [B]: { x: 400, y: 0 }, [C]: { x: 800, y: 0 } }, shelf: [], folds: [], cards: "mixed" }
});
const on = (d: StoryDoc, id: string) => threadsOf(d.story.scenes.find(s => s.id === id));

describe("a scene on several threads", () => {
  it("keeps the thread it was on, and lets go of either", () => {
    const both = joinToThread(doc(), [A], Y);
    expect(on(both, A)).toEqual([X, Y]);
    expect(on(takeOffThread(both, [A], Y), A)).toEqual([X]);
    expect(on(takeOffThread(both, [A], X), A)).toEqual([Y]);
    expect(on(takeOffThread(takeOffThread(both, [A], X), [A], Y), A)).toEqual([]);
    expect(joinToThread(both, [A], Y)).toBe(both);
  });
  it("is part of each of them", () => {
    const both = joinToThread(doc(), [B], Z);
    expect([...threadAlone(both, Z).on]).toEqual([B]);
    expect([...threadAlone(both, Y).on]).toEqual([B]);
    expect(openThreads(doc()).map(t => t.id)).toEqual([Z]);
    expect(openThreads(both)).toEqual([]);
  });
  it("draws a line in the thread both its scenes share", () => {
    const both = joinToThread(doc(), [B], X), { story } = both;
    expect(linkThread(story, story.links[0]!, new Map(story.scenes.map(s => [s.id, s])))).toBe(X);
  });
  it("survives being saved, and two windows", () => {
    const base = doc(), both = joinToThread(base, [A], Y), patch = readPatch(JSON.parse(JSON.stringify(diff(base, both, {}, 0))));
    expect(patch?.scenes?.[0]?.scene).toMatchObject({ thread: X, also: [Y] });
    expect(on(merge(base, both, joinToThread(base, [B], Z)), A)).toEqual([X, Y]);
  });
  it("is kept beside a record, whose own words belong to the world", () => {
    const base = doc(), recorded = { ...base, story: { ...base.story, scenes: base.story.scenes.map(s => s.id === A ? { ...s, record: "review" as const } : s) } };
    expect(readCanvas(JSON.parse(JSON.stringify(canvasOf(joinToThread(recorded, [A], Y))))).also).toEqual({ [A]: [Y] });
  });
});

describe("the top of the story", () => {
  const saga = { id: S, name: "The Norfell Coast" };
  it("is there once something has been gathered", () => {
    expect(hasSagas(doc())).toBe(false);
    const one = gatherThreads(doc(), [X, Y], saga);
    expect(hasSagas(one)).toBe(true);
    expect(planTop(one).map(c => c.id)).toEqual([S, Z, REST]);
    expect(planTop(one)[0]).toMatchObject({ kind: "saga", scenes: 2 });
    expect(hasSagas(partSaga(one, S))).toBe(false);
    expect(partSaga(one, S).story).toBe(one.story);
  });
  it("counts a scene on two threads once", () => { expect(planTop(gatherThreads(joinToThread(doc(), [A], Y), [X, Y], saga))[0]).toMatchObject({ scenes: 2 }); });
  it("leaves things where the GM put them, keeps the rest clear, and remembers", () => {
    const put = arrangeTop(gatherThreads(doc(), [X], saga), [[Y, { x: 10, y: 20 }]]), cards = planTop(put);
    expect(cards.find(c => c.id === Y)!.rect).toMatchObject({ x: 10, y: 20 });
    for (const [i, a] of cards.entries()) for (const b of cards.slice(i + 1)) expect(a.rect.x < b.rect.x + b.rect.width && b.rect.x < a.rect.x + a.rect.width && a.rect.y < b.rect.y + b.rect.height && b.rect.y < a.rect.y + a.rect.height).toBe(false);
    expect(readCanvas(JSON.parse(JSON.stringify(canvasOf(put)))).rooms?.[TOP]).toEqual({ [Y]: { x: 10, y: 20 } });
  });
  it("puts a scene made inside a saga on the thread beside it", () => {
    const base = doc(), id = "00000000-0000-4000-8000-00000000000d", made: StoryDoc = { ...base, story: { ...base.story, scenes: [...base.story.scenes, scene(id)] }, layout: { ...base.layout, at: { ...base.layout.at, [id]: { x: 420, y: 160 } } } };
    expect(on(joinThread(base, made, [X, Y]) as StoryDoc, id)).toEqual([Y]);
    expect(on(joinThread(base, made, X) as StoryDoc, id)).toEqual([X]);
  });
  it("gathers everyone from its threads once", () => {
    const base = doc(), who = { id: "mara", name: "Mara", kind: "person" as const }, met = { ...base, story: { ...base.story, scenes: base.story.scenes.map(s => ({ ...s, entities: [{ entityId: "mara" }] })) } };
    expect(castOf(met, [X, Y], new Map([["mara", who]])).map(m => m.entity.id)).toEqual(["mara"]);
  });
});
