import type { Sql } from "postgres";
import { projectWorldSaga } from "@/lib/narrative/project-world";
import type { DeskCard, Workspace, WorldId, WorldObjectId } from "@/lib/world/model";
import { PostgresDeskRepository } from "@/lib/world/postgres-store";
import type { WorldEvents } from "./store";

type Source = Parameters<typeof projectWorldSaga>[1][number];

/** The Events a world already holds: those with a place in story time, and those still without one. */
export function eventsOf(workspace: Pick<Workspace, "name" | "sessions">, sources: readonly Pick<DeskCard, keyof Source>[]): WorldEvents {
  const placed = projectWorldSaga(workspace, sources)?.beats ?? [], drawn = new Set<string>(placed.map(b => b.id));
  const threads = sources.filter(s => s.representation?.kind === "thread"), isThread = new Set<string>(threads.map(t => t.objectId));
  const loose = sources.filter(s => s.representation?.kind === "event" && !drawn.has(s.objectId)).map(event => {
    const linked = [...new Set<string>(event.links.map(l => l.other.objectId))];
    return {
      id: event.objectId as string, ...(event.representation?.label?.trim() && event.body.trim() ? { text: event.body.trim() } : {}), title: event.representation?.label?.trim() || event.body.trim().split("\n")[0] || "Untitled event", settled: event.maturity === "ink",
      threadIds: threads.filter(t => linked.includes(t.objectId) || t.links.some(l => l.other.objectId === event.objectId)).map(t => t.objectId as string), with: linked.filter(id => !isThread.has(id))
    };
  });
  return { placed, loose };
}

/** The same, read from the world. Works inside a transaction the caller holds. */
export async function worldEvents(sql: Sql, world: WorldId): Promise<WorldEvents> {
  const objects = await sql<{ id: WorldObjectId; kind: string }[]>`
    select distinct o.id,r.kind from world_objects o join representations r on r.object_id=o.id
    where o.world_id=${world} and o.lifecycle='active' and r.lifecycle='active' and r.kind in ('event','thread')`;
  if (!objects.some(o => o.kind === "event")) return { placed: [], loose: [] };
  const repository = PostgresDeskRepository.open(sql);
  return eventsOf({ name: null, sessions: [] }, (await Promise.all(objects.map(o => repository.loadEntity(world, o.id)))).filter(s => s !== null));
}
