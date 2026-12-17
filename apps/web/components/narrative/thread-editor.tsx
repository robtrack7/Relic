"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { StoryBeat } from "@/lib/narrative/model";
import type { ThreadPlan, ThreadRecord } from "@/lib/narrative/thread-plan";
import { DetailBar, GrowingText, Property, Stepper, saveText, type SaveState } from "./story-kit";
import styles from "./story-carriage.module.css";

export type Planning = {
  inspectEvent?:typeof import("@/app/narrative/actions").inspectEvent;
  reviseEvent?:typeof import("@/app/narrative/actions").reviseEvent;
  source?:string;
  items?:import("@/lib/narrative/story-store").StoryItem[];
  saveStory?:(draft:import("@/lib/narrative/author").Draft)=>Promise<import("@/lib/narrative/story-store").StoryItem|null>;
  threads: ThreadRecord[];
  events: StoryBeat[];
  create: (name: string) => Promise<boolean>;
  createCharacter?: (name: string) => Promise<string | null>;
  save: (id: string, revision: number, plan: ThreadPlan) => Promise<boolean>;
};

const PRESSURES = [
  { id: "auto", label: "Auto" }, { id: "active", label: "Active" }, { id: "escalating", label: "Escalating" },
  { id: "dormant", label: "Dormant" }, { id: "resolved", label: "Resolved" }
] as const;

/** Threads: the open questions of the campaign, and what could follow from them. */
export function ThreadEditor({ planning, onPick }: { planning: Planning; onPick?: (id: string) => void }) {
  const [selected, select] = useState(planning.source?.includes("/") ? planning.source.split("/")[0]! : "");
  useEffect(() => { if (planning.source?.includes("/")) select(planning.source.split("/")[0]!); }, [planning.source]);
  const thread = planning.threads.find(t => t.id === selected);
  const choose = (id: string) => { select(id); onPick?.(id); };
  return <section className={styles.pane} aria-label="Story threads">
    {thread ? <ThreadDetail key={thread.id} thread={thread} events={planning.events} save={planning.save} onBack={() => choose("")} />
      : <ThreadList planning={planning} onOpen={choose} />}
  </section>;
}

function ThreadList({ planning, onOpen }: { planning: Planning; onOpen: (id: string) => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function create() {
    const value = name.trim();
    if (!value || busy) return;
    setBusy(true); setError("");
    const ok = await planning.create(value).catch(() => false);
    setBusy(false);
    if (ok) setName(""); else setError("Couldn’t create the thread. Your words are still here.");
  }
  return <>
    <div className={styles.quickLine} data-standing>
      <input aria-label="New thread" placeholder="New thread: what’s at stake?" value={name} maxLength={120} disabled={busy}
        onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); void create(); } }} />
      {error ? <p role="alert" className={styles.inlineError}>{error}</p> : <small className={styles.quickHint}>{busy ? "Saving…" : "Enter to create"}</small>}
    </div>
    {planning.threads.length ? <ul className={styles.rows}>
      {planning.threads.map(t => {
        const pressure = t.plan.override === "auto" ? "Auto" : PRESSURES.find(p => p.id === t.plan.override)?.label;
        const count = t.plan.branches.length;
        return <li key={t.id}><button type="button" className={styles.row} onClick={() => onOpen(t.id)}>
          <span className={styles.rowText}>
            <span className={styles.threadName}>{t.name}</span>
            {t.plan.question ? <span className={styles.question}>{t.plan.question}</span> : null}
            <small>{[pressure, count ? `${count} ${count === 1 ? "consequence" : "consequences"}` : "No consequences yet"].join(" · ")}</small>
          </span>
        </button></li>;
      })}
    </ul> : <p className={styles.lede}>A thread carries an open question through the campaign: a feud, a debt, a secret. Name one above.</p>}
  </>;
}

type Branch = ThreadPlan["branches"][number];

