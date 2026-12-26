/** The Story's scenes as the Library lists them, each with its beats inside it. Read from the story, never copied. Pure. */
import { asideOf, neverPlayed } from "./aside";
import { hasSagas } from "./top";
import { stateWord, threadsOf, type EntityKind, type Scene, type SceneState } from "./model";
import type { OpenStory } from "./store";

export type LibraryBeat = Readonly<{ id: string; title: string; text?: string; unplayed?: boolean }>;
export type LibraryScene = Readonly<{
  id: string; title: string; text: string; state: SceneState; image?: string;
  /** Set aside: a plan the story has moved past. The Library keeps it with what is archived. */
  aside?: boolean;
  /** The GM deleted it, and could still bring it back. */
  deleted?: boolean;
  /** The session it was played in. */
  session?: number;
  /** Every session it was prepared for or played in. */
  sessions: readonly number[];
  threads: readonly Readonly<{ id: string; name: string; saga?: string }>[];
  beats: readonly LibraryBeat[];
  /** Everyone and everything in it, its beats included. */
  with: readonly Readonly<{ id: string; name: string; kind: EntityKind; part?: string }>[];
  /** Where it comes in the story. */
  order: number;
  updatedAt: string | null;
}>;

/**
 * Events are the Library's already, and a loose idea waits on the Shelf, so
 * neither is listed again as a scene.
 */
export function libraryScenes({ doc, entities, sessions }: Pick<OpenStory, "doc" | "entities" | "sessions">, updated: ReadonlyMap<string, string> = new Map()): LibraryScene[] {
  const shelf = new Set(doc.layout.shelf), known = new Map(entities.map(e => [e.id, e])), threads = new Map(doc.story.threads.map(t => [t.id, t]));
  const sagas = new Map(hasSagas(doc) ? doc.layout.sagas!.flatMap(s => s.threads.map(t => [t, s.name] as const)) : []);
  const place = (id: string) => doc.layout.at[id] ?? { x: 0, y: 0 };
  const entry = (scene: Scene, aside: boolean, deleted?: boolean): Omit<LibraryScene, "order"> => {
    const missed = neverPlayed(scene, sessions), ties = new Map<string, LibraryScene["with"][number]>();
    for (const { entityId, part } of [...scene.entities, ...scene.beats.flatMap(b => b.entities ?? [])]) {
      const found = known.get(entityId);
      if (found && !ties.get(entityId)?.part) ties.set(entityId, { id: found.id, name: found.name, kind: found.kind, ...(part ? { part } : {}) });
    }
    return {
      id: scene.id, title: scene.title.trim() || "Untitled scene", text: scene.text, state: scene.state, ...(scene.image ? { image: scene.image } : {}), ...(aside ? { aside } : {}), ...(deleted ? { deleted } : {}),
      ...(scene.session ? { session: scene.session } : {}),
      sessions: [...new Set([...(scene.session ? [scene.session] : []), ...sessions.filter(s => s.scenes.includes(scene.id)).map(s => s.number)])],
      threads: threadsOf(scene).flatMap(id => { const t = threads.get(id), saga = sagas.get(id); return t?.name.trim() ? [{ id, name: t.name, ...(saga ? { saga } : {}) }] : []; }),
      beats: scene.beats.map(b => ({ id: b.id, title: b.title, ...(b.text ? { text: b.text } : {}), ...(missed.has(b.id) ? { unplayed: true } : {}) })),
      with: [...ties.values()], updatedAt: updated.get(scene.id) ?? null
    };
  };
  const listed = doc.story.scenes.filter(s => s.record !== "object" && !s.sheet && s.kind !== "idea" && s.kind !== "gap" && !shelf.has(s.id));
  return [...listed.map(scene => ({ scene, aside: false, deleted: false })), ...asideOf(doc).map(a => ({ scene: a.scene, aside: true, deleted: !!a.deleted }))]
    .sort((a, b) => place(a.scene.id).x - place(b.scene.id).x || place(a.scene.id).y - place(b.scene.id).y)
    .map(({ scene, aside, deleted }, order) => ({ ...entry(scene, aside, deleted), order }));
}

/** "Played in Session 3", "Planned", "Set aside". */
export const sceneStanding = (s: Pick<LibraryScene, "aside" | "deleted" | "state" | "session">) =>
  s.deleted ? "Deleted" : s.aside ? "Set aside" : s.state === "happened" && s.session ? `Played in Session ${s.session}` : stateWord(s);

const plain = (text: string) => text.toLocaleLowerCase();
const says = (word: string, ...texts: readonly (string | undefined)[]) => texts.some(t => t && plain(t).includes(word));
/** The beat that answers a search when nothing else about its scene does. */
export function beatFound(scene: LibraryScene, query: string): LibraryBeat | undefined {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length || words.every(w => says(w, scene.title, scene.text))) return undefined;
  return scene.beats.find(b => words.every(w => says(w, b.title, b.text))) ?? scene.beats.find(b => words.some(w => says(w, b.title, b.text)));
}

export type SceneNarrowing = Readonly<{ query: string; maturity: "" | "pencil" | "ink"; thread: string; session?: number; scope: "active" | "archived" | "all" }>;
/** The Library's own filters, asked of scenes. What happened is Ink; a plan is Pencil. */
export function narrowScenes(scenes: readonly LibraryScene[], { query, maturity, thread, session, scope }: SceneNarrowing): LibraryScene[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return scenes.filter(s => (scope === "all" || !!s.aside === (scope === "archived"))
    && (!maturity || (maturity === "ink") === (s.state === "happened"))
    && (!thread || s.threads.some(t => t.id === thread))
    && (session === undefined || s.sessions.includes(session))
    && words.every(w => says(w, s.title, s.text, ...s.beats.flatMap(b => [b.title, b.text]), ...s.with.map(e => e.name), ...s.threads.flatMap(t => [t.name, t.saga]))));
}

export type SceneOrder = "recent" | "name" | "story";
const later = (a: string | null, b: string | null) => (b ? Date.parse(b) : 0) - (a ? Date.parse(a) : 0);
export const orderScenes = (scenes: readonly LibraryScene[], by: SceneOrder): LibraryScene[] =>
  [...scenes].sort((a, b) => (by === "name" ? a.title.localeCompare(b.title) : by === "recent" ? later(a.updatedAt, b.updatedAt) : 0) || a.order - b.order);

/**
 * Scenes set among the world's own records, in the same order. The world comes
 * a page at a time, so while there is more of it a scene that belongs further
 * down waits for its page.
 */
export function amongRecords<T extends Readonly<{ updatedAt: string; ref: Readonly<{ label: string }> }>>(records: readonly T[], scenes: readonly LibraryScene[], by: "recent" | "name", more: boolean): (T | LibraryScene)[] {
  const waiting = orderScenes(scenes, by), all: (T | LibraryScene)[] = [];
  const first = (scene: LibraryScene, record: T) => by === "name" ? scene.title.localeCompare(record.ref.label) <= 0 : later(scene.updatedAt, record.updatedAt) <= 0;
  for (const record of records) {
    while (waiting[0] && first(waiting[0], record)) all.push(waiting.shift()!);
    all.push(record);
  }
  return more ? all : [...all, ...waiting];
}
