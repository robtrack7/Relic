import type { StoryBeat } from "@/lib/narrative/model";
import { readReviews } from "@/lib/narrative/review-store";
import { reviewedSaga } from "@/lib/narrative/session-review";
import { eventsOf } from "@/lib/story/events";
import type { WorldEvents } from "@/lib/story/store";
import { db } from "@/lib/world/db";
import type { Workspace, WorldId, WorldObjectId } from "@/lib/world/model";
import { deskRepository } from "@/lib/world/store";

/** The world, and the Events it already holds: those with a place in story time, and those still without one. */
export async function worldForStory(world: WorldId): Promise<{ workspace: Workspace; events: WorldEvents }> {
  const repository = deskRepository();
  const [workspace, objects] = await Promise.all([repository.openWorld(world), db()<{ id: WorldObjectId }[]>`
    select distinct o.id from world_objects o join representations r on r.object_id=o.id
    where o.world_id=${world} and o.lifecycle='active' and r.lifecycle='active' and r.kind in ('event','thread')`]);
  const sources = (await Promise.all(objects.map(o => repository.loadEntity(world, o.id)))).filter(s => s !== null);
  return { workspace, events: eventsOf(workspace, sources) };
}

/** Settled accounts as they were written, for correcting one of them. */
export async function storyRecords(world: WorldId, workspace: Workspace): Promise<readonly StoryBeat[]> {
  return (reviewedSaga(workspace, null, await readReviews(db(), world))?.beats ?? []).filter(b => b.state === "established" && b.threadIds.includes("session-log"));
}
