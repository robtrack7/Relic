/**
 * How a story document is kept. Scenes and the lines between them are the world's
 * own story items; everything else is one `Canvas`. Pure, so the browser and the
 * server agree on what changed.
 */
import type { Point } from "@/lib/desk/viewport";
import { holds, isColour, isStanding, linkId, threadsOf, TOP, type AsideBeat, type AsideScene, type Arc, type Beat, type CardFace, type CardSize, type EntityLink, type Fold, type Link, type LinkStanding, type PieceKind, type Pressure, type Rooms, type Saga, type Scene, type StoryDoc, type Thread, type Way } from "./model";

export type Canvas = Readonly<{
  name: string;
  pressures: readonly Pressure[];
  /** Lines with a settled record at either end. */
  links: readonly Omit<Link, "id">[];
  at: Readonly<Record<string, Point>>;
  sizes?: Readonly<Record<string, CardSize>>;
  rooms?: Rooms;
  shelf: readonly string[];
  kept?: readonly string[];
  folds: readonly Fold[];
  sagas?: readonly Saga[];
  arcs?: readonly Arc[];
  cards: CardFace;
  whatIf?: string;
  asked?: number;
  colours: Readonly<Record<string, string>>;
  /** Threads the GM has coloured but not named. */
  unnamed: readonly string[];
  /** Scenes on an unnamed thread, and records on any thread. */
  on: Readonly<Record<string, string>>;
  /** The other threads a record is on. A scene keeps its own. */
  also?: Readonly<Record<string, readonly string[]>>;
}>;

export type Incoming = Readonly<{ from: string; way?: string; beats?: readonly string[]; condition?: string; standing?: LinkStanding }>;
export type SceneChange = Readonly<{ scene: Scene; into: readonly Incoming[] }>;
export type Patch = Readonly<{
  canvas?: Canvas; canvasRevision: number;
  scenes: readonly SceneChange[]; removed: readonly string[];
  /** Scenes set aside, or whose keepsakes have changed since. */
  aside?: readonly AsideScene[];
  threads: readonly Pick<Thread, "id" | "name">[];
  revisions: Readonly<Record<string, number>>;
}>;

export function canvasOf({ story, layout }: StoryDoc): Canvas {
  const records = new Set(story.scenes.filter(s => s.record).map(s => s.id));
  const unnamed = new Set(story.threads.filter(t => !t.name).map(t => t.id));
  return {
    name: story.name, pressures: story.pressures,
    links: story.links.filter(l => records.has(l.from) || records.has(l.to)).map(({ id: _, ...l }) => l),
    ...layout,
    colours: Object.fromEntries(story.threads.map(t => [t.id, t.colour])),
    unnamed: [...unnamed],
    on: Object.fromEntries(story.scenes.filter(s => s.thread && (s.record || unnamed.has(s.thread))).map(s => [s.id, s.thread as string])),
    ...others(story.scenes.flatMap(s => s.record && s.also?.length ? [[s.id, s.also]] : []))
  };
}

const others = (also: readonly (readonly [string, readonly string[]])[]) => also.length ? { also: Object.fromEntries(also) } : {};
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Lines arriving at each scene from other scenes the world keeps as story items. */
function arrivals({ story }: StoryDoc): Map<string, Incoming[]> {
  const records = new Set(story.scenes.filter(s => s.record).map(s => s.id));
  const into = new Map<string, Incoming[]>();
  for (const l of story.links) if (!records.has(l.from) && !records.has(l.to))
    into.set(l.to, [...(into.get(l.to) ?? []), { from: l.from, ...(l.way ? { way: l.way } : {}), ...(l.beats?.length ? { beats: l.beats } : {}), ...(l.condition ? { condition: l.condition } : {}), ...(l.standing ? { standing: l.standing } : {}) }]);
  return into;
}

