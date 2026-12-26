import { memo } from "react";
import { cubicAt } from "@/lib/desk/tie-layout";
import type { Point } from "@/lib/desk/viewport";
import type { lineState } from "@/lib/story/model";
import styles from "./story.module.css";

export type Curve = readonly [Point, Point, Point, Point];

export function curveBetween(from: Point, to: Point): Curve {
  const gap = Math.hypot(to.x - from.x, to.y - from.y), pull = Math.max(Math.min(34, gap / 2), Math.abs(to.x - from.x) * 0.5);
  return [from, { x: from.x + pull, y: from.y }, { x: to.x - pull, y: to.y }, to];
}

/** How far along a line the GM took hold of it, from 0 to 1. */
export function along(curve: Curve, at: Point): number {
  let best = 0, gap = Infinity;
  for (let i = 0; i <= 32; i++) {
    const p = cubicAt(curve, i / 32), d = Math.hypot(p.x - at.x, p.y - at.y);
    if (d < gap) { gap = d; best = i; }
  }
  return best / 32;
}

/** One thick solid line for what was played and for what the story depends on. Dashed is planned, dotted is possible. Colour is only the thread. */
export const LinkLine = memo(function LinkLine({ id, x1, y1, x2, y2, state, colour, selected, inviting, held, faded, still }: {
  id?: string; x1: number; y1: number; x2: number; y2: number; state: ReturnType<typeof lineState>; colour?: string; selected?: boolean;
  /** A card is about to slot in here. */
  inviting?: boolean;
  /** In the GM's hand, or waiting for the scene being written. */
  held?: boolean;
  faded?: boolean;
  /** Too far out to take hold of. */
  still?: boolean;
}) {
  const [a, b, c, d] = curveBetween({ x: x1, y: y1 }, { x: x2, y: y2 });
  const path = `M${a.x} ${a.y}C${b.x} ${b.y} ${c.x} ${c.y} ${d.x} ${d.y}`;
  return (
    <g className={styles.link} data-state={state} data-selected={selected || undefined} data-inviting={inviting || undefined} data-held={held || undefined} data-faded={faded || undefined}>
      {held || still ? null : <path className={styles.grab} data-link={id} d={path} />}
      <path className={styles.line} data-link={still ? id : undefined} d={path} style={colour ? { stroke: colour } : undefined} />
    </g>
  );
});
