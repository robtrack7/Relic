/** Everything that can be done to a story. Each returns a new document, or a plain reason why not. */
import type { Point, Rect } from "@/lib/desk/viewport";
import { isDrawn, withBeat, withoutBeat, type BeatPlace } from "./beats";
import { CARD_HEIGHT, CARD_WIDTH, GAP_WORDS, holds, isOn, linkId, linkState, threadsOf, type Beat, type CardSize, type EntityLink, type Fold, type Link, type LinkStanding, type PieceKind, type Pressure, type Saga, type Scene, type SceneState, type Story, type StoryDoc, type Thread } from "./model";

export type Outcome = { doc: StoryDoc; refused?: undefined } | { doc?: undefined; refused: string };
export type Heights = Readonly<Record<string, number>>;
export type Words = Readonly<{ title: string; text: string }>;

export const GAP_X = 92;
export const GAP_Y = 44;

/** Every scene has a place; this only satisfies lookups by id. */
export const placeOf = (doc: StoryDoc, id: string): Point => doc.layout.at[id] ?? { x: 0, y: 0 };
export const sceneOf = (doc: StoryDoc, id: string) => doc.story.scenes.find(s => s.id === id);

const withStory = (doc: StoryDoc, change: Partial<Story>): StoryDoc => ({ ...doc, story: { ...doc.story, ...change } });
const withLayout = (doc: StoryDoc, change: Partial<StoryDoc["layout"]>): StoryDoc => ({ ...doc, layout: { ...doc.layout, ...change } });
const changeScene = (doc: StoryDoc, id: string, change: (scene: Scene) => Scene): StoryDoc => {
  const scene = sceneOf(doc, id);
  if (!scene) return doc;
  const next = change(scene);
  return next === scene ? doc : withStory(doc, { scenes: doc.story.scenes.map(s => s === scene ? next : s) });
};
/** A settled record's words and people belong to the world's history, and are corrected there. */
const rewrite = (doc: StoryDoc, id: string, change: (scene: Scene) => Scene): StoryDoc => changeScene(doc, id, scene => scene.record ? scene : change(scene));
/** Once the GM has had a hand in a scene it is theirs, so the Librarian's mark goes. */
const touch = (scene: Scene): Scene => { if (!scene.maker) return scene; const { maker: _, ...mine } = scene; return mine; };

/* Pieces */

export function addPiece(doc: StoryDoc, piece: Partial<Scene> & { id: string; title: string }, at: Point): StoryDoc {
  const scene: Scene = { kind: "scene", text: "", state: "planned", beats: [], entities: [], ...piece };
  return { story: { ...doc.story, scenes: [...doc.story.scenes, scene] }, layout: { ...doc.layout, at: { ...doc.layout.at, [scene.id]: at } } };
}

/** Writing in a gap answers it. */
export const editWords = (doc: StoryDoc, id: string, words: Words): StoryDoc => rewrite(doc, id, scene =>
  scene.title === words.title && scene.text === words.text ? scene
    : { ...touch(scene), ...words, kind: scene.kind === "gap" && words.title !== GAP_WORDS ? "scene" : scene.kind });

export const setPicture = (doc: StoryDoc, id: string, image: string | undefined): StoryDoc => rewrite(doc, id, scene => scene.image === image ? scene : { ...touch(scene), image });

export function setState(doc: StoryDoc, ids: Iterable<string>, state: SceneState, session?: number): StoryDoc {
  let next = doc;
  for (const id of ids) next = changeScene(next, id, scene => scene.record || scene.state === state ? scene
    : { ...touch(scene), state, kind: scene.kind === "idea" ? "scene" : scene.kind, session: state === "happened" ? session : undefined });
  return next;
}

/** What play made of a scene. The old plan is kept beneath whatever replaced it. */
export const settleScene = (doc: StoryDoc, id: string, session: number | undefined, instead?: Words): StoryDoc => rewrite(doc, id, scene => ({
  ...touch(scene), state: "happened", session,
  ...(instead && (instead.title !== scene.title || instead.text !== scene.text) ? { ...instead, was: scene.was ?? { title: scene.title, text: scene.text } } : {})
}));

export function moveScenes(doc: StoryDoc, ids: Iterable<string>, dx: number, dy: number): StoryDoc {
  if (!dx && !dy) return doc;
  const at = { ...doc.layout.at };
  for (const id of ids) { const now = at[id]; if (now) at[id] = { x: now.x + dx, y: now.y + dy }; }
  return withLayout(doc, { at });
}

