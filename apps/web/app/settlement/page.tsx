import { settleEvents } from "./actions";
import {beatReviews,inkedBeats} from "@/lib/narrative/reconcile";
import {reviewBeat,setUnplayed} from "./actions";
import { missedIn } from "@/lib/story/aside";
import { readStory } from "@/lib/story/store";
import { notFound, redirect } from "next/navigation";
import { SessionReview } from "@/components/settlement/session-review";
import { passageEvidence, readReviews, reviewHistory, reviewSubjects } from "@/lib/narrative/review-store";
import { reviewEntries, reviewedSaga } from "@/lib/narrative/session-review";
import { sessionTimes } from "@/lib/narrative/session-log";
import { afterPlay } from "@/lib/narrative/after-play-store";
import { notYet } from "@/lib/librarian/campaign/next";
import { runningCampaign } from "@/lib/librarian/campaign/store";
import { librarian } from "@/lib/librarian/store";
import { projectWorldSaga } from "@/lib/narrative/project-world";
import { db } from "@/lib/world/db";
import { undoRemaining } from "@/lib/world/session";
import { currentWorld, deskRepository } from "@/lib/world/store";

export default async function SettlementPage({ searchParams }: { searchParams: Promise<{ session?: string }> }) {
  const { session } = await searchParams;
  const repository = deskRepository();
  const world = await currentWorld();
  const workspace = await repository.openWorld(world);
  const summary = workspace.sessions.find(s => session === undefined ? s.state === "played" : s.sessionId === session);
  if (!summary && session === undefined) redirect("/");
  if (!summary) notFound();
  const prep = await repository.openPrep(summary.compositionId);
  if (!prep || prep.session.worldId !== world) notFound();
  if (prep.session.state !== "played" || undoRemaining(prep.session, Date.now())) redirect("/session/" + summary.sessionId);
  const [decisions,inked]=await Promise.all([beatReviews(db(),world,summary.sessionId),inkedBeats(db(),world,summary.sessionId)]);
  const [reviews, desk, history, subjects] = await Promise.all([readReviews(db(), world), repository.openDesk(world), reviewHistory(db(), world, summary.sessionId,decisions.flatMap(d=>d.evidence)), reviewSubjects(db(), world)]);
  const previous = reviews.find(r => r.sessionId === summary.sessionId);
  const saga = reviewedSaga(workspace, projectWorldSaga(workspace, desk.cards), reviews);
  const captures = prep.stage.captures;
  const passages=await passageEvidence(db(),world,summary.sessionId,[...decisions.flatMap(d=>d.evidence),...history.flatMap(r=>r.entries.flatMap(e=>e.evidence??[]))]);
  const [times, read, campaign] = await Promise.all([sessionTimes(db(), summary.sessionId), afterPlay(db(), world, summary.sessionId, librarian().ready), runningCampaign(db(), world)]);
  const story = await readStory(db(), world, ""), told = story.sessions.find(s => s.id === summary.sessionId);
  const carryOn = librarian().ready && campaign?.stage === "running" && !await notYet(db(), world, campaign);
  return <SessionReview carryOn={carryOn} afterPlay={read} subjects={[...subjects].sort((a,b) => a.name.localeCompare(b.name))} history={history} initialRecap={previous?.recap} save={settleEvents} key={summary.sessionId} workspace={workspace} session={summary} captures={captures} times={times}
    unplayed={told && missedIn(story.doc, told)} setUnplayed={setUnplayed} reviewBeat={reviewBeat} beats={prep.beats} decisions={[...decisions]} inked={inked} passages={[...passages]} initial={reviewEntries(captures, previous?.entries ?? [], saga?.now.order ?? 0)} revision={previous?.revision ?? 0} />;
}
