"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/control";
import { Glyph } from "@/components/ui/glyph";
import { readTranscript } from "@/lib/narrative/transcript";
import { isOpen, isPlan, sayMutation, type ChangeEdit, type Path, type Quote, type StoryChange } from "@/lib/narrative/story-change";
import type { AfterPlayState } from "./use-after-play";
import styles from "./settlement.module.css";
import own from "./world-updates.module.css";

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;
const listed = (names: readonly string[]) => new Intl.ListFormat("en", { type: "conjunction" }).format(names);

/** What was said at the table, and what the Librarian makes of it. Every change waits for the GM. */
export function WorldUpdates({ state: { view, busy, problem, act } }: { state: AfterPlayState }) {
  const open = view.changes.filter(isOpen), ready = open.filter(c => c.status === "pending"), reading = view.state === "reading";
  const kept = view.changes.filter(c => c.status !== "declined"), aside = view.changes.filter(c => c.status === "declined");
  const story = kept.filter(c => !isPlan(c)), plan = kept.filter(isPlan), undecided = (list: readonly StoryChange[]) => { const n = list.filter(isOpen).length; return n ? `${n} to review` : "All reviewed"; };
  const something = view.unread > 0 || view.state !== "none", read = (again = false) => void act({ do: "read", again });
  const [adding, setAdding] = useState(!something);
  return <section className={own.updates} aria-label="World updates">
    <header className={styles.changeSetHeader}>
      <h2>Review session</h2>
    </header>

    <div className={own.materials}>
    {view.transcripts.length > 0 && <ul className={own.sources} aria-label="Transcripts added">
      {view.transcripts.map(t => <li key={t.id}><Glyph name="source" size={14} /><span>{t.name}<small>{count(t.passages, "line")}</small></span>
        <Button variant="quiet" density="compact" disabled={!!busy || reading} onClick={() => void act({ do: "remove", id: t.id })} aria-label={`Remove ${t.name}`}>Remove</Button></li>)}
    </ul>}
    <AddTranscript first={!something} open={adding} onOpen={setAdding} busy={busy === "add"} disabled={!!busy || reading} able={view.able}
      onAdd={async (text, name, then) => { const added = await act({ do: "add", text, name }); if (added && then) await act({ do: "read", again: true }); if (added) window.dispatchEvent(new Event("relic:transcribed")); return !!added; }} />
    {view.able && view.state === "ready" && !view.unread && !view.parts.failed && !adding && <Button variant="quiet" disabled={!!busy} onClick={() => read(true)} title="Keeps what you included">Read again</Button>}
    </div>

    {problem && <p role="alert" className={own.problem}>{problem}</p>}

    {something && !adding && !reading && view.able && (view.state === "none" || view.unread > 0) && <div className={own.offer}>
      <p>{view.state === "none" ? `${count(view.unread, "note", "notes")} from play` : `${count(view.unread, "new note", "new notes")}`}</p>
      <Button variant={view.state === "none" ? "primary" : "secondary"} disabled={!!busy} onClick={() => read(view.state !== "none")}>{view.state === "none" ? "Find what changed" : "Read again"}</Button>
      <p className={styles.meta}>Sends your notes, transcript and related cards to your AI provider.</p>
    </div>}
    {!view.able && <p className={styles.meta}>The Librarian needs an AI provider to read this.</p>}

    {reading && <div className={own.reading} role="status">
      <p>{view.parts.done < view.parts.total ? `Reading part ${Math.min(view.parts.done + 1, view.parts.total)} of ${view.parts.total}` : "Writing the recap"}</p>
      <progress max={view.parts.total + 1} value={view.parts.done} aria-label="Parts read" />
      <p className={styles.meta}>Takes a minute or two. You can leave this page.</p>
    </div>}
    {!reading && (view.parts.failed > 0 || view.message) && <div className={own.offer} role="alert">
      <p>{view.message ?? `${count(view.parts.failed, "part")} of ${view.parts.total} couldn’t be read.`}</p>
      <Button variant="secondary" disabled={!!busy} onClick={() => read()}>{view.state === "failed" && !view.parts.done ? "Try again" : view.parts.failed ? "Read the rest" : "Try again"}</Button>
    </div>}

    {view.state === "ready" && !view.changes.length && !view.parts.failed && <p className={styles.told}>No changes found</p>}
    {story.length > 0 && <section className={styles.group} aria-labelledby="story-changes">
      <header className={own.groupHeader}><h3 id="story-changes">Changes</h3><span>{undecided(story)}</span>
        {ready.length > 1 && !reading && <Button className={own.all} variant="secondary" density="compact" disabled={!!busy} onClick={() => void act({ do: "accept-all" })}>{busy === "accept-all" ? "Saving…" : `Include all ${ready.length}`}</Button>}
      </header>
      {!!view.offDesk?.length && !reading && <div className={own.fresh}>
        <p><strong>New:</strong> {inWords(view.offDesk.map(o => o.name))}</p>
        <Button variant="secondary" density="compact" disabled={!!busy} onClick={() => void act({ do: "desk" })}>{busy === "desk" ? "Adding…" : "Add to Desk"}</Button>
      </div>}
      <ul>{story.map(c => <Change key={c.id} change={c} met={metBefore(story, c)} quotes={view.quotes} busy={busy} act={act} />)}</ul>
    </section>}
    {plan.length > 0 && <section className={styles.group} aria-labelledby="plan-changes">
      <header className={own.groupHeader}><h3 id="plan-changes">Campaign plan</h3><span>{undecided(plan)}</span></header>
      <ul>{plan.map(c => <Change key={c.id} change={c} met={NOBODY} quotes={view.quotes} busy={busy} act={act} />)}</ul>
    </section>}
    {aside.length > 0 && <details className={own.aside}><summary>{count(aside.length, "change")} deferred</summary>
      <ul>{aside.map(c => <li key={c.id}><span>{c.title}</span><Button variant="quiet" density="compact" disabled={!!busy} onClick={() => void act({ do: "restore", id: c.id, version: c.version })} aria-label={`Put back: ${c.title}`}>Put back</Button></li>)}</ul></details>}
  </section>;
}