/** Settled records are part of the world's history, so a canvas cannot throw them away. */
export function removeScenes(doc: StoryDoc, ids: ReadonlySet<string>): StoryDoc {
  const going = new Set(doc.story.scenes.filter(s => ids.has(s.id) && !s.record).map(s => s.id));
  if (!going.size) return doc;
  return {
    story: { ...doc.story, scenes: doc.story.scenes.filter(s => !going.has(s.id)), links: doc.story.links.filter(l => !going.has(l.from) && !going.has(l.to)) },
    layout: { ...doc.layout, at: Object.fromEntries(Object.entries(doc.layout.at).filter(([id]) => !going.has(id))), shelf: doc.layout.shelf.filter(id => !going.has(id)), folds: prune(doc.layout.folds, going), ...(doc.layout.sizes ? { sizes: Object.fromEntries(Object.entries(doc.layout.sizes).filter(([id]) => !going.has(id))) } : {}) }
  };
}

/* Lines */

/** Every scene reachable by following lines forward, including `start`. */
export function downstream(links: readonly Link[], start: string): Set<string> {
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const at = queue.pop();
    for (const link of links) if (link.from === at && !seen.has(link.to)) { seen.add(link.to); queue.push(link.to); }
  }
  return seen;
}

/** A new line also carries its thread on to a scene that had none, and gives a loose idea its place. */
export function connect(doc: StoryDoc, from: string, to: string, extra: Pick<Link, "way" | "beats" | "condition" | "standing"> = {}): Outcome {
  const { links } = doc.story, a = sceneOf(doc, from), b = sceneOf(doc, to);
  if (from === to) return { refused: "A scene can’t follow itself." };
  if (!a || !b) return { refused: "That scene is gone." };
  if (links.some(l => l.from === from && l.to === to)) return { doc };
  if (downstream(links, to).has(from)) return { refused: "That would make a loop." };
  const thread = a.thread ?? b.thread;
  const join = (scene: Scene): Scene => scene.id !== from && scene.id !== to || (scene.thread && scene.kind !== "idea") || (!thread && scene.kind !== "idea") ? scene
    : { ...scene, thread: scene.thread ?? thread, kind: scene.kind === "idea" ? "scene" : scene.kind };
  return { doc: withStory(doc, { scenes: doc.story.scenes.map(join), links: [...links, { id: linkId(from, to), from, to, ...extra }] }) };
}

export const disconnect = (doc: StoryDoc, id: string): StoryDoc => withStory(doc, { links: doc.story.links.filter(l => l.id !== id) });

/** Move one end of a line to another scene. The line stays as it was when the new place is refused. */
export function reconnect(doc: StoryDoc, id: string, end: "from" | "to", sceneId: string): Outcome {
  const link = doc.story.links.find(l => l.id === id);
  if (!link) return { refused: "That line is gone." };
  if (link[end] === sceneId) return { doc };
  const next = { ...link, [end]: sceneId };
  return connect(disconnect(doc, id), next.from, next.to, { condition: link.condition, standing: link.standing, ...(end === "to" ? { way: link.way, ...(link.beats ? { beats: link.beats } : {}) } : {}) });
}

/** Choosing what the line would be anyway takes the GM's word off it, so it goes on following its scenes. */
export const setStanding = (doc: StoryDoc, id: string, standing: LinkStanding): StoryDoc => withStory(doc, {
  links: doc.story.links.map(l => {
    if (l.id !== id) return l;
    const from = sceneOf(doc, l.from), to = sceneOf(doc, l.to), plain = from && to && linkState(from.state, to.state) === standing;
    return { ...l, standing: plain ? undefined : standing };
  })
});

export const setCondition = (doc: StoryDoc, id: string, condition: string): StoryDoc => withStory(doc, {
  links: doc.story.links.map(l => l.id === id ? { ...l, condition: condition.trim() || undefined } : l)
});

