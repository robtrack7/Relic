/**
 * Plans the table never reached. Setting one aside takes it off the board whole: its words, its people and every line it had.
 * The story closes up around it, and restoring it puts back exactly what was there. Nothing here says that anything happened.
 */
import type { Point } from "@/lib/desk/viewport";
import { addBeat, addPiece, clearBelow, prune, removeScenes, sceneOf, threadOf, type Heights } from "./actions";
import { beatLines, lineKey, reaches, withLines, type Joined } from "./beats";
import { isOn, linkId, type AsideBeat, type AsideScene, type Beat, type BeatLine, type Link, type Scene, type StoryDoc, type StorySession } from "./model";

type Edge = Readonly<{ from: string; to: string }>;
const uniq = <T extends Edge>(lines: readonly T[]): T[] => [...new Map(lines.map(l => [lineKey(l.from, l.to), l])).values()];

/** Lines that carry on past what is not here, to the next thing that is. None are needed where another way already leads there. */
function around<L extends Edge>(lines: readonly L[], here: (id: string) => boolean): L[] {
  const live = lines.filter(l => here(l.from) && here(l.to)), found: L[] = [];
  for (const line of lines) {
    if (!here(line.from) || here(line.to)) continue;
    const seen = new Set([line.to]), queue = [line.to];
    while (queue.length) {
      const at = queue.pop()!;
      for (const l of lines) if (l.from === at) { if (here(l.to)) found.push({ ...line, to: l.to }); else if (!seen.has(l.to)) { seen.add(l.to); queue.push(l.to); } }
    }
  }
  return uniq(found).filter(l => !reaches(live, l.from, l.to));
}

type Kept<L> = Readonly<{ id: string; lines?: readonly L[]; over?: readonly string[] }>;
/** Shares the lines out: those still on the board, and those each thing set aside keeps for when it comes back. `over` stand in for them until then. */
function settleLines<L extends Edge, K extends Kept<L>>(real: readonly L[], here: ReadonlySet<string>, aside: readonly K[], now: readonly L[]): { lines: L[]; aside: K[] } {
  const gone = new Set(aside.map(a => a.id)), lines = uniq(real).filter(l => [l.from, l.to].every(id => here.has(id) || gone.has(id)));
  const live = lines.filter(l => here.has(l.from) && here.has(l.to)), was = new Map(now.map(l => [lineKey(l.from, l.to), l])), over = around(lines, id => here.has(id));
  return {
    // What the GM has said about a stand-in stays with it.
    lines: [...live, ...over.map(l => was.get(lineKey(l.from, l.to)) ?? l)],
    aside: aside.map((a, i): K => {
      const { lines: _, over: __, ...rest } = a, own = lines.filter(l => (gone.has(l.to) ? l.to : l.from) === a.id);
      return { ...rest, ...(own.length ? { lines: own } : {}), ...(!i && over.length ? { over: over.map(l => lineKey(l.from, l.to)) } : {}) } as unknown as K;
    })
  };
}
const realLines = <L extends Edge>(now: readonly L[], aside: readonly Kept<L>[]): L[] => {
  const over = new Set(aside.flatMap(a => a.over ?? []));
  return [...now.filter(l => !over.has(lineKey(l.from, l.to))), ...aside.flatMap(a => a.lines ?? [])];
};
/** The lines that are left when something set aside is thrown away. A stand-in that only it explained is an ordinary line from now on. */
function linesWithout<L extends Edge, K extends Kept<L>>(now: readonly L[], here: ReadonlySet<string>, aside: readonly K[], id: string) {
  const left = aside.filter(a => a.id !== id), real = realLines(now, aside).filter(l => l.from !== id && l.to !== id), first = settleLines(real, here, left, now);
  const stands = new Set(first.lines.map(l => lineKey(l.from, l.to)));
  return settleLines([...real, ...now.filter(l => !stands.has(lineKey(l.from, l.to)))], here, left, now);
}

/* Scenes */

export const asideOf = (doc: StoryDoc): readonly AsideScene[] => doc.story.aside ?? [];
/** Those that belong to these threads, or all of them. */
export const asideOn = (doc: StoryDoc, threads: readonly string[]): readonly AsideScene[] => threads.length ? asideOf(doc).filter(a => threads.some(t => isOn(a.scene, t))) : asideOf(doc);

