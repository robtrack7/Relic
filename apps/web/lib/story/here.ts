/** The scenes someone or something is in, read for their own board. The way back from a place to the story. */
import type { Sql } from "postgres";
import { createStoryItem, readStoryItems } from "@/lib/narrative/story-store";
import { readThreads } from "@/lib/narrative/thread-store";
import type { WorldId } from "@/lib/world/model";
import { readBeats, readCanvas } from "./canvas";
import { THREAD_COLOURS, type SceneState } from "./model";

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

/** A scene begun from someone's or something's own board. They are in it from the start, and it waits at the end of the story until the GM finds it a place. */
export async function beginSceneWith(sql: Sql, world: WorldId, objectId: string, title: string): Promise<string | null> {
  return sql.begin(async tx => {
    if (!(await tx`select id from worlds where id=${world} for update`).length) return null;
    if (!(await tx`select id from world_objects where id=${objectId} and world_id=${world} and lifecycle='active'`).length) return null;
    const [last] = await tx<{ last: number | null }[]>`select max(story_order) as last from story_items where world_id=${world} and state<>'retired'`, id = crypto.randomUUID();
    await createStoryItem(tx as unknown as Sql, world, { id, worldId: world, kind: "beat", title, summary: "", state: "planned", storyOrder: Number(last?.last ?? 0) + 1, arcId: null, threadIds: [], revision: 0,
      metadata: { piece: "scene", participants: [objectId], parts: {}, follows: [], beats: [], author: "gm" } });
    return id;
  });
}
