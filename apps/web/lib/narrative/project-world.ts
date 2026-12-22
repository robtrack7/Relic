import { type DeskCard, type Workspace } from "@/lib/world/model";
import type { Saga, StoryBeat } from "./model";

/**
 * A world's own Saga, read from its material.
 *
 * Threads are objects understood as Threads; Story Beats are objects
 * understood as Events that something has placed in story time (a claim or a
 * relationship with a story position, CHR-001). A Beat belongs to every
 * Thread it is related to. Nothing here writes: the narrative read model is a
 * projection, and the world stays the source of truth.
 *
 * Returns null when there is nothing to draw yet: no Thread with a placed Event.
 */
type StorySource=Pick<DeskCard,"objectId"|"representation"|"links"|"claims"|"maturity"|"body">;
const cardTitle=(event:StorySource)=>event.representation?.label?.trim()||event.body.trim().split("\n")[0];
export function projectWorldSaga(workspace: Pick<Workspace, "name" | "sessions">, cards: readonly StorySource[]): Saga | null {
  const threads = uniqueObjects(cards.filter(card => card.representation?.kind === "thread"));
  const events = uniqueObjects(cards.filter(card => card.representation?.kind === "event"));
  if (!threads.length || !events.length) return null;
  const threadIds = new Set(threads.map(card => card.objectId as string));

  const beats: StoryBeat[] = [];
  for (const event of events) {
    const order = storyOrder(event);
    if (order === null) continue;
    const members = new Set<string>();
    for (const link of event.links) if (threadIds.has(link.other.objectId)) members.add(link.other.objectId);
    for (const thread of threads) if (thread.links.some(link => link.other.objectId === event.objectId)) members.add(thread.objectId);
    if (!members.size) continue;
    const settled = event.claims.some(claim => claim.truthState === "ink" && claim.story?.order===order);
    beats.push({
      id: event.objectId, order, arcId: "A1", state: settled ? "established" : "planned",
      weight: members.size > 2 ? 3 : members.size > 1 ? 2 : 1,
      threadIds: [...members], objectIds: [], title: cardTitle(event) || "Untitled event"
    });
  }
  if (!beats.length) return null;

  const settled = beats.filter(beat => beat.state === "established");
  const nowOrder = settled.length ? Math.max(...settled.map(beat => beat.order)) : Math.min(...beats.map(beat => beat.order)) - 1;
  const sessionsPlayed = workspace.sessions.filter(session => session.state === "played").length;
  return {
    source: "world",
    worldName: workspace.name ?? "This world",
    now: { order: nowOrder, label: sessionsPlayed ? `after Session ${sessionsPlayed}` : "now" },
    sessionsPlayed,
    arcs: [{ id: "A1", numeral: "", name: "The story so far", span: `${beats.length} placed ${beats.length === 1 ? "event" : "events"}`, state: "current" }],
    threads: threads.map(card => ({ id: card.objectId, name: cardTitle(card) || "Untitled thread", pressure: "active" as const })),
    beats, forks: [], objects: [], pressures: [], possibilities: []
  };
}

function uniqueObjects(cards: readonly StorySource[]) {
  const seen = new Set<string>();
  return cards.filter(card => !seen.has(card.objectId) && seen.add(card.objectId));
}

/** The earliest placed story position the object carries, if any. */
function storyOrder(card: StorySource): number | null {
  const orders = [
    ...card.claims.map(claim => claim.story?.order),
    ...card.links.map(link => link.story?.order)
  ].filter((order): order is number => typeof order === "number");
  return orders.length ? Math.min(...orders) : null;
}