/** What has to be written to get from `saved` to `now`. Null when they say the same thing. */
export function diff(saved: StoryDoc, now: StoryDoc, revisions: Readonly<Record<string, number>>, canvasRevision: number): Patch | null {
  if (saved === now) return null;
  const was = new Map(saved.story.scenes.map(s => [s.id, s])), before = arrivals(saved), after = arrivals(now);
  // Only the canvas knows which scenes an unnamed thread runs through. The world has to be told once it has a name.
  const names = new Map(saved.story.threads.map(t => [t.id, t.name])), fresh = new Set(now.story.threads.filter(t => t.name && !names.get(t.id)).map(t => t.id));
  const scenes = now.story.scenes.filter(s => !s.record && (threadsOf(s).some(id => fresh.has(id)) || !same(was.get(s.id), s) || !same(before.get(s.id), after.get(s.id)))).map(scene => ({ scene, into: after.get(scene.id) ?? [] }));
  const kept = new Map(saved.story.aside?.map(a => [a.id, a])), aside = (now.story.aside ?? []).filter(a => !same(kept.get(a.id), a));
  const here = new Set([...now.story.scenes, ...now.story.aside ?? []].map(s => s.id));
  const removed = [...saved.story.scenes.filter(s => !s.record), ...saved.story.aside ?? []].filter(s => !here.has(s.id)).map(s => s.id);
  const threads = now.story.threads.filter(t => t.name && names.get(t.id) !== t.name).map(({ id, name }) => ({ id, name }));
  const canvas = canvasOf(now);
  const moved = !same(canvasOf(saved), canvas);
  if (!scenes.length && !removed.length && !aside.length && !threads.length && !moved) return null;
  const touched = [...scenes.map(s => s.scene.id), ...aside.map(a => a.id), ...removed];
  return { scenes, removed, ...(aside.length ? { aside } : {}), threads, canvasRevision, ...(moved ? { canvas } : {}), revisions: Object.fromEntries(touched.flatMap(id => revisions[id] === undefined ? [] : [[id, revisions[id] as number]])) };
}

type Keyed = Readonly<{ id: string }>;
function mergeList<T extends Keyed>(base: readonly T[], mine: readonly T[], theirs: readonly T[]): T[] {
  const was = new Map(base.map(x => [x.id, x])), ours = new Map(mine.map(x => [x.id, x]));
  const kept = theirs.flatMap(x => { const b = was.get(x.id), m = ours.get(x.id); return m ? [b && same(b, m) ? x : m] : b ? [] : [x]; });
  const there = new Set(theirs.map(x => x.id));
  return [...kept, ...mine.filter(x => !there.has(x.id) && !(was.has(x.id) && same(was.get(x.id), x)))];
}
function mergeMap<T>(base: Readonly<Record<string, T>>, mine: Readonly<Record<string, T>>, theirs: Readonly<Record<string, T>>): Record<string, T> {
  const next = { ...theirs };
  for (const id of new Set([...Object.keys(base), ...Object.keys(mine)])) if (!same(base[id], mine[id])) { if (mine[id] === undefined) delete next[id]; else next[id] = mine[id] as T; }
  return next;
}
const optional = <T extends object>(v: T): T => Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined)) as T;
const asKeyed = (arcs: readonly Arc[] | undefined) => (arcs ?? []).map(a => ({ id: String(a.session), arc: a }));
const planned = (arcs: readonly Arc[]) => arcs.length ? { arcs: [...arcs].sort((a, b) => a.session - b.session) } : {};
/** Only scenes that are here, and only where something has been put. The board above them all is always here. */
export const roomsIn = (rooms: Rooms | undefined, here: ReadonlySet<string>): { rooms?: Rooms } => { const kept = Object.entries(rooms ?? {}).filter(([id, at]) => (here.has(id) || id === TOP) && Object.keys(at).length); return kept.length ? { rooms: Object.fromEntries(kept) } : {}; };
const held = (ids: readonly string[] | undefined) => ids?.length ? { kept: ids } : {};
const pickOne = <T,>(base: T, mine: T, theirs: T): T => same(base, mine) ? theirs : mine;

