import { NarrativeSurface } from "@/components/narrative/narrative-surface";
import { readReviews } from "@/lib/narrative/review-store";
import { reviewedSaga } from "@/lib/narrative/session-review";
import { db } from "@/lib/world/db";
import type { TemporalView } from "@/lib/narrative/model";
import { projectWorldSaga } from "@/lib/narrative/project-world";
import { currentWorld, deskRepository } from "@/lib/world/store";

export const dynamic = "force-dynamic";

const VIEWS: readonly TemporalView[] = ["chronicle", "weave", "ripples"];

/**
 * The Narrative destination (D26): the world's story read as Chronicle, Weave
 * or Ripples. Defaults to the Chronicle.
 */
export default async function NarrativePage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view } = await searchParams;
  const repository = deskRepository();
  const world = await currentWorld();
  const [workspace, desk] = await Promise.all([repository.openWorld(world), repository.openDesk(world)]);
  const saga = reviewedSaga(workspace, projectWorldSaga(workspace, desk.cards), await readReviews(db(), world)) ?? {
    source: "world" as const, worldName: workspace.name ?? "This world", sessionsPlayed: 0,
    now: { order: 0, label: "Now" }, arcs: [], threads: [], beats: [], forks: [], objects: [], pressures: [], possibilities: []
  };
  const initialView = VIEWS.includes(view as TemporalView) ? view as TemporalView : "chronicle";
  return <NarrativeSurface key={initialView} saga={saga} workspace={workspace} initialView={initialView} />;
}
