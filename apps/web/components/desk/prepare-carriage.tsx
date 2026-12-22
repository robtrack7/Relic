"use client";

import { useEffect, useImperativeHandle, useMemo, useRef, useState, type RefObject } from "react";

import { CarriageHeader, CarriageShell } from "@/components/carriage/carriage";
import { Button, IconButton } from "@/components/ui/control";
import { Glyph } from "@/components/ui/glyph";
import type { WorkspaceCarriageRenderProps } from "@/components/workspace/workspace-shell";
import type { Beat, ObjectRef, Prep, Scene, SceneId, Session } from "@/lib/world/model";
import { contextObjects, readiness, readinessLine, sessionLine } from "@/lib/world/session";

import { usePrep, type PrepStore } from "./use-prep";
import styles from "./prepare.module.css";

/**
 * What the surface needs from the carriage when only the carriage can answer.
 * The Prep is the carriage's state; lifting it into the shell would re-render
 * the whole Desk every time the GM ticked a checklist item.
 */
export type PrepControls = Readonly<{
  rollSheet?: (expression:string)=>Promise<string>;
  /** Take in beats written elsewhere — the Librarian planning, mid-sentence. */
  absorb(beats: readonly Beat[], capture?: import("@/lib/world/model").Capture): void;
}>;

/** What the Canvas lens needs: tonight's objects, and what to call them. */
export type PrepLens = Readonly<{ objectIds: ReadonlySet<string>; count: number; sessionNumber: number; /** Scenes of the story this session holds. */ scenes?: ReadonlySet<string> }>;

const FACES = 10;
/** A plan made on a thread is known by the thread and the scene together. */
const sceneOf = (source: string) => source.split("/").at(-1) as string;

/**
 * The Prepare carriage (PREP-002, Figma 64:69): the structured left dock that
 * turns the Desk into tonight's preparation. Brief, scenes and their beats,
 * what is in context, the checklist, and readiness.
 *
 * Everything here is Session-local. A beat is an intention, context is a set
 * of references, and the checklist is utility state: none of it can say
 * anything about the world.
 */