/** The same story changed in two places. What this GM just did wins; everything else is kept. */
export function merge(base: StoryDoc, mine: StoryDoc, theirs: StoryDoc): StoryDoc {
  if (same(base, mine)) return theirs;
  if (same(base, theirs)) return mine;
  const scenes = mergeList(base.story.scenes, mine.story.scenes, theirs.story.scenes), live = new Set(scenes.map(s => s.id));
  // Brought back in one place, it is back.
  const aside = mergeList(base.story.aside ?? [], mine.story.aside ?? [], theirs.story.aside ?? []).filter(a => !live.has(a.id)), here = new Set([...live, ...aside.map(a => a.id)]);
  const seen = new Set<string>(), gathered = new Set<string>();
  const sagas = mergeList(base.layout.sagas ?? [], mine.layout.sagas ?? [], theirs.layout.sagas ?? []).map(s => ({ ...s, threads: s.threads.filter(id => !gathered.has(id) && gathered.add(id)) })).filter(s => s.threads.length);
  return {
    story: {
      name: pickOne(base.story.name, mine.story.name, theirs.story.name), scenes, ...(aside.length ? { aside } : {}),
      links: mergeList(base.story.links, mine.story.links, theirs.story.links).filter(l => live.has(l.from) && live.has(l.to)),
      threads: mergeList(base.story.threads, mine.story.threads, theirs.story.threads),
      pressures: mergeList(base.story.pressures, mine.story.pressures, theirs.story.pressures)
    },
    layout: {
      at: Object.fromEntries(Object.entries(mergeMap(base.layout.at, mine.layout.at, theirs.layout.at)).filter(([id]) => here.has(id))),
      ...optional({ sizes: Object.fromEntries(Object.entries(mergeMap(base.layout.sizes ?? {}, mine.layout.sizes ?? {}, theirs.layout.sizes ?? {})).filter(([id]) => here.has(id))) }),
      ...roomsIn(Object.fromEntries([...new Set([base, mine, theirs].flatMap(d => Object.keys(d.layout.rooms ?? {})))].map(id => [id, mergeMap(base.layout.rooms?.[id] ?? {}, mine.layout.rooms?.[id] ?? {}, theirs.layout.rooms?.[id] ?? {})])), here),
      shelf: pickOne(base.layout.shelf, mine.layout.shelf, theirs.layout.shelf).filter(id => live.has(id)),
      folds: mergeList(base.layout.folds, mine.layout.folds, theirs.layout.folds).map(f => ({ ...f, members: f.members.filter(id => live.has(id) && !seen.has(id) && seen.add(id)) })).filter(holds),
      cards: pickOne(base.layout.cards, mine.layout.cards, theirs.layout.cards), ...(sagas.length ? { sagas } : {}),
      ...planned(mergeList(asKeyed(base.layout.arcs), asKeyed(mine.layout.arcs), asKeyed(theirs.layout.arcs)).map(k => k.arc)),
      ...held(pickOne(base.layout.kept, mine.layout.kept, theirs.layout.kept)),
      ...optional({ whatIf: pickOne(base.layout.whatIf, mine.layout.whatIf, theirs.layout.whatIf), asked: pickOne(base.layout.asked, mine.layout.asked, theirs.layout.asked) })
    }
  };
}

/* Reading what came over the wire or out of jsonb. Anything that makes no sense is dropped. */

const ID = /^[0-9a-z][0-9a-z-]{0,79}$/i;
export const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => v && typeof v === "object" && !Array.isArray(v) ? v as Raw : {};
const list = (v: unknown, max: number): Raw[] => Array.isArray(v) ? v.slice(0, max).map(obj) : [];
const words = (v: unknown, max: number) => typeof v === "string" ? v.trim().slice(0, max) : "";
const isId = (v: unknown): v is string => typeof v === "string" && ID.test(v);
const number = (v: unknown, low: number, high: number) => typeof v === "number" && Number.isFinite(v) ? Math.min(high, Math.max(low, v)) : undefined;
const once = <T extends Keyed>(rows: T[]) => [...new Map(rows.map(r => [r.id, r])).values()];

