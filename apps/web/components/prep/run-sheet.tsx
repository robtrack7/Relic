"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { moveSessionAction } from "@/app/actions";
import { rewordSheetAction } from "@/app/prepare/actions";
import { Linked, LinkedNames, LinkTo } from "@/components/entities/linked";
import { MechanicsStatBlock } from "@/components/entities/mechanics-stat-block";
import { useEntityVisits } from "@/components/entities/use-entity-visits";
import { Words } from "@/components/story/campaign-plan";
import { Button } from "@/components/ui/control";
import { Glyph } from "@/components/ui/glyph";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { castOf, namesScene, type Sheet } from "@/lib/prep/sheet";
import type { Player } from "@/lib/prep/where";
import type { MechanicsProfile } from "@/lib/world/entity-document";
import { boardHref } from "@/lib/desk/board-path";
import type { Named } from "@/lib/world/mentions";
import type { Prep } from "@/lib/world/model";
import styles from "./run-sheet.module.css";

export type SheetPerson = Readonly<{ id: string; name: string; role: string; about: string; mechanics?: MechanicsProfile }>;
const NONE: readonly Named[] = [];
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Words to read aloud: read with their names as links, and changed by clicking into them. */
function Spoken({ label, value, placeholder, onChange }: { label: string; value: string; placeholder: string; onChange: (text: string) => void }) {
  const [writing, setWriting] = useState(false), field = useRef<HTMLDivElement>(null);
  useEffect(() => { if (writing) field.current?.querySelector("textarea")?.focus(); }, [writing]);
  if (writing || !value.trim()) return <div ref={field} onBlur={() => setWriting(false)}><Words label={label} value={value} placeholder={placeholder} onChange={onChange} /></div>;
  return <div className={styles.spoken}>
    <h2>{label}<button type="button" aria-label={`Edit “${label}”`} title="Edit" onClick={() => setWriting(true)}><Glyph name="edit" size={14} /></button></h2>
    <p className={styles.lines} onClick={() => { if (!window.getSelection()?.toString()) setWriting(true); }}><Linked>{value}</Linked></p>
  </div>;
}

/** Everything the GM needs open at the table, in the order it comes up. Whoever and whatever it names opens beside it. */
export function RunSheet({ prep, sheet, people, party, names = NONE }: { prep: Prep; sheet: Sheet; people: readonly SheetPerson[]; party: readonly Player[]; names?: readonly Named[] }) {
  const router = useRouter(), refresh = useCallback(() => router.refresh(), [router]), boards = useMemo(() => new Map(names.flatMap(n => n.board ? [[n.id, n.board] as const] : [])), [names]);
  const visits = useEntityVisits({ worldId: prep.session.worldId, origin: "Run sheet", boards, onOpenBoard: id => router.push(boardHref(boards.get(id)!)), onClosed: refresh });
  const { session } = prep, { open } = visits, reveal = useCallback((id: string) => open(id), [open]);
  return <div className={styles.shell}><WorkspaceShell ariaLabel={`Run sheet for Session ${session.number}`} minCenterWidth={320} {...visits.shell}>
    <LinkedNames names={names} onOpen={reveal}><Page prep={prep} sheet={sheet} people={people} party={party} /></LinkedNames>
  </WorkspaceShell></div>;
}

