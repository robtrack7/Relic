/** What a session never reached, set aside or taken back from its review. */
import type { Sql } from "postgres";
import type { WorldId } from "@/lib/world/model";
import { restoreBeat, restoreScene, setAside, setAsideBeats, unplayedIn } from "./aside";
import { diff } from "./canvas";
import { readStory, saveStoryIn, StoryRefused } from "./store";

export type UnplayedItem = Readonly<{ scene: string; beat?: string }>;
export type Decided = { saved: true } | { problem: string };
class Problem extends Error {}

/** All of them, or none. Only what this session missed can be set aside from here, and only what it set aside can be taken back. */
export async function decideUnplayed(sql: Sql, world: WorldId, sessionId: string, items: readonly UnplayedItem[], aside: boolean): Promise<Decided> {
  try {
    return await sql.begin(async tx => {
      if (!(await tx`select id from worlds where id=${world} for update`).length) throw new Problem("This world is gone.");
      const open = await readStory(tx as unknown as Sql, world, ""), session = open.sessions.find(s => s.id === sessionId);
      if (session?.state !== "played") throw new Problem("That session hasn’t ended yet.");
      const missed = unplayedIn(open.doc, session), n = session.number;
      const doc = items.reduce((doc, { scene, beat }) => {
        const mine = beat ? doc.story.scenes.find(s => s.id === scene)?.aside?.find(b => b.id === beat) : doc.story.aside?.find(s => s.id === scene);
        // Asked for twice, it is already so.
        if (aside ? mine : !mine) { if (mine || missed.scenes.some(s => s.id === scene) || missed.beats.some(m => m.scene.id === scene && m.beats.some(b => b.id === beat))) return doc; throw new Problem("That has changed since this page opened. Reload to see it."); }
        if (!aside) return beat ? restoreBeat(doc, scene, beat) : restoreScene(doc, scene);
        if (beat ? !missed.beats.some(m => m.scene.id === scene && m.beats.some(b => b.id === beat)) : !missed.scenes.some(s => s.id === scene)) throw new Problem("That has changed since this page opened. Reload to see it.");
        return beat ? setAsideBeats(doc, scene, [beat], n) : setAside(doc, [scene], n);
      }, open.doc);
      const patch = diff(open.doc, doc, open.revisions, open.canvasRevision);
      if (patch && !("saved" in await saveStoryIn(tx, world, patch))) throw new Problem("The story changed in the meantime. Try again.");
      return { saved: true as const };
    }) as Decided;
  } catch (error) {
    if (error instanceof Problem || error instanceof StoryRefused) return { problem: error.message };
    throw error;
  }
}
