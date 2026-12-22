"use client";
import { useState } from "react";
import { COLOUR_NAMES, paint, THREAD_COLOURS } from "@/lib/story/model";
import { hexToHsv, hsvToHex, type Hsv } from "@/lib/story/hsv";
import styles from "./menus.module.css";

/** The seven thread colours, ink, and a way to mix another. */
export function ColourRow({ value, onPick, onMix }: { value?: string; onPick: (colour: string) => void; onMix: (at: HTMLElement) => void }) {
  const mixed = value?.startsWith("#");
  return (
    <div className={styles.colours} role="group" aria-label="Thread colour">
      {THREAD_COLOURS.map(colour => (
        <button key={colour} type="button" aria-label={COLOUR_NAMES[colour]} title={COLOUR_NAMES[colour]} aria-pressed={value === colour} style={{ "--swatch": paint(colour) } as React.CSSProperties} onClick={() => onPick(colour)} />
      ))}
      <button type="button" aria-label="Mix a colour" title="Mix a colour" data-mix aria-pressed={!!mixed} style={mixed ? { "--swatch": paint(value) } as React.CSSProperties : undefined} onClick={event => onMix(event.currentTarget)}>
        {mixed ? null : <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" aria-hidden="true"><path d="M5 1.5v7M1.5 5h7" /></svg>}
      </button>
    </div>
  );
}

const START: Hsv = { h: 205, s: 52, v: 56 };
const drag = (event: React.PointerEvent<HTMLElement>, move: (x: number, y: number) => void) => {
  if (event.type === "pointermove" && !event.currentTarget.hasPointerCapture(event.pointerId)) return;
  if (event.type === "pointerdown") event.currentTarget.setPointerCapture(event.pointerId);
  const r = event.currentTarget.getBoundingClientRect();
  move(Math.min(1, Math.max(0, (event.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (event.clientY - r.top) / r.height)));
};

/** Colour for one thread. Every change is shown on the canvas as it is made. */
export function ColourPicker({ name, value, onChange }: { name?: string; value?: string; onChange: (colour: string) => void }) {
  const [hsv, setHsv] = useState<Hsv>(() => (value && hexToHsv(value)) || START);
  const [typed, setTyped] = useState<string | null>(null);
  const hex = hsvToHex(hsv), mix = (next: Partial<Hsv>) => { const to = { ...hsv, ...next }; setHsv(to); setTyped(null); onChange(hsvToHex(to)); };
  return (
    <div className={styles.picker}>
      <p><i style={{ background: value ? paint(value) : hex }} aria-hidden="true" /><strong>{name || "This thread"}</strong></p>
      <div className={styles.field} role="slider" tabIndex={0} aria-label="Strength and brightness" aria-valuenow={Math.round(hsv.s)} aria-valuetext={`${Math.round(hsv.s)}% strength, ${Math.round(hsv.v)}% brightness`}
        style={{ "--hue": hsvToHex({ h: hsv.h, s: 100, v: 100 }) } as React.CSSProperties}
        onPointerDown={event => drag(event, (x, y) => mix({ s: x * 100, v: 100 - y * 100 }))} onPointerMove={event => drag(event, (x, y) => mix({ s: x * 100, v: 100 - y * 100 }))}
        onKeyDown={event => {
          const by = event.shiftKey ? 10 : 2, step = { ArrowLeft: { s: Math.max(0, hsv.s - by) }, ArrowRight: { s: Math.min(100, hsv.s + by) }, ArrowUp: { v: Math.min(100, hsv.v + by) }, ArrowDown: { v: Math.max(0, hsv.v - by) } }[event.key];
          if (step) { event.preventDefault(); event.stopPropagation(); mix(step); }
        }}>
        <i style={{ left: `${hsv.s}%`, top: `${100 - hsv.v}%`, background: hex }} />
      </div>
      <input type="range" min={0} max={359} value={Math.round(hsv.h)} aria-label="Hue" className={styles.hue} onKeyDown={event => event.stopPropagation()} onChange={event => mix({ h: Number(event.target.value) })} />
      <label className={styles.hex}>Colour code<input value={typed ?? hex} maxLength={7} spellCheck={false} onKeyDown={event => event.stopPropagation()}
        onChange={event => { setTyped(event.target.value); const read = hexToHsv(event.target.value); if (read) { setHsv(read); onChange(hsvToHex(read)); } }} onBlur={() => setTyped(null)} /></label>
      <div className={styles.colours} role="group" aria-label="Thread colours">
        {THREAD_COLOURS.map(colour => <button key={colour} type="button" aria-label={COLOUR_NAMES[colour]} title={COLOUR_NAMES[colour]} aria-pressed={value === colour} style={{ "--swatch": paint(colour) } as React.CSSProperties} onClick={() => onChange(colour)} />)}
      </div>
    </div>
  );
}
