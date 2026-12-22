"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";

/** Motion tokens `--ease-standard` and `--ease-exit` (globals.css); WAAPI needs the literal curves. */
const EASE_STANDARD = "cubic-bezier(.16,1,.3,1)";
const EASE_EXIT = "cubic-bezier(.4,0,1,1)";

/** The launcher's box when it was last seen: the folded carriage. */
export type FoldedRect = Readonly<{ width: number; height: number }>;
const FOLDED_DEFAULT: FoldedRect = { width: 150, height: 46 };

/**
 * D38 (Figma page 09 §5): the launcher is the folded carriage, one object.
 *
 * Open (ease-standard, 300 ms): the fold widens to the carriage's width over
 * 0–120 ms and lengthens to its height over 80–240 ms; the content arrives
 * over 160–300 ms, 24 ms apart. Close (ease-exit, ~200 ms) runs the same in
 * reverse, content first. Reduced motion is a 120 ms cross-fade.
 *
 * The carriage and its launcher share their outer corner (top 76, side 20),
 * so the fold is a clip of the carriage anchored there. The rail's slide is
 * CSS on the shell (`.navigation`), so it follows whichever way geometry moves.
 */
export function useCarriageTransition(open: boolean, node: RefObject<HTMLElement | null>, side: "left" | "right", folded: RefObject<FoldedRect | null>) {
  const [present, setPresent] = useState(open);
  const running = useRef<Animation[]>([]);
  const previous = useRef(open);

  useLayoutEffect(() => {
    if (open && !present) { setPresent(true); return; }
    const dock = node.current;
    const shell = dock?.firstElementChild as HTMLElement | null;
    if (!dock || !shell || !present) { previous.current = open; return; }
    // Mounts that start open are already part of the working composition.
    if (previous.current === open && running.current.length === 0) return;
    previous.current = open;

    const interrupted = running.current.length > 0;
    const fromClip = interrupted ? getComputedStyle(shell).clipPath : null;
    const fromOpacity = interrupted ? getComputedStyle(shell).opacity : null;
    running.current.forEach(animation => animation.cancel());
    running.current = [];

    const finish = (last: Animation) => {
      last.onfinish = () => {
        if (!running.current.includes(last)) return;
        // Commit the terminal frame before cancelling, or the dock flashes its authored state.
        shell.style.clipPath = open ? "" : clipFor(shell, side, folded.current ?? FOLDED_DEFAULT);
        shell.style.opacity = open ? "" : "0";
        running.current.forEach(animation => animation.cancel());
        running.current = [];
        setPresent(open);
      };
    };

    if (!shell.animate || reducedMotion()) {
      if (!shell.animate) { setPresent(open); return; }
      const fade = shell.animate([{ opacity: fromOpacity ?? (open ? 0 : 1) }, { opacity: open ? 1 : 0 }], { duration: 120, easing: "linear", fill: "both" });
      running.current = [fade];
      finish(fade);
      return;
    }

    const rect = folded.current ?? FOLDED_DEFAULT;
    const fold = clipFor(shell, side, rect);
    const { width, height } = shell.getBoundingClientRect();
    // Mid-frames: width done at 120 ms; height 25% done (80–240 ms runs 160 ms).
    const widened = clipFor(shell, side, { width, height: rect.height + (height - rect.height) * .25 });
    const full = "inset(0px 0px 0px 0px round 24px)";
    const contents = [...shell.children].filter((child): child is HTMLElement => child instanceof HTMLElement && !child.matches("button"));

    if (open) {
      // Easing is per phase (a keyframe's easing runs to the next keyframe).
      const frame = shell.animate([
        { clipPath: fromClip ?? fold, opacity: 1, offset: 0, easing: EASE_STANDARD },
        { clipPath: widened, opacity: 1, offset: .4, easing: EASE_STANDARD },
        { clipPath: full, opacity: 1, offset: .8 },
        { clipPath: full, opacity: 1, offset: 1 }
      ], { duration: 300, fill: "both" });
      const staged = contents.map((child, index) => child.animate(
        [{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }],
        { duration: 140, delay: 160 + index * 24, easing: EASE_STANDARD, fill: "both" }));
      running.current = [frame, ...staged];
      finish(staged[staged.length - 1] ?? frame);
    } else {
      const staged = contents.map(child => child.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 80, easing: EASE_EXIT, fill: "both" }));
      const frame = shell.animate([
        { clipPath: fromClip ?? full, opacity: 1, offset: 0 },
        { clipPath: widened, opacity: 1, offset: .55 },
        { clipPath: fold, opacity: 1, offset: .92 },
        { clipPath: fold, opacity: 0, offset: 1 }
      ], { duration: 200, easing: EASE_EXIT, fill: "both" });
      running.current = [...staged, frame];
      finish(frame);
    }
  }, [open, present, node, side, folded]);

  useLayoutEffect(() => () => running.current.forEach(animation => animation.cancel()), []);
  return present;
}

/** A clip of the carriage down to a box of `rect`'s size at its outer top corner. */
function clipFor(shell: HTMLElement, side: "left" | "right", rect: FoldedRect) {
  const { width, height } = shell.getBoundingClientRect();
  const right = Math.max(0, width - rect.width);
  const bottom = Math.max(0, height - rect.height);
  const round = Math.min(24, rect.height / 2);
  return side === "left"
    ? `inset(0px ${right}px ${bottom}px 0px round ${round}px)`
    : `inset(0px 0px ${bottom}px ${right}px round ${round}px)`;
}

function reducedMotion() {
  const preference = document.documentElement.dataset.relicMotion;
  return preference === "reduced" || (preference !== "full" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false));
}
