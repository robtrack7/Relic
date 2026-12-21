import type { Point, Rect } from "./viewport";

/**
 * Procedural tie geometry (Figma page 03 §5 handoff note 436:8083; D40, D43).
 *
 * Pure: card rects in, ports, cubic curves and label slots out. Nothing here is
 * stored; the Canvas recomputes it from the current rects every render, so a
 * tie can never disagree with where its cards are.
 *
 * All inputs and outputs are in world units. `scale` converts the design's
 * screen-pixel rules (port pitch, handle length, label clearance) into world
 * units at the current zoom.
 */

export type TieTier = "selected" | "hover" | "neighbour" | "background" | "proposal" | "aggregated" | "ended" | "revealed" | "decorative";
export type Side = "left" | "right" | "top" | "bottom";

export type TieRequest = Readonly<{
  key: string;
  from: string;
  to: string;
  tier: TieTier;
  /** Screen-pixel size of the pill this tie wants, or null for a bare thread. */
  label?: Readonly<{ width: number; height: number }> | null;
}>;

export type TiePort = Readonly<{ cardId: string; side: Side; x: number; y: number }>;

export type TieGeometry = Readonly<{
  key: string;
  tier: TieTier;
  from: TiePort;
  to: TiePort;
  /** P0, P1, P2, P3 of the one cubic. */
  points: readonly [Point, Point, Point, Point];
  path: string;
  /** Where the pill is centred, or null when no slot cleared (bead + tooltip). */
  label: Point | null;
  /** Where a bead sits: the label slot if there is one, else the curve's middle. */
  bead: Point;
}>;

/** Draw order: background → neighbour → selected → proposal (upper wires case the lower). */
export const TIE_DRAW_ORDER: Record<TieTier, number> = {
  decorative: 0, background: 1, ended: 2, revealed: 2, aggregated: 3, neighbour: 4, hover: 5, selected: 6, proposal: 7
};

/** Port pitch in screen px: 22 at 100%, 14 at 50%, never under 12. */
export const portPitch = (scale: number) => Math.max(12, Math.min(22, 6 + 16 * scale));

/** Handle length in screen px: k = clamp(0.4 × span, 18, 170). */
export const handleLength = (spanScreen: number) => Math.max(18, Math.min(170, 0.4 * spanScreen));

const HEADER_BAND = 28; // first port, below the card's top edge (world px at 100%)
const FOOT_CLEAR = 20; // keep ports off the rounded bottom corner and the tray tuck

const centre = (rect: Rect): Point => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });

/** Horizontal overlap as a fraction of the narrower card. */
function horizontalOverlap(a: Rect, b: Rect) {
  const overlap = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  return overlap / Math.max(1, Math.min(a.width, b.width));
}

/**
 * Which side each end leaves from.
 *
 * Left/right by default, so ties read as S-curves. Top/bottom only when the
 * two objects overlap horizontally by more than half. When the facing side
 * would point away (the cards overlap horizontally, but less than half), both
 * ends use the same side and the tie swings out and back as a C-curve.
 */
export function tieSides(a: Rect, b: Rect): { from: Side; to: Side } {
  const overlap = horizontalOverlap(a, b);
  if (overlap > 0.5) return centre(b).y >= centre(a).y ? { from: "bottom", to: "top" } : { from: "top", to: "bottom" };
  if (a.x + a.width <= b.x) return { from: "right", to: "left" };
  if (b.x + b.width <= a.x) return { from: "left", to: "right" };
  // Partial overlap: swing out on the side where the pair extends furthest.
  const side: Side = centre(b).x >= centre(a).x ? "right" : "left";
  return { from: side, to: side };
}

const NORMAL: Record<Side, Point> = { left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, top: { x: 0, y: -1 }, bottom: { x: 0, y: 1 } };

type Slot = { tie: number; end: "from" | "to"; cardId: string; side: Side; desired: number; order: number };

/**
 * Spreads a side's ports into an ordered column.
 *
 * Each port wants to sit level with its far end; ports keep the far ends'
 * order (so ties never cross at the card) and at least one pitch apart. A
 * column longer than the side compresses its pitch rather than leaving it.
 */