function AddTranscript({ first, open, onOpen: setOpen, busy, disabled, able, onAdd }: { first: boolean; open: boolean; onOpen: (open: boolean) => void; busy: boolean; disabled: boolean; able: boolean; onAdd: (text: string, name: string, read: boolean) => Promise<boolean> }) {
  const [text, setText] = useState(""), [name, setName] = useState(""), [bad, setBad] = useState(""), file = useRef<HTMLInputElement>(null), id = useId();
  const found = useMemo(() => text.trim() ? readTranscript(text) : null, [text]), good = found && !("problem" in found) ? found : null;
  async function choose(picked: File | undefined) {
    if (!picked) return;
    setBad("");
    if (!/\.(txt|md|markdown|vtt|srt)$/i.test(picked.name)) { setBad("Choose a .txt, .md, .vtt or .srt file."); return; }
    try { setText(await picked.text()); setName(picked.name); } catch { setBad("Couldn’t read that file."); }
  }
  if (!open) return <Button variant="quiet" disabled={disabled} onClick={() => setOpen(true)}>Add a transcript</Button>;
  return <form className={own.add} onSubmit={async e => { e.preventDefault(); if (good && await onAdd(text, name, able)) { setText(""); setName(""); setOpen(false); } }}
    onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void choose(e.dataTransfer.files[0]); }}>
    <label htmlFor={id}>Transcript</label>
    <textarea id={id} rows={first && !text ? 6 : 8} value={text} disabled={disabled} onChange={e => { setText(e.target.value); setName(""); setBad(""); }}
      placeholder={"GM: The mill door hangs open.\nAna: I look inside, quietly."} aria-describedby={`${id}-help`} />
    <p id={`${id}-help`} className={styles.meta} role="status">{bad || (found && "problem" in found ? found.problem
      : good ? `${name ? `${name} · ` : ""}${count(good.passages.length, "line")}${good.speakers.length ? ` from ${good.speakers.length > 6 ? count(good.speakers.length, "speaker") : listed(good.speakers)}` : ", with no names"}.`
        : "Paste or drop a file")}</p>
    <div className={own.buttons}>
      <Button type="submit" variant="primary" disabled={disabled || !good}>{busy ? "Adding…" : able ? "Add and read" : "Add transcript"}</Button>
      <Button variant="secondary" disabled={disabled} onClick={() => file.current?.click()}>Choose a file</Button>
      {!first && <Button variant="quiet" disabled={disabled} onClick={() => { setOpen(false); setText(""); setName(""); setBad(""); }}>Cancel</Button>}
      <input ref={file} type="file" hidden accept=".txt,.md,.markdown,.vtt,.srt,text/plain" aria-label="Transcript file" onChange={e => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
    </div>
    {able && good && <p className={styles.meta}>Sends your notes, transcript and related cards to your AI provider.</p>}
  </form>;
}

