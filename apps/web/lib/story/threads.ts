/** Threads before they have a place in the story, and a thread seen on its own. */
import type { Point, Rect } from "@/lib/desk/viewport";
import { boundsOf } from "@/lib/desk/viewport";
import { clearBelow, GAP_X, onThread, setThread, threadOf, type Heights, type Outcome } from "./actions";
import { standing } from "./arcs";
import { isOn, threadsOf, type Entity, type StoryDoc, type Thread } from "./model";

/** What each thread is linked to in the world, by the thread's id. */
export type ThreadTies = Readonly<Record<string, readonly string[]>>;

/** Named threads that nothing on the canvas carries yet. They wait beside the story. */
export function openThreads({ story, layout }: StoryDoc): Thread[] {
  const shelf = new Set(layout.shelf), begun = new Set(story.scenes.flatMap(s => !shelf.has(s.id) && !s.sheet && s.kind !== "idea" ? threadsOf(s) : []));
  return story.threads.filter(t => t.name.trim() && !begun.has(t.id));
}

/** The scenes of one thread or of a saga's threads, and the ones elsewhere that their lines pass through on the way from one to another. */
export function threadAlone(doc: StoryDoc, ids: string | readonly string[]): { on: ReadonlySet<string>; through: ReadonlySet<string> } {
  const on = new Set([ids].flat().flatMap(id => [...onThread(doc, id)])), into = new Set<string>(), out = new Set<string>();
  for (const { from, to } of doc.story.links) { if (on.has(from) && !on.has(to)) into.add(to); if (on.has(to) && !on.has(from)) out.add(from); }
  return { on, through: new Set([...into].filter(s => out.has(s))) };
}

/** While a thread is seen on its own, whatever the GM adds is part of it. In a saga, it joins the thread it was put nearest to. */
export function joinThread(before: StoryDoc, result: StoryDoc | Outcome, ids: string | readonly string[]): StoryDoc | Outcome {
  const after = "story" in result ? result : result.doc, threads = after ? [ids].flat().flatMap(id => threadOf(after, id) ?? []) : [], [first] = threads;
  if (!after || !first) return result;
  const here = (doc: StoryDoc) => { const shelf = new Set(doc.layout.shelf); return doc.story.scenes.filter(s => !shelf.has(s.id)); };
  const was = new Set(here(before).map(s => s.id)), added = here(after).filter(s => !s.thread && !was.has(s.id)).map(s => s.id);
  if (!added.length) return result;
  if (threads.length === 1) return setThread(after, added, first);
  const at = (id: string) => after.layout.at[id] ?? { x: 0, y: 0 }, theirs = here(after).filter(s => threads.some(t => isOn(s, t.id)));
  return added.reduce((doc, id) => {
    const p = at(id), [near] = theirs.map(s => ({ s, far: Math.hypot((at(s.id).x - p.x) / 2, at(s.id).y - p.y) })).sort((a, b) => a.far - b.far);
    return setThread(doc, [id], near && threads.find(t => isOn(near.s, t.id)) || first);
  }, after);
}

export type CastMember = Readonly<{ entity: Entity; /** The thread's scenes they are in. None when only the thread itself is linked to them. */ scenes: readonly string[] }>;
/** Who and what a thread is about, in the order the story meets them. Then those it is linked to that no scene has used yet. */
export function castOf(doc: StoryDoc, ids: string | readonly string[], entities: ReadonlyMap<string, Entity>, ties: ThreadTies = {}): CastMember[] {
  const shelf = new Set(doc.layout.shelf), met = new Map<string, string[]>(), threads = [ids].flat();
  const scenes = doc.story.scenes.filter(s => threads.some(id => isOn(s, id)) && !shelf.has(s.id)).sort((a, b) => (doc.layout.at[a.id]?.x ?? 0) - (doc.layout.at[b.id]?.x ?? 0));
  for (const s of scenes) for (const who of new Set([...s.entities, ...s.beats.flatMap(b => b.entities ?? [])].map(e => e.entityId))) met.set(who, [...met.get(who) ?? [], s.id]);
  for (const who of threads.flatMap(id => ties[id] ?? [])) if (!met.has(who)) met.set(who, []);
  return [...met].flatMap(([who, scenes]) => { const entity = entities.get(who); return entity ? [{ entity, scenes }] : []; });
}

/** Where an open thread comes from, in a few words: its places, or whatever else it is linked to. */
export function tiedTo(id: string, entities: ReadonlyMap<string, Entity>, ties: ThreadTies = {}): string {
  const all = (ties[id] ?? []).flatMap(who => entities.get(who) ?? []), places = all.filter(e => e.kind === "place"), named = (places.length ? places : all).map(e => e.name);
  return named.length > 2 ? `${named.slice(0, 2).join(", ")} and ${named.length - 2} more` : named.join(" and ");
}

/** How far apart people stand around a thread, and how deep a row of them is. */
export const CAST = { step: 132, row: 118, off: 106, least: 4, rows: 2 } as const;
/** How many stand side by side above or below a thread this wide. */
export const castAcross = (width: number, k = 1) => Math.max(CAST.least, Math.floor(width / (CAST.step * k)) + 1);
/** Rows centred on the thread, going outwards from it. `k` keeps them readable from further away. */
export function castSeats(count: number, middle: Rect, side: "above" | "below", k = 1): Point[] {
  const across = castAcross(middle.width, k), x = middle.x + middle.width / 2;
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / across), inRow = Math.min(across, count - row * across), away = (CAST.off + row * CAST.row) * k;
    return { x: x + (i % across - (inRow - 1) / 2) * CAST.step * k, y: side === "above" ? middle.y - away : middle.y + middle.height + away - 34 * k };
  });
}

/** Where a thread's first scene goes when nobody has said: just after Now, clear of everything else. */
export function startSpot(doc: StoryDoc, now: number | undefined, heights: Heights = {}): Point {
  const all = boundsOf([...standing(doc, heights).values()]);
  if (!all) return { x: 0, y: 0 };
  return clearBelow(doc, { x: Math.round(now === undefined ? all.x + all.width + GAP_X : now + 60), y: Math.round(all.y) }, heights);
}