function ThreadDetail({ thread, events, save, onBack }: {
  thread: ThreadRecord; events: StoryBeat[]; save: Planning["save"]; onBack: () => void;
}) {
  const [plan, setPlan] = useState<ThreadPlan>(() => ({ ...thread.plan, evidence: thread.plan.evidence.filter(id => events.some(e => e.id === id)) }));
  const [state, setState] = useState<SaveState>("idle");
  const [error, setError] = useState("");
  const [focusId, setFocusId] = useState<string | null>(null);
  const latest = useRef(plan);
  const revision = useRef(thread.revision);
  const timer = useRef<number | undefined>(undefined);
  const saving = useRef(false);
  const queued = useRef(false);
  const dirty = useRef(false);

  // Untitled consequences are drafts on this screen; they are saved once named.
  const storable = (p: ThreadPlan): ThreadPlan => {
    const named = new Set(p.branches.filter(b => b.title.trim()).map(b => b.id));
    return { ...p, branches: p.branches.filter(b => named.has(b.id) && (b.from === "now" || named.has(b.from))).map(b => ({ ...b, title: b.title.trim() })) };
  };
  async function flush() {
    window.clearTimeout(timer.current);
    if (!dirty.current) return;
    if (saving.current) { queued.current = true; return; }
    saving.current = true; dirty.current = false; setState("saving");
    try {
      if (await save(thread.id, revision.current, storable(latest.current))) { revision.current += 1; setState("saved"); setError(""); }
      else { setState("error"); setError("Not saved: this thread changed elsewhere. Reload"); }
    } catch { dirty.current = true; setState("error"); setError("Not saved: check your connection"); }
    finally { saving.current = false; if (queued.current) { queued.current = false; void flush(); } }
  }
  const change = (patch: Partial<ThreadPlan>, now = false) => {
    const next = { ...latest.current, ...patch };
    latest.current = next; dirty.current = true; setPlan(next);
    window.clearTimeout(timer.current);
    if (now) void flush(); else timer.current = window.setTimeout(() => void flush(), 700);
  };
  useEffect(() => () => { if (dirty.current) void flush(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const branch = (id: string, patch: Partial<Branch>, now = false) =>
    change({ branches: latest.current.branches.map(b => b.id === id ? { ...b, ...patch } : b) }, now);
  const add = (from: string) => {
    const id = crypto.randomUUID();
    change({ branches: [...latest.current.branches, { id, title: "", from, carried: false }] });
    setFocusId(id);
  };
  const remove = (id: string) => change({ branches: latest.current.branches.filter(b => b.id !== id) }, true);
  const children = (from: string) => plan.branches.filter(b => b.from === from);

  const tree = (from: string, depth: number): ReactNode => children(from).map(b => <li key={b.id} style={{ ["--depth" as string]: depth }}>
    <div className={styles.branch}>
      <span className={styles.branchMark} aria-hidden="true" />
      <GrowingText autoFocus={focusId === b.id} aria-label="Consequence" className={styles.branchTitle} value={b.title} maxLength={180}
        placeholder="What could happen?" onChange={e => branch(b.id, { title: e.target.value.replace(/\n/g, " ") })}
        onBlur={() => { if (!b.title.trim() && !children(b.id).length) remove(b.id); else void flush(); }}
        onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); if (b.title.trim()) add(b.from); } }} />
      <span className={styles.branchTools}>
        <button type="button" aria-pressed={b.carried} title={b.carried ? "Planned in the Weave" : "Plan in the Weave"} className={styles.carry}
          onClick={() => branch(b.id, { carried: !b.carried }, true)} disabled={!b.title.trim()}>{b.carried ? "In the Weave" : "Plan in Weave"}</button>
        <button type="button" aria-label={`Add what follows ${b.title || "this"}`} title="Add what follows" className={styles.iconButton} disabled={!b.title.trim()} onClick={() => add(b.id)}>
          <svg aria-hidden="true" viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M6 2v8M2 6h8" /></svg>
        </button>
        <button type="button" aria-label={`Remove ${b.title || "this consequence"}`} title={children(b.id).length ? "Remove what follows first" : "Remove"} className={styles.iconButton}
          disabled={children(b.id).length > 0} onClick={() => remove(b.id)}>
          <svg aria-hidden="true" viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="m3 3 6 6M9 3 3 9" /></svg>
        </button>
      </span>
    </div>
    {children(b.id).length ? <ul className={styles.tree}>{tree(b.id, depth + 1)}</ul> : null}
  </li>);

  return <>
    <DetailBar back="Threads" onBack={() => { void flush(); onBack(); }} status={saveText(state, error)} />
    <article className={styles.editor} aria-label={`Plan ${thread.name}`}>
      <p className={styles.kindLine}>Thread</p>
      <h2 className={styles.titleStatic}>{thread.name}</h2>
      <GrowingText className={styles.prose} aria-label="Open question" maxLength={500} value={plan.question ?? ""}
        placeholder="What remains unresolved? The question this thread keeps asking."
        onChange={e => change({ question: e.target.value })} onBlur={() => void flush()} />

      <div className={styles.properties}>
        <Property label="Pressure" hint={plan.override === "auto" ? `Escalates after ${plan.threshold} linked ${plan.threshold === 1 ? "event" : "events"} · ${plan.evidence.length} so far` : "Set by hand. Planning only."}>
          <div className={styles.segments} role="radiogroup" aria-label="Pressure">
            {PRESSURES.map(p => <button key={p.id} type="button" role="radio" aria-checked={plan.override === p.id} onClick={() => change({ override: p.id }, true)}>{p.label}</button>)}
          </div>
        </Property>
        {plan.override === "auto" ? <Property label="Escalates at">
          <Stepper label="Escalation threshold" value={plan.threshold} min={1} onChange={n => change({ threshold: Math.min(100, n) })} />
        </Property> : null}
        <Property label="From play">
          {events.length ? <ul className={styles.toggles}>{events.map(e => {
            const on = plan.evidence.includes(e.id);
            return <li key={e.id}><button type="button" aria-pressed={on} className={styles.toggleRow}
              onClick={() => change({ evidence: on ? plan.evidence.filter(id => id !== e.id) : [...plan.evidence, e.id] }, true)}>
              <span className={styles.check} aria-hidden="true">{on ? <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="m2.5 6.2 2.3 2.3 4.7-5" /></svg> : null}</span>
              <span>{e.title}<small>Session {e.session}</small></span>
            </button></li>;
          })}</ul> : <small className={styles.hint}>Events settled after play can be linked here.</small>}
        </Property>
      </div>

      <section className={styles.consequences} aria-label="Possible consequences">
        <h3>What could follow</h3>
        <p className={styles.nowRoot}><span aria-hidden="true" className={styles.nowDot} />Now</p>
        <ul className={styles.tree}>{tree("now", 0)}</ul>
        <button type="button" className={styles.addLine} onClick={() => add("now")} disabled={plan.branches.length >= 30}>
          <svg aria-hidden="true" viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M6 2v8M2 6h8" /></svg>
          Add a consequence
        </button>
      </section>
    </article>
  </>;
}
