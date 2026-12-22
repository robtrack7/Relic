/** Where a scene's beats stand when the GM is inside it. Pure geometry. */
import { downstream } from "./actions";
import type { Beat, Scene, Story } from "./model";

export const BEAT = { width: 178, gap: 52, row: 118 };
export type Stand = Readonly<{ beat: Beat; column: number; /** Rows above or below the middle. */ row: number; from: readonly string[] }>;

/** Beats run left to right. Ways a beat could go stand above and below, and what comes next gathers them up again. */
export function standBeats(beats: readonly Beat[]): Stand[] {
  const here = new Set(beats.map(b => b.id)), branches = (id: string) => beats.filter(b => b.from === id);
  const stands: Stand[] = [];
  let ends: string[] = [], column = 0;
  /** Lays out what leaves a beat and answers the rightmost column used and where each way ends. */
  const spread = (id: string, at: number, row: number, scale: number): { last: number; ends: string[] } => {
    const ways = branches(id);
    if (!ways.length) return { last: at, ends: [id] };
    const all = ways.map((beat, i) => {
      const there = row + (i - (ways.length - 1) / 2) * scale;
      stands.push({ beat, column: at + 1, row: ways.length === 1 ? row + 1 * scale : there, from: [id] });
      return spread(beat.id, at + 1, ways.length === 1 ? row + 1 * scale : there, scale / Math.max(1, ways.length));
    });
    return { last: Math.max(...all.map(a => a.last)), ends: [...(ways.length === 1 ? [id] : []), ...all.flatMap(a => a.ends)] };
  };
  for (const beat of beats.filter(b => !b.from || !here.has(b.from))) {
    stands.push({ beat, column, row: 0, from: ends });
    const after = spread(beat.id, column, 0, 1);
    ends = after.ends;
    column = after.last + 1;
  }
  return stands;
}

export type Payoff = Readonly<{ id: string; title: string }>;
/** The next scene where a clue matters again. */
export function paysOffIn(story: Story, scene: Scene, entityId: string): Payoff | undefined {
  const after = downstream(story.links, scene.id);
  const hit = story.scenes.find(s => s.id !== scene.id && after.has(s.id) && s.entities.some(e => e.entityId === entityId));
  return hit && { id: hit.id, title: hit.title };
}