function withScenes(doc: StoryDoc, scenes: readonly Scene[], { lines, aside }: { lines: readonly Link[]; aside: readonly AsideScene[] }): StoryDoc {
  const { aside: _, ...story } = doc.story;
  return { ...doc, story: { ...story, scenes, links: lines.map(l => l.id === linkId(l.from, l.to) ? l : { ...l, id: linkId(l.from, l.to) }), ...(aside.length ? { aside } : {}) } };
}
const idsOf = (rows: readonly { id: string }[]) => new Set(rows.map(r => r.id));

/** Only a plan can be set aside. What happened keeps its place, and ideas have the shelf. */
export const canSetAside = (doc: StoryDoc, scene: Scene | undefined) => !!scene && !scene.record && !scene.sheet && scene.state !== "happened" && scene.kind !== "idea" && !doc.layout.shelf.includes(scene.id);

export function setAside(doc: StoryDoc, ids: Iterable<string>, session?: number, deleted = false): StoryDoc {
  const going = new Set([...ids].filter(id => canSetAside(doc, sceneOf(doc, id))));
  if (!going.size) return doc;
  const was = asideOf(doc), scenes = doc.story.scenes.filter(s => !going.has(s.id));
  const aside = [...was, ...doc.story.scenes.filter(s => going.has(s.id)).map((scene): AsideScene => ({ id: scene.id, scene, ...(session ? { session } : {}), ...(deleted ? { deleted: true } : {}) }))];
  const next = withScenes(doc, scenes, settleLines(realLines(doc.story.links, was), idsOf(scenes), aside, doc.story.links));
  return { ...next, layout: { ...next.layout, folds: prune(next.layout.folds, going) } };
}

/** Back where it was, joined to whatever is still there. It moves down only if something else has taken its place. */
export function restoreScene(doc: StoryDoc, id: string, heights: Heights = {}): StoryDoc {
  const was = asideOf(doc), back = was.find(a => a.id === id);
  if (!back) return doc;
  const { thread: _, also: __, ...plain } = back.scene, on = [back.scene.thread, ...(back.scene.also ?? [])].filter((t): t is string => !!threadOf(doc, t)), [thread, ...also] = on;
  const scene: Scene = { ...plain, ...(thread ? { thread } : {}), ...(also.length ? { also } : {}) }, scenes = [...doc.story.scenes, scene];
  const at = clearBelow({ ...doc, story: { ...doc.story, scenes: doc.story.scenes.filter(s => s.id !== id) } }, doc.layout.at[id] ?? { x: 0, y: 0 }, heights, heights[id]);
  const next = withScenes(doc, scenes, settleLines(realLines(doc.story.links, was), idsOf(scenes), was.filter(a => a.id !== id), doc.story.links));
  return { ...next, layout: { ...next.layout, at: { ...next.layout.at, [id]: at } } };
}

export const throwAwayAside = (doc: StoryDoc, id: string): StoryDoc => {
  const was = asideOf(doc);
  if (!was.some(a => a.id === id)) return doc;
  const { [id]: _, ...at } = doc.layout.at;
  return { ...withScenes(doc, doc.story.scenes, linesWithout(doc.story.links, idsOf(doc.story.scenes), was, id)), layout: { ...doc.layout, at } };
};

/** Whether deleting it would lose anything the GM or the Librarian wrote. */
export const saysAnything = (s: Scene) => !!(s.title.trim() || s.text.trim() || s.image || s.beats.length || s.aside?.length);
/** What can be brought back after it is deleted. An empty card has nothing to keep, and ideas and played scenes go for good. */
export const keptWhenDeleted = (doc: StoryDoc, scene: Scene | undefined) => !!scene && canSetAside(doc, scene) && saysAnything(scene);
/** Off the board, and kept with what was deleted. The story closes up around it. */
export function deleteScenes(doc: StoryDoc, ids: Iterable<string>): StoryDoc {
  const all = [...ids], kept = all.filter(id => keptWhenDeleted(doc, sceneOf(doc, id)));
  return setAside(removeScenes(doc, new Set(all.filter(id => !kept.includes(id)))), kept, undefined, true);
}
/** Something set aside that the GM no longer wants. */
export const deleteAside = (doc: StoryDoc, id: string): StoryDoc => asideOf(doc).some(a => a.id === id && !a.deleted)
  ? { ...doc, story: { ...doc.story, aside: asideOf(doc).map(a => a.id === id ? { ...a, deleted: true as const } : a) } } : doc;

