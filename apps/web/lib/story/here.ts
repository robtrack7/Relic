/** The scenes someone or something is in, read for their own board. The way back from a place to the story. */
import type { Sql } from "postgres";
import { readStoryItems } from "@/lib/narrative/story-store";
import { readThreads } from "@/lib/narrative/thread-store";
import type { WorldId } from "@/lib/world/model";
import { addPiece, connect, placeBeside, setThread } from "./actions";
import { tallness } from "./arrange";
import { diff, readBeats, readCanvas } from "./canvas";
import { isOn, threadsOf, THREAD_COLOURS, type Scene, type SceneState, type StoryDoc } from "./model";
import { aheadIn } from "./start";
import { readStory, saveStoryIn, StoryRefused } from "./store";

export type SceneHere = Readonly<{ id: string; title: string; state: SceneState; session?: number; /** Their part in it. */ part?: string; thread?: Readonly<{ name: string; colour: string }> }>;

export async function scenesWith(sql: Sql, world: WorldId, objectId: string): Promise<SceneHere[]> {
  const [items, named, rows] = await Promise.all([readStoryItems(sql, world), readThreads(sql, world), sql<{ canvas: unknown }[]>`select canvas from story_canvas where world_id=${world}`]);
  const canvas = readCanvas(rows[0]?.canvas), threads = new Map(named.map((t, i) => [t.id as string, { name: t.name, colour: canvas.colours[t.id] ?? THREAD_COLOURS[i % 7]! }]));
  return items.flatMap(item => {
    const { metadata: m } = item, cast = Array.isArray(m.participants) ? m.participants : [];
    if (item.state === "retired" || m.sheet === true || !cast.includes(objectId) && !readBeats(m.beats).some(b => b.entities?.some(e => e.entityId === objectId))) return [];
    const parts = m.parts && typeof m.parts === "object" ? m.parts as Record<string, unknown> : {}, part = parts[objectId], thread = item.threadIds.map(id => threads.get(id)).find(Boolean);
    const state: SceneState = item.state === "established" ? "happened" : item.state === "possible" ? "possible" : "planned";
    return [{ at: canvas.at[item.id]?.x ?? 1e6 + item.storyOrder, scene: { id: item.id, title: item.title, state, ...(typeof m.session === "number" ? { session: m.session } : {}), ...(typeof part === "string" && part ? { part } : {}), ...(thread ? { thread } : {}) } }];
  // They stand in the order the story runs.
  }).sort((a, b) => a.at - b.at).map(({ scene }) => scene);
}

/** What a scene is called, for the way back to it. Nothing when it isn't in this world. */
export async function sceneName(sql: Sql, world: WorldId, id: string): Promise<string | null> {
  const [row] = await sql<{ title: string }[]>`select title from story_items where id=${id} and world_id=${world} and state<>'retired'`;
  return row?.title ?? null;
}

/** Where a new scene could go: each named thread with its scenes in the order they run, and those on none. */
export type ScenePlaces = Readonly<{ threads: readonly Readonly<{ id: string; name: string; colour: string; scenes: readonly Titled[] }>[]; loose: readonly Titled[]; /** Where it most likely belongs. */ start: Readonly<{ thread?: string; after?: string }> }>;
type Titled = Readonly<{ id: string; title: string }>;
/** Where the GM says it goes: on a thread, or a new one, and what it follows. */
export type NewSceneSpot = Readonly<{ thread?: string; newThread?: string; after?: string }>;

/** The scenes something new can follow, left to right. */
const joinable = ({ story, layout }: StoryDoc) => {
  const shelf = new Set(layout.shelf), x = (s: Scene) => layout.at[s.id]?.x ?? 0;
  return story.scenes.filter(s => !s.sheet && !s.record && s.kind !== "idea" && s.title.trim() && !shelf.has(s.id) && layout.at[s.id]).sort((a, b) => x(a) - x(b));
};
export async function placesFor(sql: Sql, world: WorldId, objectId: string): Promise<ScenePlaces> {
  const { doc, entities } = await readStory(sql, world, ""), scenes = joinable(doc), titled = (some: readonly Scene[]) => some.map(({ id, title }) => ({ id, title }));
  const named = doc.story.threads.filter(t => t.name.trim()), on = (thread: string) => scenes.filter(s => isOn(s, thread)), about = (s: Scene) => [...s.entities, ...s.beats.flatMap(b => b.entities ?? [])].some(e => e.entityId === objectId);
  // It carries on from the last scene they were in, or from wherever the story has got to.
  const near = scenes.filter(about).at(-1) ?? scenes.find(s => s.id === aheadIn(doc, entities).last?.id) ?? scenes.at(-1), thread = near && threadsOf(near).find(t => named.some(n => n.id === t)), after = thread ? on(thread).at(-1) : near;
  return {
    threads: named.map(t => ({ id: t.id, name: t.name, colour: t.colour, scenes: titled(on(t.id)) })), loose: titled(scenes.filter(s => !threadsOf(s).some(t => named.some(n => n.id === t)))),
    start: { ...(thread ? { thread } : {}), ...(after ? { after: after.id } : {}) }
  };
}

/** A scene begun from someone's or something's own board. They are in it from the start, and it stands where the GM puts it, or at the end of the story. */
export async function beginSceneWith(sql: Sql, world: WorldId, objectId: string, title: string, spot: NewSceneSpot = {}): Promise<string | null> {
  try {
    return await sql.begin(async tx => {
      if (!(await tx`select id from worlds where id=${world} for update`).length) return null;
      if (!(await tx`select id from world_objects where id=${objectId} and world_id=${world} and lifecycle='active'`).length) return null;
      const { doc, entities, revisions, canvasRevision } = await readStory(tx as unknown as Sql, world, ""), scenes = joinable(doc), id = crypto.randomUUID() as string;
      const after = scenes.find(s => s.id === spot.after), known = doc.story.threads.find(t => t.id === spot.thread), named = spot.newThread?.trim().slice(0, 120);
      if (spot.after && !after || spot.thread && !known) return null;
      const thread = named ? { id: crypto.randomUUID() as string, name: named, colour: THREAD_COLOURS.find(c => !doc.story.threads.some(t => t.colour === c)) ?? "blue" } : known;
      const heights = Object.fromEntries(doc.story.scenes.map(s => [s.id, tallness(s)])), near = after ?? (known && scenes.filter(s => isOn(s, known.id)).at(-1)) ?? scenes.find(s => s.id === aheadIn(doc, entities).last?.id) ?? scenes.at(-1);
      let next = addPiece(doc, { id, title, entities: [{ entityId: objectId }] }, near ? placeBeside(doc, near.id, "after", heights) : { x: 0, y: 0 });
      if (thread) next = setThread(next, [id], thread);
      if (after) next = connect(next, after.id, id).doc ?? next;
      const patch = diff(doc, next, revisions, canvasRevision);
      return patch && "saved" in await saveStoryIn(tx, world, patch) ? id : null;
    }) as string | null;
  } catch (error) {
    if (error instanceof StoryRefused) return null;
    throw error;
  }
}