const inWords = (names: readonly string[]) => names.length > 6 ? `${names.slice(0, 5).join(", ")} and ${names.length - 5} more` : new Intl.ListFormat("en-US").format(names);

const NOBODY: ReadonlySet<string> = new Set();
/** Whoever an earlier change here already brings in. Every change that needs them carries them, but the GM meets them once. */
const metBefore = (all: readonly StoryChange[], change: StoryChange) => new Set(all.slice(0, all.indexOf(change)).flatMap(c => c.status === "reverted" ? [] : c.mutations.flatMap(m => m.do === "new" ? [m.object] : [])));

function Change({ change: c, met, quotes, busy, act }: { change: StoryChange; met: ReadonlySet<string>; quotes: Readonly<Record<string, Quote>>; busy: string; act: AfterPlayState["act"] }) {
  const [editing, setEditing] = useState(false), said = c.evidence.flatMap(id => quotes[id] ? [{ id, ...quotes[id] }] : []), settled = c.status === "settled";
  const go = (what: string, extra: object = {}) => act({ do: what, id: c.id, version: c.version, ...extra }, `${what}:${c.id}`);
  return <li className={own.change} data-bar={settled ? "history" : "pending"} data-status={c.status}>
    {editing ? <EditChange change={c} busy={!!busy} onCancel={() => setEditing(false)} onSave={async edit => { if (await go("reword", { edit })) setEditing(false); }} /> : <>
      <p className={own.title}>{c.title}</p>
      {c.detail && !settled && <p className={own.check}><strong>Check this.</strong> {c.detail}</p>}
      <dl className={own.parts}>{c.mutations.filter(m => m.do !== "new" || !met.has(m.object)).filter(m => m.do !== "event" || m.thread || c.mutations.length === 1).map((m, i) => { const { label, text } = sayMutation(m); return <div key={i} data-do={m.do}><dt>{label}</dt><dd>{text}</dd></div>; })}</dl>
      {said.length > 0 && <div className={own.said}><Said quote={said[0]!} />
        {said.length > 1 && <details><summary>{count(said.length - 1, "more line")}</summary>{said.slice(1).map(q => <Said key={q.id} quote={q} />)}</details>}</div>}
      {c.status === "attention" && c.reason && <p role="alert" className={own.problem}>{c.reason}</p>}
      <div className={own.actions} role="group" aria-label={`Decide: ${c.title}`}>
        {settled ? <><span className={styles.reviewed}><Glyph name="check" size={14} />{isPlan(c) ? "In the plan" : "In the story"}</span>
          <Button variant="quiet" density="compact" disabled={!!busy} onClick={() => void go("revert")}>{busy === `revert:${c.id}` ? "Undoing…" : "Undo"}</Button></>
        : <><Button variant="primary" density="compact" disabled={!!busy} onClick={() => void go("accept")}>{busy === `accept:${c.id}` ? "Saving…" : c.status === "attention" ? "Try again" : "Include"}</Button>
          <Button variant="secondary" density="compact" disabled={!!busy} onClick={() => setEditing(true)}>Edit</Button>
          <Button variant="quiet" density="compact" disabled={!!busy} onClick={() => void go("decline")}>Defer</Button>
          {c.status === "reverted" && <span className={styles.meta}>Undone</span>}</>}
      </div></>}
  </li>;
}
const Said = ({ quote: q }: { quote: Quote }) => <blockquote className={own.quote}><cite>{q.who}{q.at ? ` · ${q.at}` : ""}</cite> {q.text}</blockquote>;

