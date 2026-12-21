"use client";

import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";

import { mechanicTemplates } from "@/app/mechanic-template-actions";
import { EncounterReferenceSheet } from "@/components/desk/encounter-reference-sheet";
import { MechanicsStatBlock } from "@/components/entities/mechanics-stat-block";
import { Glyph } from "@/components/ui/glyph";
import {
  addItem, addModule, canSummarise, editModule, MODULE_PALETTE, moveModule, removeItem, removeModule, renameItem, sampleProfile, SUMMARY_LIMIT, withModules,
  type MechanicTemplateRecord, type ModuleKind, type ModuleWidth
} from "@/lib/mechanics/modules";
import { MECHANICS_TEMPLATES } from "@/lib/mechanics/templates";
import type { TemplateCommand } from "@/lib/mechanics/template-store";
import { encounterReference } from "@/lib/world/encounter-reference";
import { richText, type MechanicsProfile } from "@/lib/world/entity-document";
import styles from "./template-builder.module.css";

type Draft = { id: string; version: number | null; name: string; profile: MechanicsProfile };
type Preview = "summary" | "focus" | "encounter";

const newId = () => crypto.randomUUID();
const BLANK: MechanicsProfile = { schemaVersion: 1, system: "", variant: "general", fields: [], resources: [], features: [], equipment: [], notes: richText(""), modules: [] };
const WIDTHS: readonly (readonly [ModuleWidth, string])[] = [["full", "Full"], ["half", "Half"], ["third", "Third"]];
const PREVIEWS: readonly (readonly [Preview, string])[] = [["summary", "Card"], ["focus", "Focus"], ["encounter", "Encounter"]];
const ROLES: readonly (readonly [MechanicsProfile["variant"], string])[] = [["general", "Any"], ["pc", "Player character"], ["npc", "NPC"], ["adversary", "Adversary"]];
const kindLabel = (kind: string) => kind === "fields" ? "Field group" : MODULE_PALETTE.find(item => item.kind === kind)?.label ?? kind;

