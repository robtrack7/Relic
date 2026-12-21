"use client";
import { useMemo, useRef, useState } from "react";
import { FloatingSurface } from "@/components/ui/floating-surface";
import { PIECES } from "@/lib/story/actions";
import type { Entity, EntityKind, Pressure } from "@/lib/story/model";
import { ColourRow } from "./colour";
import { KindGlyph } from "./orbit";
import { FlagGlyph } from "./scene-card";
import { Picture } from "./picture";
import styles from "./menus.module.css";

type Anchor = React.RefObject<HTMLElement | null>;
export type Made = (typeof PIECES)[number]["kind"];

const PIECE_MARKS: Record<string, React.ReactNode> = {
  scene: <i className={styles.sceneMark} />,
  anchor: <FlagGlyph />,
  choice: <svg width="18" height="14" viewBox="0 0 18 14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="M1.5 7h5.5M7 7c4 0 4-5 9.5-5M7 7c4 0 4 5 9.5 5" /></svg>,
  gap: <i className={styles.gapMark} />,
  pressure: <svg width="26" height="8" viewBox="0 0 26 8" aria-hidden="true"><circle cx="4" cy="4" r="3" fill="currentColor" /><circle cx="12" cy="4" r="3" fill="currentColor" /><circle cx="21" cy="4" r="2.6" fill="none" stroke="currentColor" strokeWidth="1.1" /></svg>
};

/** What can be put on the canvas, and the thread colour it will start. */
export function CreateMenu({ open, triggerRef, colour, onClose, onMake, onColour, onMix }: {
  open: boolean; triggerRef: Anchor; colour?: string;
  onClose: (restore: boolean) => void; onMake: (kind: Made) => void; onColour: (colour: string) => void; onMix: (at: HTMLElement) => void;
}) {
  return (
    <FloatingSurface open={open} onClose={onClose} triggerRef={triggerRef} label="Add to the story" placement="top" align="center" width={334}>
      {PIECES.map(piece => (
        <button key={piece.kind} type="button" role="menuitem" className={styles.piece} onClick={() => onMake(piece.kind)}>
          <span aria-hidden="true">{PIECE_MARKS[piece.kind]}</span><span><strong>{piece.name}</strong><small>{piece.hint}</small></span>
        </button>
      ))}
      <div className={styles.rule} />
      <ColourRow value={colour} onPick={onColour} onMix={onMix} />
    </FloatingSurface>
  );
}

const KINDS: readonly { kind: EntityKind; name: string }[] = [{ kind: "person", name: "Person" }, { kind: "place", name: "Place" }, { kind: "faction", name: "Faction" }, { kind: "thing", name: "Thing" }, { kind: "clue", name: "Clue" }];

