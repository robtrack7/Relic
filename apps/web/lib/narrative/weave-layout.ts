import { laneOrder } from "./lanes";
import { liveBeats, type Saga, type StoryBeat } from "./model";

/**
 * Weave geometry (Figma page 04 §A–E; rules 265:1417).
 *
 * - Lanes: each Thread owns a horizontal lane at a fixed pitch; straight is rest.
 * - Bends: a lane change is one cubic S-curve that leaves and arrives level;
 *   its run is ~70px + 50px per lane, and every Thread converging on one Event
 *   shares that run, so they keep their order and never cross on the way in.
 * - Direction: every path is x-monotone.
 * - Events: Threads meet only at an Event node; non-members never touch it.
 * - Status: established solid, planned dashed, possible dotted, changing only
 *   at the Now frontier.
 * - Labels hang from a 1px stem into clear space, by clearance check.
 */

export type WeaveTone = "established" | "planned" | "possible";
export type WeaveNode = Readonly<{
  id: string;
  beatIds: readonly string[];
  kind: "beat" | "event" | "fork";
  x: number;
  y: number;
  threadIds: readonly string[];
  tone: WeaveTone;
  title: string;
}>;
export type WeaveThread = Readonly<{
  id: string;
  name: string;
  laneY: number;
  /** The whole route; the view clips it at Now for status. */
  path: string;
  startX: number;
  endX: number;
  /** Tone of the route past Now. */
  future: WeaveTone | null;
  dormant: boolean;
  samples: readonly { x: number; y: number }[];
}>;
export type WeaveLabel = Readonly<{ id: string; text: string; x: number; y: number; width: number; stemX: number; stem: readonly [number, number]; tone: "settled" | "possible"; major: boolean }>;
export type WeaveArc = Readonly<{ id: string; numeral: string; name: string; span: string; x: number; width: number; ahead: boolean }>;
export type WeaveLayout = Readonly<{
  threads: readonly WeaveThread[];
  nodes: readonly WeaveNode[];
  labels: readonly WeaveLabel[];
  arcs: readonly WeaveArc[];
  nowX: number;
  plotLeft: number;
  plotRight: number;
  top: number;
  bottom: number;
}>;

const LANE_PITCH = 60;
const LABEL_HEIGHT = 22;
const STEM = 8;

const toneOf = (beat: StoryBeat): WeaveTone => beat.state === "established" ? "established" : beat.state === "possible" ? "possible" : "planned";
export const weaveLabelWidth = (text: string) => Math.ceil(text.length * 5.7) + 20;

type Column = { order: number; beats: StoryBeat[]; threads: Set<string> };

/**
 * Beats in story order, one column per position, split where two beats would
 * put one Thread in two places at once. A fork's alternatives at one position
 * collapse into a single fork node: they are one open question, not three.
 */
function columns(beats: readonly StoryBeat[]): Column[] {
  const sorted = [...beats].sort((a, b) => a.order - b.order || b.threadIds.length - a.threadIds.length);
  const result: Column[] = [];
  for (const beat of sorted) {
    const current = result[result.length - 1];
    if (current && current.order === beat.order && !beat.threadIds.some(id => current.threads.has(id))) {
      current.beats.push(beat); beat.threadIds.forEach(id => current.threads.add(id));
    } else result.push({ order: beat.order, beats: [beat], threads: new Set(beat.threadIds) });
  }
  return result;
}

export type WeaveOptions = {
  measure?: (text: string) => number;
  /** Room left of the plot for Thread names (216 on the full Weave; 0 when names sit above their lanes). */
  gutter?: number;
  /**
   * Pins the story window instead of spreading columns over the plot: the
   * first column sits half a pitch after `from`, and Now lands on `now`.
   * The Settlement preview uses it to keep the old and new Now in place.
   */
  frame?: Readonly<{ from: number; now: number }>;
};

