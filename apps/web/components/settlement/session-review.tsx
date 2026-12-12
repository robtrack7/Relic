"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LocalRecordings } from "@/components/desk/local-recordings";
import { createSessionAction } from "@/app/actions";
import { Button } from "@/components/ui/control";
import type { Review, ReviewEntry } from "@/lib/narrative/session-review";
import type { Capture, SessionSummary, Workspace } from "@/lib/world/model";
import type { SessionDraft } from "@/lib/librarian/session-draft";
import type { settleEvents, suggestRecap } from "@/app/settlement/actions";
import { SettlementShell } from "./settlement-surface";
import styles from "./settlement.module.css";

export function SessionReview({ subjects = [], workspace, session, captures, initial, revision, save, suggest, initialRecap = "", history = [] }: {
  subjects?: {id: string; name: string}[];
  workspace: Workspace; session: SessionSummary; captures: readonly Capture[];
  history?: Review[]; initial: ReviewEntry[]; revision: number; save: typeof settleEvents; suggest?: typeof suggestRecap; initialRecap?: string;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState({ entries: initial, revision, recap: initialRecap });
  const [versions, setVersions] = useState(history);
  const [recap, setRecap] = useState(initialRecap);
  const [proposal, setProposal] = useState<SessionDraft | null>(null);
  const [generating, setGenerating] = useState(false);
  async function generate() {
    if (!suggest) return;
    setGenerating(true);
    setError("");
    try {
      const response = await suggest(session.sessionId);
      if (!response) setError("No draft available. Check the provider or write the recap here.");
      setProposal(response);
    } catch { setError("Couldn’t draft the recap. Your notes are unchanged."); }
    finally { setGenerating(false); }
  }
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty = recap !== saved.recap || JSON.stringify(saved.entries) !== JSON.stringify(draft);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const accepted = draft.filter(e => e.decision === "accepted").sort((a,b) => a.order - b.order);
  const pending = draft.filter(e => e.decision === "pending").length;
  const edit = (id: string, change: Partial<ReviewEntry>) => {
    setDraft(rows => rows.map(row => row.id === id ? { ...row, ...change } : row));
    setError("");
  };
  async function commit() {
    setBusy(true);
    try {
      const result = await save(session.sessionId, saved.revision, draft, recap);
      if ("error" in result) setError(result.error ?? "Review could not be saved.");
      else {
        const entries = draft.map(e => ({ ...e, title: e.title.trim() }));
        setDraft(entries);
        setSaved({ entries, recap, revision: result.revision });
        setVersions(list => [{ entries, recap, revision: result.revision, sessionId: session.sessionId, number: session.number }, ...list].slice(0,10));
        setError("");
      }
    } catch {
      setError("Connection lost. Check your connection and try saving again.");
    } finally { setBusy(false); }
  }
  const next = workspace.sessions.find(s => s.state === "planned" || s.state === "ready");
  async function prepareNext() {
    if (next) { router.push("/session/" + next.sessionId); return; }
    setBusy(true);
    try {
      const sessionId = crypto.randomUUID();
      const number = Math.max(session.number, ...workspace.sessions.map(s => s.number)) + 1;
      const result = await createSessionAction({ worldId: workspace.worldId, sessionId, compositionId: crypto.randomUUID(), title: "Session " + number });
      if (result.state !== "ok") throw new Error();
      router.push("/session/" + sessionId);
    } catch { setError("Couldn’t confirm session creation. Check Sessions before retrying."); setBusy(false); }
  }
  const body = <div className={styles.carriageBody}>
    <section><h3>{session.title}</h3>
      <p className={styles.told}>Only accepted events enter the Chronicle. Your original notes stay here.</p>
      <p className={styles.meta}>{accepted.length} accepted · {pending} pending · {draft.length - pending - accepted.length} excluded</p>
    </section>
    <section><h3><label htmlFor="recap">GM recap</label></h3>
      <textarea id="recap" className={styles.recap} rows={5} maxLength={4000} disabled={busy}
        placeholder="What changed? What still needs attention?" value={recap} onChange={e => setRecap(e.target.value)} />
      <p className={styles.meta}>Saved with the review for your next Prepare session. This text doesn’t establish events.</p>
      {suggest && draft.length > 0 && <details><summary>Draft with the Librarian</summary>
        <p className={styles.told}>Send this session’s original fragment text, including any captured transcripts, to the configured model provider. No audio is sent.</p>
        <Button variant="secondary" disabled={generating || busy} onClick={generate}>{generating ? "Drafting…" : "Send notes & draft"}</Button>
      </details>}
      {proposal && <><h3>Proposed recap</h3><p className={styles.told}>{proposal.recap}</p>
        <Button variant="secondary" disabled={busy} onClick={() => setRecap(proposal.recap)}>Use this recap</Button>
        <Button variant="quiet" onClick={() => setProposal(null)}>Dismiss suggestions</Button></>}
    </section>
    {versions.length > 1 && <details><summary>Previous reviews</summary>
      <p className={styles.meta}>Load an earlier review as a draft. Save to apply it.</p>
      {versions.slice(1).map(v => <Button key={v.revision} variant="quiet" disabled={dirty || busy}
        onClick={() => {setRecap(v.recap ?? ""); setDraft(v.entries);}}>Load revision {v.revision}</Button>)}
    </details>}
    <LocalRecordings sessionId={session.sessionId} />
    <section><h3>Original captures</h3>
      {!captures.length && <p className={styles.told}>No notes, marks or rolls were captured.</p>}
      <ol className={styles.evidence}>{[...captures].reverse().map(c =>
        <li key={c.id}>{Math.floor(c.elapsedMs / 60000)}m · {c.kind} · {c.body}</li>)}</ol>
    </section>
  </div>;
  const actions = <div className={styles.settleBlock}>
    {error && <p role="alert">{error}</p>}
    <p role="status" className={styles.meta}>{dirty ? "Unsaved review" : saved.revision ? "Saved · revision " + saved.revision : "No decisions saved yet"}</p>
    <div className={styles.settleButtons}>
      <Button variant="primary" disabled={!dirty || busy} onClick={commit}>{busy ? "Saving…" : "Save & settle"}</Button>
      {dirty ? <Button variant="quiet" disabled={busy} onClick={() => {setDraft(saved.entries); setRecap(saved.recap); setError("");}}>Discard edits</Button>
        : <Button variant="quiet" onClick={() => router.push("/narrative")}>Chronicle</Button>}
    </div>
  </div>;
  return <SettlementShell workspace={workspace} session={{ ...session, ended: "Played" }} carriageBody={body} carriageActions={actions}>
    <section className={styles.changeSet} aria-label="Review events">
      <header className={styles.changeSetHeader}><h2>What happened?</h2>
        <p className={styles.told}>Edit each account and set its place in story time. Events can share a position.</p>
      </header>
      {!draft.length && <p className={styles.told}>No fragments to review. Capture a note during play to propose an event.</p>}
      {draft.map((entry, index) => <fieldset disabled={busy} className={styles.review} key={entry.id}>
        <legend>Event {index + 1}</legend>
        <textarea aria-label={"Event " + (index + 1)} value={entry.title} maxLength={12000}
          onChange={e => edit(entry.id, { title: e.target.value })} />
        {proposal?.suggestions.filter(s => s.id === entry.id).map(s => <div key={s.id}>
          <p className={styles.told}>Suggested wording · {s.title}</p>
          <Button variant="secondary" onClick={() => edit(entry.id, { title: s.title, decision: "pending" })}>Use wording for review</Button>
        </div>)}
        {(subjects.length > 0 || entry.subjectId) && <div><label>Affected object <select value={entry.subjectId ?? ""}
          onChange={e => edit(entry.id, { subjectId: e.target.value || undefined })}>
          <option value="">No link</option>
          {entry.subjectId && !subjects.some(s => s.id === entry.subjectId) && <option value={entry.subjectId}>Unavailable object</option>}
          {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label></div>}
        <div><label>Story position <input type="number" step="1" value={Number.isFinite(entry.order) ? entry.order : ""}
          onChange={e => edit(entry.id, { order: e.target.valueAsNumber })} /></label>
          {(["accepted", "declined", "pending"] as const).map(decision =>
            <Button key={decision} density="compact" variant={entry.decision === decision ? "primary" : "quiet"}
              aria-pressed={entry.decision === decision} onClick={() => edit(entry.id, { decision })}>
              {{accepted: "Accept", declined: "Exclude", pending: "Pending"}[decision]}
            </Button>)}
        </div>
      </fieldset>)}
    </section>
    <aside className={styles.after}>
      <header className={styles.afterHeader}><h2>{dirty ? "Chronicle preview" : "In the Chronicle"}</h2>
        <p>Session {session.number} · {accepted.length} {accepted.length === 1 ? "event" : "events"}</p></header>
      {accepted.map(entry => <p className={styles.told} key={entry.id}>{entry.order} · {entry.title}</p>)}
      {!accepted.length && <p className={styles.told}>No events accepted for this session.</p>}
      {!dirty && <Button variant="secondary" disabled={busy} onClick={prepareNext}>{next ? "Prepare " + next.title : "Prepare next session"}</Button>}
    </aside>
  </SettlementShell>;
}
