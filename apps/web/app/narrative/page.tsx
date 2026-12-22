import { currentWorld } from "@/lib/world/store";
import { StoryView } from "./story-view";

export const dynamic = "force-dynamic";

/** The Story destination: everything that has happened and everything planned, on one canvas. `source` opens on one scene. */
export default async function StoryPage({ searchParams }: { searchParams: Promise<{ source?: string }> }) {
  const { source } = await searchParams;
  return <StoryView world={await currentWorld()} source={source} />;
}
