"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { clampScale, IDENTITY_VIEWPORT, zoomAt, type Point, type Viewport } from "@/lib/desk/viewport";

const still = () => {
  const preference = document.documentElement.dataset.relicMotion;
  return preference === "reduced" || (preference !== "full" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
};
/** How long a notch of the wheel takes to settle, in ms: most of the way in the first two frames, so it never feels late. */
const SETTLE = 65;

/** Discrete navigation eases; direct manipulation always takes control immediately. */
export function useSpatialCamera() {
  const [viewport, setState] = useState<Viewport>(IDENTITY_VIEWPORT);
  const current = useRef(viewport);
  const frame = useRef<number | null>(null);
  const goal = useRef<number | null>(null);
  const stop = useCallback(() => { if (frame.current !== null) cancelAnimationFrame(frame.current); frame.current = null; goal.current = null; }, []);
  const setViewport = useCallback((next: Viewport | ((value: Viewport) => Viewport)) => {
    stop(); current.current = typeof next === "function" ? next(current.current) : next; setState(current.current);
  }, [stop]);
  const navigate = useCallback((next: Viewport, over = 420) => {
    stop();
    if (still()) { current.current = next; setState(next); return; }
    const from = current.current;
    let start: number | undefined;
    const tick = (now: number) => {
      start ??= now;
      const progress = Math.max(0, Math.min(1, (now - start) / over));
      const eased = 1 - Math.pow(1 - progress, 4);
      current.current = { x: from.x + (next.x - from.x) * eased, y: from.y + (next.y - from.y) * eased, scale: from.scale + (next.scale - from.scale) * eased };
      setState(current.current);
      frame.current = progress < 1 ? requestAnimationFrame(tick) : null;
    };
    frame.current = requestAnimationFrame(tick);
  }, [stop]);
  /** Zoom that glides between the notches of a wheel. `through` sees each step first, and can take over. `weigh` says how far a turn really goes. */
  const glide = useCallback((anchor: Point, factor: number, notch: boolean, through?: (next: Viewport, anchor: Point) => boolean, weigh?: (from: number, to: number) => number) => {
    const now = current.current.scale, was = goal.current;
    // More of the same adds up; turning back starts from here.
    const from = was !== null && Math.sign(Math.log(was / now)) === Math.sign(Math.log(factor)) ? was : now;
    const to = clampScale(weigh ? weigh(from, from * factor) : from * factor);
    stop();
    const go = (scale: number) => {
      const next = zoomAt(current.current, anchor, scale);
      if (through?.(next, anchor)) return false;
      current.current = next; setState(next);
      return true;
    };
    if (!notch || still()) { go(to); return; }
    let last = performance.now() - 16;
    const tick = (time: number) => {
      const from = current.current.scale, part = 1 - Math.exp(-Math.max(1, time - last) / SETTLE), scale = from * Math.pow(to / from, part);
      last = time;
      const done = Math.abs(Math.log(to / scale)) < .004;
      frame.current = null;
      if (!go(done ? to : scale)) return;
      if (done) goal.current = null; else frame.current = requestAnimationFrame(tick);
    };
    goal.current = to;
    frame.current = requestAnimationFrame(tick);
  }, [stop]);
  useEffect(() => stop, [stop]);
  return { viewport, setViewport, navigate, glide, stop };
}
