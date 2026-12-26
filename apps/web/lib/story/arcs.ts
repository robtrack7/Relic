/** Sessions the GM has pencilled in ahead of Now: a line on the canvas where each one should end, and what it is for. */
import type { Rect } from "@/lib/desk/viewport";
import { GAP_X, type Heights, sceneRect } from "./actions";
import { CARD_WIDTH, type Arc, type Scene, type StoryDoc, type StorySession } from "./model";
import { canPrepare } from "./start";
import { nowLine } from "./view";

/** From one line to the next, and the scenes standing between them. */
export type Stretch = Readonly<{ session: number; from: number; to: number; name?: string; aim?: string; scenes: readonly string[]; /** Its session has been started in Prepare. */ started?: StorySession }>;

/** Lines keep at least this far apart, so each session has room for a scene. */
export const ROOM = 60;
const EDGE = 46;

/** The first session that hasn't been played. */
export const firstAhead = (sessions: readonly StorySession[], scenes: readonly Scene[] = []) =>
  1 + Math.max(0, ...sessions.filter(s => s.state === "played").map(s => s.number), ...scenes.flatMap(s => s.state === "happened" ? s.session ?? [] : []));

const withArcs = (doc: StoryDoc, arcs: readonly Arc[]): StoryDoc => {
  const { arcs: _, ...layout } = doc.layout;
  return { ...doc, layout: arcs.length ? { ...layout, arcs: [...arcs].sort((a, b) => a.session - b.session) } : layout };
};
const ahead = (scene: Scene) => scene.state !== "happened" && !scene.sheet && scene.kind !== "idea";
const middle = (r: Rect) => r.x + r.width / 2;

/** Where every scene that counts stands, whatever the zoom or the folds. */
export function standing(doc: StoryDoc, heights: Heights = {}): Map<string, Rect> {
  const shelf = new Set(doc.layout.shelf);
  return new Map(doc.story.scenes.filter(s => !shelf.has(s.id) && !s.sheet && doc.layout.at[s.id]).map(s => [s.id, sceneRect(doc, s.id, heights)]));
}
/** Now, or just before the first scene when nothing has happened yet. */
export function beginning(doc: StoryDoc, sessions: readonly StorySession[], places: ReadonlyMap<string, Rect>): number {
  const now = nowLine(doc.story.scenes.filter(s => places.has(s.id)), places, sessions);
  return now?.x ?? Math.min(0, ...(places.size ? [Math.min(...[...places.values()].map(r => r.x)) - EDGE] : []));
}

/** The planned sessions as they stand. A line for a session already played is over and done with. */
export function stretches(doc: StoryDoc, sessions: readonly StorySession[], places = standing(doc)): Stretch[] {
  const first = firstAhead(sessions, doc.story.scenes), start = beginning(doc, sessions, places);
  let from = start;
  return (doc.layout.arcs ?? []).filter(a => a.session >= first).sort((a, b) => a.session - b.session).map(arc => {
    const to = Math.max(arc.x, from + ROOM), low = from === start ? -Infinity : from;
    const scenes = doc.story.scenes.filter(s => { const r = places.get(s.id); return r && ahead(s) && middle(r) > low && middle(r) <= to; }).sort((a, b) => places.get(a.id)!.x - places.get(b.id)!.x || places.get(a.id)!.y - places.get(b.id)!.y).map(s => s.id);
    const started = sessions.find(s => s.number === arc.session && s.state !== "played"), stretch = { session: arc.session, from, to, ...(arc.name ? { name: arc.name } : {}), ...(arc.aim ? { aim: arc.aim } : {}), scenes, ...(started ? { started } : {}) };
    from = to;
    return stretch;
  });
}

/** What moving a line would change in the sessions already being prepared: only scenes that crossed it, and only where the session doesn't already agree. */
export type Redrawn = Readonly<{ session: number; add: readonly string[]; out: readonly string[] }>;
export function redrawn(doc: StoryDoc, was: readonly Stretch[], now: readonly Stretch[]): Redrawn[] {
  const can = new Set(doc.story.scenes.filter(s => canPrepare(doc, s) && s.kind !== "anchor").map(s => s.id));
  return now.flatMap(({ session, scenes, started }) => {
    const before = was.find(w => w.session === session)?.scenes;
    if (!before || started?.state !== "planned" && started?.state !== "ready") return [];
    const add = scenes.filter(id => can.has(id) && !before.includes(id) && !started.scenes.includes(id)), out = before.filter(id => !scenes.includes(id) && started.scenes.includes(id));
    return add.length || out.length ? [{ session, add, out }] : [];
  });
}

