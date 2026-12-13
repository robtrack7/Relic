import { notFound, redirect } from "next/navigation";

import { DeskSurface } from "@/components/desk/desk-surface";
import { readThreads } from "@/lib/narrative/thread-store";
import { asWorldObjectId } from "@/lib/world/model";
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
 * In play it is on Stage, the same Desk with the Stage carriage. A played
 * Session has moved on to Settlement once the undo window has closed.
 */
export default async function SessionPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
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

  const [reviews, threads] = await Promise.all([readReviews(db(), world), readThreads(db(), world)]);
  const story=await import("@/lib/narrative/story-store").then(m=>m.readStoryItems(db(),world));
  const plans = threads.flatMap(t => t.plan.branches.filter(b => b.carried).map(b => ({
    id: t.id + "/" + b.id, title: b.title, revision:t.revision,refs:[{ objectId: asWorldObjectId(t.id), kind: "thread" as const, label: t.name }]
  })));
  for(const item of story.filter(i=>i.kind!=="arc"&&i.state==="planned")){
    plans.push({id:item.id,title:item.title,revision:item.revision,refs:threads.filter(t=>item.threadIds.includes(t.id)).map(t=>({objectId:asWorldObjectId(t.id),kind:"thread" as const,label:t.name}))});
  }
  const review = reviews.filter(r => r.number < summary.number)
    .sort((a,b) => b.number - a.number)[0];
  const previous = review && {
    sessionId: review.sessionId, number: review.number, recap: review.recap ?? "",
    events: review.entries.filter(e => e.decision === "accepted").sort((a,b) => a.order - b.order).map(e => e.title)
  };
  return <DeskSurface key={`session-${summary.sessionId}`} workspace={workspace} initial={desk} prep={{ ...prep, previous, plans }} />;
}