export function PrepareCarriage({
  initial,
  selected,
  controls,
  onReveal,
  onLens,
  onEnterStage,
  onAddPlanned,
  onCollapse,
  carriage
}: {
  initial: Prep;
  /** What the GM has selected on the Canvas: what "+" brings in or attaches. */
  selected: readonly ObjectRef[];
  controls: RefObject<PrepControls | null>;
  /** Bring an object to the Canvas if it is not there, and look at it. */
  onReveal: (ref: ObjectRef) => void;
  /** The Canvas lens follows what is in context. */
  onLens?: (lens: PrepLens) => void;
  /** After the Session has gone live. */
  onEnterStage?: (session: Session) => void;
  /** Brings in everything planned for this session. Says what went wrong, or nothing. */
  onAddPlanned?: (session: number) => Promise<string | null>;
  onCollapse: () => void;
  carriage?: WorkspaceCarriageRenderProps;
}) {
  const prep = usePrep(initial);
  const { session } = prep;
  useImperativeHandle(controls, () => ({ absorb: prep.absorb }), [prep.absorb]);

  // What the story has planned that this session doesn't hold yet.
  const waiting = (initial.plans ?? []).filter(plan => !prep.beats.some(b => b.storySource === plan.id));

  const mine = new Set(initial.planned?.scenes), planned = waiting.filter(plan => mine.has(sceneOf(plan.id))), others = waiting.filter(plan => !mine.has(sceneOf(plan.id)));
  const [adding, setAdding] = useState<string | true | null>(null);
  const addPlanned = async () => { setAdding(true); setAdding(await onAddPlanned!(session.number).catch(() => "Couldn’t reach the world. Try again.")); };
  const plans = (list: typeof waiting) => list.map(plan => <div key={plan.id} className={styles.plan}>
    <p className={styles.brief}>{plan.title}</p>
    {plan.refs.length ? <p className={styles.meta}>{plan.refs.map(r=>r.label).join(" · ")}</p> : null}
    <Button density="compact" onClick={() => prep.add(plan.title,plan.refs,null,plan)}>Add to beats</Button>
  </div>);

  const objects = useMemo(() => contextObjects(prep.prep), [prep.prep]);
  const ids = useMemo(() => objects.map(ref => ref.objectId).join("|"), [objects]);
  const held = prep.beats.flatMap(beat => beat.storySource ? [sceneOf(beat.storySource)] : []).join("|");
  useEffect(() => {
    onLens?.({ objectIds: new Set(objects.map(ref => ref.objectId as string)), count: objects.length, sessionNumber: session.number, scenes: new Set(held ? held.split("|") : []) });
    // `ids` and `held` stand for the sets: the lens moves only when what is in the session does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, held, session.number, onLens]);

  return (
    <CarriageShell {...carriage} side="left" id="carriage-prepare" variant="prepare" ariaLabel="Prepare"
      header={<CarriageHeader side="left" title="Prepare" variant="prepare" icon={<Glyph name="sessions" size={18} />} eyebrow={sessionLine(session)} onCollapse={onCollapse} />}
      footer={<Readiness prep={prep} onEnterStage={onEnterStage} />}
    >
      <div className={styles.body}>
        {prep.problem ? <p className={styles.problem} role="alert">{prep.problem} <button type="button" onClick={prep.dismissProblem}>Dismiss</button></p> : null}
        {initial.previous && <details className={styles.section}>
          <summary>From Session {initial.previous.number}</summary>
          {initial.previous.recap && <p className={styles.brief}>{initial.previous.recap}</p>}
          {initial.previous.events.map((title, i) => <p className={styles.brief} key={i}>{title}</p>)}
          <a className={styles.prompt} href={"/settlement?session=" + initial.previous.sessionId}>Review session</a>
        </details>}
        <Brief prep={prep} />
        {planned.length || initial.planned?.aim && initial.planned.aim !== session.intent ? <section className={styles.section} aria-label="Planned on the Story canvas">
          <Head title={initial.planned?.name || "Planned for this session"} meta={planned.length ? `${planned.length} to add` : undefined} />
          {initial.planned?.aim && initial.planned.aim !== session.intent ? <p className={styles.brief}>{initial.planned.aim}</p> : null}
          {typeof adding === "string" ? <p className={styles.problem} role="alert">{adding}</p> : null}
          {planned.length > 1 && onAddPlanned ? <Button density="compact" variant="primary" disabled={adding === true} onClick={() => void addPlanned()}>{adding === true ? "Adding…" : `Add all ${planned.length} scenes`}</Button> : null}
          {plans(planned)}
        </section> : null}
        {others.length ? <details className={styles.section}>
          <summary>{planned.length ? "Elsewhere in the story" : "From the story"} ({others.length})</summary>
          {plans(others)}
        </details> : null}
        <Scenes prep={prep} selected={selected} />
        <InContext prep={prep} objects={objects} selected={selected} onReveal={onReveal} />
        <Checklist prep={prep} />
      </div>
    </CarriageShell>
  );
}

function Head({ title, meta, children }: { title: string; meta?: string; children?: React.ReactNode }) {
  return <div className={styles.head}>
    <h3>{title}</h3>
    {meta ? <span className={styles.meta}>{meta}</span> : null}
    <span className={styles.fill} />
    {children}
  </div>;
}

// Brief (PREP-004) ---------------------------------------------------------

function Brief({ prep }: { prep: PrepStore }) {
  const { session } = prep;
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(session.title);
  const [intent, setIntent] = useState(session.intent ?? "");
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (!editing) { setTitle(session.title); setIntent(session.intent ?? ""); } }, [editing, session.title, session.intent]);
  useEffect(() => { if (editing) field.current?.focus(); }, [editing]);

  return <section className={styles.section} aria-label="Session brief">
    <Head title="Session brief">
      <IconButton className={styles.headAction} label={editing ? "Done editing the brief" : "Edit the brief"} aria-pressed={editing} onClick={() => setEditing(was => !was)}>
        <Glyph name={editing ? "check" : "edit"} size={16} />
      </IconButton>
    </Head>
    {editing ? <div className={styles.briefFields}
      onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); setEditing(false); } }}>
      <label className={styles.fieldLabel}>Title
        <input className={styles.input} value={title} maxLength={200} onChange={event => setTitle(event.target.value)} onBlur={() => void prep.describe(title, intent)} />
      </label>
      <label className={styles.fieldLabel}>What tonight is for
        <textarea ref={field} className={styles.textarea} rows={4} maxLength={500} value={intent} placeholder="Where it begins, and what it puts under pressure."
          onChange={event => setIntent(event.target.value)} onBlur={() => void prep.describe(title, intent)} />
      </label>
    </div> : session.intent
      ? <p className={styles.brief}>{session.intent}</p>
      : <button type="button" className={styles.prompt} onClick={() => setEditing(true)}>What is tonight for?</button>}
  </section>;
}

