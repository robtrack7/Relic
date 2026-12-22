"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/control";
import type { Chapter, Plan, Power, Secret } from "@/lib/librarian/campaign/plan";
import styles from "./campaign-plan.module.css";

export type OpenPlan = Readonly<{ id: string; revision: number; plan: Plan }>;
export type SavePlan = (id: string, revision: number, plan: Plan) => Promise<{ revision: number } | { refused: string }>;

const Cross = () => <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>;
const STATES: Record<Chapter["state"], string> = { ahead: "Ahead", now: "Being played", done: "Finished" };

/** Words that can be changed where they stand. Saved when the GM moves on, and Escape puts them back. */
export function Words({ label, value, quiet, required, placeholder, onChange }: { label: ReactNode; value: string; quiet?: boolean; required?: boolean; placeholder?: string; onChange: (value: string) => void }) {
  const [text, setText] = useState<string | null>(null), id = useId();
  return <div className={styles.words}>
    <label htmlFor={id} className={quiet ? styles.unseen : undefined}>{label}</label>
    <textarea id={id} rows={1} placeholder={placeholder} value={text ?? value} onChange={event => setText(event.target.value)}
      onBlur={() => { const said = text?.trim(); if (said !== undefined && said !== value && (said || !required)) onChange(said); setText(null); }}
      onKeyDown={event => { event.stopPropagation(); if (event.key === "Escape") { setText(null); const node = event.currentTarget; requestAnimationFrame(() => node.blur()); } }} />
  </div>;
}
/** One more of something, named before it is kept. */
function Add({ label, onAdd }: { label: string; onAdd: (value: string) => void }) {
  const [text, setText] = useState<string | null>(null);
  if (text === null) return <Button variant="quiet" density="compact" className={styles.add} onClick={() => setText("")}>{label}</Button>;
  const keep = () => { if (text.trim()) onAdd(text.trim()); setText(null); };
  return <input autoFocus className={styles.adding} aria-label={label} placeholder={label} maxLength={90} value={text} onChange={event => setText(event.target.value)} onBlur={keep}
    onKeyDown={event => { event.stopPropagation(); if (event.key === "Enter") keep(); if (event.key === "Escape") setText(null); }} />;
}
const Remove = ({ what, onRemove }: { what: string; onRemove: () => void }) => <button type="button" className={styles.remove} aria-label={`Remove ${what}`} title="Remove" onClick={onRemove}><Cross /></button>;

