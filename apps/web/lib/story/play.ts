/** Playing from a scene's own board: the session goes where the GM points, and takes what it finds there into its own record. */
import { randomUUID } from "node:crypto";
import type { Sql } from "postgres";
import { asBeatId, asCompositionId, asSceneId, type Prep, type SessionId, type WorldId } from "@/lib/world/model";
import { PostgresDeskRepository } from "@/lib/world/postgres-store";
import { beatWords, bringIn, Problem } from "./prepare";
import type { Here } from "./route";
import { readStory } from "./store";

export type Played = { prep: Prep } | { problem: string };

/**
 * Goes to a scene, or to one beat of it. A scene nobody prepared joins the session as it is now, and so does a beat added since.
 * `unplayed` takes a beat back: the table never got there.
 */
export async function playFrom(sql: Sql, world: WorldId, session: SessionId, here: Here, unplayed = false): Promise<Played> {
  try {
    return await sql.begin(async tx => {
      if (!(await tx`select id from worlds where id=${world} for no key update`).length) throw new Problem("This world is gone.");
      const [live] = await tx<{ composition_id: string; state: string; current_beat_id: string | null }[]>`select composition_id,state,current_beat_id from sessions where id=${session} and world_id=${world} for update`;
      if (!live) throw new Problem("That session is gone.");
      if (live.state !== "in_play") throw new Problem("That session isn’t being played.");
      const repository = PostgresDeskRepository.within(tx), { doc, entities } = await readStory(tx as unknown as Sql, world, "");
      const scene = doc.story.scenes.find(s => s.id === here.scene), beat = scene?.beats.find(b => b.id === here.beat);
      if (!scene || scene.sheet || here.beat && !beat) throw new Problem("That is no longer in the story.");
      if (scene.state === "happened") throw new Problem("That scene has already been played.");

      const [known] = await tx<{ id: string }[]>`select p.id from session_scenes p join session_beats b on b.scene_id=p.id
        where p.session_id=${session} and p.lifecycle='active' and b.lifecycle='active' and (b.story_source=${scene.id} or b.story_source like ${`%/${scene.id}`}) limit 1`;
      let at = known?.id;
      if (!at) {
        const [source] = await tx<{ source: string; revision: number }[]>`select source,revision from current_story_sources where world_id=${world} and (source=${scene.id} or source like ${`%/${scene.id}`})`;
        if (!source) throw new Problem("This one can’t be played yet. Give it a scene of its own first.");
        at = await bringIn(tx, world, session, scene, { doc, entities, source, inPlay: true });
      }

      const beats = () => tx<{ id: string; body: string; story_beat: string | null; story_words: string | null; story_source: string | null; reached_at: Date | null }[]>`
        select id,body,story_beat,story_words,story_source,reached_at from session_beats where scene_id=${at!} and lifecycle='active' order by position,seq`;
      let rows = [...await beats()];
      const head = rows.find(b => b.story_source), here_ = new Set(entities.map(e => e.id));
      const link = async (id: string, who: readonly { entityId: string }[]) => {
        const ids = [...new Set(who.map(e => e.entityId))].filter(e => here_.has(e));
        if (ids.length) await tx`insert into session_beat_refs(beat_id,object_id,seq) select ${id},c.id,1000+c.n from unnest(${ids}::uuid[]) with ordinality c(id,n) on conflict do nothing`;
      };
      let to = head?.id;
      if (beat) {
        const words = beatWords(beat).slice(0, 2000);
        // One prepared before beats knew where they came from is recognised by its words.
        let copy = rows.find(b => b.story_beat === beat.id) ?? rows.find(b => !b.story_beat && !b.story_source && b.body === words);
        if (copy && !copy.story_beat) await tx`update session_beats set story_beat=${beat.id},story_words=body where id=${copy.id}`;
        // The board may have moved on since. The GM's own wording for the evening stays.
        else if (copy && copy.body === copy.story_words && copy.body !== words) await tx`update session_beats set body=${words},story_words=${words},version=version+1 where id=${copy.id}`;
        if (!copy) {
          const made = await repository.setBeat({ sessionId: session, sceneId: asSceneId(at), beatId: asBeatId(randomUUID()), body: words, refs: [], author: "gm", storyBeat: beat.id });
          if (made.state !== "ok") throw new Problem(made.state === "refused" ? made.reason : "Couldn’t bring that beat into the session.");
          rows = [...await beats()]; copy = rows.find(b => b.id === made.data.id)!;
          // It stands in the running order where it stands in the scene.
          const order = new Map(scene.beats.map((b, i) => [b.id, i])), rank = (b: typeof rows[number]) => b.id === head?.id ? -1 : order.get(b.story_beat ?? "") ?? scene.beats.length;
          await repository.reorderBeats({ sessionId: session, sceneId: asSceneId(at), beatIds: rows.map((b, i) => ({ b, i })).sort((a, b) => rank(a.b) - rank(b.b) || a.i - b.i).map(({ b }) => asBeatId(b.id)) });
        }
        await link(copy.id, beat.entities ?? []);
        to = copy.id;
      } else if (head) await link(head.id, scene.entities);

      if (unplayed) {
        if (to) await tx`update session_beats set reached_at=null where id=${to}`;
        // Standing on it, the table goes back to wherever it was before.
        if (to && to === live.current_beat_id) to = rows.filter(b => b.id !== to && b.reached_at).sort((a, b) => b.reached_at!.getTime() - a.reached_at!.getTime())[0]?.id ?? head?.id;
        else to = undefined;
      }
      if (to) {
        const moved = await repository.setStagePosition({ sessionId: session, sceneId: asSceneId(at), beatId: asBeatId(to) });
        if (moved.state !== "ok") throw new Problem("Couldn’t move the session on.");
      }
      const prep = await repository.openPrep(asCompositionId(live.composition_id));
      if (!prep) throw new Problem("That session is gone.");
      return { prep };
    }) as Played;
  } catch (error) {
    if (error instanceof Problem) return { problem: error.message };
    throw error;
  }
}
