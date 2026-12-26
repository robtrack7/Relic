/** A scene as a board of its own: where things stand on it, and what can be done to the lines between its beats. Pure. */
import type { Point, Rect } from "@/lib/desk/viewport";
import { rectsIntersect } from "@/lib/desk/viewport";
import { connect, disconnect, downstream, removeBeat, sceneOf, setPicture, unlinkEntity, type Outcome } from "./actions";
import { BEAT, beatLines, closeUp, reaches, standBeats, withLines, type Joined, type Stand } from "./beats";
import type { Beat, BeatLine, Entity, Scene, Story, StoryDoc } from "./model";

/* Where things stand */

/** Whoever and whatever is in the scene has a card on its board. */
export type RoomCard = Entity & Readonly<{ part?: string }>;
const PERSON = { width: 116, height: 196 }, PLACE = { width: 230, height: 184 }, NOTE = { width: BEAT.width, height: 96 }, PICTURED = { width: BEAT.width, height: 156 };
export const cardSize = (e: Pick<RoomCard, "kind" | "image">) => e.kind === "person" || e.kind === "faction" ? PERSON : e.kind === "place" ? PLACE : e.image ? PICTURED : NOTE;
/** The scene's own words stand at the top left. Nothing else is laid out over them. */
export const WORDS = { width: 470 };
const TALL = 96;
export const beatRect = (at: Point): Rect => ({ x: at.x, y: at.y - TALL / 2, width: BEAT.width, height: TALL });

export type RoomPlan = Readonly<{
  stands: readonly Stand[];
  /** Left edge and middle of each beat. */
  beats: ReadonlyMap<string, Point>;
  /** Top left of each card. */
  cards: ReadonlyMap<string, Point>;
  /** The foot of the scene's words. */
  words: Point;
  /** Left edge and middle of each scene next door. They stand outside everything between them until the GM moves one. */
  doors: ReadonlyMap<string, Point>;
}>;
/** The scene's own picture is on its board too, under this name. */
export const PICTURE = "picture";
const DOOR_GAP = 84;
export const DOOR = { width: 196, height: 92, step: 124 };
export const doorRect = (at: Point): Rect => ({ x: at.x, y: at.y - DOOR.height / 2, width: DOOR.width, height: DOOR.height });
/** The scenes that lead here, and the ones this leads to. */
export type NextDoor = Readonly<{ into: readonly string[]; out: readonly string[] }>;

/** Beats in the middle, people and places above, what turns up below. Whatever the GM has put somewhere stays there, and the rest keeps clear of it. */
export function planRoom(beats: readonly Beat[], cards: readonly RoomCard[], put: Readonly<Record<string, Point>> = {}, near: NextDoor = { into: [], out: [] }): RoomPlan {
  const stands = standBeats(beats), at = new Map<string, Point>(), seats = new Map<string, Point>(), taken: Rect[] = [];
  for (const { beat } of stands) { const p = put[beat.id]; if (p) { at.set(beat.id, p); taken.push(beatRect(p)); } }
  for (const c of cards) { const p = put[c.id]; if (p) { seats.set(c.id, p); taken.push({ ...p, ...cardSize(c) }); } }
  const clear = (rect: Rect, step: Point): Point => {
    let { x, y } = rect;
    for (let i = 0; i < 60 && taken.some(t => rectsIntersect(t, { ...rect, x, y })); i++) { x += step.x; y += step.y; }
    taken.push({ ...rect, x, y });
    return { x, y };
  };
  for (const s of stands) if (!at.has(s.beat.id)) {
    const spot = clear(beatRect({ x: s.column * (BEAT.width + BEAT.gap), y: s.row * BEAT.row }), { x: 0, y: 30 });
    at.set(s.beat.id, { x: spot.x, y: spot.y + TALL / 2 });
  }
  const rows = stands.map(s => s.row * BEAT.row), foot = Math.min(0, ...rows) - TALL / 2 - 60, under = Math.max(0, ...rows) + TALL / 2 + 72;
  // People, then places, in rows that grow upwards beside the scene's words.
  const across = Math.max(1100, (Math.max(0, ...stands.map(s => s.column)) + 1) * (BEAT.width + BEAT.gap)), first = WORDS.width + 50;
  let x = first, row = 0;
  for (const c of cards.filter(c => cardSize(c) === PERSON || cardSize(c) === PLACE)) {
    if (seats.has(c.id)) continue;
    const size = cardSize(c);
    if (x > first && x + size.width > across) { x = first; row++; }
    seats.set(c.id, clear({ x, y: foot - PERSON.height - row * (PERSON.height + 20), ...size }, { x: 0, y: -30 }));
    x += size.width + 20;
  }
  // Each thing stands beneath the beat it turns up in.
  let next = 0;
  const notes = cards.filter(c => !seats.has(c.id)).map(c => { const beat = beats.find(b => b.entities?.some(l => l.entityId === c.id)); return { c, x: beat ? at.get(beat.id)!.x : -1 }; }).sort((a, b) => a.x - b.x);
  for (const { c, x: want } of notes) {
    const left = Math.max(next, want);
    const spot = clear({ x: left, y: under, ...cardSize(c) }, { x: 0, y: 30 });
    seats.set(c.id, spot); next = left + BEAT.width + 24;
  }
  const edges = [...at.values()], left = Math.min(0, ...edges.map(p => p.x)) - DOOR_GAP - DOOR.width, right = Math.max(BEAT.width, ...edges.map(p => p.x + BEAT.width)) + DOOR_GAP;
  const column = (ids: readonly string[], x: number) => ids.map((id, i) => [id, put[id] ?? { x, y: (i - (ids.length - 1) / 2) * DOOR.step }] as const);
  return { stands, beats: at, cards: seats, words: { x: 0, y: foot }, doors: new Map([...column(near.into, left), ...column(near.out, right)]) };
}

