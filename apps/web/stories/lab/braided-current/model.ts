/**
 * Lab prototype only. Builds the Braided Current layout from a Saga dataset with the
 * Phase 5 design engine, and exposes typed shapes to the React prototype.
 */
import { topology, storyline, geometry } from "./engine";

export type BeatState = "established" | "planned" | "possible" | "revised" | "set-aside";
export type SagaData = {
  saga: Record<string, unknown>;
  arcs: { id: string; numeral: string; name: string; span: string; state: string }[];
  threads: { id: string; name: string; role?: string; pressure?: string }[];
  objects: { id: string; name: string; family: string; tint: string }[];
  beats: { id: string; so: number; arc: string; state: BeatState; session?: number; w: number; t: string[]; o: string[]; title: string; count?: number; fork?: string; unplanned?: boolean; was?: string; note?: string }[];
  forks: { id: string; question: string; state: string; resolvedBy?: string }[];
  relationships: unknown[];
};
export type Node = {
  id: string; so: number; arc: string; state: BeatState; session?: number; w: number; t: string[]; o: string[]; title: string;
  told: boolean; x: number; y: number; layer: number; isStack?: boolean; stack?: string[]; count?: number; partial?: boolean; unplanned?: boolean; was?: string; pinned?: boolean;
};
export type Thread = { id: string; name: string; spine: boolean; route: string[]; pressure?: string; quiet: [string, string][] };
export type Strand = { tid: string; spine: boolean; kind: "told" | "dawn" | "quiet" | "quiet-future" | "future"; d: string };
export type Moment = { nodes: string[]; key: string; label: string; threads: string[] };
export type Layout = {
  nodes: Node[]; node: Record<string, Node>; threads: Thread[]; thread: Record<string, Thread>;
  strands: Strand[]; bridges: { x: number; y: number; over: string; under: string }[]; moments: Moment[];
  nowX: number | null; nowSo: number; ghosts: (Node & { anchor: string })[]; objects: { id: string; name: string; tint: string; beats: string[] }[];
  diag: { crossings: number; minGap: number }; ms: number;
};

/** The selected direction's parameters (scratchpad run.mjs, config D). */
export const BRAIDED = {
  layout: "braid", order: "evolve", futureXGap: 1.9, homePull: 0.05, laneGap: 64, momentGap: 0.5, openGap: 1.1, futureGap: 0.6, moments: true, knotGap: 3,
  spinePull: 0.3, spineGive: 0.06, gap: 36, subGap: 18, arcGap: 34, busyGap: 8, nowGap: 40, x0: 236, x1: 1316, shoulder: 9, surface: 14, dawn: 18,
  maxSlope: 0.55, centre: (_x: number) => 470 as number,
};

export type LayoutOptions = { pins?: Record<string, [number, number]>; cardPorts?: [number, number] | null; fitH?: number; fitMid?: number; density?: boolean };

/** Fits the lane gap once so the composition fills a band, then reuses it (so dragging never re-fits). */
export function fitConfig(data: SagaData, fitH = 420, fitMid = 478) {
  const cfg = { ...BRAIDED } as typeof BRAIDED & Record<string, unknown>;
  for (let k = 0; k < 2; k++) {
    const topo = topology(data); storyline(topo, cfg);
    const ys = topo.nodes.map((n: Node) => n.y);
    cfg.laneGap *= fitH / Math.max(1, Math.max(...ys) - Math.min(...ys));
  }
  const topo = topology(data); storyline(topo, cfg);
  const ys = topo.nodes.map((n: Node) => n.y);
  const dy = fitMid - (Math.max(...ys) + Math.min(...ys)) / 2;
  cfg.centre = () => 470 + dy;
  return cfg;
}

export function computeLayout(data: SagaData, cfg: Record<string, unknown>, opts: LayoutOptions = {}): Layout {
  const t0 = performance.now();
  const topo = topology(data);
  const o = { ...cfg, pins: opts.pins ?? {}, cardPorts: opts.cardPorts ?? undefined };
  const lay = storyline(topo, o);
  const geo = geometry(topo, lay, o);
  const ms = performance.now() - t0;
  return {
    nodes: topo.nodes, node: topo.node, threads: topo.threads, thread: topo.thread,
    strands: geo.strands.map((s: Strand) => ({ tid: s.tid, spine: s.spine, kind: s.kind, d: s.d })),
    bridges: geo.bridges.map((b: { x: number; y: number; over: string; under: string }) => ({ x: b.x, y: b.y, over: b.over, under: b.under })),
    moments: lay.moments as unknown as Moment[], nowX: lay.nowX, nowSo: topo.nowSo, ghosts: topo.ghosts, objects: topo.objects, diag: geo.diag as { crossings: number; minGap: number }, ms,
  };
}

/** Story Order rows, one per Thread (the Sequence lens). Shared beats sit on their first Thread's row. */
export function sequencePositions(L: Layout, width: number) {
  const layers = [...new Set(L.nodes.map(n => n.so))].sort((a, b) => a - b);
  const x = (so: number) => 236 + (layers.indexOf(so) / Math.max(1, layers.length - 1)) * (width - 300);
  const rows = Object.fromEntries(L.threads.map((t, i) => [t.id, 260 + i * 46]));
  return Object.fromEntries(L.nodes.map(n => [n.id, { x: x(n.so), y: rows[n.t[0] ?? ""] ?? 260, rows: n.t.map(t => rows[t] ?? 260) }]));
}
