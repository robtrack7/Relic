"use client";

import { useEffect, useRef, useState } from "react";

import type { Draft } from "@/lib/narrative/author";
import type { Saga } from "@/lib/narrative/model";
import type { StoryItem } from "@/lib/narrative/story-store";
import { HistoryEditor } from "./history-editor";
import { ChipPicker, DetailBar, GrowingText, Property, Stepper, saveText, type SaveState } from "./story-kit";
import type { Planning } from "./thread-editor";
import styles from "./story-carriage.module.css";

export type StoryTool = "Story" | "Threads";

/**
 * The Story carriage: an index of the campaign by arc, and one quiet editor
 * per item. Writing saves as you go; linking is chips, not checkbox lists.
 */
export function StoryEditor({ planning, saga, selected, open, onBack }: {
  planning: Planning; saga: Saga; selected: string;
  /** Opens an item here and selects it on the page. */
  open: (id: string) => void;
  onBack: () => void;
}) {
  const item = planning.items?.find(i => i.id === selected && i.state !== "retired");
  const event = planning.events.find(e => e.id === selected);
  if (event && planning.inspectEvent && planning.reviseEvent) return <div className={styles.pane}>
    <DetailBar back="Story" onBack={onBack} />
    <HistoryEditor key={event.id} event={event} close={onBack} inspectEvent={planning.inspectEvent} reviseEvent={planning.reviseEvent} />
  </div>;
  if (item) return <ItemEditor key={item.id} item={item} planning={planning} saga={saga} open={open} onBack={onBack} />;
  return <StoryIndex planning={planning} saga={saga} selected={selected} open={open} />;
}

const participantsOf = (item: StoryItem) => (item.metadata.participants ?? []) as string[];
const followsOf = (item: StoryItem) => (item.metadata.follows ?? []) as string[];
const draftOf = (item: StoryItem): Draft => ({
  id: item.id, revision: item.revision, kind: item.kind, title: item.title, summary: item.summary, storyOrder: item.storyOrder,
  arcId: item.arcId, threadIds: [...item.threadIds], participants: participantsOf(item), follows: followsOf(item)
});
const KIND: Record<StoryItem["kind"], string> = { beat: "Beat", event: "Planned event", arc: "Arc" };

