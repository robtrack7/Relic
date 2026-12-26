/** How a story document is drawn at a given distance. Nothing here is saved. */
import { unplayedIn, type Unplayed } from "./aside";
import { rectsIntersect, type Point, type Rect } from "@/lib/desk/viewport";
import type { Heights } from "./actions";
import { CARD_HEIGHT, CARD_WIDTH, type Beat, type Fold, type Scene, type StoryDoc, type StorySession } from "./model";

/** cards: everything. titles: what each scene is called. points: the shape of the whole campaign. */
export type Level = "cards" | "titles" | "points";
export const levelOf = (scale: number): Level => scale >= 0.55 ? "cards" : scale >= 0.38 ? "titles" : "points";
/** Coming this close to a scene goes inside it. */
export const INSIDE = 2.6;

/** `mid` is where its lines meet it, which stays put when the card grows. */
export type Box = Rect & { readonly mid: number };
export const FOLD_HEIGHT = 84;
export const WAY_HEIGHT = 22;
export const TITLE_WIDTH = 206;

const box = (r: Rect, mid = r.y + r.height / 2): Box => ({ ...r, mid });

export function boxFor(level: Level, scale: number, at: Point, height = CARD_HEIGHT, width = CARD_WIDTH): Box {
  if (level === "cards") return box({ ...at, width, height });
  const x = at.x + width / 2, y = at.y + height / 2;
  if (level === "points") return box({ x, y, width: 0, height: 0 });
  const tall = 46 / scale;
  return box({ x: x - TITLE_WIDTH / 2, y: y - tall / 2, width: TITLE_WIDTH, height: tall });
}

/** A whole thread put away keeps its line and shows its scenes as dots. Any other fold is one stack. */
export type Stack = Readonly<{ fold: Fold; scenes: readonly Scene[]; thread?: string; at: Point }>;
export function stacksOf(doc: StoryDoc): Stack[] {
  const byId = new Map(doc.story.scenes.map(s => [s.id, s])), counts = new Map<string, number>();
  for (const s of doc.story.scenes) if (s.thread) counts.set(s.thread, (counts.get(s.thread) ?? 0) + 1);
  return doc.layout.folds.flatMap(fold => {
    const scenes = fold.members.flatMap(id => byId.get(id) ?? []).sort((a, b) => at(doc, a.id).x - at(doc, b.id).x);
    const first = scenes[0];
    if (!first) return [];
    const thread = fold.session === undefined && first.thread && scenes.every(s => s.thread === first.thread) && counts.get(first.thread) === scenes.length ? first.thread : undefined;
    return [{ fold, scenes, at: at(doc, first.id), ...(thread ? { thread } : {}) }];
  });
}
const at = (doc: StoryDoc, id: string): Point => doc.layout.at[id] ?? { x: 0, y: 0 };

/** Where a choice's own ways leave it, measured up from its foot. */
export const wayMid = (b: Rect, ways: number, index: number) => b.y + b.height - 12 - (ways - index - 0.5) * WAY_HEIGHT;

export type Now = Readonly<{ x: number; session?: number }>;
/** Between what has happened and what is planned. Nothing is drawn until something has happened. */
export function nowLine(scenes: readonly Scene[], places: ReadonlyMap<string, Rect>, sessions: readonly StorySession[]): Now | null {
  const edges = (state: Scene["state"], edge: (r: Rect) => number) => scenes.flatMap(s => { const r = places.get(s.id); return r && s.state === state && !s.sheet && s.kind !== "idea" ? [edge(r)] : []; });
  const before = edges("happened", r => r.x + r.width);
  if (!before.length) return null;
  const last = Math.max(...before), ahead = edges("planned", r => r.x).filter(x => x > last);
  const played = [...sessions.filter(s => s.state === "played").map(s => s.number), ...scenes.flatMap(s => s.session ?? [])];
  return { x: ahead.length ? (last + Math.min(...ahead)) / 2 : last + 46, ...(played.length ? { session: Math.max(...played) } : {}) };
}
/** Pulling Now back over the story: the session the line has come to rest after. */
export const sessionAt = (scenes: readonly Scene[], places: ReadonlyMap<string, Rect>, x: number) =>
  Math.max(0, ...scenes.flatMap(s => { const r = places.get(s.id); return s.session && s.state === "happened" && r && r.x + r.width / 2 <= x ? [s.session] : []; }));

