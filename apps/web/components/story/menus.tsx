"use client";
import { useMemo, useRef, useState } from "react";
import { FloatingSurface } from "@/components/ui/floating-surface";
import { PIECES } from "@/lib/story/actions";
import type { Entity, EntityKind, Pressure } from "@/lib/story/model";
import type { OfferedTie } from "@/lib/story/ties";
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

/** Search cards in the world, or make them now with a line about them. */
export function EntityFinder({ triggerRef, entities, here, title, onClose, onPick, onCreate }: {
  triggerRef: Anchor; entities: ReadonlyMap<string, Entity>;
  /** Already linked, so not offered again. */
  here: ReadonlySet<string>; title: string;
  onClose: (restore: boolean) => void; onPick: (entity: Entity) => void; onCreate: (name: string, kind: EntityKind, line?: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [making, setMaking] = useState<EntityKind | null>(null);
  /** Narrows what is found to one kind. */
  const [only, setOnly] = useState<EntityKind | null>(null);
  const [line, setLine] = useState("");
  const [at, setAt] = useState(0);
  const lineField = useRef<HTMLInputElement>(null), search = useRef<HTMLInputElement>(null);
  const said = query.trim();
  const found = useMemo(() => {
    const words = said.toLowerCase(), rank = (e: Entity) => { const n = e.name.toLowerCase(); return n.startsWith(words) ? 0 : n.split(/\s+/).some(w => w.startsWith(words)) ? 1 : n.includes(words) ? 2 : 9; };
    return [...entities.values()].filter(e => !here.has(e.id) && (!only || e.kind === only)).map(e => ({ e, r: rank(e) })).filter(x => x.r < 9).sort((a, b) => a.r - b.r || a.e.name.localeCompare(b.e.name)).slice(0, 6).map(x => x.e);
  }, [entities, here, only, said]);
  const taken = [...entities.values()].find(e => e.name.toLowerCase() === said.toLowerCase());
  const make = () => { if (making && said && !taken) onCreate(said, making, line.trim() || undefined); };

  if (making) return (
    <FloatingSurface open onClose={onClose} triggerRef={triggerRef} label={`New ${KIND_NAMES[making].toLowerCase()}`} placement="bottom" align="center" role="dialog" width={300}>
      <form className={styles.form} onSubmit={event => { event.preventDefault(); make(); }} onKeyDown={event => { if (event.key !== "Escape") event.stopPropagation(); }}>
        <Kinds chosen={making} onChoose={setMaking} />
        <label>Name<input autoFocus={!said} value={query} maxLength={120} autoComplete="off" placeholder={NAMED[making]} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === "Enter" && !line) { event.preventDefault(); lineField.current?.focus(); } }} /></label>
        <label>One line (optional)<input ref={lineField} autoFocus={!!said} value={line} maxLength={300} autoComplete="off" onChange={event => setLine(event.target.value)} /></label>
        {taken ? <p className={styles.taken} role="status">{here.has(taken.id) ? `${taken.name} is already here.` : `${taken.name} already exists.`}</p> : null}
        <div className={styles.answers}>
          <button type="button" onClick={() => setMaking(null)}>Back</button>
          {taken && !here.has(taken.id) ? <button type="button" data-primary onClick={() => onPick(taken)}>Use {taken.name}</button> : <button type="submit" data-primary disabled={!said || !!taken}>Create</button>}
        </div>
      </form>
    </FloatingSurface>
  );
  return (
    <FloatingSurface open onClose={onClose} triggerRef={triggerRef} label={title} placement="bottom" align="center" role="dialog" width={300}>
      <input ref={search} className={styles.find} role="combobox" aria-expanded aria-controls="story-finder" aria-activedescendant={found.length ? `story-finder-${at}` : undefined} aria-label={title} placeholder="Search cards" value={query} maxLength={120} autoComplete="off"
        onChange={event => { setQuery(event.target.value); setAt(0); }}
        onKeyDown={event => {
          if (event.key === "Escape" || event.key === "Tab") return;
          event.stopPropagation();
          if ((event.key === "ArrowDown" || event.key === "ArrowUp") && found.length) { event.preventDefault(); setAt((at + (event.key === "ArrowDown" ? 1 : -1) + found.length) % found.length); }
          else if (event.key === "Enter") { event.preventDefault(); const hit = found[at]; if (hit) onPick(hit); else if (said && !taken) setMaking(only ?? "person"); }
        }} />
      <div className={styles.kinds} data-filter role="group" aria-label="Show only">
        {KINDS.map(k => <button key={k.kind} type="button" aria-pressed={only === k.kind} aria-label={k.name} onClick={() => { setOnly(only === k.kind ? null : k.kind); setAt(0); search.current?.focus(); }}><KindGlyph kind={k.kind} /><span>{k.name}</span></button>)}
      </div>
      <div id="story-finder" role="listbox" aria-label="Found" className={styles.found}>
        {found.map((e, i) => (
          <button key={e.id} id={`story-finder-${i}`} type="button" role="option" aria-selected={i === at} tabIndex={-1} onPointerEnter={() => setAt(i)} onClick={() => onPick(e)}>
            <span className={styles.mark}>{e.image ? <Picture src={e.image} width={56} /> : <KindGlyph kind={e.kind} />}</span><span>{e.name}</span>
          </button>
        ))}
        {!found.length ? <p>{taken && here.has(taken.id) ? "Already here." : said ? `No ${only ? `${KIND_NAMES[only].toLowerCase()} ` : ""}matches for “${said}”` : only ? `No ${only === "person" ? "people" : `${KIND_NAMES[only].toLowerCase()}s`} yet` : "No cards yet"}</p> : null}
      </div>
      <div className={styles.fresh}>
        <button type="button" onClick={() => { if (taken) setQuery(""); setMaking(only ?? "person"); }}><span aria-hidden="true">+</span>New {only ? KIND_NAMES[only].toLowerCase() : "card"}{said && !taken ? <> “{said}”</> : null}</button>
      </div>
    </FloatingSurface>
  );
}