function StoryIndex({ planning, saga, selected, open }: { planning: Planning; saga: Saga; selected: string; open: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const live = (planning.items ?? []).filter(i => i.state !== "retired");
  const q = query.trim().toLowerCase();
  const shown = (i: { title: string }) => !q || i.title.toLowerCase().includes(q);
  const arcs = live.filter(i => i.kind === "arc").sort((a, b) => a.storyOrder - b.storyOrder);
  const loose = live.filter(i => i.kind !== "arc" && (!i.arcId || !arcs.some(a => a.id === i.arcId)));
  const byOrder = (a: StoryItem, b: StoryItem) => a.storyOrder - b.storyOrder || a.title.localeCompare(b.title);
  const threadName = (id: string) => planning.threads.find(t => t.id === id)?.name;
  const recorded = planning.events.filter(shown);

  const row = (i: StoryItem) => <li key={i.id}>
    <button type="button" className={styles.row} aria-current={selected === i.id || undefined} onClick={() => open(i.id)}>
      <span className={styles.position} aria-label={`Position ${i.storyOrder}`}>{i.storyOrder}</span>
      <span className={styles.rowText}>
        <span className={styles.rowTitle}>{i.kind === "event" ? <EventMark /> : null}{i.title}</span>
        {i.threadIds.length || i.state !== "planned" ? <small>{[i.state === "planned" ? "" : i.state === "established" ? "Settled" : "Possible", ...i.threadIds.map(threadName)].filter(Boolean).join(" · ")}</small> : null}
      </span>
    </button>
  </li>;

  return <div className={styles.pane}>
    {live.length + planning.events.length > 8 ? <input className={styles.filter} type="search" aria-label="Find in the story" placeholder="Find a beat, event or arc"
      value={query} onChange={e => setQuery(e.target.value)} /> : null}
    {recorded.length ? <section className={styles.group} aria-label="From play">
      <h3 className={styles.groupHeading}><span>From play</span><small>Settled in Settlement</small></h3>
      <ul className={styles.rows}>{recorded.map(e => <li key={e.id}>
        <button type="button" className={styles.row} aria-current={selected === e.id || undefined} onClick={() => open(e.id)}>
          <span className={styles.position}>{e.order}</span>
          <span className={styles.rowText}><span className={styles.rowTitle}>{e.title}</span><small>Session {e.session}</small></span>
        </button>
      </li>)}</ul>
    </section> : null}
    {arcs.map(arc => {
      const beats = live.filter(i => i.arcId === arc.id && i.kind !== "arc").sort(byOrder).filter(shown);
      if (q && !beats.length && !shown(arc)) return null;
      return <section key={arc.id} className={styles.group} aria-label={arc.title}>
        <h3 className={styles.groupHeading}>
          <button type="button" aria-current={selected === arc.id || undefined} onClick={() => open(arc.id)}>{arc.title}</button>
          {beats.length ? <small>{beats.length} {beats.length === 1 ? "beat" : "beats"}</small> : null}
        </h3>
        <ul className={styles.rows}>{beats.map(row)}</ul>
        <QuickLine planning={planning} label="Add a beat" arcId={arc.id}
          next={Math.max(saga.now.order, ...beats.map(b => b.storyOrder)) + 1} onCreated={() => {}} />
      </section>;
    })}
    <section className={styles.group} aria-label={arcs.length ? "Not in an arc" : "Story"}>
      {arcs.length ? <h3 className={styles.groupHeading}><span>Not in an arc</span></h3> : null}
      <ul className={styles.rows}>{loose.sort(byOrder).filter(shown).map(row)}</ul>
      <QuickLine planning={planning} label="Add a beat" arcId={null}
        next={Math.max(saga.now.order, ...live.filter(i => i.kind !== "arc").map(b => b.storyOrder)) + 1} onCreated={() => {}} />
    </section>
    <div className={styles.indexFoot}>
      <QuickLine planning={planning} label="New arc" kind="arc" arcId={null} next={saga.now.order + 1} onCreated={open} />
    </div>
    {!live.length && !planning.events.length ? <p className={styles.lede}>Name your first beat above. Arcs gather beats into chapters; threads carry questions between them.</p> : null}
  </div>;
}

/**
 * Click, type, Enter, type the next. Stays open for rapid entry; Escape or
 * leaving an empty line closes it.
 */
function QuickLine({ planning, label, arcId, next, kind: fixed, onCreated }: {
  planning: Planning; label: string; arcId: string | null; next: number; kind?: "arc"; onCreated: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<"beat" | "event">("beat");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const offset = useRef(0);
  async function create() {
    const name = title.trim();
    if (!name || busy || !planning.saveStory) return;
    setBusy(true); setError("");
    const saved = await planning.saveStory({ kind: fixed ?? kind, title: name, summary: "", storyOrder: next + offset.current, arcId: fixed ? null : arcId,
      threadIds: [], participants: [], follows: [] }).catch(() => null);
    setBusy(false);
    if (!saved) { setError("Couldn’t save. Your words are still here."); return; }
    offset.current += 1;
    setTitle("");
    if (fixed) { setEditing(false); onCreated(saved.id); }
  }
  useEffect(() => { offset.current = 0; }, [next]);
  if (!editing) return <button type="button" className={styles.addLine} onClick={() => setEditing(true)}>
    <svg aria-hidden="true" viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M6 2v8M2 6h8" /></svg>{label}
  </button>;
  return <div className={styles.quickLine}>
    {!fixed ? <button type="button" className={styles.kindToggle} aria-label={`Kind: ${kind === "beat" ? "beat" : "planned event"}. Switch`}
      title="Switch between beat and planned event" onClick={() => setKind(k => k === "beat" ? "event" : "beat")}>
      {kind === "beat" ? <BeatMark /> : <EventMark />}
    </button> : null}
    <input autoFocus aria-label={label} placeholder={fixed ? "Name the arc" : kind === "beat" ? "What happens next?" : "Name the planned event"} value={title} disabled={busy} maxLength={180}
      onChange={e => setTitle(e.target.value)}
      onBlur={() => { if (!title.trim()) setEditing(false); }}
      onKeyDown={e => {
        if (e.key === "Enter") { e.preventDefault(); void create(); }
        else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setTitle(""); setEditing(false); }
      }} />
    {error ? <p role="alert" className={styles.inlineError}>{error}</p> : <small className={styles.quickHint}>{busy ? "Saving…" : fixed ? "Enter to create" : "Enter to add · keep typing for the next"}</small>}
  </div>;
}

function ItemEditor({ item, planning, saga, open, onBack }: { item: StoryItem; planning: Planning; saga: Saga; open: (id: string) => void; onBack: () => void }) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(item));
  const [state, setState] = useState<SaveState>("idle");
  const [error, setError] = useState("");
  const latest = useRef(draft);
  const revision = useRef(item.revision);
  const timer = useRef<number | undefined>(undefined);
  const saving = useRef(false);
  const queued = useRef(false);
  const dirty = useRef(false);

  async function flush() {
    window.clearTimeout(timer.current);
    if (!dirty.current || !planning.saveStory) return;
    const d = latest.current;
    if (!d.title.trim()) { setState("error"); setError("Give it a title to save"); return; }
    if (saving.current) { queued.current = true; return; }
    saving.current = true; dirty.current = false; setState("saving");
    try {
      const saved = await planning.saveStory({ ...d, id: item.id, revision: revision.current });
      if (saved) { revision.current = saved.revision; setState("saved"); setError(""); }
      else { dirty.current = true; setState("error"); setError("Not saved: a newer edit or a loop in Follows"); }
    } catch { dirty.current = true; setState("error"); setError("Not saved: check your connection"); }
    finally {
      saving.current = false;
      if (queued.current) { queued.current = false; void flush(); }
    }
  }
  const change = (patch: Partial<Draft>, now = false) => {
    const next = { ...latest.current, ...patch };
    latest.current = next; dirty.current = true;
    setDraft(next);
    window.clearTimeout(timer.current);
    if (now) void flush(); else timer.current = window.setTimeout(() => void flush(), 700);
  };
  // Leaving the editor keeps what was written.
  useEffect(() => () => { if (dirty.current) void flush(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(patch: { undo?: boolean; retire?: boolean }) {
    window.clearTimeout(timer.current);
    if (!planning.saveStory) return;
    setState("saving");
    const saved = await planning.saveStory({ ...latest.current, ...patch, id: item.id, revision: revision.current }).catch(() => null);
    if (!saved) { setState("error"); setError(patch.retire ? "Can’t archive while other items follow it" : "Nothing to undo"); return; }
    dirty.current = false;
    if (patch.retire) { onBack(); return; }
    revision.current = saved.revision;
    const restored = draftOf(saved);
    latest.current = restored; setDraft(restored); setState("saved");
  }

  const items = (planning.items ?? []).filter(i => i.id !== item.id && i.state !== "retired");
  const arcs = items.filter(i => i.kind === "arc");
  const people = saga.objects.filter(o => ["character", "place", "faction"].includes(o.family)).map(o => ({ id: o.id, name: o.name, meta: o.family }));
  const minOrder = item.storyOrder > saga.now.order ? saga.now.order + 1 : undefined;
  const isArc = draft.kind === "arc";

  return <div className={styles.pane}>
    <DetailBar back="Story" onBack={() => { void flush(); onBack(); }} status={saveText(state, error)} />
    <article className={styles.editor} aria-label={`Edit ${KIND[draft.kind].toLowerCase()}`}>
      <p className={styles.kindLine}>{KIND[draft.kind]}{item.state !== "planned" ? ` · ${item.state === "established" ? "Settled" : item.state}` : ""}</p>
      <GrowingText className={styles.titleField} aria-label="Title" maxLength={180} value={draft.title} placeholder="Untitled"
        onChange={e => change({ title: e.target.value.replace(/\n/g, " ") })} onBlur={() => void flush()}
        onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); (e.currentTarget.parentElement?.querySelector("[data-prose]") as HTMLElement | null)?.focus(); } }} />
      <GrowingText data-prose className={styles.prose} aria-label={isArc ? "What this arc is about" : "What happens"} maxLength={12000} value={draft.summary}
        placeholder={isArc ? "What is this arc about? What question does it ask?" : "What happens? Who wants what, and what stands in the way?"}
        onChange={e => change({ summary: e.target.value })} onBlur={() => void flush()} />

      <div className={styles.properties}>
        {!isArc ? <>
          <Property label="Position" hint={`Now is ${saga.now.order}`}>
            <Stepper label="Story position" value={draft.storyOrder} min={minOrder} onChange={n => change({ storyOrder: n })} />
          </Property>
          <Property label="Arc">
            <select className={styles.select} aria-label="Arc" value={draft.arcId ?? ""} onChange={e => change({ arcId: e.target.value || null }, true)}>
              <option value="">Not in an arc</option>
              {arcs.map(a => <option key={a.id} value={a.id}>{a.title}</option>)}
            </select>
          </Property>
          <Property label="Threads">
            <ChipPicker label="Threads" empty="Add to a thread" value={draft.threadIds} onChange={v => change({ threadIds: v }, true)}
              choices={planning.threads.map(t => ({ id: t.id, name: t.name }))} />
          </Property>
          <Property label="Cast">
            <ChipPicker label="People and places" empty="Add people or places" value={draft.participants} onChange={v => change({ participants: v }, true)}
              choices={people} onCreate={planning.createCharacter ? name => planning.createCharacter!(name) : undefined} createLabel={name => `New NPC “${name}”`} />
          </Property>
          <Property label="Follows">
            <ChipPicker label="Follows" empty="Comes after…" value={draft.follows} onChange={v => change({ follows: v }, true)}
              choices={items.filter(i => i.kind !== "arc").sort((a, b) => a.storyOrder - b.storyOrder).map(i => ({ id: i.id, name: i.title, meta: String(i.storyOrder) }))} />
          </Property>
        </> : <ArcBeats arc={item} planning={planning} saga={saga} open={open} />}
      </div>
    </article>
    <div className={styles.editorFoot}>
      <button type="button" onClick={() => void act({ undo: true })}>Undo last change</button>
      <button type="button" data-destructive onClick={() => void act({ retire: true })}>Archive</button>
    </div>
  </div>;
}

