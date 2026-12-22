"use client";

import type { CSSProperties, KeyboardEvent, ReactNode } from "react";

import type { TieGeometry, TieTier } from "@/lib/desk/tie-layout";
import styles from "./tie.module.css";

/**
 * One relationship drawn on the Canvas (Figma `Tie` 448:1441, D40 and D43).
 *
 * Geometry comes from `layoutTies`; this only paints it. The SVG it lives in
 * is in world units, so every mark that must stay a constant screen size
 * (ports, beads, pills) is counter-scaled by `1 / scale`.
 */
export function Tie({ tie, scale, label, title, count, weight, lit = false, onActivate }: {
  tie: TieGeometry;
  scale: number;
  /** The predicate pill, read outward from the focused card. Only drawn where a slot cleared. */
  label?: string | null;
  /** Accessible name and hover tooltip: predicate · far name. */
  title: string;
  /** Aggregated ties: how many relationships the thread stands for. */
  count?: number;
  /** Stroke weight override in screen px (aggregated threads). */
  weight?: number;
  /** The object at one end is being pointed at: ring the ports and show the count. */
  lit?: boolean;
  onActivate?: () => void;
}) {
  const inverse = 1 / Math.max(0.01, scale);
  const ringed = tie.tier === "selected" || lit;
  const keyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault(); event.stopPropagation(); onActivate?.();
  };
  return <g className={styles.tie} data-tier={tie.tier} data-tie={tie.key} data-lit={lit || undefined}
    style={weight ? { "--tie-weight": `${weight}px` } as CSSProperties : undefined}
    role={onActivate ? "button" : undefined} tabIndex={onActivate ? 0 : undefined}
    aria-roledescription="relationship" aria-label={title}
    onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}
    onClick={onActivate} onKeyDown={keyDown}>
    <title>{title}</title>
    <path className={styles.hit} d={tie.path} aria-hidden="true" />
    <path className={styles.wire} d={tie.path} aria-hidden="true" />
    <g className={styles.ports} data-visible={ringed || undefined} aria-hidden="true">
      <circle cx={tie.from.x} cy={tie.from.y} r={3 * inverse} />
      <circle cx={tie.to.x} cy={tie.to.y} r={3 * inverse} />
    </g>
    {tie.tier === "proposal" ? <TieBead kind="proposal" at={tie.bead} scale={scale} />
      : tie.tier === "aggregated" && count ? <TieBead kind="count" count={count} at={tie.bead} scale={scale} />
      : <TieBead kind="dot" at={tie.bead} scale={scale} hoverOnly />}
    {label && tie.label ? <EdgeLabel text={label} at={tie.label} scale={scale} /> : null}
  </g>;
}

/**
 * The quiet marker on a wire (Figma `Tie Bead` 425:1319).
 * Dot: where a label would open, shown on hover. Count: aggregated ties.
 * Proposal: an unreviewed Librarian proposal, never hidden.
 */
export function TieBead({ kind, at, scale, count, hoverOnly = false }: { kind: "dot" | "count" | "proposal"; at: { x: number; y: number }; scale: number; count?: number; hoverOnly?: boolean }) {
  const transform = `translate(${at.x} ${at.y}) scale(${1 / Math.max(0.01, scale)})`;
  if (kind === "proposal") return <g className={styles.beadProposal} transform={transform} aria-hidden="true"><rect x={-3.5} y={-3.5} width={7} height={7} transform="rotate(45)" /></g>;
  if (kind === "count") {
    const text = String(count ?? 0);
    const width = Math.max(19, text.length * 7 + 12);
    return <g className={styles.beadCount} transform={transform} aria-hidden="true"><rect x={-width / 2} y={-9} width={width} height={18} rx={9} /><text textAnchor="middle" dominantBaseline="central">{text}</text></g>;
  }
  return <g className={styles.beadDot} data-hover-only={hoverOnly || undefined} transform={transform} aria-hidden="true"><circle r={5.5} /></g>;
}

/** Predicate pill (Figma `Edge Label` 58:703): 11px, card-raised, rule-strong pill. */
export function EdgeLabel({ text, at, scale }: { text: string; at: { x: number; y: number }; scale: number }) {
  const { width, height } = edgeLabelSize(text);
  return <g className={styles.label} transform={`translate(${at.x} ${at.y}) scale(${1 / Math.max(0.01, scale)})`} aria-hidden="true">
    <rect x={-width / 2} y={-height / 2} width={width} height={height} rx={height / 2} />
    <text textAnchor="middle" dominantBaseline="central">{text}</text>
  </g>;
}

let measure: CanvasRenderingContext2D | null | undefined;
/** Pill size in screen px: 11px Instrument Sans, 9px side padding, 3px top and bottom. */
export function edgeLabelSize(text: string): { width: number; height: number } {
  if (measure === undefined) {
    measure = null;
    if (typeof document !== "undefined" && !/jsdom/i.test(navigator.userAgent)) {
      measure = document.createElement("canvas").getContext("2d");
      if (measure) measure.font = `400 11px ${getComputedStyle(document.documentElement).getPropertyValue("--font-ui").trim() || "sans-serif"}`;
    }
  }
  const textWidth = measure ? measure.measureText(text).width : text.length * 5.6;
  return { width: Math.ceil(textWidth) + 20, height: 22 };
}

/**
 * Wires of lower tiers break where an upper wire crosses them (a 5px gap
 * either side), cut by a mask rather than painted over, so no paper halo
 * shows on a tinted Section.
 */
export function TieLayers({ ties, scale, children }: { ties: readonly TieGeometry[]; scale: number; children: (tier: "lower" | "upper") => ReactNode }) {
  const upper = ties.filter(tie => UPPER.has(tie.tier));
  const gap = (1.5 + 5) / Math.max(0.01, scale);
  return <>
    <defs>
      <mask id="relic-tie-gaps" maskUnits="userSpaceOnUse" x={-1e6} y={-1e6} width={2e6} height={2e6}>
        <rect x={-1e6} y={-1e6} width={2e6} height={2e6} fill="white" />
        {upper.map(tie => <path key={tie.key} d={tie.path} fill="none" stroke="black" strokeWidth={gap} strokeLinecap="round" />)}
      </mask>
    </defs>
    <g mask={upper.length ? "url(#relic-tie-gaps)" : undefined}>{children("lower")}</g>
    <g>{children("upper")}</g>
  </>;
}

export const UPPER: ReadonlySet<TieTier> = new Set(["selected", "proposal", "hover"]);

/**
 * A selected tie whose far end is off-screen docks here, at its exit point
 * (Figma §5 5C: "given to · Captain Ysolde Marr →").
 */
export function TieEdgeChip({ predicate, name, x, y, direction, onActivate }: { predicate: string; name: string; x: number; y: number; direction: "left" | "right" | "up" | "down"; onActivate: () => void }) {
  const arrow = { left: "M10 4 6 8l4 4M6 8h8", right: "M6 4l4 4-4 4M2 8h8", up: "M4 10l4-4 4 4M8 6v8", down: "M4 6l4 4 4-4M8 2v8" }[direction];
  const glyph = <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={arrow} /></svg>;
  return <button type="button" className={styles.edgeChip} data-direction={direction} style={{ left: x, top: y }}
    aria-label={`${predicate} · ${name} (off screen)`} onPointerDown={event => event.stopPropagation()} onClick={onActivate}>
    {direction === "left" || direction === "up" ? glyph : null}<span>{predicate}</span><span aria-hidden="true">·</span><span>{name}</span>{direction === "right" || direction === "down" ? glyph : null}
  </button>;
}
