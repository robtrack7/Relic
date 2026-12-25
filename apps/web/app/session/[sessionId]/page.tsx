import { notFound, redirect } from "next/navigation";

import { DeskSurface } from "@/components/desk/desk-surface";
import { prepareStorySession } from "@/app/narrative/actions";
import { StoryView } from "@/app/narrative/story-view";
import { plannedSessions } from "@/lib/story/arcs";
import { hereIn, routeOf } from "@/lib/story/route";
import { readStory } from "@/lib/story/store";
import {preparedPlans} from "@/lib/narrative/prepared-links";
import { db } from "@/lib/world/db";
import { readReviews } from "@/lib/narrative/review-store";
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
  const [desk, prep] = await Promise.all([repository.openDesk(world), repository.openPrep(summary.compositionId)]);
  if (!prep) notFound();
  // Just ended, Stage stays up for the undo window (STG-015); after it, Settlement.
  if (prep.session.state === "played" && undoRemaining(prep.session, Date.now()) === 0) redirect(`/settlement?session=${summary.sessionId}`);

  const preparing = prep.session.state === "planned" || prep.session.state === "ready";
  const [reviews,plans,story] = await Promise.all([readReviews(db(),world),preparedPlans(db(),world),readStory(db(),world,"")]);
  const planned = preparing ? plannedSessions(story.doc, story.sessions).find(p => p.session === summary.number) : undefined;
  const review = reviews.filter(r => r.number < summary.number)
    .sort((a,b) => b.number - a.number)[0];
  const previous = review && {
    sessionId: review.sessionId, number: review.number, recap: review.recap ?? "",
    events: review.entries.filter(e => e.decision === "accepted").sort((a,b) => a.order - b.order).map(e => e.title)
  };
  const full = { ...prep, previous, plans, planned };
  // Played from the scene the table is in, unless the GM asked for the Desk.
  const here = preparing ? null : hereIn(prep), at = here && story.doc.story.scenes.some(s => s.id === here.scene) ? here.scene : undefined;
  if (!preparing && (view === "story" || at && view !== "desk")) return <StoryView world={world} prep={full} source={at} inside={!!at} />;
  // The same preparation, with the story beside it instead of the Desk.
  if (view === "story" && preparing) return <StoryView world={world} prep={full} />;
  return <DeskSurface key={`session-${summary.sessionId}`} workspace={workspace} initial={desk} prep={full} prepareSession={prepareStorySession} route={preparing ? undefined : routeOf(story.doc)} />;
}