/** Slot a scene into a line, and make room after it if the gap is too tight. */
export function insertOnLink(doc: StoryDoc, id: string, sceneId: string): Outcome {
  const link = doc.story.links.find(l => l.id === id);
  if (!link) return { refused: "That line is gone." };
  const first = connect(disconnect(doc, id), link.from, sceneId, { way: link.way, ...(link.beats ? { beats: link.beats } : {}), condition: link.condition, standing: link.standing });
  if (!first.doc) return first;
  const second = connect(first.doc, sceneId, link.to, { standing: link.standing });
  if (!second.doc) return second;
  // Settle clear of the scene before it, then push what follows along if the gap is too small.
  const before = placeOf(second.doc, link.from), here = placeOf(second.doc, sceneId);
  const beside = Math.abs(here.y - before.y) < CARD_HEIGHT && here.x > before.x - CARD_WIDTH;
  const settled = moveScenes(second.doc, [sceneId], beside ? Math.max(0, before.x + CARD_WIDTH + GAP_X - here.x) : 0, 0);
  const short = placeOf(settled, sceneId).x + CARD_WIDTH + GAP_X - placeOf(settled, link.to).x;
  return { doc: short > 0 ? moveScenes(settled, downstream(settled.story.links, link.to), short, 0) : settled };
}

/** Drop a scene on a gap and it takes the gap's place, lines and all. */
export function fillGap(doc: StoryDoc, gapId: string, sceneId: string): Outcome {
  const gap = sceneOf(doc, gapId);
  if (!gap || gap.kind !== "gap" || gapId === sceneId) return { doc };
  const at = placeOf(doc, gapId), lines = doc.story.links.filter(l => l.from === gapId || l.to === gapId);
  let next = removeScenes(doc, new Set([gapId]));
  for (const l of lines) {
    const joined = connect(next, l.from === gapId ? sceneId : l.from, l.to === gapId ? sceneId : l.to, { way: l.way, ...(l.to === gapId && l.beats ? { beats: l.beats } : {}), condition: l.condition, standing: l.standing });
    if (!joined.doc) return joined;
    next = joined.doc;
  }
  return { doc: withLayout(next, { at: { ...next.layout.at, [sceneId]: at } }) };
}

/** An anchor set down ahead of the story leaves an open gap between, to be filled in later. */
export function bridgeTo(doc: StoryDoc, anchorId: string, gapId: string, fromId: string): Outcome {
  const from = placeOf(doc, fromId), to = placeOf(doc, anchorId);
  const room = 2 * (CARD_WIDTH + GAP_X) - (to.x - from.x);
  const spread = room > 0 ? moveScenes(doc, [anchorId], room, 0) : doc, far = placeOf(spread, anchorId);
  const source = sceneOf(spread, fromId);
  const gapped = addPiece(spread, { id: gapId, kind: "gap", title: GAP_WORDS, thread: source?.thread }, { x: Math.round((from.x + far.x) / 2), y: Math.round((from.y + far.y) / 2) });
  const first = connect(gapped, fromId, gapId);
  return first.doc ? connect(first.doc, gapId, anchorId) : first;
}

/* Threads and colour */

export const threadOf = (doc: StoryDoc, id: string | undefined) => id ? doc.story.threads.find(t => t.id === id) : undefined;

/** A line takes the thread both its scenes share, then the one it is arriving on, unless several lines meet there. */
export function linkThread(story: Pick<Story, "scenes" | "links">, link: Link, byId: ReadonlyMap<string, Scene>): string | undefined {
  const from = byId.get(link.from)?.thread, to = byId.get(link.to)?.thread;
  if (from === to || !to) return from;
  const back = threadsOf(byId.get(link.from)), shared = threadsOf(byId.get(link.to)).find(t => back.includes(t));
  if (shared) return shared;
  if (!from) return to;
  return story.links.filter(l => l.to === link.to).length > 1 ? from : to;
}

/** Every scene joined to this one, in either direction, that is on no thread yet. */
function loose(doc: StoryDoc, id: string): Set<string> {
  const seen = new Set([id]), queue = [id];
  while (queue.length) {
    const at = queue.pop();
    for (const l of doc.story.links) for (const [near, far] of [[l.from, l.to], [l.to, l.from]] as const)
      if (near === at && !seen.has(far) && !sceneOf(doc, far)?.thread) { seen.add(far); queue.push(far); }
  }
  return seen;
}

