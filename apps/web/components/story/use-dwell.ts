"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/** rest → waiting → pressed (the card gives) → open → closing → rest */
export type DwellPhase = "rest" | "waiting" | "pressed" | "open" | "closing";

export const PRESS_MS = 130;
export const CLOSE_MS = 260;
/** Nothing comes out on its own; it still can be asked for. A timer longer than this would overflow and fire at once. */
export const NEVER_MS = 2 ** 31 - 1;
/** How long a finger rests before it counts as asking. */
export const HOLD_MS = 420;
/** Long enough to cross the gap from the card to an entity. */
const GRACE_MS = 180;
/** After a menu is put away without choosing, before it goes too. */
const BACK_MS = 1200;

/**
 * Opens after the pointer has rested on something for a while. Arriving does
 * nothing, and leaving, pressing or `cancel()` calls the whole thing off.
 */
export function useDwell({ wait, disabled = false, held = false }: { wait: number; disabled?: boolean; /** Something opened from inside it is still up, so it stays. */ held?: boolean }) {
  const [phase, setPhase] = useState<DwellPhase>("rest");
  const current = useRef<DwellPhase>("rest");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const holding = useRef(held), inside = useRef(false);
  holding.current = held;

  const go = useCallback((next: DwellPhase) => { current.current = next; setPhase(next); }, []);
  const clear = useCallback(() => { clearTimeout(timer.current); timer.current = undefined; }, []);

  const open = useCallback(() => {
    clear();
    if (current.current === "open" || current.current === "pressed") return;
    go("pressed");
    timer.current = setTimeout(() => go("open"), PRESS_MS);
  }, [clear, go]);

  const close = useCallback(() => {
    clear();
    if (holding.current) return;
    if (current.current === "rest" || current.current === "closing") return;
    if (current.current === "waiting") { go("rest"); return; }
    go("closing");
    timer.current = setTimeout(() => go("rest"), CLOSE_MS);
  }, [clear, go]);

  const enter = useCallback(() => {
    inside.current = true;
    if (disabled) return;
    if (current.current === "rest" || current.current === "closing") {
      clear();
      go("waiting");
      timer.current = setTimeout(open, Math.max(0, wait - PRESS_MS));
    } else if (current.current === "open") clear(); // back within the grace time
  }, [clear, disabled, go, open, wait]);

  const leave = useCallback(() => {
    inside.current = false;
    if (current.current === "open" || current.current === "pressed") { clear(); timer.current = setTimeout(close, GRACE_MS); }
    else close();
  }, [clear, close]);

  useEffect(() => { if (disabled) close(); }, [close, disabled]);
  // Let go of without a choice: time to come back to it, if the pointer has wandered off meanwhile.
  const was = useRef(held);
  useEffect(() => {
    if (was.current && !held && !inside.current && current.current === "open") timer.current = setTimeout(close, BACK_MS);
    was.current = held;
  }, [close, held]);
  useEffect(() => clear, [clear]);

  return { phase, enter, leave, open, close };
}
