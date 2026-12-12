"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/control";
import type { ReviewEntry } from "@/lib/narrative/session-review";
import type { Capture, SessionSummary, Workspace } from "@/lib/world/model";
import type { settleEvents } from "@/app/settlement/actions";
import { SettlementShell } from "./settlement-surface";
import styles from "./settlement.module.css";

export function SessionReview({ workspace, session, captures, initial, revision, save }: {
  workspace: Workspace; session: SessionSummary; captures: readonly Capture[];
  initial: ReviewEntry[]; revision: number; save: typeof settleEvents;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState({ entries: initial, revision });
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty = JSON.stringify(saved.entries) !== JSON.stringify(draft);
  const accepted = draft.filter(e => e.decision === "accepted").sort((a,b) => a.order - b.order);
  const pending = draft.filter(e => e.decision === "pending").length;
  const edit = (id: string, change: Partial<ReviewEntry>) => {
    setDraft(rows => rows.map(row => row.id === id ? { ...row, ...change } : row));
    setError("");
  };
  async function commit() {
    setBusy(true);
    try {
      const result = await save(session.sessionId, saved.revision, draft);
      if ("error" in result) setError(result.error ?? "Review could not be saved.");
      else {
        const entries = draft.map(e => ({ ...e, title: e.title.trim() }));
        setDraft(entries);
        setSaved({ entries, revision: result.revision });
        setError("");
      }
    } catch {
      setError("Connection lost. Check your connection and try saving again.");
    } finally { setBusy(false); }
  }
  const next = workspace.sessions.find(s => s.state === "planned" || s.state === "ready");
  const body = <div className={styles.carriageBody}>
    <section><h3>{session.title}</h3>
      <p className={styles.told}>Only accepted events enter the Chronicle. Your original notes stay here.</p>
      <p className={styles.meta}>{accepted.length} accepted · {pending} pending · {draft.length - pending - accepted.length} excluded</p>
    </section>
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
      {dirty ? <Button variant="quiet" disabled={busy} onClick={() => {setDraft(saved.entries); setError("");}}>Discard edits</Button>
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
      {!dirty && (next ? <Button variant="secondary" onClick={() => router.push("/session/" + next.sessionId)}>Prepare {next.title}</Button>
        : <p className={styles.told}>Open Sessions in the rail to prepare your next session.</p>)}
    </aside>
  </SettlementShell>;
}