/** The plan behind the campaign, for the GM alone. Everything in it can be changed, and the Librarian works from what it says. */
export function CampaignPlan({ open, save, onSaved }: { open: OpenPlan; save: SavePlan; onSaved?: () => void }) {
  const [plan, setPlan] = useState(open.plan), [told, setTold] = useState("");
  const revision = useRef(open.revision), queue = useRef<Promise<void>>(Promise.resolve()), waiting = useRef(0);
  // Changed elsewhere, by the Librarian or another window. What is being saved here comes first.
  useEffect(() => { if (!waiting.current && open.revision >= revision.current) { revision.current = open.revision; setPlan(open.plan); } }, [open]);
  const change = (next: Plan) => {
    setPlan(next); setTold("Saving…"); waiting.current++;
    queue.current = queue.current.then(async () => {
      const answer = await save(open.id, revision.current, next).catch(() => ({ refused: "Couldn’t reach the world. That change wasn’t saved." }));
      waiting.current--;
      if ("refused" in answer) { setTold(answer.refused); if (!waiting.current) setPlan(open.plan); }
      else { revision.current = answer.revision; if (!waiting.current) setTold("Saved"); }
      if (!waiting.current) onSaved?.();
    });
  };
  /** Puts one row back changed, or without it when nothing is given. */
  const put = <K extends "powers" | "secrets" | "chapters" | "history">(key: K, at: number, row: Plan[K][number] | null) =>
    change({ ...plan, [key]: (plan[key] as readonly unknown[]).flatMap((was, i) => i !== at ? [was] : row ? [row] : []) });
  const add = <K extends "powers" | "secrets" | "chapters">(key: K, row: Plan[K][number]) => change({ ...plan, [key]: [...plan[key], row] });
  const spots = [...plan.places, ...plan.people, ...plan.powers].map(p => p.name);

  return <div className={styles.plan}>
    <p className={styles.note}>Only you see this. The Librarian works from it, and changes to it are saved as you make them.</p>
    <h3 className={styles.title}>{plan.title}</h3>
    <Words label="What to tell the players" value={plan.premise} required onChange={premise => change({ ...plan, premise })} />
    <Words label="What is really going on" value={plan.truth} required onChange={truth => change({ ...plan, truth })} />

    <section aria-label="Who is moving"><h4>Who is moving</h4>
      {plan.powers.map((p: Power, i) => <article key={p.name}>
        <header><h5>{p.name}</h5><Remove what={p.name} onRemove={() => put("powers", i, null)} /></header>
        <Words label="Wants" value={p.want} onChange={want => put("powers", i, { ...p, want })} />
        <Words label="Works by" value={p.method} onChange={method => put("powers", i, { ...p, method })} />
        <p className={styles.label}>If nobody interferes</p>
        <ol className={styles.ticks}>{p.moves.map((move, n) => <li key={n}>
          {/* Moves are made in order, so ticking one ticks those before it. */}
          <input type="checkbox" aria-label={`Done: ${move}`} checked={n < p.done} onChange={event => put("powers", i, { ...p, done: event.target.checked ? n + 1 : n })} />
          <Words label={`Move ${n + 1}`} quiet value={move} onChange={said => put("powers", i, { ...p, moves: said ? p.moves.map((m, k) => k === n ? said : m) : p.moves.filter((_, k) => k !== n), done: said || n >= p.done ? p.done : p.done - 1 })} />
        </li>)}</ol>
        {p.moves.length < 8 ? <Add label="Add a move" onAdd={move => put("powers", i, { ...p, moves: [...p.moves, move] })} /> : null}
      </article>)}
      <Add label="Add someone" onAdd={name => add("powers", { name, kind: "character", who: "", want: "", method: "", moves: [], done: 0 })} />
    </section>

    <section aria-label="Secrets"><h4>Secrets</h4>
      {plan.secrets.map((s: Secret, i) => <article key={s.name}>
        <header><h5>{s.name}</h5><Remove what={s.name} onRemove={() => put("secrets", i, null)} /></header>
        <Words label="The truth" value={s.truth} onChange={truth => put("secrets", i, { ...s, truth })} />
        <p className={styles.label}>Clues</p>
        <ul className={styles.ticks}>{s.clues.map((c, n) => {
          const now = (clue: Partial<typeof c>) => put("secrets", i, { ...s, clues: s.clues.map((was, k) => k === n ? { ...was, ...clue } : was) });
          return <li key={n}>
            <input type="checkbox" aria-label={`Found: ${c.clue}`} checked={Boolean(c.found)} onChange={event => now({ found: event.target.checked ? true : undefined })} />
            <div><Words label={`Clue ${n + 1}`} quiet value={c.clue} onChange={clue => clue ? now({ clue }) : put("secrets", i, { ...s, clues: s.clues.filter((_, k) => k !== n) })} />
              <select aria-label={`Where clue ${n + 1} is found`} value={c.at} onChange={event => now({ at: event.target.value })}>{[...new Set([c.at, ...spots])].map(at => <option key={at} value={at}>{at || "Nowhere yet"}</option>)}</select></div>
          </li>;
        })}</ul>
        {s.clues.length < 8 ? <Add label="Add a clue" onAdd={clue => put("secrets", i, { ...s, clues: [...s.clues, { clue, at: "" }] })} /> : null}
      </article>)}
      <Add label="Add a secret" onAdd={name => add("secrets", { name, truth: "", clues: [] })} />
    </section>

    <section aria-label="Chapters"><h4>Chapters</h4>
      {plan.chapters.map((c, i) => <article key={c.title}>
        <header><h5>{c.title}</h5>
          <select aria-label={`${c.title} is`} value={c.state} onChange={event => put("chapters", i, { ...c, state: event.target.value as Chapter["state"] })}>{Object.entries(STATES).map(([state, said]) => <option key={state} value={state}>{said}</option>)}</select>
          <Remove what={c.title} onRemove={() => put("chapters", i, null)} /></header>
        <Words label="The question" value={c.question} onChange={question => put("chapters", i, { ...c, question })} />
        <Words label="What changes" value={c.change} onChange={said => put("chapters", i, { ...c, change: said })} />
        <p className={styles.label}>Ways through</p>
        <ul className={styles.ways}>{c.ways.map((way, n) => <li key={n}><Words label={`Way ${n + 1}`} quiet value={way} onChange={said => put("chapters", i, { ...c, ways: said ? c.ways.map((w, k) => k === n ? said : w) : c.ways.filter((_, k) => k !== n) })} /></li>)}</ul>
        {c.ways.length < 5 ? <Add label="Add a way" onAdd={way => put("chapters", i, { ...c, ways: [...c.ways, way] })} /> : null}
      </article>)}
      <Add label="Add a chapter" onAdd={title => add("chapters", { title, question: "", change: "", ways: [], state: "ahead" })} />
    </section>

    {plan.history.length ? <section aria-label="Before the story"><h4>Before the story</h4>
      {plan.history.map((h, i) => <article key={h.title}>
        <header><h5>{h.title}</h5><Remove what={h.title} onRemove={() => put("history", i, null)} /></header>
        <Words label={h.when || "What happened"} value={h.what} onChange={what => put("history", i, { ...h, what })} />
        <Words label={h.at ? `Left behind, at ${h.at}` : "Left behind"} value={h.left} onChange={left => put("history", i, { ...h, left })} />
      </article>)}
    </section> : null}
    <p className={styles.saved} role="status">{told}</p>
  </div>;
}
