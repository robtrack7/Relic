"use client";

import { useState } from "react";
import type { StoryBeat } from "@/lib/narrative/model";
import type { ThreadPlan, ThreadRecord } from "@/lib/narrative/thread-plan";
import { Button } from "@/components/ui/control";
import styles from "./narrative.module.css";

export type Planning = {
  inspectEvent?:typeof import("@/app/narrative/actions").inspectEvent;
  reviseEvent?:typeof import("@/app/narrative/actions").reviseEvent;
  source?:string;
  items?:import("@/lib/narrative/story-store").StoryItem[];
  saveStory?:(draft:import("@/lib/narrative/author").Draft)=>Promise<import("@/lib/narrative/story-store").StoryItem|null>;
  threads: ThreadRecord[];
  events: StoryBeat[];
  create: (name: string) => Promise<boolean>;
  save: (id: string, revision: number, plan: ThreadPlan) => Promise<boolean>;
};

export function ThreadEditor({ planning,onPick }: { planning: Planning;onPick?:(id:string)=>void }) {

  const [selected, select] = useState(planning.source?.includes("/")?planning.source.split("/")[0]!:"");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const thread = planning.threads.find(t => t.id === selected);
  async function submit(action: () => Promise<boolean>) {
    setBusy(true);
    setError("");
    try {
      if (!await action()) setError("This thread changed or contains an invalid entry. Check your edits and reload before retrying.");
      else { setName("");  }
    } catch { setError("Couldn’t save the thread. Your edits are still here."); }
    finally { setBusy(false); }
  }
  return <>
    <section className={styles.threadDialog} aria-label="Story threads">
      <label>Thread
        <select value={selected} disabled={busy} onChange={e => { select(e.target.value); onPick?.(e.target.value); setError(""); }}>
          <option value="">New thread</option>
          {planning.threads.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </label>
      {thread ? <PlanForm key={thread.id + ":" + thread.revision} thread={thread} events={planning.events} busy={busy}
        onSave={plan => submit(() => planning.save(thread.id, thread.revision, plan))} />
        : <form onSubmit={e => { e.preventDefault(); void submit(() => planning.create(name)); }}>
          <label>What’s at stake?<input required value={name} maxLength={120} onChange={e => setName(e.target.value)} placeholder="The harbour strike" /></label>
          <p>Creates a thread in the Library. Open it here to link events and plan consequences.</p>
          <Button type="submit" variant="primary" disabled={busy || !name.trim()}>Create thread</Button>
        </form>}
      {error && <p role="alert">{error}</p>}
    </section>
  </>;
}

function PlanForm({ thread, events, onSave, busy }: {
  thread: ThreadRecord; events: StoryBeat[]; onSave: (plan: ThreadPlan) => void; busy: boolean;
}) {
  const [plan, setPlan] = useState<ThreadPlan>(() => ({
    ...thread.plan, evidence: thread.plan.evidence.filter(id => events.some(e => e.id === id))
  }));
  const update = (changes: Partial<ThreadPlan>) => setPlan(old => ({...old, ...changes}));
  const branch = (id: string, changes: Partial<ThreadPlan["branches"][number]>) =>
    update({ branches: plan.branches.map(b => b.id === id ? {...b, ...changes} : b) });
  return <form onSubmit={e => { e.preventDefault(); onSave(plan); }}>
    <fieldset disabled={busy}>
      <legend>Open question</legend>
      <label>What remains unresolved?<textarea rows={3} maxLength={500} value={plan.question??""} onChange={e=>update({question:e.target.value})}/></label>
    </fieldset>
    <fieldset disabled={busy}>
      <legend>Settled events</legend>
      {!events.length && <p>Accept an event in Settlement to link it here.</p>}
      {events.map(e => <label key={e.id}><input type="checkbox" checked={plan.evidence.includes(e.id)}
        onChange={event => update({ evidence: event.target.checked ? [...plan.evidence, e.id] : plan.evidence.filter(id => id !== e.id) })} />
        Session {e.session} · {e.title}</label>)}
      <label>Pressure<select value={plan.override} onChange={e => update({override:e.target.value as ThreadPlan["override"]})}>
        {["auto","active","escalating","dormant","resolved"].map(value => <option key={value}>{value}</option>)}
      </select></label>
      {plan.override === "auto" && <label>Escalate after this many linked events
        <input type="number" required min={1} max={100} value={plan.threshold || ""} onChange={e => update({ threshold: e.target.valueAsNumber })} />
      </label>}
      <p>{plan.evidence.length} linked · revision {thread.revision}. Pressure changes planning only.</p>
    </fieldset>
    <h3>Possible consequences</h3>
    {plan.branches.map((b, i) => <fieldset key={b.id} disabled={busy}>
      <legend>Ripple {i + 1}</legend>
      <label>Follows<select value={b.from} onChange={e => branch(b.id,{from:e.target.value})}>
        <option value="now">Now</option>{plan.branches.slice(0,i).map(parent => <option value={parent.id} key={parent.id}>{parent.title}</option>)}
      </select></label>
      <label>What could happen?<input required value={b.title} maxLength={180} onChange={e => branch(b.id,{title:e.target.value})} /></label>
      <label><input type="checkbox" checked={b.carried} onChange={e => branch(b.id,{carried:e.target.checked})} />Plan in Weave</label>
      <Button variant="quiet" disabled={plan.branches.some(child => child.from === b.id)}
        onClick={() => update({branches:plan.branches.filter(row => row.id !== b.id)})}>Remove ripple</Button>
    </fieldset>)}
    <Button variant="secondary" disabled={busy || plan.branches.length >= 30} onClick={() =>
      update({branches:[...plan.branches,{id:crypto.randomUUID(),title:"",from:"now",carried:false}]})}>Add ripple</Button>
    <Button variant="primary" disabled={busy} type="submit">Save thread</Button>
  </form>;
}