// Scenes & beats (PREP-005) --------------------------------------------------

function Scenes({ prep, selected }: { prep: PrepStore; selected: readonly ObjectRef[] }) {
  const [open, setOpen] = useState<SceneId | "loose" | null>(prep.scenes[0]?.id ?? (prep.beats.length ? "loose" : null));
  const [naming, setNaming] = useState(false);
  const loose = prep.beats.filter(beat => beat.sceneId === null);
  useEffect(() => {
    if (open && open !== "loose" && !prep.scenes.some(scene => scene.id === open)) setOpen(prep.scenes[0]?.id ?? null);
  }, [open, prep.scenes]);

  return <section className={styles.section} aria-label="Scenes and beats">
    <Head title="Scenes & beats" meta={`${prep.scenes.length} scene${prep.scenes.length === 1 ? "" : "s"} · ${prep.beats.length} beat${prep.beats.length === 1 ? "" : "s"}`}>
      <IconButton className={styles.headAction} label="Add a scene" onClick={() => setNaming(true)}><Glyph name="plus" size={16} /></IconButton>
    </Head>
    {prep.scenes.length === 0 && loose.length === 0 && !naming
      ? <p className={styles.empty}>Add a scene with + to group related beats.</p> : null}
    <ul className={styles.scenes}>
      {prep.scenes.map(scene => <SceneRow key={scene.id} scene={scene} beats={prep.beats.filter(beat => beat.sceneId === scene.id)}
        open={open === scene.id} onToggle={() => setOpen(was => (was === scene.id ? null : scene.id))} prep={prep} selected={selected} />)}
      {loose.length ? <SceneRow scene={null} beats={loose} open={open === "loose"} onToggle={() => setOpen(was => (was === "loose" ? null : "loose"))} prep={prep} selected={selected} /> : null}
    </ul>
    {naming ? <LineInput label="New scene" placeholder="Name the scene" onDone={value => { setNaming(false); if (value) setOpen(prep.addScene(value)); }} /> : null}
  </section>;
}

function SceneRow({ scene, beats, open, onToggle, prep, selected }: {
  scene: Scene | null; beats: readonly Beat[]; open: boolean; onToggle: () => void; prep: PrepStore; selected: readonly ObjectRef[];
}) {
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const title = scene?.title ?? "Not in a scene";
  const sceneId = scene?.id ?? null;
  return <li className={styles.scene}>
    {renaming && scene ? <LineInput label="Scene name" initial={scene.title} onDone={value => { setRenaming(false); if (value) prep.renameScene(scene.id, value); }} />
      : <button type="button" className={styles.sceneRow} aria-expanded={open} data-open={open || undefined} onClick={onToggle}>
        <Glyph name="stage" size={16} />
        <span className={styles.sceneTitle}>{title}</span>
        <span className={styles.meta}>{beats.length} {beats.length === 1 ? "beat" : "beats"}</span>
      </button>}
    {open ? <div className={styles.sceneBody}>
      {scene?.purpose ? <p className={styles.purpose}>{scene.purpose}</p> : null}
      {beats.length ? <ol className={styles.beats}>{beats.map((beat, index) => <BeatLine key={beat.id} beat={beat} first={index === 0} last={index === beats.length - 1} prep={prep} />)}</ol> : null}
      {adding ? <LineInput label="New beat" placeholder="What happens?" multiline onDone={value => { setAdding(false); if (value) prep.add(value, selected, sceneId); }} /> : null}
      <div className={styles.sceneActions}>
        <button type="button" onClick={() => setAdding(true)}>{selected.length ? `Add beat about ${selected.length === 1 ? selected[0]!.label : `${selected.length} cards`}` : "Add beat"}</button>
        {scene ? <><button type="button" onClick={() => setRenaming(true)}>Rename</button>
          <button type="button" onClick={() => prep.removeScene(scene.id)}>Remove scene</button></> : null}
      </div>
    </div> : null}
  </li>;
}