/** Puts something somewhere on a scene's board. The story does not change. */
export const putInRoom = (doc: StoryDoc, sceneId: string, id: string, at: Point): StoryDoc => arrangeRoom(doc, sceneId, [[id, at]]);
export const arrangeRoom = (doc: StoryDoc, sceneId: string, places: Iterable<readonly [string, Point]>): StoryDoc =>
  ({ ...doc, layout: { ...doc.layout, rooms: { ...doc.layout.rooms, [sceneId]: { ...doc.layout.rooms?.[sceneId], ...Object.fromEntries([...places].map(([id, at]) => [id, { x: Math.round(at.x), y: Math.round(at.y) }])) } } } });
/** Takes things off a scene's board. A beat goes, someone is no longer in the scene, and a scene next door is no longer joined to it. */
export function clearFromRoom(doc: StoryDoc, sceneId: string, ids: ReadonlySet<string>): StoryDoc {
  const scene = sceneOf(doc, sceneId);
  if (!scene || scene.record) return doc;
  let next = doc;
  for (const id of ids) {
    if (id === PICTURE) next = setPicture(next, sceneId, undefined);
    else if (scene.beats.some(b => b.id === id)) next = removeBeat(next, sceneId, id);
    else if (doc.story.scenes.some(s => s.id === id)) for (const l of doc.story.links) { if (l.from === sceneId && l.to === id || l.to === sceneId && l.from === id) next = disconnect(next, l.id); }
    else next = unlinkEntity(next, sceneId, id);
  }
  return next;
}
/** Lays the whole board out again. */
export const tidyRoom = (doc: StoryDoc, sceneId: string): StoryDoc => {
  if (!doc.layout.rooms?.[sceneId]) return doc;
  const { [sceneId]: _, ...rooms } = doc.layout.rooms;
  return { ...doc, layout: { ...doc.layout, rooms } };
};

/* The lines between beats */

const change = (doc: StoryDoc, sceneId: string, how: (beats: readonly Beat[], lines: readonly Joined[], scene: Scene) => Beat[] | null): StoryDoc => {
  const scene = sceneOf(doc, sceneId);
  if (!scene || scene.record) return doc;
  const beats = how(scene.beats, beatLines(scene.beats), scene);
  if (!beats) return doc;
  const { maker: _, ...mine } = scene;
  return { ...doc, story: { ...doc.story, scenes: doc.story.scenes.map(s => s === scene ? { ...mine, beats } : s) } };
};

/** One beat leads to another. */
export function joinBeats(doc: StoryDoc, sceneId: string, from: string, to: string): Outcome {
  const scene = sceneOf(doc, sceneId), lines = beatLines(scene?.beats ?? []);
  if (from === to) return { refused: "A beat can’t follow itself." };
  if (!scene || ![from, to].every(id => scene.beats.some(b => b.id === id))) return { refused: "That beat is gone." };
  if (lines.some(l => l.from === from && l.to === to)) return { doc };
  if (reaches(lines, to, from)) return { refused: "That would make a loop." };
  return { doc: change(doc, sceneId, beats => withLines(beats, [...lines, { from, to }])) };
}
export const partBeats = (doc: StoryDoc, sceneId: string, from: string, to: string) =>
  change(doc, sceneId, (beats, lines) => withLines(beats, lines.filter(l => l.from !== from || l.to !== to)));