/** A copy with a life of its own. The first stays set aside. */
export function reuseScene(doc: StoryDoc, id: string, made: { id: string; newId: () => string }, at: Point, thread?: string): StoryDoc {
  const from = asideOf(doc).find(a => a.id === id)?.scene;
  if (!from) return doc;
  const { aside: _, also: __, thread: ___, maker: ____, ...scene } = from, on = [thread, from.thread].find(t => threadOf(doc, t));
  const ids = new Map(from.beats.map(b => [b.id, made.newId()])), to = (b: string) => ids.get(b)!;
  const beats = from.beats.map((b): Beat => ({ ...b, id: to(b.id), ...(b.from && ids.has(b.from) ? { from: to(b.from) } : {}), ...(b.after ? { after: b.after.flatMap((l): BeatLine[] => ids.has(l.from) ? [{ ...l, from: to(l.from) }] : []) } : {}) }));
  return addPiece(doc, { ...scene, id: made.id, state: "planned", beats, ...(on ? { thread: on } : {}) }, at);
}

/* Beats */

type OwnBeats = readonly AsideBeat[];
/** The order beats were written in, with those set aside still in their places. */
function inOrder(beats: readonly Beat[], aside: OwnBeats): string[] {
  const order = beats.map(b => b.id), waiting = [...aside];
  for (let left = waiting.length + 1; waiting.length && left; left--) for (const a of [...waiting]) {
    const near = a.behind.find(id => order.includes(id));
    if (a.behind.length && !near && left > 1) continue;
    order.splice(near ? order.indexOf(near) + 1 : 0, 0, a.id);
    waiting.splice(waiting.indexOf(a), 1);
  }
  return order;
}
const changeBeats = (doc: StoryDoc, sceneId: string, how: (scene: Scene, aside: OwnBeats) => { beats: readonly Beat[]; aside: OwnBeats } | null): StoryDoc => {
  const scene = sceneOf(doc, sceneId), made = scene && !scene.record ? how(scene, scene.aside ?? []) : null;
  if (!scene || !made) return doc;
  const { aside: _, maker: __, ...mine } = scene, next: Scene = { ...mine, beats: made.beats, ...(made.aside.length ? { aside: made.aside } : {}) };
  return { ...doc, story: { ...doc.story, scenes: doc.story.scenes.map(s => s === scene ? next : s) } };
};
const keyed = (lines: readonly Joined[]) => lines.map(l => `${lineKey(l.from, l.to)}/${l.standing ?? ""}/${l.condition ?? ""}`).sort().join();
/** Beats with these lines. Where the order alone already says the same, no lines are drawn. */
function drawn(beats: readonly Beat[], lines: readonly Joined[]): Beat[] {
  const plain = beats.map(({ after: _, ...b }) => b);
  return keyed(beatLines(plain)) === keyed(lines) ? plain : withLines(beats, lines);
}
const sorted = (beats: readonly Beat[], order: readonly string[]) => [...beats].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));

export const setAsideBeats = (doc: StoryDoc, sceneId: string, ids: Iterable<string>, session?: number): StoryDoc => changeBeats(doc, sceneId, (scene, was) => {
  const going = new Set([...ids].filter(id => scene.beats.some(b => b.id === id)));
  if (!going.size) return null;
  const order = inOrder(scene.beats, was), beats = scene.beats.filter(b => !going.has(b.id)), now = beatLines(scene.beats);
  const aside = [...was, ...scene.beats.filter(b => going.has(b.id)).map((beat): AsideBeat => ({ id: beat.id, beat, behind: order.slice(0, order.indexOf(beat.id)).reverse(), ...(session ? { session } : {}) }))];
  const next = settleLines<Joined, AsideBeat>(realLines(now, was), idsOf(beats), aside, now);
  return { beats: drawn(beats, next.lines), aside: next.aside };
});

export const restoreBeat = (doc: StoryDoc, sceneId: string, id: string): StoryDoc => changeBeats(doc, sceneId, (scene, was) => {
  const back = was.find(a => a.id === id);
  if (!back) return null;
  const beats = sorted([...scene.beats, back.beat], inOrder(scene.beats, was)), now = beatLines(scene.beats), next = settleLines<Joined, AsideBeat>(realLines(now, was), idsOf(beats), was.filter(a => a.id !== id), now);
  return { beats: drawn(beats, next.lines), aside: next.aside };
});

