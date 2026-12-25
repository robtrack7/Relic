import { currentWorld } from "@/lib/world/store";
import { StoryView } from "./story-view";

export const dynamic = "force-dynamic";

/** The Story destination: everything that has happened and everything planned, on one canvas. `source` opens on one scene, or `inside` it, `thread` or `saga` on one of those alone, and `scenes` on every scene at once. */
export default async function StoryPage({ searchParams }: { searchParams: Promise<{ source?: string; inside?: string; thread?: string; saga?: string; scenes?: string }> }) {
  const { source, inside, thread, saga, scenes } = await searchParams;
  return <StoryView world={await currentWorld()} source={source} inside={!!inside} thread={thread} saga={saga} everything={!!scenes} />;
}
