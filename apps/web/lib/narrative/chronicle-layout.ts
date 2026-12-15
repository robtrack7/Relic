import { laneOrder } from "./lanes";
import { isEvent, liveBeats, storySlots, type Saga, type StoryBeat } from "./model";

/**
 * Chronicle geometry (Figma page 04 §F–I; rules 289:4288).
 *
 * Straight only: rows are horizontal, ties are vertical. x is ordinal story
 * position, one slot per anchor, never calendar time. Unplayed history sits
 * behind a // break, compressed. Two clocks share one x axis: story order puts
 * Threads in rows, as played puts Sessions in rows.
 */

export type ChronicleClock = "story" | "played";
export type MarkTone = "settled" | "planned" | "possible" | "pending";

export type ChronicleRow = Readonly<{
  id: string;
  name: string;
  y: number;
  /** Settled, planned and possible stretches of the line itself. */
  segments: readonly { x1: number; x2: number; tone: "settled" | "planned" | "possible" }[];
  /** A short end tick when the Thread is over. */
  endX: number | null;
  quiet: boolean;
}>;

export type ChronicleMark = Readonly<{ beatId: string; rowId: string; x: number; y: number; size: 8 | 12 | 16; tone: MarkTone; toldLate: boolean }>;
export type ChronicleTie = Readonly<{ beatId: string; x: number; y1: number; y2: number; tone: MarkTone; gaps: readonly number[] }>;
export type ChronicleLabel = Readonly<{ beatId: string; text: string; x: number; y: number; width: number; stem: readonly [number, number]; tone: "settled" | "possible" }>;
export type ChronicleArc = Readonly<{ id: string; numeral: string; name: string; span: string; x: number; width: number; before: boolean; ahead: boolean }>;
/** As played: a beat told after the table had reached a later story position. */
export type ChronicleToldLate = Readonly<{ beatId: string; y: number; from: number; to: number }>;

export type ChronicleLayout = Readonly<{
  rows: readonly ChronicleRow[];
  marks: readonly ChronicleMark[];
  ties: readonly ChronicleTie[];
  labels: readonly ChronicleLabel[];
  arcs: readonly ChronicleArc[];
  toldLate: readonly ChronicleToldLate[];
  slots: readonly { order: number; x: number }[];
  now: Readonly<{ x: number; top: number; bottom: number; label: string }>;
  breakX: number | null;
  /** Left edge of the plotted area; names are right-aligned before it. */
  plotLeft: number;
  plotRight: number;
  top: number;
  bottom: number;
}>;

export type ChronicleBox = Readonly<{ left: number; right: number; top: number; bottom: number }>;

/** Names column, before-region and break widths at the 1440 reference. */
const NAMES = 212;
const BEFORE = 122;
const BREAK = 24;
const ROW_PITCH = 58;
const SLOT_PITCH = 49;
const LABEL_HEIGHT = 22;
const STEM = 9;

export const markSize = (beat: StoryBeat): 8 | 12 | 16 => beat.weight === 3 ? 16 : beat.weight === 2 ? 12 : 8;

export function markTone(beat: StoryBeat): MarkTone {
  if (beat.state === "established") return "settled";
  if (beat.state === "possible") return "possible";
  if (beat.state === "revised") return "pending";
  return "planned";
}

/** Approximate pill width for 11px UI text; the view may re-measure. */
export const labelWidth = (text: string) => Math.ceil(text.length * 5.7) + 20;

type Rect = { x: number; y: number; width: number; height: number };
const overlaps = (a: Rect, b: Rect, pad = 4) => a.x < b.x + b.width + pad && b.x < a.x + a.width + pad && a.y < b.y + b.height + pad && b.y < a.y + a.height + pad;

