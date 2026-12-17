import type { Possibility, Saga } from "./model";

/**
 * Ripples geometry: "Wake & Field" (Figma page 04 §J–L; rules 308:4970).
 *
 * The focus is an origin; possibilities fan out on open contours, one per
 * order of implication (never closed rings, never a time axis). Orders are
 * numbered globally from Now. Two orders show; deeper ones fold into "+n".
 * Refocusing moves the origin and leaves a wake of stones back to Now.
 *
 * Angles come from a radial dendrogram: each visible leaf gets an even share
 * of the fan, and a parent sits at the mean of its children, so siblings stay
 * together and edges do not cross.
 */

export type RipplesNode = Readonly<{
  id: string;
  title: string;
  order: number;
  depth: 1 | 2;
  x: number;
  y: number;
  /** Deeper possibilities folded behind this one. */
  folded: number;
  reachedTwoWays: boolean;
  question: boolean;
  carried: boolean;
  pressureIds: readonly string[];
}>;
export type RipplesEdge = Readonly<{ from: string; to: string; d: string; assumption: string | null; mid: { x: number; y: number } }>;
export type RipplesExclusion = Readonly<{ a: string; b: string; d: string; label: { x: number; y: number } }>;
export type RipplesStone = Readonly<{ id: string; title: string; x: number; y: number; now: boolean }>;
export type RipplesLayout = Readonly<{
  origin: { id: string; title: string; x: number; y: number; order: number };
  nodes: readonly RipplesNode[];
  edges: readonly RipplesEdge[];
  exclusions: readonly RipplesExclusion[];
  contours: readonly { order: number; d: string; label: { x: number; y: number } }[];
  wake: readonly RipplesStone[];
  wakePath: string | null;
}>;

const FAN = (72 * Math.PI) / 180;
/** Horizontal and vertical radii of each contour, as fractions of the field. */
const RADII = [{ rx: 0.24, ry: 0.42 }, { rx: 0.6, ry: 0.5 }];

export const pillWidth = (title: string) => Math.ceil(title.length * 7.1) + 44;

export function childrenOf(saga: Saga, id: string) {
  return saga.possibilities.filter(possibility => possibility.from.includes(id));
}

function descendants(saga: Saga, id: string, seen = new Set<string>()): number {
  for (const child of childrenOf(saga, id)) if (!seen.has(child.id)) { seen.add(child.id); descendants(saga, child.id, seen); }
  return seen.size;
}

/** The route from Now to a possibility: its first parent each step. */
export function wakeOf(saga: Saga, focus: string): string[] {
  const route: string[] = [];
  let current: Possibility | undefined = saga.possibilities.find(possibility => possibility.id === focus);
  while (current) {
    route.unshift(current.id);
    const parent = current.from[0];
    current = parent && parent !== "now" ? saga.possibilities.find(possibility => possibility.id === parent) : undefined;
  }
  return route;
}

const tenth = (value: number) => Math.round(value * 10) / 10;