/** What the GM says of a line between beats. */
export const describeBeatLine = (doc: StoryDoc, sceneId: string, from: string, to: string, says: Pick<BeatLine, "standing" | "condition">) =>
  change(doc, sceneId, (beats, lines) => withLines(beats, lines.map(l => {
    if (l.from !== from || l.to !== to) return l;
    const { standing, condition } = { ...l, ...says };
    return { from, to, ...(standing ? { standing } : {}), ...(condition?.trim() ? { condition: condition.trim() } : {}) };
  })));

/** Slots a beat into a line. Wherever it came from closes up behind it. */
export function slotBeat(doc: StoryDoc, sceneId: string, id: string, from: string, to: string): Outcome {
  const scene = sceneOf(doc, sceneId);
  if (!scene || id === from || id === to) return { doc };
  const all = beatLines(scene.beats), line = all.find(l => l.from === from && l.to === to);
  if (!line) return { refused: "That line is gone." };
  const lines = closeUp(all, id).filter(l => l.from !== from || l.to !== to);
  if (reaches(lines, to, from)) return { refused: "That would make a loop." };
  return { doc: change(doc, sceneId, beats => withLines(beats, [...lines, { ...line, to: id }, { from: id, to }])) };
}

/** A beat's place in its one line of beats, a step sooner or later. Null when there is nowhere for it to go. */
export function stepBeat(doc: StoryDoc, sceneId: string, id: string, way: "sooner" | "later"): StoryDoc | null {
  const scene = sceneOf(doc, sceneId);
  if (!scene) return null;
  const lines = beatLines(scene.beats), before = lines.filter(l => l.to === id), after = lines.filter(l => l.from === id), [near] = way === "sooner" ? before : after;
  if (!near || before.length > 1 || after.length > 1) return null;
  const other = way === "sooner" ? near.from : near.to, beyond = lines.filter(l => way === "sooner" ? l.to === other : l.from === other);
  if (beyond.length > 1 || lines.filter(l => way === "sooner" ? l.from === other : l.to === other).length > 1) return null;
  const rest = closeUp(lines, id);
  const next = way === "sooner"
    ? [...rest.filter(l => l.to !== other), ...beyond.map(l => ({ ...l, to: id })), { from: id, to: other }]
    : [...rest.filter(l => l.from !== other), { from: other, to: id }, ...beyond.map(l => ({ ...l, from: id }))];
  return change(doc, sceneId, beats => withLines(beats, next));
}

/* Leading out to another scene */

/** The beats a line to another scene leaves by. Without any, the scene as a whole leads there. */
export const leavesBy = (scene: Scene, beats: readonly string[] | undefined) => (beats ?? []).filter(id => scene.beats.some(b => b.id === id));

/** A beat leads to a different scene. The two scenes are joined if they weren't. */
export function leaveBy(doc: StoryDoc, sceneId: string, beatId: string, to: string): Outcome {
  const scene = sceneOf(doc, sceneId);
  if (!scene?.beats.some(b => b.id === beatId)) return { refused: "That beat is gone." };
  const joined = connect(doc, sceneId, to);
  if (!joined.doc) return joined;
  return { doc: { ...joined.doc, story: { ...joined.doc.story, links: joined.doc.story.links.map(l => l.from === sceneId && l.to === to ? { ...l, beats: [...new Set([...leavesBy(scene, l.beats), beatId])] } : l) } } };
}
/** The scenes stay joined while anything else leads there. When this was the only way, the line goes. */
export function stopLeaving(doc: StoryDoc, sceneId: string, beatId: string, to: string): StoryDoc {
  const link = doc.story.links.find(l => l.from === sceneId && l.to === to), scene = sceneOf(doc, sceneId);
  if (!link || !scene) return doc;
  const beats = leavesBy(scene, link.beats).filter(id => id !== beatId);
  return beats.length ? { ...doc, story: { ...doc.story, links: doc.story.links.map(l => l === link ? { ...l, beats } : l) } } : disconnect(doc, link.id);
}

export type Payoff = Readonly<{ id: string; title: string }>;
/** The next scene where a clue matters again. */
export function paysOffIn(story: Story, scene: Scene, entityId: string): Payoff | undefined {
  const after = downstream(story.links, scene.id);
  const hit = story.scenes.find(s => s.id !== scene.id && after.has(s.id) && s.entities.some(e => e.entityId === entityId));
  return hit && { id: hit.id, title: hit.title };
}