/** The session the next line is for. One being played now is past planning. */
export function nextToPlan(sessions: readonly StorySession[], scenes: readonly Scene[], known: readonly Stretch[]): number {
  let session = (known.at(-1)?.session ?? firstAhead(sessions, scenes) - 1) + 1;
  while (sessions.some(s => s.number === session && s.state === "in_play")) session++;
  return session;
}

/** Mark out one more session after the last: past what is already prepared for it, or the next few steps of the story. */
export function planSession(doc: StoryDoc, sessions: readonly StorySession[], heights: Heights = {}, at?: number): StoryDoc {
  const places = standing(doc, heights), known = stretches(doc, sessions, places), from = known.at(-1)?.to ?? beginning(doc, sessions, places), session = nextToPlan(sessions, doc.story.scenes, known);
  const old = (doc.layout.arcs ?? []).filter(a => known.some(k => k.session === a.session));
  if (at !== undefined && at > from + ROOM) return withArcs(doc, [...old, { session, x: Math.round(at) }]);
  const next = doc.story.scenes.filter(s => ahead(s) && places.has(s.id) && middle(places.get(s.id)!) > from), prepared = new Set(sessions.find(s => s.number === session)?.scenes);
  const columns: { left: number; right: number }[] = [];
  for (const r of next.map(s => places.get(s.id)!).sort((a, b) => a.x - b.x)) { const last = columns.at(-1); if (last && r.x < last.left + CARD_WIDTH * 0.6) last.right = Math.max(last.right, r.x + r.width); else columns.push({ left: r.x, right: r.x + r.width }); }
  const far = Math.max(-Infinity, ...next.filter(s => prepared.has(s.id)).map(s => places.get(s.id)!.x)), count = Math.max(columns.filter(c => c.left <= far).length, Math.min(3, columns.length)), last = columns[count - 1], after = columns[count];
  const x = !last ? from + 3 * (CARD_WIDTH + GAP_X) : after ? Math.max(last.right, (last.right + after.left) / 2) : last.right + EDGE;
  return withArcs(doc, [...old, { session, x: Math.round(Math.max(x, from + ROOM)) }]);
}
/** A line stays between its neighbours. */
export function moveArc(doc: StoryDoc, sessions: readonly StorySession[], session: number, x: number, heights: Heights = {}): StoryDoc {
  const known = stretches(doc, sessions, standing(doc, heights)), i = known.findIndex(k => k.session === session);
  if (i < 0) return doc;
  const to = Math.round(Math.min(Math.max(x, known[i]!.from + ROOM), known[i + 1] ? known[i + 1]!.to - ROOM : Infinity));
  return withArcs(doc, doc.layout.arcs!.map(a => a.session === session ? { ...a, x: to } : a));
}
export const describeArc = (doc: StoryDoc, session: number, words: { name?: string; aim?: string }): StoryDoc => withArcs(doc, (doc.layout.arcs ?? []).map(a => {
  if (a.session !== session) return a;
  const name = (words.name ?? a.name ?? "").trim(), aim = (words.aim ?? a.aim ?? "").trim();
  return { session, x: a.x, ...(name ? { name } : {}), ...(aim ? { aim } : {}) };
}));
/** Its scenes fall to the session after it, and later sessions move up by one. */
export const dropArc = (doc: StoryDoc, session: number): StoryDoc => withArcs(doc, (doc.layout.arcs ?? []).filter(a => a.session !== session).map(a => a.session > session ? { ...a, session: a.session - 1 } : a));

/** The plans in words, for Prepare and the Librarian. */
export const plannedSessions = (doc: StoryDoc, sessions: readonly StorySession[]) => stretches(doc, sessions).map(({ session, name, aim, scenes }) => ({ session, ...(name ? { name } : {}), ...(aim ? { aim } : {}), scenes }));
