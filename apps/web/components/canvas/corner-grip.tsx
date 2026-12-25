"use client";

import type { KeyboardEvent, PointerEvent } from "react";
import styles from "./corner-grip.module.css";

/**
 * The one resize grip, on the Desk and in a Story. It belongs directly inside the card's box and shows on hover,
 * selection or keyboard focus. Only a selected card's grip is a tab stop
 * and read aloud, so a full canvas stays quick to cross. On the others it is for the pointer.
 */
export function CornerGrip({ radius, selected, overPicture, onStart, onStep }: { radius: number; selected?: boolean; overPicture?: boolean; onStart?: (event: PointerEvent<HTMLButtonElement>) => void; onStep?: (dx: number, dy: number) => void }) {
  const step = (event: KeyboardEvent<HTMLButtonElement>) => {
    const by = event.shiftKey ? 32 : 8;
    const dx = event.key === "ArrowRight" ? by : event.key === "ArrowLeft" ? -by : 0;
    const dy = event.key === "ArrowDown" ? by : event.key === "ArrowUp" ? -by : 0;
    if (event.key !== "Escape") event.stopPropagation();
    if (dx || dy) { event.preventDefault(); onStep?.(dx, dy); }
  };
  return <button type="button" className={styles.grip} style={{ "--grip-radius": `${radius}px` } as React.CSSProperties} data-resize-handle data-over-picture={overPicture || undefined} tabIndex={selected ? 0 : -1} aria-hidden={selected ? undefined : true} aria-label="Resize card" title="Drag to resize"
    onPointerDown={event => { event.preventDefault(); event.stopPropagation(); onStart?.(event); }} onKeyDown={step}><span className={styles.arc} aria-hidden="true" /></button>;
}
