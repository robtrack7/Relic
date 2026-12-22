import type { Rect } from "@/lib/desk/viewport";

/** A thin line shown while something is held: what it lines up with, or two gaps that match. */
export type Guide = Readonly<{ kind: "line" | "gap"; axis: "x" | "y"; at: number; from: number; to: number }>;
export type Snap = Readonly<{ dx: number; dy: number; guides: readonly Guide[] }>;
export const FREE: Snap = { dx: 0, dy: 0, guides: [] };

/** How near counts, in pixels on screen. */
export const REACH = 7;
const SAME = 0.6;

/** One direction of a rect, so both can share the same arithmetic. */
type Span = Readonly<{ a: number; b: number; from: number; to: number }>;
const spanOf = (r: Rect, axis: "x" | "y"): Span => axis === "x" ? { a: r.x, b: r.x + r.width, from: r.y, to: r.y + r.height } : { a: r.y, b: r.y + r.height, from: r.x, to: r.x + r.width };
const marks = (s: Span) => [s.a, (s.a + s.b) / 2, s.b];
const beside = (p: Span, q: Span) => p.from < q.to && q.from < p.to;

/** Places between two neighbours, or one gap further along a row that already has a rhythm. */
function gaps(own: Span, others: readonly Span[]): { delta: number; pairs: readonly (readonly [number, number])[] }[] {
  const row = others.filter(o => beside(own, o)).sort((p, q) => p.a - q.a), size = own.b - own.a, middle = (own.a + own.b) / 2;
  const before = row.filter(o => (o.a + o.b) / 2 <= middle), after = row.filter(o => (o.a + o.b) / 2 > middle);
  const [last, previous] = [before.at(-1), before.at(-2)], [next, following] = [after[0], after[1]], found: { delta: number; pairs: [number, number][] }[] = [];
  if (last && next && next.a - last.b > size) { const gap = (next.a - last.b - size) / 2; found.push({ delta: last.b + gap - own.a, pairs: [[last.b, last.b + gap], [next.a - gap, next.a]] }); }
  if (last && previous && last.a > previous.b) { const gap = last.a - previous.b; found.push({ delta: last.b + gap - own.a, pairs: [[previous.b, last.a], [last.b, last.b + gap]] }); }
  if (next && following && following.a > next.b) { const gap = following.a - next.b; found.push({ delta: next.a - gap - own.b, pairs: [[next.a - gap, next.a], [next.b, following.a]] }); }
  return found;
}

function along(own: Span, others: readonly Span[], reach: number, edges: readonly number[]) {
  let best: { delta: number; far: number } | null = null;
  for (const o of others) for (const mark of edges) for (const line of marks(o)) {
    const delta = line - mark, far = Math.max(0, o.from - own.to, own.from - o.to);
    if (Math.abs(delta) > reach) continue;
    if (!best || Math.abs(delta) < Math.abs(best.delta) - SAME || (Math.abs(delta) < Math.abs(best.delta) + SAME && far < best.far)) best = { delta, far };
  }
  return best;
}

/**
 * Where something held would rather sit: level with its neighbours' edges or centres, or the same distance apart as they are.
 * `grid` catches whatever has nothing to line up with.
 */
export function snapTo(own: Rect, others: readonly Rect[], reach: number, grid?: number): Snap {
  const move = { x: 0, y: 0 }, spaced: { axis: "x" | "y"; pairs: readonly (readonly [number, number])[] }[] = [];
  for (const axis of ["x", "y"] as const) {
    const me = spanOf(own, axis), them = others.map(o => spanOf(o, axis));
    const line = along(me, them, reach, marks(me)), gap = gaps(me, them).filter(g => Math.abs(g.delta) <= reach).sort((p, q) => Math.abs(p.delta) - Math.abs(q.delta))[0];
    // An edge to line up with always matters more than even spacing.
    if (gap && !line) { move[axis] = gap.delta; spaced.push({ axis, pairs: gap.pairs }); }
    else if (line) { move[axis] = line.delta; if (gap && Math.abs(gap.delta - line.delta) < SAME) spaced.push({ axis, pairs: gap.pairs }); }
    else if (grid) move[axis] = Math.round(me.a / grid) * grid - me.a;
  }
  const put = { ...own, x: own.x + move.x, y: own.y + move.y };
  const between = (axis: "x" | "y") => { const s = spanOf(put, axis); return (s.from + s.to) / 2; };
  return { dx: move.x, dy: move.y, guides: [...linesOf(put, others), ...spaced.flatMap(({ axis, pairs }) => pairs.map(([from, to]): Guide => ({ kind: "gap", axis, at: between(axis), from, to })))] };
}

/** Resizing from the lower right: only the edges that move can catch on something. */
export function snapCorner(own: Rect, others: readonly Rect[], reach: number, grid?: number): Snap {
  const edge = (axis: "x" | "y") => { const me = spanOf(own, axis), line = along(me, others.map(o => spanOf(o, axis)), reach, [me.b]); return line ? line.delta : grid ? Math.round(me.b / grid) * grid - me.b : 0; };
  const dx = edge("x"), dy = edge("y"), put = { ...own, width: own.width + dx, height: own.height + dy };
  return { dx, dy, guides: linesOf(put, others, true) };
}

/** Every line the thing now shares with a neighbour, drawn once however many share it. */
function linesOf(put: Rect, others: readonly Rect[], corner = false): Guide[] {
  const lines = new Map<string, Guide>();
  for (const axis of ["x", "y"] as const) {
    const me = spanOf(put, axis);
    for (const other of others) {
      const o = spanOf(other, axis);
      for (const mark of corner ? [me.b] : marks(me)) if (marks(o).some(m => Math.abs(m - mark) < SAME)) {
        const key = `${axis}${Math.round(mark)}`, was = lines.get(key);
        lines.set(key, { kind: "line", axis, at: mark, from: Math.min(was?.from ?? me.from, o.from), to: Math.max(was?.to ?? me.to, o.to) });
      }
    }
  }
  // Three parallel lines for one neighbour of the same size say no more than one does.
  const found = [...lines.values()];
  return found.filter(g => !found.some(h => h !== g && h.axis === g.axis && h.from === g.from && h.to === g.to && h.at < g.at));
}