/** The last session played that still has something nobody has said anything about: scenes that were ready for it, and plans it never reached. */
export function toSettle(doc: StoryDoc, sessions: readonly StorySession[]): { session: StorySession; scenes: readonly Scene[]; unplayed: Unplayed } | null {
  const session = sessions.filter(s => s.state === "played").at(-1);
  if (!session || session.reviewed || (doc.layout.asked ?? 0) >= session.number) return null;
  const used = new Set(session.scenes), scenes = doc.story.scenes.filter(s => used.has(s.id) && s.state !== "happened" && !s.sheet && !s.record);
  const unplayed = unplayedIn(doc, session);
  return scenes.length || unplayed.scenes.length || unplayed.beats.length ? { session, scenes, unplayed } : null;
}
export const nextSession = (sessions: readonly StorySession[]) => Math.max(0, ...sessions.map(s => s.number)) + 1;
export const preparedFor = (sessions: readonly StorySession[], sceneId: string) => sessions.find(s => s.state !== "played" && s.scenes.includes(sceneId));

/** Follow a line of scenes in the order they come: past first, then as they are laid out. */
export function pathOf(scenes: readonly Scene[], places: ReadonlyMap<string, Rect>): string[] {
  return scenes.filter(s => places.has(s.id)).sort((a, b) => places.get(a.id)!.x - places.get(b.id)!.x).map(s => s.id);
}

export type Dot = Readonly<{ beat: Beat; x: number; y: number; main: boolean; from?: Point }>;
/** How far apart a scene's beats may stand and still end within this width. */
export const beatStep = (beats: readonly Beat[], width: number, most: number) => Math.min(most, Math.max(6, width / Math.max(1, ...beatDots(beats, { x: 1, y: 1 }, { x: 0, y: 0 }).map(d => d.x))));
/** Beats as connected dots: those that follow in a row, and branches stepping down from the beat they leave. */
export function beatDots(beats: readonly Beat[], step = { x: 20, y: 12 }, origin: Point = { x: 5, y: 5 }): Dot[] {
  const placed = new Map<string, Dot>(), taken = new Map<string, number>();
  let column = -1;
  return beats.map(beat => {
    const parent = beat.from ? placed.get(beat.from) : undefined;
    let dot: Dot;
    if (!parent) dot = { beat, x: origin.x + ++column * step.x, y: origin.y, main: true };
    else {
      const x = parent.x + step.x, floor = taken.get(String(x)) ?? origin.y;
      // The first beat to carry on along a branch stays level with it.
      const y = Math.max(parent.main || [...placed.values()].some(d => d.beat.from === parent.beat.id) ? parent.y + step.y : parent.y, floor + step.y);
      taken.set(String(x), y);
      dot = { beat, x, y, main: false, from: { x: parent.x, y: parent.y } };
    }
    placed.set(beat.id, dot);
    return dot;
  });
}

/** Scenes whose beats would land on the card beneath them, so theirs go above instead. */
export function crowdedBelow(places: ReadonlyMap<string, Rect>, withBeats: ReadonlySet<string>): Set<string> {
  const all = [...places];
  return new Set([...withBeats].filter(id => {
    const r = places.get(id);
    if (!r) return false;
    const under = { x: r.x, y: r.y + r.height + 2, width: r.width * 0.75, height: 36 }, over = { ...under, y: r.y - 38 };
    return all.some(([other, o]) => other !== id && rectsIntersect(under, o)) && !all.some(([other, o]) => other !== id && rectsIntersect(over, o));
  }));
}

/** Room left between an opened scene and whatever it moved. */
const CLEAR = { beside: 64, beneath: 30 };
/**
 * When a scene opens in place, what stood beside it steps aside and what stood
 * beneath steps down: together, so they keep their own spacing, and only as far
 * as the nearest of them needs.
 */
export function makeWay(open: Rect, grown: { width: number; height: number }, others: Iterable<readonly [string, Rect]>): Map<string, Point> {
  const beside: string[] = [], beneath: string[] = [];
  let x = Infinity, y = Infinity;
  for (const [id, r] of others) {
    if (r.x >= open.x + open.width * 0.6) { beside.push(id); x = Math.min(x, r.x); }
    else if (r.y >= open.y + open.height * 0.6 && r.x + r.width > open.x - 20) { beneath.push(id); y = Math.min(y, r.y); }
  }
  const need = (edge: number, nearest: number, growth: number) => Math.min(growth, Math.max(0, edge - nearest));
  const dx = need(open.x + grown.width + CLEAR.beside, x, grown.width - open.width), dy = need(open.y + grown.height + CLEAR.beneath, y, grown.height - open.height);
  const by = new Map<string, Point>();
  if (dx) for (const id of beside) by.set(id, { x: dx, y: 0 });
  if (dy) for (const id of beneath) by.set(id, { x: 0, y: dy });
  return by;
}

export const heightsOf = (heights: Heights, id: string) => heights[id] ?? CARD_HEIGHT;
