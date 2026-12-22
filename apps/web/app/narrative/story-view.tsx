import { StorySurface } from "@/components/story/story-surface";
import { runningCampaign } from "@/lib/librarian/campaign/store";
import { readSketches } from "@/lib/librarian/sketch";
import { readStory } from "@/lib/story/store";
import { db } from "@/lib/world/db";
import type { Prep, WorldId } from "@/lib/world/model";
import { createStoryEntity, inspectEvent, openStory, prepareStoryScene, prepareStorySession, reviseEvent, saveCampaignPlan, saveStoryPatch, settleStoryEntity } from "./actions";
import { storyRecords, worldForStory } from "./read";

/** One world's story, on its own or beside a session being prepared. */
export async function StoryView({ world, source, prep }: { world: WorldId; source?: string; prep?: Prep }) {
  const { workspace, events } = await worldForStory(world);
  const [open, records, sketches, campaign] = await Promise.all([readStory(db(), world, workspace.name ?? "Untitled story", events), storyRecords(world, workspace), readSketches(db(), world), runningCampaign(db(), world)]);
  return <StorySurface key={prep ? `${world}/${prep.session.id}` : world} workspace={workspace} open={open} focus={source} records={records} sketches={sketches} prep={prep}
    campaign={campaign?.plan ? { id: campaign.id, revision: campaign.revision, plan: campaign.plan } : null} savePlan={saveCampaignPlan}
    world={{ save: saveStoryPatch, read: openStory, create: createStoryEntity, settle: settleStoryEntity }} prepareScene={prepareStoryScene} prepareSession={prepareStorySession} inspectEvent={inspectEvent} reviseEvent={reviseEvent} />;
}