/** Colour belongs to the thread, so colouring a scene colours its line. A scene on no thread starts one. */
export function setColour(doc: StoryDoc, sceneId: string, colour: string, threadId: string): StoryDoc {
  const scene = sceneOf(doc, sceneId);
  if (!scene) return doc;
  if (scene.thread && threadOf(doc, scene.thread)) return withStory(doc, { threads: doc.story.threads.map(t => t.id === scene.thread ? { ...t, colour } : t) });
  const ids = loose(doc, sceneId);
  return withStory(doc, {
    threads: [...doc.story.threads, { id: threadId, name: "", colour }],
    scenes: doc.story.scenes.map(s => ids.has(s.id) ? { ...s, thread: threadId } : s)
  });
}

/** Name a line, and it stays its own thread from then on. */
export function nameThread(doc: StoryDoc, thread: Thread): StoryDoc {
  const known = threadOf(doc, thread.id);
  return withStory(doc, { threads: known ? doc.story.threads.map(t => t === known ? thread : t) : [...doc.story.threads, thread] });
}

export function setThread(doc: StoryDoc, ids: Iterable<string>, thread: Thread | undefined): StoryDoc {
  let next = thread && !threadOf(doc, thread.id) ? nameThread(doc, thread) : doc;
  for (const id of ids) next = changeScene(next, id, s => s.thread === thread?.id ? s : onThreads(s, thread ? [thread.id, ...(s.also ?? [])] : []));
  return next;
}
const onThreads = ({ thread: _, also: __, ...scene }: Scene, ids: readonly string[]): Scene => { const [thread, ...also] = [...new Set(ids)]; return { ...scene, ...(thread ? { thread } : {}), ...(also.length ? { also } : {}) }; };
/** Another thread runs through these scenes as well. A scene that was only on a line with no name moves to this one. */
export const joinToThread = (doc: StoryDoc, ids: Iterable<string>, thread: string): StoryDoc => [...ids].reduce((next, id) => changeScene(next, id, s => isOn(s, thread) ? s : onThreads(s, [...threadsOf(s).filter(t => threadOf(next, t)?.name.trim()), thread])), doc);
/** One thread lets go of these scenes. Whatever other threads they are on keep them. */
export const takeOffThread = (doc: StoryDoc, ids: Iterable<string>, thread: string): StoryDoc => [...ids].reduce((next, id) => changeScene(next, id, s => isOn(s, thread) ? onThreads(s, threadsOf(s).filter(t => t !== thread)) : s), doc);

export const onThread = (doc: StoryDoc, id: string): Set<string> => new Set(doc.story.scenes.filter(s => isOn(s, id)).map(s => s.id));

/* Beats and who is in them */

export const addBeat = (doc: StoryDoc, sceneId: string, beat: Beat, where?: string | BeatPlace): StoryDoc =>
  rewrite(doc, sceneId, scene => ({ ...touch(scene), beats: withBeat(scene.beats, beat, beat.from ? { from: beat.from } : typeof where === "string" ? { after: where } : where) }));
export const editBeat = (doc: StoryDoc, sceneId: string, beatId: string, change: Partial<Pick<Beat, "title" | "text">>): StoryDoc =>
  rewrite(doc, sceneId, scene => ({ ...touch(scene), beats: scene.beats.map(b => b.id === beatId ? { ...b, ...change } : b) }));
/** What followed a beat follows whatever came before it. */
export const removeBeat = (doc: StoryDoc, sceneId: string, beatId: string): StoryDoc => rewrite(doc, sceneId, scene => {
  const beat = scene.beats.find(b => b.id === beatId);
  if (!beat) return scene;
  return { ...touch(scene), beats: isDrawn(scene.beats) ? withoutBeat(scene.beats, beatId) : scene.beats.filter(b => b !== beat).map(b => b.from === beatId ? { ...b, from: beat.from } : b) };
});

/** Changes the order beats follow in. Once the GM has drawn lines between them, those say what follows what instead. */
export const moveBeat = (doc: StoryDoc, sceneId: string, beatId: string, to: number): StoryDoc => rewrite(doc, sceneId, scene => {
  const beat = scene.beats.find(b => b.id === beatId);
  if (!beat || isDrawn(scene.beats) || scene.beats.indexOf(beat) === to) return scene;
  const beats = scene.beats.filter(b => b !== beat);
  beats.splice(Math.max(0, Math.min(beats.length, to)), 0, beat);
  return { ...touch(scene), beats };
});