export const throwAwayAsideBeat = (doc: StoryDoc, sceneId: string, id: string): StoryDoc => changeBeats(doc, sceneId, (scene, was) => {
  if (!was.some(a => a.id === id)) return null;
  const next = linesWithout<Joined, AsideBeat>(beatLines(scene.beats), idsOf(scene.beats), was, id);
  return { beats: drawn(scene.beats, next.lines), aside: next.aside };
});

/** A copy at the end of another scene. */
export const reuseBeat = (doc: StoryDoc, sceneId: string, id: string, to: string, newId: string): StoryDoc => {
  const beat = sceneOf(doc, sceneId)?.aside?.find(a => a.id === id)?.beat;
  return beat ? addBeat(doc, to, { id: newId, title: beat.title, ...(beat.text ? { text: beat.text } : {}), ...(beat.entities ? { entities: beat.entities } : {}) }) : doc;
};
/** A copy as a scene of its own, on the same thread. */
export const reuseBeatAlone = (doc: StoryDoc, sceneId: string, id: string, newId: string, at: Point): StoryDoc => {
  const scene = sceneOf(doc, sceneId), beat = scene?.aside?.find(a => a.id === id)?.beat;
  return scene && beat ? addPiece(doc, { id: newId, title: beat.title, text: beat.text ?? "", state: "planned", entities: beat.entities ?? [], ...(scene.thread ? { thread: scene.thread } : {}) }, at) : doc;
};

/* What the table never reached */

export type Unplayed = Readonly<{ scenes: readonly Scene[]; beats: readonly Readonly<{ scene: Scene; beats: readonly Beat[] }>[] }>;
/** Things play went straight past: they lie on the way from one place it reached to another. */
const between = (lines: readonly Joined[], ids: readonly string[], reached: ReadonlySet<string>) =>
  ids.filter(id => !reached.has(id) && ids.some(a => reached.has(a) && reaches(lines, a, id)) && ids.some(b => reached.has(b) && reaches(lines, id, b)));

/** Whether the session kept track of where the table was. Starting one always counts as reaching its first scene, so that alone says nothing. */
export const wasFollowed = (session: Pick<StorySession, "reached">) => (session.reached?.length ?? 0) > 1;

/** Prepared for the session, or passed on the way, and never played. */
export function unplayedIn({ story, layout }: StoryDoc, session: StorySession): Unplayed {
  if (!wasFollowed(session)) return { scenes: [], beats: [] };
  const reached = new Set(session.reached), shelf = new Set(layout.shelf), planned = story.scenes.filter(s => !s.record && !s.sheet && s.state !== "happened" && s.kind !== "idea" && !shelf.has(s.id));
  const missed = new Set([...session.scenes.filter(id => !reached.has(id)), ...between(story.links, story.scenes.map(s => s.id), reached)]);
  return {
    scenes: planned.filter(s => missed.has(s.id)),
    beats: story.scenes.flatMap(scene => {
      // Reaching a scene without playing any of its beats says nothing about them.
      if (scene.record || !scene.beats.some(b => reached.has(b.id))) return [];
      const ids = scene.beats.map(b => b.id), missed = new Set([...(session.beats ?? []).filter(id => !reached.has(id)), ...between(beatLines(scene.beats), ids, reached)]), beats = scene.beats.filter(b => missed.has(b.id));
      return beats.length ? [{ scene, beats }] : [];
    })
  };
}
/** Beats still written in a scene that has been played, though the table never got to them. */
export const neverPlayed = (scene: Scene, sessions: readonly StorySession[]): ReadonlySet<string> => {
  const session = scene.state === "happened" && !scene.record ? sessions.find(s => s.number === scene.session && s.state === "played") : undefined, reached = new Set(session?.reached);
  return new Set(session && wasFollowed(session) && scene.beats.some(b => reached.has(b.id)) ? scene.beats.filter(b => !reached.has(b.id)).map(b => b.id) : []);
};
/** The same, with what has already been set aside from that session. */
export const missedIn = (doc: StoryDoc, session: StorySession): Readonly<{ missed: Unplayed; aside: Unplayed }> => ({
  missed: unplayedIn(doc, session),
  aside: {
    scenes: asideOf(doc).filter(a => a.session === session.number).map(a => a.scene),
    beats: doc.story.scenes.flatMap(scene => { const beats = (scene.aside ?? []).filter(a => a.session === session.number).map(a => a.beat); return beats.length ? [{ scene, beats }] : []; })
  }
});