function Page({ prep, sheet, people, party }: { prep: Prep; sheet: Sheet; people: readonly SheetPerson[]; party: readonly Player[] }) {
  const router = useRouter(), { session, scenes, beats } = prep;
  const [aloud, setAloud] = useState({ recap: sheet.recap, opening: sheet.opening }), [problem, setProblem] = useState(""), [starting, setStarting] = useState(false);
  const reword = async (part: "recap" | "opening", text: string) => {
    const before = aloud[part];
    setAloud(was => ({ ...was, [part]: text }));
    const saved = await rewordSheetAction(session.id, part, text).catch(() => false);
    setProblem(saved ? "" : "Couldn’t save that change. The last saved words are back.");
    if (!saved) setAloud(was => ({ ...was, [part]: before }));
  };
  const start = async () => {
    setStarting(true);
    const moved = await moveSessionAction({ sessionId: session.id, move: "start", observedVersion: session.version }).catch(() => null);
    if (moved?.state === "ok") { router.push(`/session/${session.id}`); return; }
    setStarting(false);
    setProblem("Couldn’t start the session. Reload this page and try again.");
  };
  // Each clue sits with the scene it can be found in. The rest are listed once, after them.
  const placed = scenes.map(scene => { const cast = castOf(prep, scene), near = [scene.title, scene.place?.label ?? "", ...cast.map(ref => ref.label)]; return { scene, cast, clues: sheet.clues.filter(c => c.at && near.some(n => same(n, c.at))) }; });
  const elsewhere = sheet.clues.filter(clue => !placed.some(p => p.clues.includes(clue))), loose = beats.filter(b => !b.sceneId), blocks = people.filter(p => p.mechanics);
  const before = session.state === "planned" || session.state === "ready";
  return <div className={styles.page}>
    <nav className={styles.bar} aria-label="Run sheet">
      <Link href={`/session/${session.id}`}>{before ? "Back to Prepare" : session.state === "in_play" ? "Back to Stage" : "Back to session"}</Link>
      <span />
      <Button variant="secondary" onClick={() => window.print()}>Print</Button>
      {before ? <Button variant="primary" disabled={starting} onClick={() => void start()}>{starting ? "Starting…" : "Start session"}</Button> : null}
    </nav>
    {problem ? <p className={styles.problem} role="alert">{problem}</p> : null}
    <header>
      <p className={styles.eyebrow}>Session {session.number}</p>
      <h1>{session.title}</h1>
      {session.intent ? <p className={styles.aim}><Linked>{session.intent}</Linked></p> : null}
      {party.length ? <p className={styles.quiet}>{party.map((p, i) => <Fragment key={p.objectId}>{i ? ", " : ""}<LinkTo id={p.objectId}>{p.name}</LinkTo> ({p.player})</Fragment>)}</p> : null}
    </header>

    <section className={styles.aloud} aria-label="Read aloud">
      <Spoken label="The story so far, to read aloud" value={aloud.recap} placeholder="What the characters have seen and done" onChange={text => void reword("recap", text)} />
      <Spoken label="How it opens" value={aloud.opening} placeholder="The first minute of play" onChange={text => void reword("opening", text)} />
    </section>

    {placed.length ? placed.map(({ scene, cast, clues }, i) => <section key={scene.id} className={styles.scene} aria-label={scene.title}>
      <h2><span>{i + 1}</span>{scene.title}</h2>
      {scene.place || cast.length ? <p className={styles.quiet}>{[...scene.place ? [scene.place] : [], ...cast].map((ref, i) => <Fragment key={ref.objectId}>{i ? " · " : ""}<LinkTo id={ref.objectId}>{ref.label}</LinkTo></Fragment>)}</p> : null}
      {scene.purpose ? <p><Linked>{scene.purpose}</Linked></p> : null}
      <ul>{beats.filter(b => b.sceneId === scene.id && !namesScene(b, scene.title)).map(b => <li key={b.id}><Linked>{b.body}</Linked></li>)}</ul>
      {clues.length ? <div className={styles.clues}><h3>To find here</h3><ul>{clues.map((c, n) => <li key={n}><Linked>{c.clue}</Linked></li>)}</ul></div> : null}
    </section>) : <p className={styles.quiet}>No scenes yet. Add them in Prepare.</p>}

    {loose.length ? <section aria-label="Whenever it fits"><h2>Whenever it fits</h2><ul>{loose.map(b => <li key={b.id}><Linked>{b.body}</Linked></li>)}</ul></section> : null}
    {elsewhere.length ? <section aria-label="Clues"><h2>Clues</h2><ul>{elsewhere.map((c, n) => <li key={n}><Linked>{c.clue}</Linked>{c.at ? <span className={styles.quiet}> <Linked>{c.at}</Linked></span> : null}</li>)}</ul></section> : null}
    {sheet.pages.map(page => <section key={page.title} aria-label={page.title}><h2>{page.title}</h2><p className={styles.lines}><Linked>{page.text}</Linked></p></section>)}
    {people.length ? <section aria-label="Who’s who"><h2>Who’s who</h2><dl>{people.map(p => <div key={p.id}><dt><LinkTo id={p.id}>{p.name}</LinkTo>{p.role ? <span className={styles.quiet}> <Linked self={p.id}>{p.role}</Linked></span> : null}</dt><dd><Linked self={p.id}>{p.about}</Linked></dd></div>)}</dl></section> : null}
    {blocks.length ? <section aria-label="Stat blocks"><h2>Stat blocks</h2><div className={styles.blocks}>{blocks.map(p => <article key={p.id}><h3>{p.name}</h3><MechanicsStatBlock profile={p.mechanics!} depth="focus" /></article>)}</div></section> : null}
  </div>;
}