/** Settings › Stat block templates (MEC-004). A constrained grid: no free placement, custom styles or code. */
export function TemplateBuilder({ world, initial }: { world: string; initial: readonly MechanicTemplateRecord[] }) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; problem?: boolean } | null>(null);
  const [asking, setAsking] = useState<"leave" | "delete" | null>(null);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const open = (next: Draft, changed = false) => { setDraft(next); setDirty(changed); setNote(null); setAsking(null); };
  const send = async (command: TemplateCommand) => {
    setBusy(true); setNote(null);
    try {
      const result = await mechanicTemplates(world, command);
      if ("error" in result) { setNote({ text: result.error, problem: true }); return null; }
      setSaved(result.data);
      return result.data;
    } catch {
      setNote({ text: "Could not reach Relic. Your changes are still here; try again.", problem: true });
      return null;
    } finally { setBusy(false); }
  };
  const save = async () => {
    if (!draft) return;
    const all = await send({ type: "save", id: draft.id, version: draft.version, name: draft.name, profile: draft.profile });
    const kept = all?.find(item => item.id === draft.id);
    if (kept) { setDraft({ ...draft, name: kept.name, version: kept.version }); setDirty(false); setNote({ text: "Template saved." }); }
  };
  const remove = async () => {
    if (!draft || draft.version === null) return;
    if (await send({ type: "remove", id: draft.id, version: draft.version })) { setDraft(null); setDirty(false); setNote({ text: `Deleted ${draft.name}. Sheets that used it are unchanged.` }); }
    setAsking(null);
  };

  if (!draft) return <main className={styles.page}>
    <header className={styles.top}><a href="/">← Desk</a><h1>Stat block templates</h1>
      <p>Lay out a stat block once, then use it on any sheet. A sheet keeps its own copy, so editing or deleting a template never changes a character.</p></header>
    {note ? <p className={styles.note} role={note.problem ? "alert" : "status"} data-problem={note.problem || undefined}>{note.text}</p> : null}
    <section aria-labelledby="own-templates"><h2 id="own-templates">Your templates</h2>
      {saved.length ? <ul className={styles.list}>{saved.map(item => <li key={item.id}>
        <span><strong>{item.name}</strong><small>{[item.profile.system, ROLES.find(([value]) => value === item.profile.variant && value !== "general")?.[1]].filter(Boolean).join(" · ") || "Any system"}</small></span>
        <button type="button" aria-label={`Edit ${item.name}`} onClick={() => open({ ...item, profile: withModules(item.profile, newId) })}>Edit</button>
      </li>)}</ul> : <p className={styles.quiet}>None yet. Start from one below, or from a blank grid.</p>}
    </section>
    <section aria-labelledby="new-template"><h2 id="new-template">Start a new one</h2>
      <ul className={styles.list}>
        <li><span><strong>Blank grid</strong><small>Add every field yourself</small></span><button type="button" aria-label="Start from a blank grid" onClick={() => open({ id: newId(), version: null, name: "", profile: BLANK })}>Start</button></li>
        {MECHANICS_TEMPLATES.map(item => <li key={item.id}><span><strong>{item.name}</strong><small>{item.description}</small></span>
          <button type="button" aria-label={`Customize a copy of ${item.name}`} onClick={() => open({ id: newId(), version: null, name: `${item.name} copy`, profile: withModules(item.profile, newId) }, true)}>Customize a copy</button></li>)}
      </ul>
    </section>
  </main>;

  const change = (patch: Partial<Pick<Draft, "name" | "profile">>) => { setDraft({ ...draft, ...patch }); setDirty(true); setNote(null); };
  return <main className={styles.workspace}>
    <header className={styles.bar}>
      <button type="button" className={styles.back} onClick={() => dirty ? setAsking("leave") : setDraft(null)}>← All templates</button>
      <label>Name<input value={draft.name} maxLength={120} placeholder="Name this template" autoFocus={!draft.name} onChange={event => change({ name: event.target.value })}/></label>
      <label>System<input value={draft.profile.system} maxLength={120} placeholder="Any system" onChange={event => change({ profile: { ...draft.profile, system: event.target.value } })}/></label>
      <label>For<select value={draft.profile.variant} onChange={event => change({ profile: { ...draft.profile, variant: event.target.value as MechanicsProfile["variant"] } })}>{ROLES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <span className={styles.actions}>
        {draft.version !== null ? <button type="button" onClick={() => setAsking("delete")}>Delete</button> : null}
        <button type="button" className={styles.primary} disabled={busy || !dirty || !draft.name.trim()} title={draft.name.trim() ? undefined : "Name the template to save it"} onClick={() => void save()}>{busy ? "Saving…" : "Save template"}</button>
      </span>
    </header>
    {asking ? <div className={styles.ask} role="alertdialog" aria-label={asking === "leave" ? "Leave without saving?" : "Delete this template?"}>
      <span>{asking === "leave" ? "This template has changes you haven't saved." : `Delete “${draft.name}”? This can't be undone. Sheets that used it are unchanged.`}</span>
      <button type="button" autoFocus onClick={() => setAsking(null)}>{asking === "leave" ? "Keep editing" : "Keep it"}</button>
      <button type="button" disabled={busy} onClick={() => { if (asking === "delete") void remove(); else { setDraft(null); setDirty(false); setAsking(null); } }}>{asking === "leave" ? "Discard changes" : "Delete template"}</button>
    </div> : note ? <p className={styles.note} role={note.problem ? "alert" : "status"} data-problem={note.problem || undefined}>{note.text}</p> : null}
    <Editor profile={draft.profile} onChange={profile => change({ profile })}/>
  </main>;
}

