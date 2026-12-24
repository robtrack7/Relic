"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {BeatDecision} from "./beat-review";
import {Transcripts} from "@/components/desk/transcripts";
import { LocalRecordings } from "@/components/desk/local-recordings";
import { createSessionAction } from "@/app/actions";
import { Button } from "@/components/ui/control";
import type { Review, ReviewEntry } from "@/lib/narrative/session-review";
import type { Capture, SessionSummary, Workspace } from "@/lib/world/model";
import type { settleEvents } from "@/app/settlement/actions";
import { isOpen, isPlan, type AfterPlay } from "@/lib/narrative/story-change";
import { askOnArrival, NEXT_SESSION } from "@/components/librarian/asked";
import { SettlementShell } from "./settlement-surface";
import { overWire, useAfterPlay, type AfterPlayPort } from "./use-after-play";
import { NextPaths, WorldUpdates } from "./world-updates";
import styles from "./settlement.module.css";

const NOTHING_READ: AfterPlay = { state: "none", parts: { total: 0, done: 0, failed: 0 }, recap: "", beats: [], changes: [], paths: [], quotes: {}, transcripts: [], unread: 0, able: false };

/** The review moved on elsewhere on this page. What the GM is still writing here stays as they left it. */
function catchUp(was: readonly ReviewEntry[], mine: readonly ReviewEntry[], now: readonly ReviewEntry[]): ReviewEntry[] {
  const before = new Map(was.map(e => [e.id, e])), edited = new Map(mine.filter(e => before.has(e.id) && JSON.stringify(before.get(e.id)) !== JSON.stringify(e)).map(e => [e.id, e])), here = new Set(now.map(e => e.id));
  return [...now.map(e => edited.get(e.id) ?? e), ...mine.filter(e => !here.has(e.id) && !before.has(e.id))];
}