/** A beat that outgrew its scene becomes one of its own, following on from it. */
export function liftOut(doc: StoryDoc, sceneId: string, beatId: string, newId: string, at: Point): Outcome {
  const scene = sceneOf(doc, sceneId), beat = scene?.beats.find(b => b.id === beatId);
  if (!scene || !beat) return { refused: "That beat is gone." };
  const lifted = addPiece(removeBeat(doc, sceneId, beatId), { id: newId, title: beat.title, text: beat.text ?? "", state: scene.state === "happened" ? "planned" : scene.state, thread: scene.thread, entities: beat.entities ?? [], sheet: scene.sheet }, at);
  return connect(lifted, sceneId, newId);
}

const joinEntity = (links: readonly EntityLink[], link: EntityLink) => links.some(l => l.entityId === link.entityId)
  ? links.map(l => l.entityId === link.entityId ? { ...l, ...link } : l) : [...links, link];

export const linkEntity = (doc: StoryDoc, sceneId: string, link: EntityLink, beatId?: string): StoryDoc => rewrite(doc, sceneId, scene => ({
  ...touch(scene),
  entities: beatId && scene.entities.some(l => l.entityId === link.entityId) ? scene.entities : joinEntity(scene.entities, beatId ? { entityId: link.entityId } : link),
  beats: beatId ? scene.beats.map(b => b.id === beatId ? { ...b, entities: joinEntity(b.entities ?? [], link) } : b) : scene.beats
}));
/** Leaving a scene means leaving its beats too. Leaving a beat leaves the scene alone. */
export const unlinkEntity = (doc: StoryDoc, sceneId: string, entityId: string, beatId?: string): StoryDoc => rewrite(doc, sceneId, scene => {
  const without = (links: readonly EntityLink[] = []) => links.filter(l => l.entityId !== entityId);
  return { ...touch(scene), entities: beatId ? scene.entities : without(scene.entities), beats: scene.beats.map(b => !b.entities || (beatId && b.id !== beatId) ? b : { ...b, entities: without(b.entities) }) };
});

/* Choices */

export const setWays = (doc: StoryDoc, sceneId: string, ways: Scene["ways"]): StoryDoc => {
  const keep = new Set(ways?.map(w => w.id));
  const next = rewrite(doc, sceneId, scene => ({ ...touch(scene), ways }));
  return withStory(next, { links: next.story.links.map(l => l.from === sceneId && l.way && !keep.has(l.way) ? { ...l, way: undefined } : l) });
};

/* Pressures */

export const putPressure = (doc: StoryDoc, pressure: Pressure): StoryDoc => withStory(doc, {
  pressures: doc.story.pressures.some(p => p.id === pressure.id) ? doc.story.pressures.map(p => p.id === pressure.id ? pressure : p) : [...doc.story.pressures, pressure]
});
export const removePressure = (doc: StoryDoc, id: string): StoryDoc => withStory(doc, { pressures: doc.story.pressures.filter(p => p.id !== id) });

/* Sagas */

export const sagaOf = (doc: StoryDoc, thread: string): Saga | undefined => doc.layout.sagas?.find(s => s.threads.includes(thread));
const withSagas = (doc: StoryDoc, sagas: readonly Saga[]): StoryDoc => withLayout(doc, { sagas: sagas.filter(s => s.threads.length) });
/** A thread belongs to one saga at most, so joining another leaves the first. */
export function gatherThread(doc: StoryDoc, thread: string, saga: Pick<Saga, "id" | "name"> | undefined): StoryDoc {
  if (!threadOf(doc, thread) || sagaOf(doc, thread)?.id === saga?.id) return doc;
  const left = (doc.layout.sagas ?? []).map(s => ({ ...s, threads: s.threads.filter(id => id !== thread) }));
  if (!saga) return withSagas(doc, left);
  return withSagas(doc, left.some(s => s.id === saga.id) ? left.map(s => s.id === saga.id ? { ...s, threads: [...s.threads, thread] } : s) : [...left, { ...saga, threads: [thread] }]);
}
/** Taking the name away lets its threads go. */
export const nameSaga = (doc: StoryDoc, id: string, name: string): StoryDoc => withSagas(doc, (doc.layout.sagas ?? []).flatMap(s => s.id !== id ? [s] : name.trim() ? [{ ...s, name: name.trim() }] : []));

/* What if */

