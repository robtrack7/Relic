/**
 * Going into a board, or back out of one. The two pages never meet, so what the next one needs to carry the movement on
 * is left here for a moment. It is lost on a reload, and then the board simply opens.
 */
import type { Viewport } from "./viewport";

/** From here, zooming in on something with its own board starts to open it; at the second, you are in. */
export const APPROACH_EDGE = 1.7, ENTER_EDGE = 2.6;

/** Zoomed out past the whole board: where it starts to let go, and where it does. `fit` is the scale that shows everything. */
export function wayOut(fit: number): { start: number; leave: number } {
  const leave = Math.max(.1, Math.min(1, fit) * .55);
  return { start: Math.max(leave * 1.3, Math.min(1, fit) * .8), leave };
}

/** Going through takes this many times the scrolling that zooming the same distance does, so nobody falls into a board or out of one. */
export const WEIGHT = 6;
/** Where a turn of the wheel really gets to, once past `start` on the way to `end`. Turning back is never held up. */
export function heavier(from: number, to: number, start: number, end: number): number {
  const way = Math.sign(end - start), begins = way > 0 ? Math.max(from, start) : Math.min(from, start);
  return way * (to - begins) <= 0 || way * (to - from) <= 0 ? to : begins * Math.pow(to / begins, 1 / WEIGHT);
}

/** How far through, 0 to 1. Zoom is felt in steps of the same proportion, so it is measured that way. */
export const howFar = (scale: number, from: number, to: number) => Math.min(1, Math.max(0, Math.log(scale / from) / Math.log(to / from)));

export type Crossing = Readonly<{ to: string; way: "in" | "out"; /** What the board just left is the inside of. */ from: string | null }>;
let left: (Crossing & { at: number }) | null = null;
const SOON = 15_000;
export function startCrossing(crossing: Crossing) { left = { ...crossing, at: Date.now() }; }
export function crossingTo(board: string | undefined): Crossing | null {
  return left && left.to === board && Date.now() - left.at < SOON ? left : null;
}
export function endCrossing() { left = null; }

/** Close on one card, so coming out begins where going in ended. */
export function closeOn(rect: { x: number; y: number; width: number; height: number }, size: { width: number; height: number }): Viewport {
  const scale = Math.min(4, Math.max(ENTER_EDGE, .9 * Math.max(size.width / rect.width, size.height / rect.height)));
  return { scale, x: size.width / 2 - (rect.x + rect.width / 2) * scale, y: size.height / 2 - (rect.y + rect.height / 2) * scale };
}