export function SessionReview({ carryOn = false, beats=[],decisions=[],inked={},reviewBeat,passages=[], subjects = [], workspace, session, captures, initial, revision, save, afterPlay = NOTHING_READ, port, initialRecap = "", history = [] }: {
  /** A campaign is being played, and what follows this session has not been written. */
  carryOn?: boolean;
  /** What the Librarian made of the session, and how to ask for more. */
  afterPlay?: AfterPlay; port?: AfterPlayPort;
  beats?:readonly import("@/lib/world/model").Beat[];
  /** Titles of scenes already set in ink on the Story canvas, by the beat prepared from them. */
  inked?:Readonly<Record<string,string>>;
  decisions?:import("@/lib/narrative/reconcile").BeatReview[];
  reviewBeat?:typeof import("@/app/settlement/actions").reviewBeat;
  passages?:{id:string;label:string;current:boolean}[];
  subjects?: {id: string; name: string}[];
  workspace: Workspace; session: SessionSummary; captures: readonly Capture[];
  history?: Review[]; initial: ReviewEntry[]; revision: number; save: typeof settleEvents; initialRecap?: string;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState({ entries: initial, revision, recap: initialRecap });
  const [versions, setVersions] = useState(history);
  const [recap, setRecap] = useState(initialRecap);
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [wire] = useState(() => port ?? overWire(session.sessionId));
  const updates = useAfterPlay(wire, afterPlay, review => {
    if (review.revision === saved.revision) return;
    setDraft(rows => catchUp(saved.entries, rows, review.entries));
    setSaved({ entries: review.entries, revision: review.revision, recap: review.recap ?? "" });
    setVersions(list => [review, ...list]);
  });
  const { view } = updates, answered = new Set(view.changes.flatMap(c => c.wrote ?? []));
  // A planned scene that was played stands on the Story canvas itself, not in this review. It happened all the same.
  const settled = view.changes.filter(c => c.status === "settled" && !isPlan(c)), played = settled.filter(c => c.mutations.some(m => m.do === "scene"));
  // Passages to cite, and the session a path went into, are read by the page itself.
  const outside = view.transcripts.map(t => t.id).join() + "|" + view.paths.filter(p => p.session).length, had = useRef(outside);
  useEffect(() => { if (had.current !== outside) { had.current = outside; router.refresh(); } }, [outside, router]);
  const undecided = view.changes.filter(isOpen).length;
  const dirty = recap !== saved.recap || JSON.stringify(saved.entries) !== JSON.stringify(draft);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const accepted = draft.filter(e => e.decision === "accepted").sort((a,b) => a.order - b.order);
  const pending = draft.filter(e => e.decision === "pending").length;
  const byHand = draft.filter(e => !answered.has(e.id));
  const edit = (id: string, change: Partial<ReviewEntry>) => {
    setDraft(rows => rows.map(row => row.id === id ? { ...row, ...change } : row));
    setError("");
  };
  const evidence=[...captures.map(c=>({id:String(c.id),current:true,label:Math.floor(c.elapsedMs/60000)+"m · "+c.kind+" · "+c.body})),...passages];
  const accounts=versions.flatMap(v=>v.entries.filter(e=>e.decision==="accepted").map(e=>({
    id:"review:"+v.revision+":"+e.id,label:"GM account · revision "+v.revision+" · "+e.title,current:v.revision===saved.revision
  })));
  const links=(entry:ReviewEntry)=>Array.from(new Set([...(entry.id.startsWith("gm-")?[]:[entry.id]),...entry.evidence??[]]));
  const [filter,setFilter]=useState("");
  function add(source?:ReviewEntry){
    const id="gm-"+crypto.randomUUID();
    const order=source?.order??Math.max(0,...draft.map(e=>Number.isFinite(e.order)?e.order:0))+1;
    setDraft(rows=>[...rows,{id,title:"",decision:"pending",order,...(source?{subjectId:source.subjectId,evidence:links(source)}:{})}]);
    requestAnimationFrame(()=>document.getElementById(id)?.focus());
  }
  async function commit() {
    setBusy(true);
    try {
      const result = await save(session.sessionId, saved.revision, draft, recap);
      if ("error" in result) setError(result.error ?? "That could not be saved.");
      else {
        const entries = draft.map(e => ({ ...e, title: e.title.trim() }));
        setDraft(entries);
        setSaved({ entries, recap, revision: result.revision });
        setVersions(list => [{ entries, recap, revision: result.revision, sessionId: session.sessionId, number: session.number }, ...list]);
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
    } catch { setError("The next session may not have been made. Look in Sessions before you try again."); setBusy(false); }
  }
  const body = <div className={styles.carriageBody}>
    <section><h3>{session.title}</h3>
      <p className={styles.told}>Only what you say happened becomes part of the story. Your notes stay here either way.</p>
      <p className={styles.meta}>{[[accepted.length + played.length, "in the story"], [pending, "to decide"], [draft.filter(e=>e.decision==="unknown").length, "not sure"], [draft.filter(e=>e.decision==="declined").length, "left out"]].filter(([n], i) => n || i < 2).map(([n, word]) => `${n} ${word}`).join(" · ")}</p>
    </section>
    <section><h3><label htmlFor="recap">Your recap</label></h3>
      <textarea id="recap" className={styles.recap} rows={5} maxLength={4000} disabled={busy}
        placeholder="What changed? What still needs attention?" value={recap} onChange={e => setRecap(e.target.value)} />
      <p className={styles.meta}>You’ll see this when you prepare the next session.</p>
      {view.recap && view.recap !== recap && <details open={!recap.trim()}><summary>The Librarian’s recap</summary><p className={styles.told}>{view.recap}</p>
        <Button variant="secondary" disabled={busy} onClick={() => setRecap(view.recap)}>{recap.trim() ? "Replace yours with this" : "Use this recap"}</Button></details>}
    </section>
    {versions.length > 1 && <details><summary>Earlier versions</summary>
      <p className={styles.meta}>Nothing changes until you save.</p>
      {versions.slice(1).map(v => <Button key={v.revision} variant="quiet" disabled={dirty || busy}
        onClick={() => {setRecap(v.recap ?? ""); setDraft(v.entries);}}>Go back to version {v.revision}</Button>)}
    </details>}
    <Transcripts sessionId={session.sessionId}/>
    <LocalRecordings sessionId={session.sessionId} />
    <section><h3>Notes from play</h3>
      {!captures.length && <p className={styles.told}>Nothing was written down during play.</p>}
      <ol className={styles.evidence}>{[...captures].reverse().map(c =>
        <li key={c.id}>{Math.floor(c.elapsedMs / 60000)}m · {c.kind} · {c.body}</li>)}</ol>
    </section>
  </div>;
  const actions = <div className={styles.settleBlock}>
    {error && <p role="alert">{error}</p>}
    <p role="status" className={styles.meta}>{dirty ? "Not saved yet" : saved.revision ? "Saved" : "Nothing decided yet"}</p>
    <div className={styles.settleButtons}>
      <Button variant="primary" disabled={!dirty || busy} onClick={commit}>{busy ? "Saving…" : "Save & settle"}</Button>
      {dirty ? <Button variant="quiet" disabled={busy} onClick={() => {setDraft(saved.entries); setRecap(saved.recap); setError("");}}>Discard edits</Button>
        : <Button variant="quiet" onClick={() => router.push("/narrative")}>Open the story</Button>}
    </div>
  </div>;
  return <SettlementShell workspace={workspace} session={{ ...session, ended: "Played" }} carriageBody={body} carriageActions={actions}>
    <div className={styles.changeSet}>
    <WorldUpdates state={updates} />
    <section className={styles.byHand} aria-label="Events">
      <header className={styles.changeSetHeader}><h3>In your own words</h3>
        <p className={styles.told}>{answered.size ? "Notes the changes above already cover aren’t repeated here. " : ""}Say what happened and put it in order. Two things can share a number.</p>
        <div><Button variant="secondary" disabled={busy} onClick={()=>add()}>Add event</Button></div>
      </header>
      {!byHand.length && <p className={styles.told}>Add what happened. It joins the story when you choose “It happened”.</p>}
      {byHand.map((entry, index) => <fieldset disabled={busy} className={`${styles.review} ${styles.event}`} key={entry.id}>
        <legend>Event {index + 1}</legend>
        <textarea id={entry.id} aria-label={"Event " + (index + 1)} value={entry.title} maxLength={12000}
          onChange={e => edit(entry.id, { title: e.target.value })} />
        <div>
          <Button variant="quiet" onClick={()=>add(entry)}>Split event</Button>
          {entry.id.startsWith("gm-")&&!saved.entries.some(e=>e.id===entry.id)&&<Button variant="quiet" onClick={()=>setDraft(rows=>rows.filter(e=>e.id!==entry.id))}>Remove</Button>}
          {draft.length>1&&<label>Merge into <select value="" onChange={e=>{
            const target=draft.find(row=>row.id===e.target.value);
            if(!target)return;
            edit(target.id,{title:[target.title,entry.title].join("\n"),decision:"pending",evidence:Array.from(new Set([...links(target),...links(entry)]))});
            edit(entry.id,{decision:"declined"});
          }}><option value="">Choose event…</option>{draft.map((row,i)=>row.id!==entry.id?<option key={row.id} value={row.id}>{i+1} · {row.title.slice(0,40)}</option>:null)}</select></label>}
        </div>
        <details><summary>Notes behind this · {links(entry).length}</summary>
          <input type="search" aria-label="Find a note" value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Find something said or written"/>
          <div className={styles.sources}>{evidence.filter(c=>links(entry).includes(c.id)||(c.current&&c.label.toLowerCase().includes(filter.toLowerCase()))).map(c=>
            <label key={c.id}><input type="checkbox" disabled={c.id===entry.id} checked={links(entry).includes(c.id)}
              onChange={e=>edit(entry.id,{evidence:e.target.checked?[...entry.evidence??[],c.id]:(entry.evidence??[]).filter(id=>id!==c.id)})}/>
              {!c.current?"Earlier version · ":""}{c.label}</label>)}</div>
        </details>
        <div className={styles.eventFields}>
          {(subjects.length > 0 || entry.subjectId) && <label>About <select value={entry.subjectId ?? ""}
          onChange={e => edit(entry.id, { subjectId: e.target.value || undefined })}>
          <option value="">No one in particular</option>
          {entry.subjectId && !subjects.some(s => s.id === entry.subjectId) && <option value={entry.subjectId}>Something no longer here</option>}
          {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label>}
          <label>Order <input type="number" step="1" value={Number.isFinite(entry.order) ? entry.order : ""}
          onChange={e => edit(entry.id, { order: e.target.valueAsNumber })} /></label>
        </div>
        <div className={styles.eventAnswers} role="group" aria-label={`Decision for event ${index + 1}`}>
          {(["accepted", "declined", "pending","unknown"] as const).map(decision =>
            <Button key={decision} density="compact" variant={entry.decision === decision ? "primary" : "quiet"}
              aria-pressed={entry.decision === decision} onClick={() => edit(entry.id, { decision })}>
              {{accepted: "It happened", declined: "Leave out", pending: "Decide later",unknown:"Not sure"}[decision]}
            </Button>)}
        </div>
      </fieldset>)}
    </section>
    </div>
    <aside className={styles.after}>
      <header className={styles.afterHeader}><h2>{dirty ? "How it will read" : "In the story"}</h2>
        <p>Session {session.number} · {accepted.length + played.length} {accepted.length + played.length === 1 ? "event" : "events"}</p></header>
      {settled.map(c => <p className={styles.told} key={c.id}>{c.title}</p>)}
      {accepted.filter(entry => !answered.has(entry.id)).map(entry => <p className={styles.told} key={entry.id}>{entry.title}</p>)}
      {!accepted.length && !played.length && <p className={styles.told}>No events accepted for this session.</p>}
      {!dirty && carryOn && <section className={styles.onward} aria-label="The next session">
        <p className={styles.told}>The Librarian can write your next session from what really happened, with its scenes, clues and anyone new.{undecided ? ` ${undecided === 1 ? "1 change still waits" : `${undecided} changes still wait`} for you here, and only what you accept is counted.` : ""}</p>
        <Button variant="primary" disabled={busy || view.state === "reading"} onClick={() => { askOnArrival(NEXT_SESSION); router.push("/narrative"); }}>Write the next session</Button>
        <Button variant="quiet" disabled={busy} onClick={prepareNext}>{next ? "Prepare " + next.title : "Prepare it yourself"}</Button>
      </section>}
      <NextPaths state={updates} />
      {reviewBeat&&beats.length>0&&<>
        <h3>Prepared beats</h3>
        <p className={styles.told}>Save each decision separately. Only accepted events change the story.</p>
        {beats.map(beat=><BeatDecision key={beat.id} beat={beat} inked={inked[beat.id]} initial={decisions.find(d=>d.beat===beat.id)} match={view.beats.find(m=>m.beat===beat.id)} evidence={[...accounts,...evidence]} targets={workspace.sessions.filter(s=>s.state==="planned"||s.state==="ready")} save={reviewBeat}/>)}
      </>}
      {!dirty && !carryOn && <Button variant="secondary" disabled={busy} onClick={prepareNext}>{next ? "Prepare " + next.title : "Prepare next session"}</Button>}
    </aside>
  </SettlementShell>;
}
