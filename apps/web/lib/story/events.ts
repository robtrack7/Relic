import { projectWorldSaga } from "@/lib/narrative/project-world";
import type { DeskCard, Workspace } from "@/lib/world/model";
import type { WorldEvents } from "./store";

type Source = Parameters<typeof projectWorldSaga>[1][number];

/** The Events a world already holds: those with a place in story time, and those still without one. */
export function eventsOf(workspace: Workspace, sources: readonly Pick<DeskCard, keyof Source>[]): WorldEvents {
  const placed = projectWorldSaga(workspace, sources)?.beats ?? [], drawn = new Set<string>(placed.map(b => b.id));
  const threads = sources.filter(s => s.representation?.kind === "thread"), isThread = new Set<string>(threads.map(t => t.objectId));
  const loose = sources.filter(s => s.representation?.kind === "event" && !drawn.has(s.objectId)).map(event => {
    const linked = [...new Set<string>(event.links.map(l => l.other.objectId))];
    return {
      id: event.objectId as string, title: event.representation?.label?.trim() || event.body.trim().split("\n")[0] || "Untitled event", settled: event.maturity === "ink",
      threadIds: threads.filter(t => linked.includes(t.objectId) || t.links.some(l => l.other.objectId === event.objectId)).map(t => t.objectId as string), with: linked.filter(id => !isThread.has(id))
    };
  });
  return { placed, loose };
}
