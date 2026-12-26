import { notFound, redirect } from "next/navigation";

import { DeskSurface } from "@/components/desk/desk-surface";
import { prepareStorySession } from "@/app/narrative/actions";
import { StoryView } from "@/app/narrative/story-view";
import { hereIn, routeOf } from "@/lib/story/route";
import { openPreparing } from "@/lib/prep/open";
import { db } from "@/lib/world/db";
import { undoRemaining } from "@/lib/world/session";
import { currentWorld, deskRepository } from "@/lib/world/store";

export const dynamic = "force-dynamic";

/**
 * A Session's own address. Preparing it happens on the Desk (PREP-001/003):
 * the same Canvas, with the Prepare carriage beside it and the Prep lens over
 * it. There is no Session Board; the Session holds references, not a copy.
 *
 * In play it opens on the board of the scene the table is in, with the Stage
 * carriage beside it, or on the Desk when there is no such scene. A played
 * Session has moved on to Settlement once the undo window has closed.
 */
export default async function SessionPage({ params, searchParams }: { params: Promise<{ sessionId: string }>; searchParams: Promise<{ view?: string }> }) {
  const [{ sessionId }, { view }] = await Promise.all([params, searchParams]);
  const repository = deskRepository();
  const world = await currentWorld();
  const workspace = await repository.openWorld(world);

  // A session of another world (a link from before the world was switched) is not found here.
  const summary = workspace.sessions.find(session => session.sessionId === sessionId);
  if (!summary) notFound();
  const [desk, opened] = await Promise.all([repository.openDesk(world), openPreparing(db(), repository, world, summary)]);
  if (!opened) notFound();
  const { prep, story } = opened;
  // Just ended, Stage stays up for the undo window (STG-015); after it, Settlement.
  if (prep.session.state === "played" && undoRemaining(prep.session, Date.now()) === 0) redirect(`/settlement?session=${summary.sessionId}`);

  const preparing = prep.session.state === "planned" || prep.session.state === "ready";
  // Played from the scene the table is in, unless the GM asked for the Desk.
  const here = preparing ? null : hereIn(prep), at = here && story.doc.story.scenes.some(s => s.id === here.scene) ? here.scene : undefined;
  if (!preparing && (view === "story" || at && view !== "desk")) return <StoryView world={world} prep={prep} source={at} inside={!!at} />;
  // The same preparation, with the story beside it instead of the Desk.
  if (view === "story" && preparing) return <StoryView world={world} prep={prep} />;
  return <DeskSurface key={`session-${summary.sessionId}`} workspace={workspace} initial={desk} prep={prep} prepareSession={prepareStorySession} route={preparing ? undefined : routeOf(story.doc)} />;
}