function EditChange({ change: c, busy, onSave, onCancel }: { change: StoryChange; busy: boolean; onSave: (edit: ChangeEdit) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(c.title), [keep, setKeep] = useState(() => c.mutations.map(() => true)), [text, setText] = useState<Record<number, string>>({}), [about, setAbout] = useState<Record<number, string>>({}), id = useId();
  return <form className={own.edit} onSubmit={e => { e.preventDefault(); onSave({ title, keep, text, about }); }}>
    <label htmlFor={id}>What happened</label>
    <textarea id={id} rows={2} autoFocus required maxLength={1200} value={title} onChange={e => setTitle(e.target.value)} />
    <fieldset><legend>Changes</legend>
      {c.mutations.map((m, i) => { const { label, text: says } = sayMutation(m); return <div key={i} className={own.part}>
        <label><input type="checkbox" checked={keep[i]} onChange={e => setKeep(k => k.map((v, n) => n === i ? e.target.checked : v))} /><span><strong>{label}</strong> {m.do === "new" ? m.name : m.do === "scene" ? `“${m.title}” happened` : says}</span></label>
        {keep[i] && m.do === "fact" && <input aria-label={`${m.of.name}, ${m.name}`} maxLength={300} value={text[i] ?? m.value} onChange={e => setText(t => ({ ...t, [i]: e.target.value }))} />}
        {keep[i] && m.do === "scene" && <textarea aria-label="What changed" placeholder="What changed" rows={2} maxLength={1000} value={text[i] ?? m.instead ?? ""} onChange={e => setText(t => ({ ...t, [i]: e.target.value }))} />}
        {keep[i] && m.do === "new" && <><input aria-label="Name" required maxLength={120} value={text[i] ?? m.name} onChange={e => setText(t => ({ ...t, [i]: e.target.value }))} />
          <textarea aria-label={`About ${m.name}`} rows={2} maxLength={1000} value={about[i] ?? m.summary} onChange={e => setAbout(t => ({ ...t, [i]: e.target.value }))} /></>}
      </div>; })}
    </fieldset>
    <div className={own.buttons}><Button type="submit" variant="primary" density="compact" disabled={busy || !title.trim() || !keep.some(Boolean)}>{busy ? "Saving…" : "Save"}</Button>
      <Button variant="quiet" density="compact" disabled={busy} onClick={onCancel}>Cancel</Button></div>
  </form>;
}

/** Where the story could go from here. Nothing is planned until the GM takes one. */
export function NextPaths({ state: { view, busy, act } }: { state: AfterPlayState }) {
  const paths = view.paths.filter(p => p.taken !== "dismissed"), go = (p: Path, to: string) => void act({ do: "path", id: p.id, to }, `${to}:${p.id}`);
  if (!paths.length) return null;
  return <section className={own.paths} aria-labelledby="next-paths"><h3 id="next-paths">Possibilities</h3>
    <ul>{paths.map(p => <li key={p.id} data-taken={p.taken}>
      <h4>{p.title}</h4><p>{p.text}</p>{p.because && <p className={styles.meta}>{p.because}</p>}
      {p.taken === "session" && p.session ? <p className={own.taken}><Glyph name="check" size={14} />In <a href={`/session/${p.session.id}`}>{p.session.name}</a></p> : <div className={own.actions} role="group" aria-label={`Use: ${p.title}`}>
        <Button variant="secondary" density="compact" disabled={!!busy} onClick={() => go(p, "session")}>{busy === `session:${p.id}` ? "Adding…" : "Add to next session"}</Button>
        {p.taken === "story" ? <span className={own.taken}><Glyph name="check" size={14} /><a href="/narrative">In Story</a></span>
          : <><Button variant="quiet" density="compact" disabled={!!busy} onClick={() => go(p, "story")}>{busy === `story:${p.id}` ? "Adding…" : "Add to Story"}</Button>
            <Button variant="quiet" density="compact" disabled={!!busy} onClick={() => go(p, "dismissed")} aria-label={`Dismiss: ${p.title}`}>Dismiss</Button></>}
      </div>}
    </li>)}</ul></section>;
}