function BeatLine({ beat, first, last, prep }: { beat: Beat; first: boolean; last: boolean; prep: PrepStore }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <li className={styles.beatEditing}>
    {beat.storySource?<p className={styles.meta}>This session only · <a onMouseDown={e=>e.preventDefault()} href={"/narrative?source="+encodeURIComponent(beat.storySource)}>Edit story</a></p>:null}
    <LineInput label="Beat" initial={beat.body} multiline onDone={value => { setEditing(false); if (value) prep.reword(beat.id, value); }} />
    <div className={styles.sceneActions}>
      <button type="button" disabled={first} onMouseDown={event => event.preventDefault()} onClick={() => prep.shift(beat.id, -1)}>Earlier</button>
      <button type="button" disabled={last} onMouseDown={event => event.preventDefault()} onClick={() => prep.shift(beat.id, 1)}>Later</button>
      <button type="button" onMouseDown={event => event.preventDefault()} onClick={() => { setEditing(false); prep.drop(beat.id); }}>Remove</button>
    </div>
  </li>;
  return <li className={styles.beat}>
    <button type="button" className={styles.beatButton} onClick={() => setEditing(true)} title={[beat.refs.length ? `About ${beat.refs.map(ref => ref.label).join(", ")}` : "", beat.author === "librarian" ? "Written by the Librarian" : ""].filter(Boolean).join(". ") || undefined}>
      · {beat.body}{beat.sourceChange === null ? <span className={styles.proposed}> (no longer on the Story canvas)</span> : null}
    </button>
  </li>;
}

// In context (PREP-006) ------------------------------------------------------

