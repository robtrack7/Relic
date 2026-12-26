"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { addPlayerAction, rememberAction } from "@/app/prepare/actions";
import { Button } from "@/components/ui/control";
import type { Player, Played, Where } from "@/lib/prep/where";
import type { Prep } from "@/lib/world/model";
import shared from "../desk/prepare.module.css";
import styles from "./prep-me.module.css";

/**
 * The top of Prepare: what happened, what the GM meant to do next, who is at the
 * table, and one button for a GM with no time. None of it costs anything until the
 * button is pressed.
 */
export function PrepMe({ prep, onAsk, children }: { prep: Prep; onAsk?: (text: string) => void; /** Where the next session starts, which follows from where the last one stopped. */ children?: ReactNode }) {
  const { where, session } = prep, last = where?.played.at(-1);
  return <>
    {onAsk || prep.sheet ? <div className={styles.ready}>
      {onAsk ? <Button variant={prep.sheet ? "secondary" : "primary"} onClick={() => onAsk(`Prep me for Session ${session.number}.`)}>{prep.sheet ? "Prep me again" : "Prep me"}</Button> : null}
      {prep.sheet ? <Link className={styles.sheet} href={`/session/${session.id}/sheet`}>Open run sheet</Link> : null}
    </div> : null}
    {where && last ? <section className={shared.section} aria-label="Where you are">
      <div className={shared.head}><h3>Where you are</h3><span className={shared.fill} /><a className={styles.link} href={`/settlement?session=${last.sessionId}`}>{last.settled ? "Session review" : "Review session"}</a></div>
      <Last key={last.sessionId} last={last} />
      {where.ahead.length ? <div className={styles.group}><h4>You planned</h4>{where.ahead.map((note, i) => <p key={i} className={shared.brief}>{note.body}</p>)}</div> : null}
    </section> : null}
    {children}
    {where ? <Party party={where.party} /> : null}
  </>;
}

function Last({ last }: { last: Played }) {
  const router = useRouter(), [said, setSaid] = useState(""), [state, setState] = useState<"" | "saving" | "failed">("");
  if (last.empty) return <form className={styles.group} onSubmit={async event => {
    event.preventDefault();
    if (!said.trim() || state === "saving") return;
    setState("saving");
    if (await rememberAction(last.sessionId, said).catch(() => false)) router.refresh(); else setState("failed");
  }}>
    <label className={styles.asked} htmlFor="what-happened">Session {last.number} has no notes. What happened?</label>
    <textarea id="what-happened" className={shared.textarea} rows={3} maxLength={12000} value={said} onChange={event => setSaid(event.target.value)} />
    {state === "failed" ? <p className={shared.problem} role="alert">Couldn’t save that. Your words are still here.</p> : null}
    {said.trim() ? <Button type="submit" density="compact" disabled={state === "saving"}>{state === "saving" ? "Saving…" : "Save note"}</Button> : null}
  </form>;
  return <div className={styles.group}>
    <h4>Session {last.number}{last.recap && last.draft ? " · recap not checked yet" : ""}</h4>
    {last.recap ? <p className={shared.brief}>{last.recap}</p> : last.events.length ? last.events.map((event, i) => <p key={i} className={shared.brief}>{event}</p>) : null}
    {last.notes.length ? last.recap || last.events.length
      ? <details className={styles.notes}><summary>Your notes ({last.notes.length})</summary>{last.notes.map((note, i) => <p key={i} className={shared.brief}>{note}</p>)}</details>
      : last.notes.map((note, i) => <p key={i} className={shared.brief}>{note}</p>) : null}
  </div>;
}

function Party({ party }: { party: Where["party"] }) {
  const router = useRouter(), [adding, setAdding] = useState(false), [name, setName] = useState(""), [player, setPlayer] = useState(""), [problem, setProblem] = useState(""), [saving, setSaving] = useState(false);
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    const wrong = await addPlayerAction(name, player).catch(() => "Couldn’t connect. Try again.");
    setSaving(false);
    setProblem(wrong ?? "");
    if (!wrong) { setAdding(false); setName(""); setPlayer(""); router.refresh(); }
  };
  return <section className={shared.section} aria-label="The party">
    <div className={shared.head}><h3>The party</h3><span className={shared.fill} />{adding ? null : <button type="button" className={styles.link} onClick={() => setAdding(true)}>Add character</button>}</div>
    {party.length ? <ul className={styles.party}>{party.map((p: Player) => <li key={p.objectId}><span>{p.name}</span><span className={shared.meta}>{p.player}</span></li>)}</ul>
      : adding ? null : <p className={shared.empty}>No player characters yet</p>}
    {adding ? <form className={styles.group} onSubmit={save} onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); setAdding(false); } }}>
      <label className={shared.fieldLabel}>Character<input className={shared.input} autoFocus required maxLength={120} value={name} onChange={event => setName(event.target.value)} /></label>
      <label className={shared.fieldLabel}>Played by<input className={shared.input} required maxLength={80} value={player} onChange={event => setPlayer(event.target.value)} /></label>
      {problem ? <p className={shared.problem} role="alert">{problem}</p> : null}
      <div className={styles.buttons}><Button type="submit" density="compact" variant="primary" disabled={saving}>{saving ? "Adding…" : "Add"}</Button><Button density="compact" onClick={() => setAdding(false)}>Cancel</Button></div>
    </form> : null}
  </section>;
}
