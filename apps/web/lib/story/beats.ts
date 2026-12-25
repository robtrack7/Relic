/**
 * A scene's beats and the lines between them. Until the GM draws one, lines follow from the order the beats were written in.
 * From then on every line is the GM's own, the way lines between scenes are. Plain data: nothing here knows about the story around it.
 */
import type { Beat, BeatLine } from "./model";

export const BEAT = { width: 178, gap: 52, row: 118 };
export type Stand = Readonly<{ beat: Beat; column: number; /** Rows above or below the middle. */ row: number; from: readonly string[] }>;

/** Once the GM has drawn lines, a beat stands one column past the furthest thing that leads to it. */
function standDrawn(beats: readonly Beat[]): Stand[] {
  const stands = new Map<string, { beat: Beat; column: number; row: number; from: readonly string[] }>();
  for (const beat of beats) {
    const from = (beat.after ?? []).map(l => l.from).filter(id => stands.has(id));
    stands.set(beat.id, { beat, column: Math.max(-1, ...from.map(id => stands.get(id)!.column)) + 1, row: 0, from });
  }
  const all = [...stands.values()], columns = Math.max(-1, ...all.map(s => s.column)) + 1;
  for (let column = 0; column < columns; column++) {
    const here = all.filter(s => s.column === column).map(stand => {
      const parent = stand.from[0] === undefined ? undefined : stands.get(stand.from[0])!, ways = parent ? all.filter(s => s.from[0] === parent.beat.id) : [];
      // The way straight on keeps the level, so nothing already there moves when a branch is added. Side ways step down beneath it.
      const beside = ways.filter(s => s.column === column).sort((a, b) => Number(!!a.beat.from) - Number(!!b.beat.from));
      return { stand, want: parent ? parent.row + beside.indexOf(stand) + Number(ways.length > beside.length) : 0 };
    }).sort((a, b) => a.want - b.want);
    let last = -Infinity;
    for (const { stand, want } of here) { stand.row = Math.max(want, last + 1); last = stand.row; }
  }
  return all;
}

/** Beats run left to right. Ways a beat could go stand above and below, and what comes next gathers them up again. */
export function standBeats(beats: readonly Beat[]): Stand[] {
  if (beats.some(b => b.after)) return standDrawn(beats);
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

export type Joined = BeatLine & Readonly<{ to: string }>;
export const lineKey = (from: string, to: string) => `${from}>${to}`;
/** Whether the GM has drawn this scene's lines, or they still follow the order. */
export const isDrawn = (beats: readonly Beat[]) => beats.some(b => b.after);
/** Every line in the scene, however it came about. */
export const beatLines = (beats: readonly Beat[]): Joined[] => isDrawn(beats)
  ? beats.flatMap(b => (b.after ?? []).map(l => ({ ...l, to: b.id })))
  : standBeats(beats).flatMap(s => s.from.map(from => ({ from, to: s.beat.id })));

/**
 * Beats with these lines and no others. Each stands after everything that leads to it, so the order still reads as a running order.
 * `from` marks a side way for the places that only have room for one line of beats.
 */
export function withLines(beats: readonly Beat[], lines: readonly Joined[]): Beat[] {
  const into = new Map(beats.map(b => [b.id, lines.filter(l => l.to === b.id && l.from !== b.id && beats.some(o => o.id === l.from))]));
  const left = [...beats], order: Beat[] = [], done = new Set<string>();
  while (left.length) {
    const at = Math.max(0, left.findIndex(b => into.get(b.id)!.every(l => done.has(l.from)))), [beat] = left.splice(at, 1);
    order.push(beat!); done.add(beat!.id);
  }
  /** The way straight on: the first that was never a side way. */
  const straight = (id: string) => { const next = order.filter(b => into.get(b.id)!.some(l => l.from === id)); return (next.find(b => !b.from) ?? next[0])?.id; };
  const side = new Set<string>();
  return order.map(({ from: _, after: __, ...beat }) => {
    const comes = into.get(beat.id)!, main = comes.find(l => !side.has(l.from) && straight(l.from) === beat.id) ?? comes[0];
    const branch = main && (side.has(main.from) || straight(main.from) !== beat.id);
    if (branch) side.add(beat.id);
    return { ...beat, ...(branch ? { from: main.from } : {}), after: comes.map(({ to: _, ...l }) => l) };
  });
}

export const reaches = (lines: readonly Joined[], from: string, to: string): boolean => {
  const seen = new Set([from]), queue = [from];
  while (queue.length) { const at = queue.pop(); if (at === to) return true; for (const l of lines) if (l.from === at && !seen.has(l.to)) { seen.add(l.to); queue.push(l.to); } }
  return false;
};

/** What led to a beat leads on to whatever followed it. */
export const closeUp = (lines: readonly Joined[], id: string): Joined[] => {
  const into = lines.filter(l => l.to === id), out = lines.filter(l => l.from === id), rest = lines.filter(l => l.to !== id && l.from !== id);
  const over = into.flatMap(a => out.map(b => ({ ...a, to: b.to }))).filter((l, i, all) => !rest.some(r => r.from === l.from && r.to === l.to) && all.findIndex(o => o.from === l.from && o.to === l.to) === i);
  return [...rest, ...over];
};
export const withoutBeat = (beats: readonly Beat[], id: string): Beat[] => withLines(beats.filter(b => b.id !== id), closeUp(beatLines(beats), id));

/** Where a new beat goes: in line after one, as another way on from one, or by itself. */
export type BeatPlace = Readonly<{ after?: string; from?: string; alone?: boolean }>;
export function withBeat(beats: readonly Beat[], made: Beat, { after, from, alone }: BeatPlace = {}): Beat[] {
  const near = after ?? from, at = near ? beats.findIndex(b => b.id === near) + 1 : 0, beat = from ? { ...made, from } : made;
  const all = [...beats]; all.splice(at || beats.length, 0, beat);
  // Carrying on down one line needs no lines drawn.
  if (!isDrawn(beats) && !from && !alone) return all;
  const lines = beatLines(beats);
  if (at && from) return withLines(all, [...lines, { from, to: beat.id }]);
  if (at && after) return withLines(all, [...lines.map(l => l.from === after ? { ...l, from: beat.id } : l), { from: after, to: beat.id }]);
  const end = alone ? undefined : beats.findLast(b => !b.from && !lines.some(l => l.from === b.id));
  return withLines(all, end ? [...lines, { from: end.id, to: beat.id }] : lines);
}