export function layoutChronicle(saga: Saga, box: ChronicleBox, { clock = "story", asOf = null, measure = labelWidth }: {
  clock?: ChronicleClock;
  /** A past story position to stand at; later history is veiled by the view. */
  asOf?: number | null;
  measure?: (text: string) => number;
} = {}): ChronicleLayout {
  const beats = liveBeats(saga);
  const beforeArcs = new Set(saga.arcs.filter(arc => arc.before).map(arc => arc.id));
  const beforeBeats = beats.filter(beat => beforeArcs.has(beat.arcId));
  const mainBeats = beats.filter(beat => !beforeArcs.has(beat.arcId));
  const mainSlots = storySlots(mainBeats);
  const beforeSlots = storySlots(beforeBeats);
  const hasBefore = beforeSlots.length > 0;

  // Horizontal: names | before (compressed) | // | main slots.
  const plotLeft = box.left + NAMES;
  const breakX = hasBefore ? plotLeft + BEFORE + BREAK / 2 : null;
  const mainLeft = hasBefore ? plotLeft + BEFORE + BREAK : plotLeft;
  const mainRight = box.right;
  const pitch = Math.max(18, Math.min(SLOT_PITCH, (mainRight - mainLeft - 28) / Math.max(1, mainSlots.length)));
  const slotX = new Map<number, number>();
  mainSlots.forEach((order, index) => slotX.set(order, mainLeft + 28 + index * pitch));
  beforeSlots.forEach((order, index) => slotX.set(order, plotLeft + 28 + (BEFORE - 40) * (beforeSlots.length === 1 ? 0.3 : index / (beforeSlots.length - 1))));
  const lastSettled = Math.max(...mainSlots.filter(order => order <= saga.now.order), saga.now.order);
  const nowX = (slotX.get(lastSettled) ?? mainLeft) + pitch / 2;

  // Vertical: one row per Thread (story) or per Session (as played).
  const rowIds = clock === "story"
    ? laneOrder(saga).map(thread => ({ id: thread.id, name: thread.name, quiet: thread.pressure === "dormant" }))
    : Array.from({ length: saga.sessionsPlayed + 1 }, (_, i) => ({ id: `S${i + 1}`, name: i + 1 > saga.sessionsPlayed ? `Session ${i + 1} · next` : `Session ${i + 1}`, quiet: false }));
  const rowPitch = Math.max(30, Math.min(ROW_PITCH, (box.bottom - box.top - 40) / Math.max(1, rowIds.length)));
  const rowY = new Map(rowIds.map((row, index) => [row.id, box.top + 24 + index * rowPitch]));
  const rowOf = (beat: StoryBeat): readonly string[] => clock === "story"
    ? beat.threadIds.filter(id => rowY.has(id))
    : [`S${beat.session ?? saga.sessionsPlayed + 1}`].filter(id => rowY.has(id));

  // Marks and ties.
  const marks: ChronicleMark[] = [];
  const ties: ChronicleTie[] = [];
  // As played: how far the table had reached before each session.
  const reached = new Map<number, number>();
  if (clock === "played") {
    let furthest = -Infinity;
    for (let session = 1; session <= saga.sessionsPlayed + 1; session++) {
      reached.set(session, furthest);
      for (const beat of beats) if (beat.session === session && !beforeArcs.has(beat.arcId)) furthest = Math.max(furthest, beat.order);
    }
  }
  const toldLate: ChronicleToldLate[] = [];
  for (const beat of beats) {
    const x = slotX.get(beat.order);
    if (x === undefined) continue;
    const rows = rowOf(beat);
    const late = clock === "played" && beat.session !== undefined && beat.order < (reached.get(beat.session) ?? -Infinity);
    for (const rowId of rows) marks.push({ beatId: beat.id, rowId, x, y: rowY.get(rowId)!, size: markSize(beat), tone: markTone(beat), toldLate: late });
    if (late) {
      const frontier = slotX.get(reached.get(beat.session!)!);
      const y = rowY.get(rows[0]!);
      if (frontier !== undefined && y !== undefined) toldLate.push({ beatId: beat.id, y, from: frontier, to: x });
    }
    if (clock === "story" && isEvent(beat) && rows.length > 1) {
      const ys = rows.map(id => rowY.get(id)!);
      const y1 = Math.min(...ys), y2 = Math.max(...ys);
      const gaps = [...rowY.entries()].filter(([id, y]) => y > y1 && y < y2 && !rows.includes(id)).map(([, y]) => y);
      ties.push({ beatId: beat.id, x, y1, y2, tone: markTone(beat), gaps });
    }
  }

  // Row lines: settled between settled marks; planned / possible past Now.
  const rows: ChronicleRow[] = rowIds.map(row => {
    const own = marks.filter(mark => mark.rowId === row.id && !beforeBeats.some(beat => beat.id === mark.beatId));
    const settled = own.filter(mark => mark.tone === "settled").map(mark => mark.x);
    const ahead = own.filter(mark => mark.tone !== "settled");
    const segments: ChronicleRow["segments"][number][] = [];
    if (settled.length > 1) segments.push({ x1: Math.min(...settled), x2: Math.max(...settled), tone: "settled" });
    const planned = ahead.filter(mark => mark.tone !== "possible").map(mark => mark.x);
    const possible = ahead.filter(mark => mark.tone === "possible").map(mark => mark.x);
    const from = Math.max(nowX, settled.length ? Math.max(...settled) : nowX);
    if (planned.length) segments.push({ x1: from, x2: Math.max(...planned), tone: "planned" });
    if (possible.length) segments.push({ x1: planned.length ? Math.max(...planned) : from, x2: Math.max(...possible), tone: "possible" });
    const thread = clock === "story" ? saga.threads.find(candidate => candidate.id === row.id) : undefined;
    const endX = thread?.pressure === "resolved" && settled.length && !ahead.length ? Math.max(...settled) + 10 : null;
    return { id: row.id, name: row.name, y: rowY.get(row.id)!, segments, endX, quiet: row.quiet };
  });

  // Labels: pivotal Events, and each open fork's question, by clearance search.
  const occupied: Rect[] = [
    ...marks.map(mark => ({ x: mark.x - mark.size / 2, y: mark.y - mark.size / 2, width: mark.size, height: mark.size })),
    ...ties.map(tie => ({ x: tie.x - 1, y: tie.y1, width: 2, height: tie.y2 - tie.y1 }))
  ];
  const labels: ChronicleLabel[] = [];
  const firstRowY = Math.min(...rowY.values());
  const labelled = new Set<string>();
  const candidates: { beat: StoryBeat; text: string; tone: "settled" | "possible" }[] = [];
  for (const beat of beats) if (beat.weight === 3 && slotX.has(beat.order)) candidates.push({ beat, text: beat.title, tone: beat.state === "possible" ? "possible" : "settled" });
  for (const fork of saga.forks.filter(fork => fork.state === "open")) {
    const first = beats.filter(beat => beat.forkId === fork.id).sort((a, b) => a.order - b.order)[0];
    if (first) candidates.push({ beat: first, text: fork.question, tone: "possible" });
  }
  for (const { beat, text, tone } of candidates) {
    if (labelled.has(beat.id)) continue;
    const own = marks.filter(mark => mark.beatId === beat.id);
    if (!own.length) continue;
    const x = own[0]!.x;
    const top = Math.min(...own.map(mark => mark.y)), bottom = Math.max(...own.map(mark => mark.y));
    const size = own[0]!.size;
    const width = measure(text);
    const above = top - size / 2 - STEM - LABEL_HEIGHT / 2;
    const below = bottom + size / 2 + STEM + LABEL_HEIGHT / 2;
    const shift = width / 2 - 14;
    const up = [top - size / 2, top - size / 2 - STEM] as const;
    const down = [bottom + size / 2, bottom + size / 2 + STEM] as const;
    const options = [0, shift, -shift, shift / 2, -shift / 2].flatMap(dx => [{ y: below, dx, stem: down }, { y: above, dx, stem: up }]);
    for (const option of options) {
      const rect = { x: x + option.dx - width / 2, y: option.y - LABEL_HEIGHT / 2, width, height: LABEL_HEIGHT };
      if (rect.x < plotLeft - 4 || rect.x + rect.width > box.right + 40) continue;
      // Labels hang into the gaps between rows, never up into the header.
      if (rect.y < firstRowY + 4) continue;
      if (occupied.some(other => overlaps(rect, other))) continue;
      occupied.push(rect);
      labels.push({ beatId: beat.id, text, x: x + option.dx, y: option.y, width, stem: option.stem, tone });
      labelled.add(beat.id);
      break;
    }
  }

  // Arcs across the top, each spanning its slots.
  const arcs: ChronicleArc[] = saga.arcs.flatMap((arc): ChronicleArc[] => {
    const xs = beats.filter(beat => beat.arcId === arc.id).map(beat => slotX.get(beat.order)).filter((x): x is number => x !== undefined);
    if (arc.before) return hasBefore ? [{ id: arc.id, numeral: arc.numeral, name: arc.name, span: arc.span, x: plotLeft, width: BEFORE, before: true, ahead: false }] : [];
    if (!xs.length) return [];
    const x = Math.min(...xs) - pitch / 2 + (Math.min(...xs) === mainLeft + 28 ? 8 : 0);
    return [{ id: arc.id, numeral: arc.numeral, name: arc.name, span: arc.span, x, width: Math.max(...xs) + pitch / 2 - x - 10, before: false, ahead: arc.state === "ahead" }];
  });

  const bottom = Math.max(...rows.map(row => row.y)) + 26;
  return {
    rows, marks, ties, labels, arcs, toldLate,
    slots: [...slotX.entries()].map(([order, x]) => ({ order, x })).sort((a, b) => a.order - b.order),
    now: { x: asOf === null ? nowX : (slotX.get(asOf) ?? nowX) + pitch / 2, top: box.top, bottom, label: asOf === null ? (saga.now.label==="Now"?"Now":`Now · ${saga.now.label}`) : `As of ${asOfLabel(saga, asOf)}` },
    breakX, plotLeft, plotRight: box.right, top: box.top, bottom
  };
}

/** The nearest human name for a story position: the session it was told in. */
export function asOfLabel(saga: Saga, order: number) {
  const before = new Set(saga.arcs.filter(arc => arc.before).map(arc => arc.id));
  const told = saga.beats.filter(beat => !before.has(beat.arcId) && beat.order <= order && beat.session !== undefined && beat.state === "established");
  const session = told.reduce((max, beat) => Math.max(max, beat.session ?? 0), 0);
  return session ? `Session ${session}` : "before the campaign";
}