function spread(slots: Slot[], low: number, high: number, pitch: number): Map<Slot, number> {
  const sorted = [...slots].sort((p, q) => p.desired - q.desired || p.order - q.order);
  const placed = new Map<Slot, number>();
  if (sorted.length === 0) return placed;
  const room = Math.max(0, high - low);
  const step = sorted.length > 1 ? Math.min(pitch, room / (sorted.length - 1)) : pitch;
  const values = sorted.map(slot => Math.max(low, Math.min(high, slot.desired)));
  for (let i = 1; i < values.length; i++) values[i] = Math.max(values[i]!, values[i - 1]! + step);
  const overflow = values[values.length - 1]! - high;
  if (overflow > 0) for (let i = values.length - 1; i >= 0; i--) values[i] = Math.min(values[i]! - overflow, i === values.length - 1 ? high : values[i + 1]! - step);
  for (let i = 0; i < values.length; i++) values[i] = Math.max(low, values[i]!);
  sorted.forEach((slot, i) => placed.set(slot, values[i]!));
  return placed;
}

function sideRange(rect: Rect, side: Side, head = HEADER_BAND, foot = FOOT_CLEAR) {
  if (side === "left" || side === "right") {
    const low = rect.y + Math.min(head, rect.height / 3);
    return { low, high: Math.max(low, rect.y + rect.height - Math.min(foot, rect.height / 3)) };
  }
  const low = rect.x + Math.min(24, rect.width / 4);
  return { low, high: Math.max(low, rect.x + rect.width - Math.min(24, rect.width / 4)) };
}

function portPoint(rect: Rect, side: Side, along: number): Point {
  switch (side) {
    case "left": return { x: rect.x, y: along };
    case "right": return { x: rect.x + rect.width, y: along };
    case "top": return { x: along, y: rect.y };
    case "bottom": return { x: along, y: rect.y + rect.height };
  }
}

export function cubicAt([p0, p1, p2, p3]: readonly [Point, Point, Point, Point], t: number): Point {
  const u = 1 - t;
  const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return { x: a * p0.x + b * p1.x + c * p2.x + d * p3.x, y: a * p0.y + b * p1.y + c * p2.y + d * p3.y };
}

export function sampleCubic(points: readonly [Point, Point, Point, Point], count = 24): Point[] {
  return Array.from({ length: count + 1 }, (_, i) => cubicAt(points, i / count));
}

const inflate = (rect: Rect, by: number): Rect => ({ x: rect.x - by, y: rect.y - by, width: rect.width + 2 * by, height: rect.height + 2 * by });
const contains = (rect: Rect, point: Point) => point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height;
const intersects = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** True when the curve passes through the rect (sampled). */
export function curveCrosses(points: readonly [Point, Point, Point, Point], rect: Rect) {
  return sampleCubic(points, 32).slice(1, -1).some(point => contains(rect, point));
}

/**
 * Lays out every requested tie.
 *
 * `obstacles` are every card on the Board (labels keep 24 screen px clear of
 * them); `occupied` is anything else a label must not cover, such as chrome.
 */