/** Find someone or something in the world, or make them now and fill them in later. */
export function EntityFinder({ triggerRef, entities, here, title, onClose, onPick, onCreate }: {
  triggerRef: Anchor; entities: ReadonlyMap<string, Entity>;
  /** Already linked, so not offered again. */
  here: ReadonlySet<string>; title: string;
  onClose: (restore: boolean) => void; onPick: (entity: Entity) => void; onCreate: (name: string, kind: EntityKind) => void;
}) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<EntityKind>("person");
  const [at, setAt] = useState(0);
  const said = query.trim();
  const found = useMemo(() => {
    const words = said.toLowerCase(), rank = (e: Entity) => { const n = e.name.toLowerCase(); return n.startsWith(words) ? 0 : n.split(/\s+/).some(w => w.startsWith(words)) ? 1 : n.includes(words) ? 2 : 9; };
    return [...entities.values()].filter(e => !here.has(e.id)).map(e => ({ e, r: rank(e) })).filter(x => x.r < 9).sort((a, b) => a.r - b.r || a.e.name.localeCompare(b.e.name)).slice(0, 6).map(x => x.e);
  }, [entities, here, said]);
  const canMake = !!said && ![...entities.values()].some(e => e.name.toLowerCase() === said.toLowerCase());
  const rows = found.length + (canMake ? 1 : 0), make = () => onCreate(said, kind);
  return (
    <FloatingSurface open onClose={onClose} triggerRef={triggerRef} label={title} placement="bottom" align="center" role="dialog" width={268}>
      <input className={styles.find} role="combobox" aria-expanded aria-controls="story-finder" aria-activedescendant={rows ? `story-finder-${at}` : undefined} aria-label={title} placeholder="Find or name someone" value={query} maxLength={120} autoComplete="off"
        onChange={event => { setQuery(event.target.value); setAt(0); }}
        onKeyDown={event => {
          if (event.key === "Escape") return;
          event.stopPropagation();
          if ((event.key === "ArrowDown" || event.key === "ArrowUp") && rows) { event.preventDefault(); setAt((at + (event.key === "ArrowDown" ? 1 : -1) + rows) % rows); }
          else if (event.key === "Enter") { event.preventDefault(); const hit = found[at]; if (hit) onPick(hit); else if (canMake) make(); }
        }} />
      <div id="story-finder" role="listbox" aria-label="Found" className={styles.found}>
        {found.map((e, i) => (
          <button key={e.id} id={`story-finder-${i}`} type="button" role="option" aria-selected={i === at} tabIndex={-1} onPointerEnter={() => setAt(i)} onClick={() => onPick(e)}>
            <span className={styles.who}>{e.image ? <Picture src={e.image} width={56} /> : <KindGlyph kind={e.kind} />}</span><span>{e.name}</span>
          </button>
        ))}
        {canMake ? <button id={`story-finder-${found.length}`} type="button" role="option" aria-selected={at === found.length} tabIndex={-1} onPointerEnter={() => setAt(found.length)} onClick={make}>
          <span className={styles.who} data-new><KindGlyph kind={kind} /></span><span>Create “{said}”</span>
        </button> : null}
        {!rows ? <p>{said ? "Already here." : "Nobody in this world yet. Type a name to make one."}</p> : null}
      </div>
      {canMake ? <div className={styles.kinds} role="radiogroup" aria-label="What to create">
        {KINDS.map(k => <button key={k.kind} type="button" role="radio" aria-checked={kind === k.kind} title={k.name} aria-label={k.name} onClick={() => { setKind(k.kind); setAt(found.length); }}><KindGlyph kind={k.kind} /></button>)}
      </div> : null}
    </FloatingSurface>
  );
}

/** One thing that builds if nobody acts. */
export function PressureEditor({ triggerRef, pressure, onClose, onChange, onRemove }: { triggerRef: Anchor; pressure: Pressure; onClose: (restore: boolean) => void; onChange: (pressure: Pressure) => void; onRemove: () => void }) {
  const keep = (change: Partial<Pressure>) => onChange({ ...pressure, ...change });
  const steps = (n: number) => keep({ steps: n, filled: Math.min(n, pressure.filled) });
  return (
    <FloatingSurface open onClose={onClose} triggerRef={triggerRef} label="Pressure" placement="bottom" align="start" role="dialog" width={290}>
      <div className={styles.form} onKeyDown={event => { if (event.key !== "Escape") event.stopPropagation(); if (event.key === "Enter") { event.preventDefault(); onClose(true); } }}>
        <label>What is building<input value={pressure.name} maxLength={120} onChange={event => keep({ name: event.target.value })} /></label>
        <label>If nobody stops it<input value={pressure.next} maxLength={300} placeholder="What happens next" onChange={event => keep({ next: event.target.value })} /></label>
        <div className={styles.steps}><span>Steps</span>
          <button type="button" aria-label="Fewer steps" disabled={pressure.steps <= 1} onClick={() => steps(pressure.steps - 1)}>−</button><output>{pressure.steps}</output>
          <button type="button" aria-label="More steps" disabled={pressure.steps >= 10} onClick={() => steps(pressure.steps + 1)}>+</button>
          <button type="button" className={styles.remove} onClick={onRemove}>Remove</button>
        </div>
      </div>
    </FloatingSurface>
  );
}

/** One short answer in place, such as the part someone plays. */
export function Ask({ triggerRef, label, initial = "", placeholder, onClose, onSave }: { triggerRef: Anchor; label: string; initial?: string; placeholder?: string; onClose: (restore: boolean) => void; onSave: (text: string) => void }) {
  const [text, setText] = useState(initial);
  const saved = useRef(false);
  const save = () => { if (!saved.current) { saved.current = true; if (text.trim() !== initial) onSave(text.trim()); } };
  return (
    <FloatingSurface open onClose={restore => { save(); onClose(restore); }} triggerRef={triggerRef} label={label} placement="bottom" align="start" role="dialog" width={268}>
      <div className={styles.form} onKeyDown={event => { if (event.key !== "Escape") event.stopPropagation(); if (event.key === "Enter") { event.preventDefault(); save(); onClose(true); } }}>
        <label>{label}<input value={text} maxLength={200} placeholder={placeholder} onChange={event => setText(event.target.value)} /></label>
      </div>
    </FloatingSurface>
  );
}
