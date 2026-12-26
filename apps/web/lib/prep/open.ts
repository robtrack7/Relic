/** A session with everything Prepare shows beside it: where the story stands, the scenes it can be made from, and its run sheet. */
import type { Sql } from "postgres";
import { plannedSessions } from "@/lib/story/arcs";
import { matchStory } from "@/lib/story/match";
import { aheadIn } from "@/lib/story/start";
import { readStory, type OpenStory } from "@/lib/story/store";
import type { CompositionId, Prep, WorldId } from "@/lib/world/model";
import type { DeskRepository } from "@/lib/world/repository";
import { readSheet } from "./store";
import { whereWeAre } from "./where";

export async function openPreparing(sql: Sql, repository: DeskRepository, world: WorldId, session: Readonly<{ sessionId: string; compositionId: CompositionId; number: number }>): Promise<{ prep: Prep; story: OpenStory } | null> {
  let story = await readStory(sql, world, "");
  // What the canvas says now is what is prepared.
  if (await matchStory(sql, world, story)) story = await readStory(sql, world, "");
  const [prep, sheet] = await Promise.all([repository.openPrep(session.compositionId), readSheet(sql, world, session.sessionId)]);
  if (!prep) return null;
  if (prep.session.state !== "planned" && prep.session.state !== "ready") return { prep: { ...prep, sheet }, story };
  return { prep: { ...prep, sheet, where: await whereWeAre(sql, world, session.number), story: aheadIn(story.doc, story.entities), planned: plannedSessions(story.doc, story.sessions).find(p => p.session === session.number) }, story };
}
