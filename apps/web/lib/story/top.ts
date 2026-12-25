/** The story from above: its sagas, the threads that belong to none, and whatever is on no thread yet. Pure. */
import { rectsIntersect, type Point, type Rect } from "@/lib/desk/viewport";
import { gatherThread } from "./actions";
import { isOn, TOP, type Saga, type Scene, type SceneState, type StoryDoc, type Thread } from "./model";
import { arrangeRoom } from "./room";

/** Scenes on no named thread, as one card. */
export const REST = "rest";
export const SAGA = { width: 440, pad: 22, head: 96, row: 48, foot: 62 }, LOOSE = { width: 280, pad: 18, height: 112 };
const GAP = 44, TOGETHER = 28;

/** One scene on a thread's line, and how far along the line it stands. */
export type Stop = Readonly<{ id: string; title: string; state: SceneState; at: number }>;
export type ThreadLine = Readonly<{ thread: Thread; stops: readonly Stop[] }>;
export type TopCard = Readonly<{ id: string; rect: Rect }> & (
  | Readonly<{ kind: "saga"; saga: Saga; threads: readonly ThreadLine[]; scenes: number }>
  | Readonly<{ kind: "thread"; line: ThreadLine }>
  | Readonly<{ kind: "rest"; scenes: number }>);

const counts = (doc: StoryDoc) => { const shelf = new Set(doc.layout.shelf); return doc.story.scenes.filter(s => !shelf.has(s.id) && !s.sheet && s.kind !== "idea"); };
/** Until something has been gathered there is nothing above the threads to look down from. */
export const hasSagas = (doc: StoryDoc) => !!doc.layout.sagas?.some(s => s.threads.some(id => doc.story.threads.some(t => t.id === id)));

/** Threads shown together share one measure, so what stands level in them stands level in the story. */
function linesOf(doc: StoryDoc, threads: readonly Thread[], scenes: readonly Scene[]): ThreadLine[] {
  const x = (s: Scene) => doc.layout.at[s.id]?.x ?? 0, all = scenes.filter(s => threads.some(t => isOn(s, t.id))).map(x), from = Math.min(...all), over = Math.max(...all) - from || 1;
  return threads.map(thread => ({ thread, stops: scenes.filter(s => isOn(s, thread.id)).sort((a, b) => x(a) - x(b)).map(s => ({ id: s.id, title: s.title, state: s.state, at: (x(s) - from) / over })) }));
}

export function planTop(doc: StoryDoc): TopCard[] {
  const scenes = counts(doc), byId = new Map(doc.story.threads.map(t => [t.id, t])), put = doc.layout.rooms?.[TOP] ?? {};
  const known = (saga: Saga) => saga.threads.flatMap(id => byId.get(id) ?? []);
  const sagas = (doc.layout.sagas ?? []).filter(s => known(s).length), gathered = new Set(sagas.flatMap(s => s.threads)), loose = doc.story.threads.filter(t => t.name.trim() && !gathered.has(t.id));
  const named = new Set(doc.story.threads.filter(t => t.name.trim()).map(t => t.id)), rest = scenes.filter(s => ![...named].some(id => isOn(s, id))).length;
  type Card = TopCard extends infer C ? C extends TopCard ? Omit<C, "rect"> : never : never;
  const big: Card[] = sagas.map(saga => { const threads = linesOf(doc, known(saga), scenes); return { id: saga.id, kind: "saga", saga, threads, scenes: new Set(threads.flatMap(t => t.stops.map(s => s.id))).size }; });
  const small: Card[] = [...loose.map((t): Card => ({ id: t.id, kind: "thread", line: linesOf(doc, [t], scenes)[0]! })), ...(rest ? [{ id: REST, kind: "rest", scenes: rest } as Card] : [])];
  const size = (c: Card) => c.kind === "saga" ? { width: SAGA.width, height: SAGA.head + SAGA.row * c.threads.length + SAGA.foot } : { width: LOOSE.width, height: LOOSE.height };

  // What the GM has put somewhere stays there. The rest fills columns beside each other, clear of it.
  const placed = new Map<string, Rect>(), taken: Rect[] = [];
  for (const c of [...big, ...small]) { const p = put[c.id]; if (p) { const r = { ...p, ...size(c) }; placed.set(c.id, r); taken.push(r); } }
  const fill = (cards: readonly Card[], left: number, columns: number, gap: number, width: number) => {
    const feet = Array.from({ length: columns }, () => 0);
    for (const c of cards) {
      if (placed.has(c.id)) continue;
      const column = feet.indexOf(Math.min(...feet)), r = { x: left + column * (width + gap), y: feet[column]!, ...size(c) };
      for (let i = 0; i < 200 && taken.some(t => rectsIntersect(t, r)); i++) r.y += 24;
      feet[column] = r.y + r.height + gap; placed.set(c.id, r); taken.push(r);
    }
  };
  const across = Math.min(big.length, big.length > 4 ? 3 : 2);
  fill(big, 0, Math.max(1, across), GAP, SAGA.width);
  fill(small, across * (SAGA.width + GAP) + (across ? 20 : 0), Math.max(1, Math.ceil(small.length / (big.length ? 4 : 3))), TOGETHER, LOOSE.width);
  return [...big, ...small].map(c => ({ ...c, rect: placed.get(c.id)! }));
}

export const arrangeTop = (doc: StoryDoc, places: Iterable<readonly [string, Point]>): StoryDoc => arrangeRoom(doc, TOP, places);
/** Several threads go into one saga together. */
export const gatherThreads = (doc: StoryDoc, threads: Iterable<string>, saga: Pick<Saga, "id" | "name">): StoryDoc => [...threads].reduce((d, id) => gatherThread(d, id, saga), doc);
/** The saga goes and its threads stay. */
export const partSaga = (doc: StoryDoc, id: string): StoryDoc => ({ ...doc, layout: { ...doc.layout, sagas: (doc.layout.sagas ?? []).filter(s => s.id !== id) } });
