import {readStoryItems,applyStoryItems} from "@/lib/narrative/story-store";
import { inspectEvent,reviseEvent,newThread,newCharacter, savePlan, saveStory } from "./actions";
import { readThreads } from "@/lib/narrative/thread-store";
import { applyPlans } from "@/lib/narrative/thread-plan";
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
export default async function NarrativePage({ searchParams }: { searchParams: Promise<{ view?: string; source?:string }> }) {
  const { view,source } = await searchParams;
  const repository = deskRepository();
  const world = await currentWorld();
  const [workspace, items, objects] = await Promise.all([repository.openWorld(world),readStoryItems(db(),world),
    db()<{id:import("@/lib/world/model").WorldObjectId;kind:string;name:string}[]>`select distinct on(o.id) o.id,r.kind,coalesce(r.label,'Untitled') as name
      from world_objects o join representations r on r.object_id=o.id where o.world_id=${world}
      and o.lifecycle='active' and r.lifecycle='active' order by o.id,r.seq`]);
  const sources=await Promise.all(objects.filter(o=>o.kind==="event"||o.kind==="thread").map(o=>repository.loadEntity(world,o.id)));
  const base = reviewedSaga(workspace, projectWorldSaga(workspace, sources.filter(s=>s!==null)), await readReviews(db(), world)) ?? {
    source: "world" as const, worldName: workspace.name ?? "This world", sessionsPlayed: 0,
    now: { order: 0, label: "Now" }, arcs: [{ id: "A1", numeral: "", name: "The story so far", span: "Plans", state: "current" as const }], threads: [], beats: [], forks: [], objects: [], pressures: [], possibilities: []
  };
  const threads = await readThreads(db(), world);
  const saga = applyPlans(applyStoryItems({...base,objects:objects.map(o=>({...o,family:o.kind}))},items), threads);
  const events = base.beats.filter(e => e.state === "established" && e.threadIds.includes("session-log"));
  const initialView = VIEWS.includes(view as TemporalView) ? view as TemporalView : "chronicle";
  return <NarrativeSurface planning={{ inspectEvent,reviseEvent,source, items, saveStory, threads, events, create: newThread, createCharacter: newCharacter, save: savePlan }} saga={saga} workspace={workspace} initialView={initialView} />;
}
