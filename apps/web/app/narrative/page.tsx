import { StorySurface } from "@/components/story/story-surface";
import { readSketches } from "@/lib/librarian/sketch";
import { runningCampaign } from "@/lib/librarian/campaign/store";
import { readStory } from "@/lib/story/store";
import { db } from "@/lib/world/db";
import { currentWorld } from "@/lib/world/store";
import { createStoryEntity, inspectEvent, openStory, prepareStoryScene, reviseEvent, saveStoryPatch, saveCampaignPlan, settleStoryEntity } from "./actions";
import { storyRecords, worldForStory } from "./read";

export const dynamic = "force-dynamic";

/** The Story destination: everything that has happened and everything planned, on one canvas. `source` opens on one scene. */
export default async function StoryPage({ searchParams }: { searchParams: Promise<{ source?: string }> }) {
  const { source } = await searchParams;
  const world = await currentWorld(), { workspace, events } = await worldForStory(world);
  const [open, records, sketches, campaign] = await Promise.all([readStory(db(), world, workspace.name ?? "Untitled story", events), storyRecords(world, workspace), readSketches(db(), world), runningCampaign(db(), world)]);
  return <StorySurface key={world} workspace={workspace} open={open} focus={source} records={records} sketches={sketches}
    campaign={campaign?.plan ? { id: campaign.id, revision: campaign.revision, plan: campaign.plan } : null} savePlan={saveCampaignPlan}
    world={{ save: saveStoryPatch, read: openStory, create: createStoryEntity, settle: settleStoryEntity }} prepareScene={prepareStoryScene} inspectEvent={inspectEvent} reviseEvent={reviseEvent} />;
}