function InContext({ prep, objects, selected, onReveal }: { prep: PrepStore; objects: readonly ObjectRef[]; selected: readonly ObjectRef[]; onReveal: (ref: ObjectRef) => void }) {
  const sections = prep.context.flatMap(entry => (entry.target.kind === "section" ? [{ entry, target: entry.target }] : []));
  const shown = objects.slice(0, FACES);
  return <section className={styles.section} aria-label="In context">
    <Head title="In context" meta={String(objects.length)}>
      <IconButton className={styles.headAction} label={selected.length ? `Bring ${selected.length === 1 ? selected[0]!.label : `${selected.length} cards`} into the session` : "Select something on the canvas to bring it into the session"}
        disabled={selected.length === 0} onClick={() => prep.bring(selected)}><Glyph name="plus" size={16} /></IconButton>
    </Head>
    {objects.length === 0 ? <p className={styles.empty}>Nothing brought forward yet. Select something on the canvas and press +.</p> : <>
      <ul className={styles.faces} aria-label={`${objects.length} in context`}>
        {shown.map(ref => <li key={ref.objectId}>
          <button type="button" className={styles.face} aria-label={ref.label} title={ref.label} data-initials={ref.image ? undefined : initials(ref.label)} onClick={() => onReveal(ref)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {ref.image ? <img src={ref.image} alt="" draggable={false} /> : null}
          </button>
        </li>)}
        {objects.length > shown.length ? <li className={styles.more} aria-hidden="true">+{objects.length - shown.length}</li> : null}
      </ul>
      {sections.length ? <div className={styles.chips}>{sections.map(({ entry, target }) =>
        <span key={entry.id} className={styles.chip}><Glyph name="canvas" size={14} />{target.title} · whole section</span>)}</div> : null}
    </>}
  </section>;
}

const initials = (label: string) => label.split(/\s+/).filter(word => /^[\p{L}]/u.test(word)).slice(0, 2).map(word => word[0]!.toUpperCase()).join("");

// Checklist (PREP-007) -------------------------------------------------------

function Checklist({ prep }: { prep: PrepStore }) {
  const [adding, setAdding] = useState(false);
  const open = prep.checklist.filter(item => !item.done).length;
  return <section className={styles.section} aria-label="Checklist">
    <Head title="Checklist" meta={prep.checklist.length ? `${open} open` : undefined}>
      <IconButton className={styles.headAction} label="Add to the checklist" onClick={() => setAdding(true)}><Glyph name="plus" size={16} /></IconButton>
    </Head>
    {prep.checklist.length === 0 && !adding ? <p className={styles.empty}>Practical things to do before the table sits down.</p> : null}
    <ul className={styles.checklist}>
      {prep.checklist.map(item => <li key={item.id} className={styles.item} data-done={item.done || undefined}>
        <label>
          <input type="checkbox" checked={item.done} onChange={() => prep.toggleItem(item.id)} />
          <span>{item.body}</span>
        </label>
        <button type="button" className={styles.itemRemove} aria-label={`Remove “${item.body}”`} onClick={() => prep.dropItem(item.id)}><Glyph name="close" size={12} /></button>
      </li>)}
    </ul>
    {adding ? <LineInput label="New checklist item" placeholder="Something to do before play" onDone={value => { setAdding(false); if (value) prep.addItem(value); }} /> : null}
  </section>;
}

// Readiness (PREP-010) -------------------------------------------------------

function Readiness({ prep, onEnterStage }: { prep: PrepStore; onEnterStage?: (session: Session) => void }) {
  const value = readiness(prep.prep);
  const [moving, setMoving] = useState(false);
  const { state } = prep.session;
  const live = state === "in_play";
  const go = async (move: "ready" | "unready" | "start") => {
    setMoving(true);
    const saved = await prep.move(move);
    setMoving(false);
    if (saved && move === "start") onEnterStage?.(saved);
  };
  return <footer className={styles.readiness}>
    <p>Readiness · {live ? "live now" : readinessLine(value)}</p>
    <div className={styles.readinessActions}>
      <Button variant="secondary" aria-pressed={state === "ready"} disabled={moving || live}
        onClick={() => void go(state === "ready" ? "unready" : "ready")}>{state === "ready" ? "Ready" : "Mark ready"}</Button>
      <Button variant="primary" disabled={moving || live} onClick={() => void go("start")}>
        <Glyph name="stage" size={16} />{live ? "In Stage" : "Enter Stage"}
      </Button>
    </div>
  </footer>;
}

// A one-line (or short multi-line) entry that commits on Enter or blur ----------

function LineInput({ label, initial = "", placeholder, multiline = false, onDone }: {
  label: string; initial?: string; placeholder?: string; multiline?: boolean; onDone: (value: string | null) => void;
}) {
  const [value, setValue] = useState(initial);
  const done = useRef(false);
  const finish = (commit: boolean) => {
    if (done.current) return;
    done.current = true;
    onDone(commit && value.trim() ? value.trim() : null);
  };
  const common = {
    "aria-label": label,
    placeholder,
    value,
    autoFocus: true,
    maxLength: multiline ? 2000 : 200,
    onBlur: () => finish(true),
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); finish(false); }
      else if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); finish(true); }
    }
  };
  return multiline
    ? <textarea className={styles.textarea} rows={2} {...common} onChange={event => setValue(event.target.value)} />
    : <input className={styles.input} {...common} onChange={event => setValue(event.target.value)} />;
}