export const readEntityLinks = (v: unknown): EntityLink[] => [...new Map(list(v, 100).flatMap(l => typeof l.entityId === "string" && UUID.test(l.entityId) ? [[l.entityId, { entityId: l.entityId, ...(words(l.part, 200) ? { part: words(l.part, 200) } : {}) }] as const] : [])).values()];
export function readBeats(v: unknown): Beat[] {
  const beats = once(list(v, 60).flatMap(b => isId(b.id) && words(b.title, 300) ? [{ id: b.id, title: words(b.title, 300), text: words(b.text, 4000), from: b.from, after: b.after, entities: readEntityLinks(b.entities) }] : []));
  const seen = new Set<string>();
  // A branch can only leave a beat that comes before it, which also rules out loops.
  return beats.map(({ id, title, text, from, after, entities }) => {
    const beat = { id, title, ...(text ? { text } : {}), ...(typeof from === "string" && seen.has(from) ? { from } : {}),
      ...(Array.isArray(after) ? { after: [...new Map(list(after, 60).flatMap(l => typeof l.from === "string" && seen.has(l.from) ? [[l.from, { from: l.from, ...(isStanding(l.standing) ? { standing: l.standing } : {}), ...(words(l.condition, 200) ? { condition: words(l.condition, 200) } : {}) }] as const] : [])).values()] } : {}), ...(entities.length ? { entities } : {}) };
    seen.add(id);
    return beat;
  });
}
export const readWays = (v: unknown): Way[] => once(list(v, 8).flatMap(w => isId(w.id) && words(w.title, 120) ? [{ id: w.id, title: words(w.title, 120) }] : []));
const PIECE: readonly PieceKind[] = ["scene", "anchor", "choice", "gap", "idea"];
export const readPiece = (v: unknown, otherwise: PieceKind = "scene"): PieceKind => PIECE.includes(v as PieceKind) ? v as PieceKind : otherwise;
export function readWas(v: unknown) { const w = obj(v), title = words(w.title, 180); return title ? { title, text: words(w.text, 12000) } : undefined; }
/** Pictures come from Relic itself or a secure address, never from a script or a data blob. */
export const readImage = (v: unknown) => typeof v === "string" && v.length <= 2000 && (/^\/(?!\/)/.test(v) || /^https:\/\//.test(v)) ? v : undefined;

const readAlso = (v: unknown, thread: unknown): string[] => Array.isArray(v) ? [...new Set(v.filter((id): id is string => typeof id === "string" && UUID.test(id) && id !== thread))].slice(0, 40) : [];

const readSession = (v: unknown) => { const session = number(v, 1, 100000); return session ? { session: Math.round(session) } : {}; };
const LINE = /^[0-9a-z-]{1,80}>[0-9a-z-]{1,80}$/i;
const readOver = (v: unknown) => { const over = Array.isArray(v) ? v.filter((k): k is string => typeof k === "string" && LINE.test(k)).slice(0, 200) : []; return over.length ? { over } : {}; };
const readWhen = (l: Raw) => ({ ...(words(l.condition, 200) ? { condition: words(l.condition, 200) } : {}), ...(isStanding(l.standing) ? { standing: l.standing } : {}) });
export function readAsideBeats(v: unknown): { aside?: AsideBeat[] } {
  const aside = once(list(v, 60).flatMap((a): AsideBeat[] => {
    const [beat] = readBeats([a.beat]), raw = obj(a.beat), lines = list(a.lines, 200).flatMap(l => isId(l.from) && isId(l.to) ? [{ from: l.from, to: l.to, ...readWhen(l) }] : []);
    return beat ? [{ id: beat.id, beat: { ...beat, ...(isId(raw.from) ? { from: raw.from } : {}) }, behind: Array.isArray(a.behind) ? a.behind.filter(isId).slice(0, 120) : [], ...(lines.length ? { lines } : {}), ...readOver(a.over), ...readSession(a.session) }] : [];
  }));
  return aside.length ? { aside } : {};
}
/** What a scene set aside keeps besides itself. */
export function readKept(v: unknown): Pick<AsideScene, "lines" | "over" | "session" | "deleted"> {
  const a = obj(v), lines = withIds(list(a.lines, 400).flatMap(l => isId(l.from) && isId(l.to) && l.from !== l.to ? [{ from: l.from, to: l.to, ...(isId(l.way) ? { way: l.way } : {}), ...readLeaves(l.beats), ...readWhen(l) }] : []));
  return { ...(lines.length ? { lines } : {}), ...readOver(a.over), ...readSession(a.session), ...(a.deleted === true ? { deleted: true as const } : {}) };
}

export function readScene(v: unknown): Scene | null {
  const s = obj(v), title = words(s.title, 180);
  if (typeof s.id !== "string" || !UUID.test(s.id) || !["happened", "planned", "possible"].includes(s.state as string)) return null;
  const kind = readPiece(s.kind), text = words(s.text, 12000), image = readImage(s.image), ways = readWays(s.ways), was = readWas(s.was), session = number(s.session, 1, 100000);
  if (!title && !text) return null;
  return {
    id: s.id, kind, title: title || text.split("\n")[0]!.slice(0, 180), text, state: s.sheet === true ? "possible" : s.state as Scene["state"],
    beats: readBeats(s.beats), ...readAsideBeats(s.aside), entities: readEntityLinks(s.entities),
    ...(typeof s.thread === "string" && UUID.test(s.thread) ? { thread: s.thread, ...(also => also.length ? { also } : {})(readAlso(s.also, s.thread)) } : {}), ...(kind === "choice" ? { ways } : {}), ...(image ? { image } : {}),
    ...(session ? { session: Math.round(session) } : {}), ...(was ? { was } : {}), ...(s.maker === "librarian" ? { maker: "librarian" as const } : {}), ...(s.drafted === true ? { drafted: true as const } : {}), ...(s.sheet === true ? { sheet: true } : {})
  };
}

const readLeaves = (v: unknown) => { const ids = Array.isArray(v) ? [...new Set(v.filter(isId))].slice(0, 60) : []; return ids.length ? { beats: ids } : {}; };
const readPlaces = (v: unknown, max: number) => Object.fromEntries(Object.entries(obj(v)).slice(0, max).flatMap(([id, p]) => {
  const x = number(obj(p).x, -1e6, 1e6), y = number(obj(p).y, -1e6, 1e6);
  return isId(id) && x !== undefined && y !== undefined ? [[id, { x: Math.round(x), y: Math.round(y) }]] : [];
}));

export function readCanvas(v: unknown): Canvas {
  const c = obj(v);
  const seen = new Set<string>(), gathered = new Set<string>();
  const sagas = once(list(c.sagas, 100).flatMap(s => {
    const threads = Array.isArray(s.threads) ? s.threads.filter((id): id is string => isId(id) && !gathered.has(id) && !!gathered.add(id)) : [];
    return isId(s.id) && words(s.name, 120) && threads.length ? [{ id: s.id, name: words(s.name, 120), threads }] : [];
  }));
  const extras = (l: Raw) => ({ ...(isId(l.way) ? { way: l.way } : {}), ...readLeaves(l.beats), ...(words(l.condition, 200) ? { condition: words(l.condition, 200) } : {}), ...(isStanding(l.standing) ? { standing: l.standing } : {}) });
  return {
    name: words(c.name, 120),
    pressures: once(list(c.pressures, 24).flatMap(p => {
      const steps = Math.round(number(p.steps, 1, 10) ?? 4);
      return isId(p.id) && words(p.name, 120) ? [{ id: p.id, name: words(p.name, 120), next: words(p.next, 300), steps, filled: Math.round(number(p.filled, 0, steps) ?? 0) }] : [];
    })),
    links: list(c.links, 5000).flatMap(l => isId(l.from) && isId(l.to) && l.from !== l.to ? [{ from: l.from, to: l.to, ...extras(l) }] : []),
    at: readPlaces(c.at, 10000),
    ...roomsIn(Object.fromEntries(Object.entries(obj(c.rooms)).slice(0, 5000).flatMap(([id, places]) => isId(id) ? [[id, readPlaces(places, 400)]] : [])), new Set(Object.keys(obj(c.rooms)))),
    ...optional({ sizes: Object.fromEntries(Object.entries(obj(c.sizes)).slice(0, 10000).flatMap(([id, value]) => {
      const width = number(obj(value).width, 140, 900), height = number(obj(value).height, 72, 900);
      return isId(id) && width !== undefined && height !== undefined ? [[id, { width: Math.round(width), height: Math.round(height) }]] : [];
    })) }),
    shelf: Array.isArray(c.shelf) ? [...new Set(c.shelf.filter(isId))] : [],
    ...held(Array.isArray(c.kept) ? [...new Set(c.kept.filter((id): id is string => typeof id === "string" && UUID.test(id)))].slice(0, 500) : []),
    folds: once(list(c.folds, 500).flatMap(f => {
      const members = Array.isArray(f.members) ? f.members.filter((id): id is string => isId(id) && !seen.has(id) && !!seen.add(id)) : [];
      const session = number(f.session, 1, 100000);
      return isId(f.id) && members.length > (session ? 0 : 1) ? [{ id: f.id, name: words(f.name, 120) || "Gathered scenes", members, ...(session ? { session } : {}) }] : [];
    })),
    ...(sagas.length ? { sagas } : {}),
    ...planned([...new Map(list(c.arcs, 60).flatMap(a => { const session = number(a.session, 1, 100000), x = number(a.x, -1e6, 1e6); return session === undefined || x === undefined ? [] : [[Math.round(session), { session: Math.round(session), x: Math.round(x), ...(words(a.name, 120) ? { name: words(a.name, 120) } : {}), ...(words(a.aim, 600) ? { aim: words(a.aim, 600) } : {}) }] as const]; })).values()]),
    cards: c.cards === "prose" || c.cards === "picture" ? c.cards : "mixed",
    ...optional({ whatIf: words(c.whatIf, 200) || undefined, asked: number(c.asked, 1, 100000) }),
    colours: Object.fromEntries(Object.entries(obj(c.colours)).filter((e): e is [string, string] => isId(e[0]) && isColour(e[1]))),
    unnamed: Array.isArray(c.unnamed) ? [...new Set(c.unnamed.filter((id): id is string => typeof id === "string" && UUID.test(id)))] : [],
    on: Object.fromEntries(Object.entries(obj(c.on)).filter((e): e is [string, string] => isId(e[0]) && typeof e[1] === "string" && UUID.test(e[1]))),
    ...others(Object.entries(obj(c.also)).flatMap(([id, v]) => { const also = readAlso(v, obj(c.on)[id]); return isId(id) && also.length ? [[id, also]] : []; }))
  };
}

export function readPatch(v: unknown): Patch | null {
  const p = obj(v);
  if (!Array.isArray(p.scenes) || p.scenes.length > 2000 || !Array.isArray(p.removed) || p.removed.length > 5000 || !Array.isArray(p.threads) || !Number.isSafeInteger(p.canvasRevision)) return null;
  const scenes = p.scenes.map(row => {
    const scene = readScene(obj(row).scene);
    return scene && { scene, into: [...new Map(list(obj(row).into, 200).flatMap(l => typeof l.from === "string" && UUID.test(l.from) && l.from !== scene.id
      ? [[l.from, { from: l.from, ...(isId(l.way) ? { way: l.way } : {}), ...readLeaves(l.beats), ...(words(l.condition, 200) ? { condition: words(l.condition, 200) } : {}), ...(isStanding(l.standing) ? { standing: l.standing } : {}) }] as const] : [])).values()] };
  });
  const aside = p.aside === undefined ? [] : Array.isArray(p.aside) && p.aside.length <= 2000 ? p.aside.map(row => { const scene = readScene(obj(row).scene); return scene && scene.state !== "happened" ? { id: scene.id, scene, ...readKept(row) } : null; }) : [null];
  if (scenes.some(s => !s) || aside.some(a => !a) || !p.removed.every(id => typeof id === "string" && UUID.test(id))) return null;
  return {
    scenes: scenes as SceneChange[], removed: p.removed as string[], canvasRevision: p.canvasRevision as number, ...(aside.length ? { aside: aside as AsideScene[] } : {}),
    threads: list(p.threads, 200).flatMap(t => typeof t.id === "string" && UUID.test(t.id) && words(t.name, 120) ? [{ id: t.id, name: words(t.name, 120) }] : []),
    revisions: Object.fromEntries(Object.entries(obj(p.revisions)).filter((e): e is [string, number] => UUID.test(e[0]) && Number.isSafeInteger(e[1]))),
    ...(p.canvas ? { canvas: readCanvas(p.canvas) } : {})
  };
}

/** True when following the lines ever leads back to where they began. */
export function loops(links: readonly Pick<Link, "from" | "to">[]): boolean {
  const next = new Map<string, string[]>(), waiting = new Map<string, number>();
  for (const { from, to } of links) { next.set(from, [...(next.get(from) ?? []), to]); waiting.set(to, (waiting.get(to) ?? 0) + 1); waiting.set(from, waiting.get(from) ?? 0); }
  const ready = [...waiting].filter(([, n]) => !n).map(([id]) => id);
  let done = 0;
  while (ready.length) { const id = ready.pop() as string; done++; for (const to of next.get(id) ?? []) { const left = (waiting.get(to) ?? 0) - 1; waiting.set(to, left); if (!left) ready.push(to); } }
  return done < waiting.size;
}
export const withIds = (links: readonly Omit<Link, "id">[]): Link[] => [...new Map(links.map(l => [linkId(l.from, l.to), { id: linkId(l.from, l.to), ...l }])).values()];
