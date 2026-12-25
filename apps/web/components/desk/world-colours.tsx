"use client";

import { useState } from "react";
import { Button } from "@/components/ui/control";
import { NATURAL, readable, THEMES, themeOf, TINT_KEYS, TINT_NAMES, type WorldColours } from "@/lib/world/world-colours";
import type { CardTint } from "@/lib/world/model";
import styles from "./world-colours.module.css";

/** One world's five papers. The cards behind it change as a colour is chosen. */
export function WorldColoursPanel({ value, onChange, onClose, problem }: { value: WorldColours; onChange: (colours: WorldColours) => void; onClose: () => void; problem?: boolean }) {
  const [eased, setEased] = useState<CardTint | null>(null), theme = themeOf(value);
  const choose = (key: CardTint, hex: string) => { const next = readable(hex); setEased(next === hex.toLowerCase() ? null : key); onChange({ ...value, [key]: next }); };
  return <section className={styles.panel} role="dialog" aria-label="Campaign colours" onPointerDown={event => event.stopPropagation()} onKeyDown={event => { event.stopPropagation(); if (event.key === "Escape") onClose(); }}>
    <header><h2>Campaign colours</h2></header>
    <div className={styles.themes} role="group" aria-label="Themes">{THEMES.map(item => <button key={item.name} type="button" aria-pressed={theme === item.name} onClick={() => { setEased(null); onChange(item.colours); }}>
      <span aria-hidden="true">{TINT_KEYS.map(key => <i key={key} style={{ background: item.colours[key] }} />)}</span>{item.name}
    </button>)}</div>
    <div className={styles.papers}>{TINT_KEYS.map(key => <label key={key}>
      <input type="color" value={value[key]} aria-label={`${TINT_NAMES[key]} colour`} onChange={event => choose(key, event.target.value)} /><span>{TINT_NAMES[key]}</span>
    </label>)}</div>
    <p className={styles.note} role="status">{problem ? "Couldn’t save the colours. Try again." : eased ? `${TINT_NAMES[eased]} lightened to stay readable` : null}</p>
    <footer><Button variant="quiet" disabled={theme === "Natural"} onClick={() => { setEased(null); onChange(NATURAL); }}>Reset</Button><Button onClick={onClose}>Done</Button></footer>
  </section>;
}