export const askWhatIf = (doc: StoryDoc, whatIf: string | undefined): StoryDoc => withLayout(doc, { whatIf: whatIf?.trim() || undefined });
/** How the last session went has been answered, whatever the answers were. */
export const answered = (doc: StoryDoc, session: number): StoryDoc => withLayout(doc, { asked: session });
/** A choice went one way. Where it led is the plan now, and the roads not taken are only possible. */
export const takeWay = (doc: StoryDoc, sceneId: string, way: string): StoryDoc => doc.story.links.filter(l => l.from === sceneId && l.way).reduce((now, l) => {
  const to = sceneOf(now, l.to);
  return !to || to.state === "happened" ? now : setState(now, [l.to], l.way === way ? "planned" : "possible");
}, doc);
export const renameStory = (doc: StoryDoc, name: string): StoryDoc => name.trim() && name.trim() !== doc.story.name ? withStory(doc, { name: name.trim().slice(0, 120) }) : doc;

export const sheetOf = (doc: StoryDoc) => doc.story.scenes.filter(s => s.sheet);
export const keepSheet = (doc: StoryDoc, only?: ReadonlySet<string>): StoryDoc => {
  const kept = withStory(doc, { scenes: doc.story.scenes.map(s => { if (!s.sheet || (only && !only.has(s.id))) return s; const { sheet: _, ...scene } = s; return { ...scene, state: "planned" as const }; }) });
  return only ? throwAwaySheet(kept) : askWhatIf(kept, undefined);
};
export const throwAwaySheet = (doc: StoryDoc): StoryDoc => askWhatIf(removeScenes(doc, new Set(sheetOf(doc).map(s => s.id))), undefined);
/** The sheet scenes that lead to, and on from, this one. */
export function pathThrough(doc: StoryDoc, id: string): Set<string> {
  const back = new Set([id]), queue = [id];
  while (queue.length) { const at = queue.pop(); for (const l of doc.story.links) if (l.to === at && !back.has(l.from)) { back.add(l.from); queue.push(l.from); } }
  const sheet = new Set(sheetOf(doc).map(s => s.id));
  return new Set([...back, ...downstream(doc.story.links, id)].filter(s => sheet.has(s)));
}

/* Where things sit */

export const prune = (folds: readonly Fold[], going: ReadonlySet<string>) => folds.map(f => ({ ...f, members: f.members.filter(id => !going.has(id)) })).filter(holds);

export const foldScenes = (doc: StoryDoc, fold: Fold): StoryDoc => withLayout(doc, { folds: [...prune(doc.layout.folds, new Set(fold.members)), fold] });
/** Scenes put into a stack go after the last one in it, so the stack stays where it is. One still called by its size keeps count. */
export function addToStack(doc: StoryDoc, id: string, ids: ReadonlySet<string>): StoryDoc {
  const fold = doc.layout.folds.find(f => f.id === id);
  if (!fold) return doc;
  const more = [...ids].filter(x => !fold.members.includes(x)), members = [...fold.members, ...more];
  if (!more.length) return doc;
  const next = { ...fold, members, name: fold.name === `${fold.members.length} scenes` ? `${members.length} scenes` : fold.name };
  let end = fold.members.map(x => placeOf(doc, x)).reduce((a, b) => b.x > a.x ? b : a);
  const at = { ...doc.layout.at };
  for (const x of more.sort((a, b) => placeOf(doc, a).x - placeOf(doc, b).x)) at[x] = end = { x: end.x + CARD_WIDTH + GAP_X, y: end.y };
  return withLayout(doc, { at, folds: prune(doc.layout.folds, new Set(more)).map(f => f.id === id ? next : f) });
}
export const unfold = (doc: StoryDoc, id: string): StoryDoc => withLayout(doc, { folds: doc.layout.folds.filter(f => f.id !== id) });
export const renameFold = (doc: StoryDoc, id: string, name: string): StoryDoc => withLayout(doc, { folds: doc.layout.folds.map(f => f.id === id ? { ...f, name } : f) });

/** One stack for each session played, so the past reads as a row of sessions. */
export function foldPast(doc: StoryDoc, newId: () => string): StoryDoc {
  const sessions = new Map<number, string[]>();
  for (const s of doc.story.scenes) if (s.state === "happened" && s.session !== undefined) sessions.set(s.session, [...(sessions.get(s.session) ?? []), s.id]);
  return [...sessions].reduce((now, [session, members]) =>
    foldScenes(now, { id: newId(), name: `Session ${session}`, members, session }), withLayout(doc, { folds: doc.layout.folds.filter(f => f.session === undefined) }));
}
export const unfoldPast = (doc: StoryDoc): StoryDoc => withLayout(doc, { folds: doc.layout.folds.filter(f => f.session === undefined) });