export function layoutRipples(saga: Saga, field: { left: number; top: number; width: number; height: number }, { focus = "now", measure = pillWidth }: { focus?: string; measure?: (title: string) => number } = {}): RipplesLayout {
  const focusNode = focus === "now" ? null : saga.possibilities.find(possibility => possibility.id === focus) ?? null;
  const baseOrder = focusNode?.order ?? 0;
  const ox = field.left + (focusNode ? Math.min(260, field.width * 0.2) : 40);
  const oy = field.top + field.height / 2;
  const span = field.width - (ox - field.left) - 80;

  const first = childrenOf(saga, focus).filter(child => child.order === baseOrder + 1);
  const placedSecond = new Set<string>();
  const groups = first.map(parent => {
    const kids = childrenOf(saga, parent.id).filter(child => child.order === baseOrder + 2 && !placedSecond.has(child.id));
    kids.forEach(kid => placedSecond.add(kid.id));
    return { parent, kids };
  });
  const leaves = groups.reduce((sum, group) => sum + Math.max(1, group.kids.length), 0);
  const slot = (index: number) => leaves <= 1 ? 0 : -FAN + (2 * FAN * index) / (leaves - 1);

  const at = (depth: 1 | 2, angle: number) => {
    const radius = RADII[depth - 1]!;
    // Rounded: sin/cos may differ in their last digits between the server's and the browser's
    // engines, which would make the server-rendered SVG fail to hydrate.
    return { x: tenth(ox + span * radius.rx * Math.cos(angle) * (depth === 1 ? 1 : 0.92) + (depth === 2 ? span * 0.08 : 0)), y: tenth(oy + field.height * radius.ry * Math.sin(angle)) };
  };
  const nodes: RipplesNode[] = [];
  const angle = new Map<string, number>();
  let leaf = 0;
  for (const { parent, kids } of groups) {
    const kidAngles = (kids.length ? kids : [null]).map(() => slot(leaf++));
    const mean = kidAngles.reduce((a, b) => a + b, 0) / kidAngles.length;
    angle.set(parent.id, mean);
    kids.forEach((kid, index) => angle.set(kid.id, kidAngles[index]!));
  }
  const toNode = (possibility: Possibility, depth: 1 | 2): RipplesNode => {
    const point = at(depth, angle.get(possibility.id) ?? 0);
    return {
      id: possibility.id, title: possibility.title, order: possibility.order, depth, ...point,
      folded: depth === 2 ? descendants(saga, possibility.id) : 0,
      reachedTwoWays: possibility.from.length > 1, question: Boolean(possibility.question), carried: Boolean(possibility.carried),
      pressureIds: possibility.pressureIds ?? []
    };
  };
  for (const { parent, kids } of groups) {
    const parentNode = toNode(parent, 1);
    nodes.push(parentNode);
    // A child always starts clear of its parent's pill, so no edge doubles back.
    const clear = parentNode.x + measure(parentNode.title) + 36;
    kids.forEach(kid => { const node = toNode(kid, 2); nodes.push(node.x < clear ? { ...node, x: clear } : node); });
  }

  const position = new Map(nodes.map(node => [node.id, node]));
  const origin = { id: focus, title: focusNode?.title ?? "Now", x: ox, y: oy, order: baseOrder };
  const curve = (from: { x: number; y: number }, to: { x: number; y: number }, fromPill = 0) => {
    const start = { x: from.x + fromPill, y: from.y };
    const run = (to.x - start.x) * 0.5;
    return { d: `M${start.x} ${start.y}C${start.x + run} ${start.y} ${to.x - run} ${to.y} ${to.x - 9} ${to.y}`, mid: { x: (start.x + to.x) / 2, y: (start.y + to.y) / 2 } };
  };
  const edges: RipplesEdge[] = [];
  for (const node of nodes) {
    const possibility = saga.possibilities.find(candidate => candidate.id === node.id)!;
    for (const parentId of possibility.from) {
      const parent = parentId === focus ? origin : position.get(parentId);
      if (!parent) continue;
      const fromPill = parentId === focus ? 9 : measure((parent as RipplesNode).title) - 9;
      const { d, mid } = curve(parent, node, fromPill);
      edges.push({ from: parentId, to: node.id, d, assumption: possibility.assumptions?.[parentId] ?? null, mid });
    }
  }

  // Cannot-both-happen ties bulge out to the right of both pills.
  const exclusions: RipplesExclusion[] = [];
  for (const node of nodes) {
    for (const other of saga.possibilities.find(candidate => candidate.id === node.id)?.excludes ?? []) {
      const b = position.get(other);
      if (!b || node.id > other) continue;
      const ax = node.x + measure(node.title) - 9, bx = b.x + measure(b.title) - 9;
      const bulge = Math.max(ax, bx) + 34;
      exclusions.push({ a: node.id, b: other, d: `M${ax + 4} ${node.y}C${bulge} ${node.y} ${bulge} ${b.y} ${bx + 4} ${b.y}`, label: { x: bulge - 6, y: (node.y + b.y) / 2 } });
    }
  }

  const contours = RADII.map((radius, index) => {
    const depth = (index + 1) as 1 | 2;
    const points = Array.from({ length: 33 }, (_, i) => at(depth, -FAN * 1.25 + (2.5 * FAN * i) / 32));
    const top = points[0]!;
    return { order: baseOrder + depth, d: `M${points.map(point => `${point.x} ${point.y}`).join("L")}`, label: { x: top.x - 30, y: top.y - 24 } };
  });

  // The wake: stones from Now to the focus along a level path beneath the
  // focus's label, rising into the focus from below so it never crosses words.
  const route = focusNode ? wakeOf(saga, focus) : [];
  const wake: RipplesStone[] = [];
  const wakeY = oy + 132;
  if (focusNode) {
    const stops = ["now", ...route.slice(0, -1)];
    const left = field.left + 10;
    const step = stops.length > 1 ? (ox - 60 - left) / (stops.length - 1) : 0;
    stops.forEach((id, index) => {
      wake.push({ id, title: id === "now" ? (saga.now.label === "Now" ? "Now" : `Now · ${saga.now.label}`) : saga.possibilities.find(possibility => possibility.id === id)?.title ?? id,
        x: tenth(left + step * index), y: wakeY, now: id === "now" });
    });
  }
  const wakePath = wake.length ? `M${wake[0]!.x} ${wakeY}L${ox} ${wakeY}L${ox} ${oy + 9}` : null;
  return { origin, nodes, edges, exclusions, contours, wake, wakePath };
}
