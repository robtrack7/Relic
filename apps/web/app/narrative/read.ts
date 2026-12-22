import type { StoryBeat } from "@/lib/narrative/model";
import { readReviews } from "@/lib/narrative/review-store";
import { reviewedSaga } from "@/lib/narrative/session-review";
import { worldEvents } from "@/lib/story/events";
import type { WorldEvents } from "@/lib/story/store";
import { db } from "@/lib/world/db";
import type { Workspace, WorldId } from "@/lib/world/model";
import { deskRepository } from "@/lib/world/store";

/** The world, and the Events it already holds: those with a place in story time, and those still without one. */
export async function worldForStory(world: WorldId): Promise<{ workspace: Workspace; events: WorldEvents }> {
  const [workspace, events] = await Promise.all([deskRepository().openWorld(world), worldEvents(db(), world)]);
  return { workspace, events };
}

/** Settled accounts as they were written, for correcting one of them. */
export async function storyRecords(world: WorldId, workspace: Workspace): Promise<readonly StoryBeat[]> {
  return (reviewedSaga(workspace, null, await readReviews(db(), world))?.beats ?? []).filter(b => b.state === "established" && b.threadIds.includes("session-log"));
}