function ArcBeats({ arc, planning, saga, open }: { arc: StoryItem; planning: Planning; saga: Saga; open: (id: string) => void }) {
  const beats = (planning.items ?? []).filter(i => i.arcId === arc.id && i.state !== "retired").sort((a, b) => a.storyOrder - b.storyOrder);
  return <section className={styles.arcBeats} aria-label={`Beats in ${arc.title}`}>
    <h3>In this arc</h3>
    {beats.length ? <ul className={styles.rows}>{beats.map(b => <li key={b.id}>
      <button type="button" className={styles.row} onClick={() => open(b.id)}>
        <span className={styles.position}>{b.storyOrder}</span>
        <span className={styles.rowText}><span className={styles.rowTitle}>{b.kind === "event" ? <EventMark /> : null}{b.title}</span></span>
      </button>
    </li>)}</ul> : null}
    <QuickLine planning={planning} label="Add a beat" arcId={arc.id} next={Math.max(saga.now.order, ...beats.map(b => b.storyOrder)) + 1} onCreated={() => {}} />
  </section>;
}

function BeatMark() {
  return <svg aria-hidden="true" viewBox="0 0 12 12" width="12" height="12"><circle cx="6" cy="6" r="3" fill="currentColor" /></svg>;
}
function EventMark() {
  return <svg aria-hidden="true" className={styles.eventMark} viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.25"><circle cx="6" cy="6" r="4.5" /><circle cx="6" cy="6" r="1.5" fill="currentColor" stroke="none" /></svg>;
}