function Editor({ profile, onChange }: { profile: MechanicsProfile; onChange: (next: MechanicsProfile) => void }) {
  const modules = profile.modules ?? [];
  const [selectedId, setSelected] = useState<string | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const dragged = useRef<{ kind: ModuleKind } | { id: string } | null>(null);
  const grid = useRef<HTMLOListElement>(null);
  const selected = modules.find(module => module.id === selectedId) ?? null;
  const add = (kind: ModuleKind, at?: number) => {
    const next = addModule(profile, kind, newId, at);
    onChange(next);
    setSelected(next.modules!.find(module => !modules.some(item => item.id === module.id))!.id);
  };
  const shift = (id: string, delta: number) => {
    onChange(moveModule(profile, id, modules.findIndex(item => item.id === id) + delta));
    requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>(`[data-module="${id}"] > button`)?.focus());
  };
  const drop = (event: DragEvent, at: number) => {
    event.preventDefault();
    const held = dragged.current;
    dragged.current = null; setOver(null);
    if (!held) return;
    if ("kind" in held) { add(held.kind, at); return; }
    const from = modules.findIndex(item => item.id === held.id);
    onChange(moveModule(profile, held.id, from < at ? at - 1 : at));
  };
  const hover = (event: DragEvent, at: number) => { if (dragged.current) { event.preventDefault(); setOver(at); } };
  const end = () => { dragged.current = null; setOver(null); };

  return <div className={styles.panes}>
    <section className={styles.palette} aria-label="Add to the grid">
      <h2>Add</h2>
      <ul>{MODULE_PALETTE.map(item => <li key={item.kind}><button type="button" draggable onDragStart={event => { dragged.current = { kind: item.kind }; event.dataTransfer.effectAllowed = "copy"; event.dataTransfer.setData("text/plain", item.label); }} onDragEnd={end} onClick={() => add(item.kind)}>
        <strong>{item.label}</strong><small>{item.hint}</small></button></li>)}</ul>
    </section>

    <section className={styles.gridPane} aria-label="Layout">
      <h2>Layout</h2>
      {modules.length ? <ol ref={grid} className={styles.grid} onDragOver={event => hover(event, modules.length)} onDrop={event => drop(event, over ?? modules.length)}>
        {modules.map((module, index) => <li key={module.id} data-module={module.id} data-width={module.width} data-over={over === index || undefined}
          onDragOver={event => { event.stopPropagation(); hover(event, index); }} onDrop={event => { event.stopPropagation(); drop(event, index); }}>
          <button type="button" aria-pressed={selectedId === module.id} draggable
            onDragStart={event => { dragged.current = { id: module.id }; event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", module.label); }} onDragEnd={end}
            onClick={() => setSelected(module.id)}
            onKeyDown={event => {
              if (event.altKey && ["ArrowUp", "ArrowLeft"].includes(event.key)) { event.preventDefault(); shift(module.id, -1); }
              else if (event.altKey && ["ArrowDown", "ArrowRight"].includes(event.key)) { event.preventDefault(); shift(module.id, 1); }
            }}>
            <span>{module.label || "Unnamed"}</span><small>{kindLabel(module.kind)}{module.items.length > 1 ? ` · ${module.items.length}` : ""}{module.summary ? " · on card" : ""}</small>
          </button>
        </li>)}
      </ol> : <div className={styles.emptyGrid} data-over={over !== null || undefined} onDragOver={event => hover(event, 0)} onDrop={event => drop(event, 0)}><p>Choose a field on the left, or drag one here.</p></div>}

      {selected ? <div className={styles.inspector} role="group" aria-label={`${selected.label || "Unnamed"} settings`}>
        <label>Name<input value={selected.label} maxLength={120} onChange={event => onChange(editModule(profile, selected.id, { label: event.target.value }))}/></label>
        <fieldset><legend>Width</legend>{WIDTHS.map(([width, label]) => <label key={width}><input type="radio" name="module-width" checked={selected.width === width} onChange={() => onChange(editModule(profile, selected.id, { width }))}/><span>{label}</span></label>)}</fieldset>
        <div className={styles.order}>
          <button type="button" disabled={modules[0]?.id === selected.id} onClick={() => onChange(moveModule(profile, selected.id, modules.indexOf(selected) - 1))}>Move earlier</button>
          <button type="button" disabled={modules.at(-1)?.id === selected.id} onClick={() => onChange(moveModule(profile, selected.id, modules.indexOf(selected) + 1))}>Move later</button>
          <button type="button" onClick={() => { onChange(removeModule(profile, selected.id)); setSelected(null); }}>Remove</button>
        </div>
        {canSummarise(selected) ? <SummaryChoice checked={selected.summary === true} full={modules.filter(item => item.summary).length >= SUMMARY_LIMIT} onChange={summary => onChange(editModule(profile, selected.id, { summary }))}/> : null}
        {selected.kind === "abilities" || selected.kind === "fields" ? <fieldset className={styles.items}><legend>{selected.kind === "abilities" ? "Abilities" : "Fields"}</legend>
          {selected.items.map(itemId => { const field = profile.fields.find(item => item.id === itemId); return field ? <span key={itemId}>
            <input aria-label={selected.kind === "abilities" ? "Ability name" : "Field name"} value={field.label} maxLength={120} onChange={event => onChange(renameItem(profile, itemId, event.target.value))}/>
            <button type="button" aria-label={`Remove ${field.label || "unnamed"}`} disabled={selected.items.length === 1} onClick={() => onChange(removeItem(profile, selected.id, itemId))}><Glyph name="close" size={14}/></button></span> : null; })}
          <button type="button" disabled={selected.kind === "abilities" && selected.items.length >= 8} onClick={() => onChange(addItem(profile, selected.id, newId))}>{selected.kind === "abilities" ? "Add ability" : "Add field"}</button>
        </fieldset> : null}
      </div> : modules.length ? <p className={styles.quiet}>Choose a section to rename it or change its width. Drag to reorder, or press Alt with an arrow key.</p> : null}
    </section>

    <TemplatePreview profile={profile}/>
  </div>;
}

function SummaryChoice({ checked, full, onChange }: { checked: boolean; full: boolean; onChange: (summary: boolean) => void }) {
  return <label className={styles.check}><input type="checkbox" checked={checked} disabled={full && !checked} onChange={event => onChange(event.target.checked)}/><span>Show on the card<small>{full && !checked ? `The card already shows ${SUMMARY_LIMIT}. Turn one off first.` : `Up to ${SUMMARY_LIMIT} values`}</small></span></label>;
}

function TemplatePreview({ profile }: { profile: MechanicsProfile }) {
  const [mode, setMode] = useState<Preview>("focus");
  const sample = useMemo(() => sampleProfile(profile), [profile]);
  const reference = useMemo(() => encounterReference(sample, null), [sample]);
  const bare = !reference.vitals.length && !reference.hp && !reference.turn.length && !reference.defences;
  return <section className={styles.preview} aria-label="Preview">
    <h2>Preview <small>with example values</small></h2>
    <div className={styles.modes} role="group" aria-label="Preview as">{PREVIEWS.map(([value, label]) => <button key={value} type="button" aria-pressed={mode === value} onClick={() => setMode(value)}>{label}</button>)}</div>
    <div className={styles.sheet} data-mode={mode}>
      <h3>Drowned Bellringer</h3>
      {mode === "encounter"
        ? bare ? <p className={styles.quiet}>An encounter shows fields named Armor class, Speed, Initiative and Hit points, and an action list named Actions.</p> : <EncounterReferenceSheet reference={reference} hp={reference.hp}/>
        : <MechanicsStatBlock profile={sample} depth={mode === "summary" ? "card" : "focus"}/>}
    </div>
  </section>;
}