export function layoutTies({ rects, ties, scale, obstacles = [...rects.values()], occupied = [], screenSized }: {
  rects: ReadonlyMap<string, Rect>;
  ties: readonly TieRequest[];
  scale: number;
  obstacles?: readonly Rect[];
  occupied?: readonly Rect[];
  /** Objects of constant screen size keep their ports a constant screen distance from the corners. */
  screenSized?: ReadonlySet<string>;
}): TieGeometry[] {
  const s = Math.max(0.01, scale);
  const drawable = ties.filter(tie => tie.from !== tie.to && rects.has(tie.from) && rects.has(tie.to));
  const sides = drawable.map(tie => tieSides(rects.get(tie.from)!, rects.get(tie.to)!));
  const along = (side: Side, point: Point) => side === "left" || side === "right" ? point.y : point.x;

  // Two passes: first every port aims at its far card's centre, then at the
  // far port itself, which lets facing columns settle level with each other.
  let positions = new Map<string, number>();
  for (let pass = 0; pass < 2; pass++) {
    const groups = new Map<string, Slot[]>();
    drawable.forEach((tie, index) => {
      for (const end of ["from", "to"] as const) {
        const cardId = tie[end];
        const farId = end === "from" ? tie.to : tie.from;
        const side = sides[index]![end];
        const farSide = sides[index]![end === "from" ? "to" : "from"];
        const farRect = rects.get(farId)!;
        const farPort = positions.get(`${index}:${end === "from" ? "to" : "from"}`);
        const desired = farPort ?? along(side, centre(farRect));
        const order = along(farSide === "left" || farSide === "right" ? "left" : "top", centre(farRect));
        const key = `${cardId}:${side}`;
        const group = groups.get(key) ?? [];
        group.push({ tie: index, end, cardId, side, desired, order });
        groups.set(key, group);
      }
    });
    const next = new Map<string, number>();
    for (const slots of groups.values()) {
      const { cardId, side } = slots[0]!;
      const range = screenSized?.has(cardId) ? sideRange(rects.get(cardId)!, side, 40 / s, 34 / s) : sideRange(rects.get(cardId)!, side);
      for (const [slot, value] of spread(slots, range.low, range.high, portPitch(s) / s)) next.set(`${slot.tie}:${slot.end}`, value);
    }
    positions = next;
  }

  const geometry = drawable.map((tie, index): Omit<TieGeometry, "label" | "bead"> & { request: TieRequest } => {
    const fromRect = rects.get(tie.from)!, toRect = rects.get(tie.to)!;
    const { from: fromSide, to: toSide } = sides[index]!;
    const p0 = portPoint(fromRect, fromSide, positions.get(`${index}:from`)!);
    const p3 = portPoint(toRect, toSide, positions.get(`${index}:to`)!);
    const spanScreen = Math.hypot(p3.x - p0.x, p3.y - p0.y) * s;
    let k0 = handleLength(spanScreen) / s, k3 = k0;
    if (fromSide === toSide) {
      // C-curve: both handles must clear the further-out edge before turning back.
      const n = NORMAL[fromSide];
      const outer = n.x > 0 ? Math.max(p0.x, p3.x) : n.x < 0 ? Math.min(p0.x, p3.x) : n.y > 0 ? Math.max(p0.y, p3.y) : Math.min(p0.y, p3.y);
      const reach = 40 / s;
      k0 = Math.max(k0, Math.abs((n.x ? outer - p0.x : outer - p0.y)) + reach);
      k3 = Math.max(k3, Math.abs((n.x ? outer - p3.x : outer - p3.y)) + reach);
    }
    const n0 = NORMAL[fromSide], n3 = NORMAL[toSide];
    const p1 = { x: p0.x + n0.x * k0, y: p0.y + n0.y * k0 };
    const p2 = { x: p3.x + n3.x * k3, y: p3.y + n3.y * k3 };
    const points = [p0, p1, p2, p3] as const;
    return {
      key: tie.key, tier: tie.tier, request: tie,
      from: { cardId: tie.from, side: fromSide, ...p0 }, to: { cardId: tie.to, side: toSide, ...p3 },
      points, path: `M${p0.x} ${p0.y}C${p1.x} ${p1.y} ${p2.x} ${p2.y} ${p3.x} ${p3.y}`
    };
  });

  // Labels: the most important ties choose first.
  const samples = geometry.map(tie => sampleCubic(tie.points, 40));
  const clearance = 24 / s;
  const cardZones = obstacles.map(rect => inflate(rect, clearance));
  const taken: Rect[] = [...occupied];
  const labels = new Map<string, Point | null>();
  const byPriority = geometry.map((tie, index) => ({ tie, index })).sort((p, q) => TIE_DRAW_ORDER[q.tie.tier] - TIE_DRAW_ORDER[p.tie.tier]);
  for (const { tie, index } of byPriority) {
    const size = tie.request.label;
    if (!size) { labels.set(tie.key, null); continue; }
    const width = size.width / s, height = size.height / s;
    let chosen: Point | null = null;
    const candidates = [0.5, 0.45, 0.55, 0.4, 0.6, 0.35, 0.65];
    for (const t of candidates) {
      const point = cubicAt(tie.points, t);
      const box = { x: point.x - width / 2, y: point.y - height / 2, width, height };
      if (cardZones.some(zone => intersects(zone, box))) continue;
      if (taken.some(rect => intersects(inflate(rect, 6 / s), box))) continue;
      const crossing = inflate(box, 6 / s);
      if (samples.some((points, other) => other !== index && points.some(point => contains(crossing, point)))) continue;
      chosen = point;
      break;
    }
    if (chosen) taken.push({ x: chosen.x - width / 2, y: chosen.y - height / 2, width, height });
    labels.set(tie.key, chosen);
  }

  return geometry.map(({ request: _request, ...tie }) => {
    const label = labels.get(tie.key) ?? null;
    return { ...tie, label, bead: label ?? cubicAt(tie.points, 0.5) };
  });
}

/**
 * Where a tie leaving the selection meets the edge of the visible area, for
 * its edge chip. Null when the far port is visible or the curve never exits.
 */
export function tieExit(points: readonly [Point, Point, Point, Point], visible: Rect): Point | null {
  if (contains(visible, points[3])) return null;
  const samples = sampleCubic(points, 64);
  for (let i = 1; i < samples.length; i++) {
    const previous = samples[i - 1]!, current = samples[i]!;
    if (contains(visible, previous) && !contains(visible, current)) {
      // Clamp the exit onto the visible rect's boundary.
      return {
        x: Math.max(visible.x, Math.min(visible.x + visible.width, current.x)),
        y: Math.max(visible.y, Math.min(visible.y + visible.height, current.y))
      };
    }
  }
  return null;
}
