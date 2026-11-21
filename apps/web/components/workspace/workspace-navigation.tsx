"use client";

import type { ReactNode } from "react";

import { IconButton } from "@/components/ui/control";
import styles from "./workspace-navigation.module.css";

/**
 * The places a GM can stand (Figma `Navigation Rail` 364:3279, decision D26).
 *
 * Prepare is not a place: it opens from the left launcher and from Sessions.
 * Chronicle is not a place either: it is one reading of Narrative, reached from
 * the Temporal View Switcher.
 */
export type WorkspaceDestination = "narrative" | "desk" | "boards" | "library" | "sessions";

export const WORKSPACE_DESTINATIONS: readonly { id: WorkspaceDestination; label: string }[] = [
  { id: "narrative", label: "Narrative" },
  { id: "desk", label: "Desk" },
  { id: "boards", label: "Boards" },
  { id: "library", label: "Library" },
  { id: "sessions", label: "Sessions" }
];

/** Boards and Sessions open a chooser beside the rail; the rest are places. */
const OPENS_CHOOSER: ReadonlySet<WorkspaceDestination> = new Set(["boards", "sessions"]);

/** Working contexts belong here; spatial editing remains in the Canvas toolbar. */
export function WorkspaceNavigation({ active, expanded, onNavigate, label = "Workspace navigation" }: {
  /** Where the GM stands (D28). Undefined is `Current = None`. */
  active?: WorkspaceDestination;
  expanded?: WorkspaceDestination;
  onNavigate: (destination: WorkspaceDestination, trigger: HTMLButtonElement) => void;
  /** Landmark name; only specimen sheets with several rails need another. */
  label?: string;
}) {
  return <nav className={styles.rail} aria-label={label} onKeyDown={event => {
    if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const index = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (current + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
    event.preventDefault(); buttons[index]?.focus();
  }}>
    {WORKSPACE_DESTINATIONS.map(({ id, label }) => <IconButton key={id} label={label} title={label}
      className={styles.destination} aria-current={active === id ? "page" : undefined}
      aria-haspopup={OPENS_CHOOSER.has(id) ? "dialog" : undefined}
      aria-expanded={OPENS_CHOOSER.has(id) ? expanded === id : undefined}
      onClick={event => onNavigate(id, event.currentTarget)}>
      <WorkspaceDestinationIcon destination={id} />
    </IconButton>)}
  </nav>;
}

/**
 * Rail glyphs, drawn on the Figma 21 px grid so strokes land where the design
 * puts them (Icon/braid, Icon/canvas, Icon/boards, Icon/library, Icon/sessions).
 */
const GLYPHS: Record<WorkspaceDestination, { stroke: number; paths: ReactNode }> = {
  narrative: { stroke: 1.6, paths: <><path d="M2.625 7C7.875 7 8.75 14 13.125 14H18.375" /><path d="M2.625 14C7.875 14 8.75 7 13.125 7H18.375" /></> },
  desk: { stroke: 1.8, paths: <><rect x="2.625" y="3.5" width="6.125" height="5.25" rx=".875" /><rect x="12.25" y="2.625" width="6.125" height="7.875" rx=".875" /><rect x="5.25" y="13.125" width="9.625" height="5.25" rx=".875" /></> },
  boards: { stroke: 1.5, paths: <><rect x="2.625" y="2.625" width="6.125" height="6.125" rx="1.75" /><rect x="12.25" y="2.625" width="6.125" height="6.125" rx="1.75" /><rect x="2.625" y="12.25" width="6.125" height="6.125" rx="1.75" /><rect x="12.25" y="12.25" width="6.125" height="6.125" rx="1.75" /></> },
  library: { stroke: 1.5, paths: <path d="M3.5 7H7M8.75 7H12.25M3.5 14H7M8.75 14H12.25M3.5 3.5H7V17.5H3.5V3.5ZM8.75 3.5H12.25V17.5H8.75V3.5ZM14 4.375L16.625 3.5L20.125 16.625L16.625 17.5L14 4.375Z" /> },
  sessions: { stroke: 1.5, paths: <><rect x="3.5" y="4.375" width="14" height="14" rx="2.625" /><path d="M7 2.625V6.125M14 2.625V6.125M3.5 8.75H17.5M7 12.25H9.625V14.875H7V12.25Z" /></> }
};

export function WorkspaceDestinationIcon({ destination }: { destination: WorkspaceDestination }) {
  const glyph = GLYPHS[destination];
  return <svg viewBox="0 0 21 21" width="21" height="21" fill="none" stroke="currentColor" strokeWidth={glyph.stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{glyph.paths}</svg>;
}