export function layoutWeave(saga: Saga, box: { left: number; right: number; top: number; bottom: number }, { measure = weaveLabelWidth, gutter = 216, frame }: WeaveOptions = {}): WeaveLayout {
  // Fork alternatives at one position become one node.
  const forkNodes = new Map<string, StoryBeat>();
  const plain: StoryBeat[] = [];
  for (const beat of liveBeats(saga)) {
    if (beat.forkId && beat.state === "possible") {
      const key = `${beat.forkId}@${beat.order}`;
      const fork = saga.forks.find(candidate => candidate.id === beat.forkId);
      const existing = forkNodes.get(key);
      forkNodes.set(key, existing
        ? { ...existing, threadIds: [...new Set([...existing.threadIds, ...beat.threadIds])], weight: 3 }
        : { ...beat, id: key, title: fork?.question ?? beat.title, weight: 3 });
    } else plain.push(beat);
  }
  // A fork node is joined by the Threads it would decide between (not the spine it shares).
  const forks = [...forkNodes.values()].map(node => ({ ...node, threadIds: node.threadIds.length > 2 ? node.threadIds.filter(id => !saga.threads.find(thread => thread.id === id)?.spine) : node.threadIds }));
  const beats = [...plain, ...forks];
  const cols = columns(beats);

  const plotLeft = box.left + gutter;
  const plotRight = box.right;
  const lanes = laneOrder(saga);
  const pitch = Math.max(34, Math.min(LANE_PITCH, (box.bottom - box.top - 30) / Math.max(1, lanes.length)));
  const laneY = new Map(lanes.map((thread, index) => [thread.id, box.top + 30 + index * pitch]));
  const scale = pitch / LANE_PITCH;
  const lastSettled = cols.reduce((last, col, index) => col.beats.some(beat => beat.state === "established") ? index : last, -1);
  const colPitch = frame ? (frame.now - frame.from) / Math.max(1, lastSettled + 1.05) : (plotRight - plotLeft - 60) / Math.max(1, cols.length);
  const colX = cols.map((_, index) => frame ? frame.from + colPitch * (index + 0.5) : plotLeft + 40 + index * colPitch);
  const nowX = frame ? frame.now : lastSettled >= 0 ? colX[lastSettled]! + colPitch * 0.55 : plotLeft;

  // Nodes: an Event sits on the member lane nearest the members' median.
  const nodes: WeaveNode[] = [];
  const nodeAt = new Map<string, Map<number, WeaveNode>>(); // thread → column index → node
  cols.forEach((col, index) => {
    for (const beat of col.beats) {
      const members = beat.threadIds.filter(id => laneY.has(id));
      if (!members.length) continue;
      const ys = members.map(id => laneY.get(id)!).sort((a, b) => a - b);
      const median = ys[Math.floor((ys.length - 1) / 2)]!;
      const y = members.length > 1 ? median : laneY.get(members[0]!)!;
      const kind = beat.id.includes("@") ? "fork" : members.length > 1 ? "event" : "beat";
      const node: WeaveNode = { id: beat.id, beatIds: [beat.id], kind, x: colX[index]!, y: kind === "fork" ? (ys[0]! + ys[ys.length - 1]!) / 2 + pitch / 2 : y, threadIds: members, tone: toneOf(beat), title: beat.title };
      nodes.push(node);
      for (const id of members) { const map = nodeAt.get(id) ?? new Map(); map.set(index, node); nodeAt.set(id, map); }
    }
  });

  // Shared runs: everyone arriving at (or leaving) one node uses the longest member run.
  const runFor = (dy: number) => (70 + 50 * Math.abs(dy) / pitch) * scale;
  const sharedRun = new Map<WeaveNode, number>();
  for (const node of nodes) sharedRun.set(node, Math.max(...node.threadIds.map(id => runFor(laneY.get(id)! - node.y))));

  const threads: WeaveThread[] = lanes.map(thread => {
    const home = laneY.get(thread.id)!;
    const own = [...(nodeAt.get(thread.id)?.entries() ?? [])].sort((a, b) => a[0] - b[0]).map(([, node]) => node);
    if (!own.length) return { id: thread.id, name: thread.name, laneY: home, path: "", startX: plotLeft, endX: plotLeft, future: null, dormant: true, samples: [] };
    const first = own[0]!;
    const startX = first.x - plotLeft < colPitch * 6 ? plotLeft : Math.max(plotLeft, first.x - sharedRun.get(first)! - 40 * scale);
    const segments: string[] = [`M${startX} ${home}`];
    const samples: { x: number; y: number }[] = [];
    let x = startX, y = home;
    const flat = (toX: number) => { if (toX > x) { segments.push(`L${toX} ${y}`); for (let s = x; s < toX; s += 6) samples.push({ x: s, y }); x = toX; } };
    const curve = (toX: number, toY: number) => {
      if (toY === y) { flat(toX); return; }
      const run = toX - x;
      segments.push(`C${x + run / 2} ${y} ${toX - run / 2} ${toY} ${toX} ${toY}`);
      for (let t = 0; t <= 1; t += 0.08) { const e = t * t * (3 - 2 * t); samples.push({ x: x + run * t, y: y + (toY - y) * e }); }
      x = toX; y = toY;
    };
    own.forEach((node, index) => {
      const run = Math.min(sharedRun.get(node)!, node.x - x);
      if (node.y !== y) { flat(node.x - run); curve(node.x, node.y); } else flat(node.x);
      const next = own[index + 1];
      if (node.y !== home) {
        const leave = sharedRun.get(node)!;
        const nextArrive = next ? sharedRun.get(next)! : 0;
        if (!next || next.x - node.x > leave + nextArrive + 8 || next.y === home) curve(Math.min(node.x + leave, plotRight, next ? next.x - (next.y === home ? 0 : nextArrive) : node.x + leave), home);
      }
    });
    const last = own[own.length - 1]!;
    const hasFuture = own.some(node => node.tone !== "established");
    const resolved = thread.pressure === "resolved" && !hasFuture;
    const endX = resolved ? last.x : plotRight;
    flat(endX);
    const futureNodes = own.filter(node => node.tone !== "established");
    const future: WeaveTone | null = endX <= nowX ? null : futureNodes.some(node => node.tone === "planned") ? "planned" : "possible";
    return { id: thread.id, name: thread.name, laneY: home, path: segments.join(""), startX, endX, future, dormant: thread.pressure === "dormant", samples };
  });

  // Labels: Events, forks and weighty beats; never on a line.
  const labels: WeaveLabel[] = [];
  const firstLane = Math.min(...laneY.values());
  type Rect = { x: number; y: number; width: number; height: number };
  const taken: Rect[] = nodes.map(node => ({ x: node.x - 8, y: node.y - 8, width: 16, height: 16 }));
  const crosses = (rect: Rect) => threads.some(thread => thread.samples.some(point => point.x >= rect.x - 3 && point.x <= rect.x + rect.width + 3 && point.y >= rect.y - 3 && point.y <= rect.y + rect.height + 3))
    || [...laneY.values()].some(laneYValue => laneYValue >= rect.y - 3 && laneYValue <= rect.y + rect.height + 3 && rect.x < plotRight && rect.x + rect.width > plotLeft);
  const overlapsTaken = (rect: Rect) => taken.some(other => rect.x < other.x + other.width + 4 && other.x < rect.x + rect.width + 4 && rect.y < other.y + other.height + 4 && other.y < rect.y + rect.height + 4);
  // Minor beats are named too while the Weave is sparse; a busy Weave names only what turns the story.
  const minor = (node: WeaveNode) => node.kind === "beat" && beats.find(beat => beat.id === node.id)!.weight < 2;
  const wanted = nodes.filter(node => nodes.length <= 16 || !minor(node))
    .sort((a, b) => Number(minor(a)) - Number(minor(b)) || (b.kind === "fork" ? 9 : b.threadIds.length) - (a.kind === "fork" ? 9 : a.threadIds.length));
  for (const node of wanted) {
    const major = node.kind === "event" && node.threadIds.length >= 4;
    const text = node.title;
    const width = major ? measure(text) + 150 : measure(text);
    const height = major ? 28 : LABEL_HEIGHT;
    for (const dir of [1, -1] as const) {
      let placed = false;
      for (const dx of [0, width / 2 - 16, -(width / 2 - 16), width / 4, -width / 4]) {
        const cy = node.y + dir * (8 + STEM + height / 2);
        const rect = { x: node.x + dx - width / 2, y: cy - height / 2, width, height };
        if (rect.x < plotLeft - 10 || rect.x + rect.width > plotRight + 60) continue;
        if (rect.y < firstLane + 4) continue;
        if (crosses(rect) || overlapsTaken(rect)) continue;
        taken.push(rect);
        labels.push({ id: node.id, text, x: node.x + dx, y: cy, width, stemX: node.x, stem: dir === 1 ? [node.y + 8, node.y + 8 + STEM] : [node.y - 8, node.y - 8 - STEM], tone: node.tone === "established" ? "settled" : "possible", major });
        placed = true;
        break;
      }
      if (placed) break;
    }
  }

  // Arcs over the columns they hold (the Before arc folds into the first).
  const arcs: WeaveArc[] = saga.arcs.filter(arc => !arc.before).flatMap(arc => {
    const xs = cols.map((col, index) => col.beats.some(beat => beat.arcId === arc.id || (arc.numeral === "I" && saga.arcs.find(a => a.id === beat.arcId)?.before)) ? colX[index]! : null).filter((value): value is number => value !== null);
    if (!xs.length) return [];
    const x = Math.max(plotLeft, Math.min(...xs) - colPitch / 2);
    return [{ id: arc.id, numeral: arc.numeral, name: arc.name, span: arc.span, x, width: Math.max(...xs) + colPitch / 2 - x - 10, ahead: arc.state === "ahead" }];
  });

  return { threads, nodes, labels, arcs, nowX, plotLeft, plotRight, top: box.top, bottom: Math.max(...[...laneY.values()]) + 30 };
}
