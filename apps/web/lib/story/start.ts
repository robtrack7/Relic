/** Which scenes of the story a session can be made from, and where the next one could begin. Plain data, so Prepare, the canvas and the Librarian always agree. */
import type { Prep } from "@/lib/world/model";
import { paint, type Entity, type Scene, type StoryDoc } from "./model";

/** A scene still ahead, as Prepare offers it. `after` are the scenes it follows. */
export type Offer = Readonly<{ id: string; title: string; state: "planned" | "possible"; beats: number; place?: string; thread?: string; colour?: string; after: readonly string[] }>;
export type Ahead = Readonly<{
  /** In the order they stand in the story. */
  scenes: readonly Offer[];
  /** What comes straight after the last thing played, or the opening when nothing has been. */
  next: readonly string[];
  last?: Readonly<{ id: string; title: string; session?: number }>;
}>;
export const NOTHING_AHEAD: Ahead = { scenes: [], next: [] };

/** The same name, however it was typed. */
export const sameTitle = (a: string, b: string) => { const [x, y] = [a, b].map(s => s.toLowerCase().replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim()); return !!x && x === y; };

/** Whether a session could hold it. Ideas on the shelf, gaps and What if scenes are not plans yet, and what has happened is over. */
export const canPrepare = (doc: StoryDoc, s: Scene | undefined): s is Scene =>
  !!s && s.state !== "happened" && !s.sheet && !s.record && s.kind !== "gap" && s.kind !== "idea" && !doc.layout.shelf.includes(s.id);

const across = (doc: StoryDoc) => (a: { id: string }, b: { id: string }) => {
  const p = doc.layout.at[a.id], q = doc.layout.at[b.id];
  return (p?.x ?? Infinity) - (q?.x ?? Infinity) || (p?.y ?? 0) - (q?.y ?? 0) || 0;
};

/** The scene of the story each of a session's scenes came from. */
export const sourcesOf = (prep: Pick<Prep, "beats">) => new Map(prep.beats.flatMap(b => b.sceneId && b.storySource ? [[b.sceneId, b.storySource.split("/").at(-1) as string] as const] : []));

/** Everything a scene comes after, however far back. */
export function leadingTo(after: ReadonlyMap<string, readonly string[]>, id: string): ReadonlySet<string> {
  const found = new Set<string>(), queue = [...after.get(id) ?? []];
  for (let at = queue.pop(); at; at = queue.pop()) if (!found.has(at)) { found.add(at); queue.push(...after.get(at) ?? []); }
  return found;
}

export function aheadIn(doc: StoryDoc, entities: readonly Pick<Entity, "id" | "name" | "kind">[] = []): Ahead {
  const { scenes, links, threads } = doc.story, order = across(doc), byId = new Map(scenes.map(s => [s.id, s])), who = new Map(entities.map(e => [e.id, e]));
  const open = scenes.filter(s => canPrepare(doc, s)).sort(order), offered = new Set(open.map(s => s.id));
  const played = scenes.filter(s => s.state === "happened" && !s.sheet && s.kind !== "idea" && doc.layout.at[s.id]).sort(order).reverse();
  const latest = Math.max(0, ...played.map(s => s.session ?? 0));

  /** What a scene leads to. Something unknown in between is stepped over. */
  const on = (id: string, seen = new Set<string>()): string[] => links.filter(l => l.from === id && !seen.has(l.to)).flatMap(l => {
    seen.add(l.to);
    return offered.has(l.to) ? [l.to] : byId.get(l.to)?.state === "happened" ? [] : on(l.to, seen);
  });
  const inOrder = (ids: readonly string[]) => { const some = open.filter(s => ids.includes(s.id)), sure = some.filter(s => s.state === "planned"); return (sure.length ? sure : some).map(s => s.id); };
  let next = inOrder(played.filter(s => latest && s.session === latest).flatMap(s => on(s.id)));
  for (const s of played) { if (next.length) break; next = inOrder(on(s.id)); }
  // The one the story goes on from says more about where the table is than whatever stands furthest along.
  const last = [...played].sort((a, b) => Number(on(b.id).some(id => next.includes(id))) - Number(on(a.id).some(id => next.includes(id))) || (b.session ?? 0) - (a.session ?? 0) || Number(!!a.record) - Number(!!b.record))[0];
  if (!next.length) {
    // Nothing is joined to what has happened: the first plan past it, or the openings when nothing has.
    const edge = last ? doc.layout.at[last.id]!.x : -Infinity, planned = open.filter(s => s.state === "planned"), past = planned.filter(s => (doc.layout.at[s.id]?.x ?? 0) > edge);
    const openings = planned.filter(s => links.some(l => l.from === s.id) && !links.some(l => l.to === s.id && offered.has(l.from)));
    next = (last ? past.slice(0, 1) : openings.length ? openings.slice(0, 3) : planned.slice(0, 1)).map(s => s.id);
  }
  return {
    next, ...(last ? { last: { id: last.id, title: last.title || "Untitled", ...(last.session ? { session: last.session } : {}) } } : {}),
    scenes: open.map((s): Offer => {
      const place = s.entities.map(e => who.get(e.entityId)).find(e => e?.kind === "place"), thread = threads.find(t => t.id === s.thread);
      return { id: s.id, title: s.title || "Untitled", state: s.state as Offer["state"], beats: s.beats.length, ...(place ? { place: place.name } : {}), ...(thread?.name ? { thread: thread.name } : {}), ...(thread ? { colour: paint(thread.colour) } : {}), after: links.filter(l => l.to === s.id && offered.has(l.from)).map(l => l.from) };
    })
  };
}