export const toShelf = (doc: StoryDoc, ids: ReadonlySet<string>): StoryDoc => {
  const free = withStory(doc, { links: doc.story.links.filter(l => !ids.has(l.from) && !ids.has(l.to)) });
  return withLayout(free, { shelf: [...free.layout.shelf.filter(id => !ids.has(id)), ...ids], folds: prune(free.layout.folds, ids) });
};
export const fromShelf = (doc: StoryDoc, id: string, at: Point): StoryDoc => withLayout(doc, { shelf: doc.layout.shelf.filter(s => s !== id), at: { ...doc.layout.at, [id]: at } });
/** World records on the shelf: set aside from a board, or taken up again. */
export const keepAside = (doc: StoryDoc, ids: readonly string[]): StoryDoc => withLayout(doc, { kept: [...new Set([...doc.layout.kept ?? [], ...ids])] });
export const takeUp = (doc: StoryDoc, id: string): StoryDoc => {
  const { kept = [], ...rest } = doc.layout, left = kept.filter(k => k !== id);
  return kept.includes(id) ? { ...doc, layout: { ...rest, ...(left.length ? { kept: left } : {}) } } : doc;
};
export const setCards = (doc: StoryDoc, cards: StoryDoc["layout"]["cards"]): StoryDoc => withLayout(doc, { cards });

export const sceneRect = (doc: StoryDoc, id: string, heights: Heights = {}): Rect => {
  const size = doc.layout.sizes?.[id];
  return { ...placeOf(doc, id), width: size?.width ?? CARD_WIDTH, height: size?.height ?? heights[id] ?? CARD_HEIGHT };
};

const MIN_CARD_WIDTH = 140, MAX_CARD_WIDTH = 900, MIN_CARD_HEIGHT = 72, MAX_CARD_HEIGHT = 900;
export const resizeScene = (doc: StoryDoc, id: string, width: number, height: number): StoryDoc => {
  if (!sceneOf(doc, id)) return doc;
  const size: CardSize = { width: Math.round(Math.min(MAX_CARD_WIDTH, Math.max(MIN_CARD_WIDTH, width))), height: Math.round(Math.min(MAX_CARD_HEIGHT, Math.max(MIN_CARD_HEIGHT, height))) };
  const previous = doc.layout.sizes?.[id];
  if (previous?.width === size.width && previous?.height === size.height) return doc;
  return withLayout(doc, { sizes: { ...doc.layout.sizes, [id]: size } });
};

/** The next clear space after (or before) a scene, stepping down past whatever is already there. */
export function placeBeside(doc: StoryDoc, sceneId: string, side: "after" | "before", heights: Heights = {}, own = CARD_HEIGHT): Point {
  const from = placeOf(doc, sceneId);
  return clearBelow(doc, { x: from.x + (side === "after" ? 1 : -1) * (CARD_WIDTH + GAP_X), y: from.y }, heights, own);
}
export function clearBelow(doc: StoryDoc, at: Point, heights: Heights = {}, own = CARD_HEIGHT): Point {
  let y = at.y;
  const shelf = new Set(doc.layout.shelf);
  const rects = doc.story.scenes.filter(s => !shelf.has(s.id) && doc.layout.at[s.id]).map(s => sceneRect(doc, s.id, heights));
  const blocking = () => rects.find(r => r.x < at.x + CARD_WIDTH && at.x < r.x + r.width && r.y < y + own + GAP_Y / 2 && y < r.y + r.height + GAP_Y / 2);
  for (let hit = blocking(); hit; hit = blocking()) y = hit.y + hit.height + GAP_Y;
  return { x: at.x, y };
}

export const PIECES: readonly { kind: PieceKind | "pressure"; name: string; hint: string }[] = [
  { kind: "scene", name: "Scene", hint: "Something that happens" },
  { kind: "anchor", name: "Anchor", hint: "A start, an ending, a turning point" },
  { kind: "choice", name: "Choice", hint: "Where the players decide" },
  { kind: "gap", name: "Gap", hint: "Unknown for now" },
  { kind: "pressure", name: "Pressure", hint: "Builds if nobody acts" }
];