const KIND_NAMES = Object.fromEntries(KINDS.map(k => [k.kind, k.name])) as Record<EntityKind, string>;
const NAMED: Record<EntityKind, string> = { person: "Name", place: "Where is it?", faction: "Name", thing: "Name", clue: "Name" };
const Kinds = ({ chosen, onChoose }: { chosen: EntityKind; onChoose: (kind: EntityKind) => void }) => <div className={styles.kinds} role="radiogroup" aria-label="Kind">
  {KINDS.map(k => <button key={k.kind} type="button" role="radio" aria-checked={chosen === k.kind} onClick={() => onChoose(k.kind)}><KindGlyph kind={k.kind} /><span>{k.name}</span></button>)}
</div>;

/** Someone new is in the Library and in the scene. The Desk and their connections are the GM's to say. */
export function Newcomer({ triggerRef, made, ties, entities, onClose, onSettle }: {
  triggerRef: Anchor; made: Entity; ties: readonly OfferedTie[]; entities: ReadonlyMap<string, Entity>;
  onClose: (restore: boolean) => void; onSettle: (desk: boolean, ties: readonly OfferedTie[]) => Promise<void>;
}) {
  const [desk, setDesk] = useState(true);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set(ties.filter(t => t.likely).map(t => t.id)));
  const [busy, setBusy] = useState(false);
  const name = (id: string) => id === made.id ? made.name : entities.get(id)?.name ?? "";
  const kept = ties.filter(t => chosen.has(t.id));
  return (
    <FloatingSurface open onClose={onClose} triggerRef={triggerRef} label={`${made.name} is in the Library`} placement="bottom" align="center" role="dialog" width={320}>
      <form className={styles.form} onKeyDown={event => { if (event.key !== "Escape") event.stopPropagation(); }} onSubmit={async event => { event.preventDefault(); setBusy(true); await onSettle(desk, kept); setBusy(false); }}>
        <p className={styles.made}><span className={styles.mark}><KindGlyph kind={made.kind} /></span><span><strong>{made.name}</strong><small>Saved</small></span></p>
        {/* With nothing to connect, the button is the whole question. */}
        {ties.length ? <div className={styles.ticks}>
          <label><input type="checkbox" checked={desk} onChange={event => setDesk(event.target.checked)} /><span>Add to Desk</span></label>
          <p>Connect</p>
          {ties.map(t => <label key={t.id}><input type="checkbox" checked={chosen.has(t.id)} onChange={() => setChosen(was => { const next = new Set(was); if (!next.delete(t.id)) next.add(t.id); return next; })} /><span>{name(t.from)} <em>{t.says}</em> {name(t.to)}</span></label>)}
        </div> : null}
        <div className={styles.answers}>
          <button type="button" onClick={() => onClose(true)}>Not now</button>
          <button type="submit" data-primary autoFocus disabled={busy || (!desk && !kept.length)}>{busy ? "Saving…" : !ties.length ? "Add to Desk" : desk ? "Add" : "Connect"}</button>
        </div>
      </form>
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
        <label>Name<input value={pressure.name} maxLength={120} onChange={event => keep({ name: event.target.value })} /></label>
        <label>If it fills<input value={pressure.next} maxLength={300} placeholder="What happens next" onChange={event => keep({ next: event.target.value })} /></label>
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
