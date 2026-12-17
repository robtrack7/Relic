"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type TextareaHTMLAttributes } from "react";

import styles from "./story-carriage.module.css";

/** A textarea that grows with its words, so prose never hides behind a scrollbar. */
export function GrowingText({ className, value, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // Measure whenever the words or the width change. A carriage that opens
  // hidden reports no height at first, so wait until it has some.
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const fit = () => {
      if (!node.clientWidth) return;
      node.style.height = "auto";
      node.style.height = node.scrollHeight + "px";
    };
    fit();
    let width = node.clientWidth;
    const watch = new ResizeObserver(() => { if (node.clientWidth !== width) { width = node.clientWidth; fit(); } });
    watch.observe(node);
    let live = true;
    void document.fonts?.ready.then(() => { if (live) fit(); });
    return () => { live = false; watch.disconnect(); };
  }, [value]);
  return <textarea ref={ref} rows={1} className={className} value={value} {...props} />;
}

export type Choice = { id: string; name: string; meta?: string };

/**
 * Linked records as chips, with one "Add" that searches and, when allowed,
 * creates. Replaces long checkbox lists: you see what is linked, not every
 * record that could be.
 */
export function ChipPicker({ label, choices, value, onChange, onCreate, createLabel, empty }: {
  label: string;
  choices: readonly Choice[];
  value: readonly string[];
  onChange: (next: string[]) => void;
  onCreate?: (name: string) => Promise<string | null>;
  createLabel?: (name: string) => string;
  empty?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const chosen = value.map(id => choices.find(c => c.id === id)).filter((c): c is Choice => Boolean(c));
  const q = query.trim().toLowerCase();
  const matches = choices.filter(c => !value.includes(c.id) && (!q || c.name.toLowerCase().includes(q))).slice(0, 8);
  const canCreate = Boolean(onCreate && q && !choices.some(c => c.name.toLowerCase() === q));
  const rows = matches.length + (canCreate ? 1 : 0);
  const searchRef = useRef<HTMLDivElement>(null);
  useEffect(() => setActive(0), [query, open]);
  useEffect(() => { if (open) searchRef.current?.scrollIntoView({ block: "nearest" }); }, [open]);
  const close = () => { setOpen(false); setQuery(""); };
  const pick = async (index: number) => {
    if (index < matches.length) { onChange([...value, matches[index]!.id]); setQuery(""); return; }
    if (!canCreate || !onCreate) return;
    setBusy(true);
    const id = await onCreate(query.trim()).catch(() => null);
    setBusy(false);
    if (id) { onChange([...value, id]); setQuery(""); }
  };
  return <div className={styles.picker} role="group" aria-label={label}>
    <ul className={styles.chips}>
      {chosen.map(c => <li key={c.id} className={styles.chip}>
        <span>{c.name}</span>
        <button type="button" aria-label={`Remove ${c.name}`} onClick={() => onChange(value.filter(id => id !== c.id))}>
          <svg aria-hidden="true" viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="m3 3 6 6M9 3 3 9" /></svg>
        </button>
      </li>)}
      {!open ? <li><button type="button" className={styles.addChip} onClick={() => setOpen(true)}>
        <svg aria-hidden="true" viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M6 2v8M2 6h8" /></svg>
        {chosen.length ? "Add" : empty ?? "Add"}
      </button></li> : null}
    </ul>
    {open ? <div ref={searchRef} className={styles.search}>
      <input autoFocus role="combobox" aria-expanded aria-controls={listId} aria-label={`Find ${label.toLowerCase()}`} placeholder={onCreate ? "Find or create…" : "Find…"}
        value={query} disabled={busy} onChange={e => setQuery(e.target.value)}
        onBlur={e => { if (!e.currentTarget.parentElement?.contains(e.relatedTarget)) close(); }}
        onKeyDown={e => {
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
          else if (e.key === "ArrowDown") { e.preventDefault(); setActive(i => Math.min(rows - 1, i + 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive(i => Math.max(0, i - 1)); }
          else if (e.key === "Enter") { e.preventDefault(); if (rows) void pick(active); }
        }} />
      <ul id={listId} role="listbox" aria-label={label}>
        {matches.map((c, i) => <li key={c.id} role="option" aria-selected={i === active} tabIndex={-1}
          onMouseDown={e => e.preventDefault()} onClick={() => void pick(i)} onMouseEnter={() => setActive(i)}>
          <span>{c.name}</span>{c.meta ? <small>{c.meta}</small> : null}
        </li>)}
        {canCreate ? <li role="option" aria-selected={active === matches.length} tabIndex={-1} data-create
          onMouseDown={e => e.preventDefault()} onClick={() => void pick(matches.length)} onMouseEnter={() => setActive(matches.length)}>
          <span>{createLabel ? createLabel(query.trim()) : `Create “${query.trim()}”`}</span>
        </li> : null}
        {!rows ? <li className={styles.none}>{q ? "Nothing matches." : "Everything is linked."}</li> : null}
      </ul>
    </div> : null}
  </div>;
}

/** One labelled property row in an editor. */
export function Property({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return <div className={styles.property}>
    <span className={styles.propertyLabel}>{label}</span>
    <div className={styles.propertyValue}>{children}{hint ? <small className={styles.hint}>{hint}</small> : null}</div>
  </div>;
}

/** A − n + stepper for story position. */
export function Stepper({ label, value, min, onChange }: { label: string; value: number; min?: number; onChange: (n: number) => void }) {
  const set = (n: number) => onChange(min === undefined ? n : Math.max(min, n));
  return <span className={styles.stepper}>
    <button type="button" aria-label={`Earlier ${label.toLowerCase()}`} disabled={min !== undefined && value <= min} onClick={() => set(value - 1)}>
      <svg aria-hidden="true" viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M2 6h8" /></svg>
    </button>
    <input type="number" aria-label={label} value={Number.isFinite(value) ? value : ""} min={min} onChange={e => { if (Number.isFinite(e.target.valueAsNumber)) set(e.target.valueAsNumber); }} />
    <button type="button" aria-label={`Later ${label.toLowerCase()}`} onClick={() => set(value + 1)}>
      <svg aria-hidden="true" viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M6 2v8M2 6h8" /></svg>
    </button>
  </span>;
}

/** The back affordance at the top of a detail view, with the save state opposite. */
export function DetailBar({ back, onBack, status }: { back: string; onBack: () => void; status?: ReactNode }) {
  return <div className={styles.detailBar}>
    <button type="button" className={styles.back} onClick={onBack}>
      <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="m10 3-5 5 5 5" /></svg>
      {back}
    </button>
    <span className={styles.status} role="status" aria-live="polite">{status}</span>
  </div>;
}

export type SaveState = "idle" | "saving" | "saved" | "error";
export const saveText = (state: SaveState, error?: string) =>
  state === "saving" ? "Saving…" : state === "saved" ? "Saved" : state === "error" ? <span className={styles.statusError}>{error || "Not saved"}</span> : null;
