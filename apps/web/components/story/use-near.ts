"use client";
import { useEffect, useRef, useState } from "react";

const STEP = 1.12;
/** On a computer that can't keep up, sizes may drift this far while zooming before they are put right. */
const LOOSE = 1.6;
const SLOW_MS = 70;
const stepped = (scale: number) => Math.pow(STEP, Math.round(Math.log(1 / scale) / Math.log(STEP)));

/**
 * What keeps a thing its own size on screen, however far out the GM is. It moves
 * in steps, because each one restyles every scene. If a step takes too long to
 * draw, the steps grow while the zoom is moving and settle once it stops.
 */
export function useNear(scale: number): number {
  const exact = stepped(scale);
  const [near, setNear] = useState(exact);
  const [slow, setSlow] = useState(false);
  const drift = Math.max(exact / near, near / exact);
  if (drift > 1.001 && (!slow || drift > LOOSE)) setNear(exact);

  useEffect(() => {
    if (!slow) return;
    const settle = setTimeout(() => setNear(exact), 180);
    return () => clearTimeout(settle);
  }, [exact, scale, slow]);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const began = performance.now();
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(now => { const took = now - began; if (took > SLOW_MS) setSlow(true); else if (took < SLOW_MS / 2) setSlow(false); }); });
    return () => cancelAnimationFrame(frame);
  }, [near]);
  return slow ? near : exact;
}
