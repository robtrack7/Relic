"use client";

import type { ReactNode } from "react";

import { TEMPORAL_VIEWS, type TemporalView } from "@/lib/narrative/model";
import styles from "./narrative.module.css";

/**
 * The floating capsule that switches the three temporal views of one world
 * (Figma `Temporal View Switcher` 265:1505). It is the only way into the
 * Chronicle (D26): Chronicle is a reading of Narrative, not a place.
 */
export function TemporalViewSwitcher({ view, onViewChange, filtering = false, onFilter, children }: {
  view: TemporalView;
  onViewChange: (view: TemporalView) => void;
  children?: ReactNode;
  filtering?: boolean;
  onFilter?: () => void;
}) {
  return <div className={styles.switcher} role="group" aria-label="Temporal view">
    {TEMPORAL_VIEWS.map(({ id, label }) => <button key={id} type="button" className={styles.switcherView}
      aria-pressed={view === id} onClick={() => onViewChange(id)}>{label}</button>)}
    {children}
    {onFilter ? <>
      <span className={styles.switcherDivider} aria-hidden="true" />
      <button type="button" className={styles.switcherFilter} aria-label="Filter this view" aria-pressed={filtering} onClick={onFilter}>
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M7 12h10M10 17h4" /></svg>
      </button>
    </> : null}
  </div>;
}

/** A two- or three-way pill (Figma `Clock Toggle` 280:3013). */
export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: readonly { id: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return <div className={styles.segmented} role="group" aria-label={label}>
    {options.map(option => <button key={option.id} type="button" aria-pressed={value === option.id} onClick={() => onChange(option.id)}>{option.label}</button>)}
  </div>;
}

/** Title block, top left of every narrative view. */
export function NarrativeTitle({ title, context }: { title: string; context: string }) {
  return <div className={styles.title}><h1>{title}</h1><p>{context}</p></div>;
}

/** An Arc (or, in Ripples, a Pressure) across the top, aligned to what it spans. */
export function HeaderSpan({ x, width, heading, meta, ahead = false, accent = false, children }: {
  x: number; width: number; heading: ReactNode; meta: ReactNode; ahead?: boolean; accent?: boolean; children?: ReactNode;
}) {
  return <div className={styles.span} data-ahead={ahead || undefined} data-accent={accent || undefined} style={{ left: x, width }}>
    <span className={styles.spanHeading}>{heading}</span>
    <span className={styles.spanMeta}>{meta}</span>
    {children}
  </div>;
}

/** The reading key under every narrative view. */
export function ReadingKey({ items, top }: { items: readonly { key: string; glyph: ReactNode; label: string }[]; top: number }) {
  return <div className={styles.readingKey} role="note" aria-label="Reading key" style={{ top }}>
    <span className={styles.readingKeyHeading}>Reading key</span>
    {items.map(item => <span key={item.key} className={styles.readingKeyItem}><span className={styles.readingKeyGlyph} aria-hidden="true">{item.glyph}</span>{item.label}</span>)}
  </div>;
}

/** The pill hung from a stem (Edge Label style, page 08). */
export function StemLabel({ x, y, width, text, tone = "settled", selected = false }: { x: number; y: number; width: number; text: string; tone?: "settled" | "possible"; selected?: boolean }) {
  return <g className={styles.stemLabel} data-tone={tone} data-selected={selected || undefined} transform={`translate(${x} ${y})`}>
    <rect x={-width / 2} y={-11} width={width} height={22} rx={11} />
    <text textAnchor="middle" dominantBaseline="central">{text}</text>
  </g>;
}
