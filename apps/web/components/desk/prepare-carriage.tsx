"use client";

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";

import { CarriageHeader, CarriageShell } from "@/components/carriage/carriage";
import { Button, IconButton } from "@/components/ui/control";
import { Glyph } from "@/components/ui/glyph";
import type { WorkspaceCarriageRenderProps } from "@/components/workspace/workspace-shell";
import type { Beat, ObjectRef, Prep, Scene, SceneId, Session } from "@/lib/world/model";
import { contextObjects, readiness, readinessLine, sessionLine } from "@/lib/world/session";

import { PrepMe } from "@/components/prep/prep-me";
import { SceneFinder, SessionStart, spotAt, StoryDrawers, StoryTie, type Carried, type Finding } from "@/components/prep/session-scenes";
import type { SceneSpot } from "@/app/prepare/actions";
import { Confirm } from "@/components/ui/confirm";
import { fixWords, lacks, namesScene } from "@/lib/prep/sheet";
import { NOTHING_AHEAD, sourcesOf, type Ahead } from "@/lib/story/start";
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
  /** Brings a scene of the story into the session. Says what went wrong, or nothing. */
  bring?(scene: { id: string; title: string }, spot?: SceneSpot): Promise<string | null>;
  /** The story changed, so the session is read again. */
  reread?(): Promise<boolean>;
}>;

/** What the Canvas lens needs: tonight's objects, and what to call them. */
export type PrepLens = Readonly<{ objectIds: ReadonlySet<string>; count: number; sessionNumber: number; /** Scenes of the story this session holds. */ scenes?: ReadonlySet<string>; /** The one it starts at. */ starts?: string }>;
/** While the GM is looking for a scene, a click on one in the story chooses it. */
export type PrepPicking = Readonly<{ kind: Finding; pick: (scene: { id: string; title: string }) => void; cancel: () => void }>;

const FACES = 10;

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
  onAsk,
  story: told,
  planned: stretch,
  ready,
  onPicking,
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
  /** Asks the Librarian, there and then. */
  onAsk?: (text: string) => void;
  /** The story as it stands on the canvas beside this, when it is newer than what the session was opened with. */
  story?: Ahead;
  planned?: Prep["planned"];
  /** Saves the story first, so a scene is brought in as it looks now. */
  ready?: (sceneId?: string) => Promise<unknown>;
  /** The canvas beside this can choose a scene. Told when to, and when to stop. */
  onPicking?: (picking: PrepPicking | null) => void;
  onCollapse: () => void;
  carriage?: WorkspaceCarriageRenderProps;
}) {
  const prep = usePrep(initial);
  const { session } = prep;
  const story = told ?? prep.prep.story ?? NOTHING_AHEAD, planned = told ? stretch : prep.prep.planned;
  const [finding, setFinding] = useState<Finding | null>(null), [open, setOpen] = useState<SceneId | "loose" | null>(prep.scenes[0]?.id ?? (prep.beats.length ? "loose" : null));
  const carried = useRef<Carried | null>(null), asked = useRef<HTMLElement | null>(null);
  const { bringScene, newScene, moveScene, reread } = prep;

  /** Whatever way a scene was chosen, it goes where the GM was looking, and opens. */
  const settle = useCallback((id: SceneId | null) => { if (id) setOpen(id); return id; }, []);
  const find = useCallback((kind: Finding | null) => { if (kind) asked.current = document.activeElement as HTMLElement | null; setFinding(kind); }, []);
  const stopFinding = () => { find(null); requestAnimationFrame(() => asked.current?.isConnected && asked.current.focus()); };
  const bring = useCallback((scene: { id: string; title: string }, spot: SceneSpot = {}) => { find(null); return bringScene(scene, spot, ready && (() => ready(scene.id))).then(settle); }, [bringScene, find, ready, settle]);
  const spotFor = (kind: Finding): SceneSpot => kind === "start" ? { first: true } : {};
  useImperativeHandle(controls, () => ({ absorb: prep.absorb, reread, bring: async (scene, spot) => await bring(scene, spot) ? null : "Couldn’t add that scene." }), [bring, prep.absorb, reread]);

  // The story beside this listens for a click for as long as the finder is open.
  useEffect(() => {
    if (!finding || !onPicking) return;
    onPicking({ kind: finding, pick: scene => void bring(scene, spotFor(finding)), cancel: () => find(null) });
    return () => onPicking(null);
  }, [bring, find, finding, onPicking]);
  // Sent here from the Desk to pick a scene by eye.
  useEffect(() => {
    const url = new URL(window.location.href), kind = url.searchParams.get("pick");
    if (!onPicking || kind !== "start" && kind !== "add") return;
    url.searchParams.delete("pick");
    window.history.replaceState(null, "", url);
    find(kind);
  }, [find, onPicking]);

  const drop = (event: React.DragEvent) => {
    const what = carried.current, spot = spotAt(event);
    carried.current = null;
    if (!what) return;
    event.preventDefault();
    if ("story" in what) void bring(what.story, spot ?? {});
    else if (spot?.first) moveScene(what.scene, prep.scenes[0]!.id);
    else if (spot?.before !== undefined) moveScene(what.scene, spot.before);
  };
  const finder = (kind: Finding) => finding === kind ? <SceneFinder kind={kind} prep={prep.prep} story={story} sessionNumber={session.number} picking={!!onPicking} pickHref={`/session/${session.id}?view=story&pick=${kind}`} onClose={stopFinding}
    onScene={id => { stopFinding(); if (kind === "start") moveScene(id, prep.scenes[0]!.id); settle(id); }} onStory={offer => void bring(offer, spotFor(kind))}
    onNew={title => { find(null); void newScene(title, spotFor(kind), ready && (() => ready())).then(settle); }} /> : null;

  const objects = useMemo(() => contextObjects(prep.prep), [prep.prep]);
  const ids = useMemo(() => objects.map(ref => ref.objectId).join("|"), [objects]);
  const held = [...sourcesOf(prep.prep).values()].join("|"), starts = prep.scenes[0] && sourcesOf(prep.prep).get(prep.scenes[0].id);
  useEffect(() => {
    onLens?.({ objectIds: new Set(objects.map(ref => ref.objectId as string)), count: objects.length, sessionNumber: session.number, scenes: new Set(held ? held.split("|") : []), starts });
    // `ids` and `held` stand for the sets: the lens moves only when what is in the session does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, held, starts, session.number, onLens]);

  return (
    <CarriageShell {...carriage} side="left" id="carriage-prepare" variant="prepare" ariaLabel="Prepare"
      header={<CarriageHeader side="left" title="Prepare" variant="prepare" icon={<Glyph name="sessions" size={18} />} eyebrow={sessionLine(session)} onCollapse={onCollapse} />}
      footer={<Readiness prep={prep} onEnterStage={onEnterStage} />}
    >
      <div className={styles.body} data-takes-scenes={session.id} onDragOver={event => { if (carried.current) { event.preventDefault(); event.dataTransfer.dropEffect = "scene" in carried.current ? "move" : "copy"; } }} onDrop={drop}>
        {prep.problem ? <p className={styles.problem} role="alert">{prep.problem} <button type="button" onClick={prep.dismissProblem}>Dismiss</button></p> : null}
        <PrepMe prep={initial} onAsk={onAsk}>
          <SessionStart prep={prep} story={story} finding={finding === "start"} carried={carried} onFind={() => find("start")} onStory={offer => void bring(offer, { first: true })}>{finder("start")}</SessionStart>
        </PrepMe>
        <Brief prep={prep} />
        <StoryDrawers prep={prep} story={story} planned={planned} carried={carried} onStory={offer => void bring(offer)} onAddAll={onAddPlanned && (async () => { await ready?.(); return onAddPlanned(session.number); })} />
        <Scenes prep={prep} story={story} open={open} onOpen={setOpen} carried={carried} selected={selected} onAsk={onAsk} onFind={() => find("add")}>{finder("add")}</Scenes>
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
      <IconButton className={styles.headAction} label={editing ? "Done" : "Edit brief"} aria-pressed={editing} onClick={() => setEditing(was => !was)}>
        <Glyph name={editing ? "check" : "edit"} size={16} />
      </IconButton>
    </Head>
    {editing ? <div className={styles.briefFields}
      onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); setEditing(false); } }}>
      <label className={styles.fieldLabel}>Title
        <input className={styles.input} value={title} maxLength={200} onChange={event => setTitle(event.target.value)} onBlur={() => void prep.describe(title, intent)} />
      </label>
      <label className={styles.fieldLabel}>Aim
        <textarea ref={field} className={styles.textarea} rows={4} maxLength={500} value={intent}
          onChange={event => setIntent(event.target.value)} onBlur={() => void prep.describe(title, intent)} />
      </label>
    </div> : session.intent
      ? <p className={styles.brief}>{session.intent}</p>
      : <button type="button" className={styles.prompt} onClick={() => setEditing(true)}>Add a brief…</button>}
  </section>;
}

// Scenes & beats (PREP-005) --------------------------------------------------

function Scenes({ prep, story, open, onOpen, carried, selected, onAsk, onFind, children }: {
  prep: PrepStore; story: Ahead; open: SceneId | "loose" | null; onOpen: (id: SceneId | "loose" | null) => void; carried: RefObject<Carried | null>; selected: readonly ObjectRef[];
  onAsk?: (text: string) => void; onFind: () => void; /** The finder, while it is open here. */ children?: ReactNode;
}) {
  const [over, setOver] = useState<string | null>(null);
  const loose = prep.beats.filter(beat => beat.sceneId === null), sources = sourcesOf(prep.prep), named = new Map(prep.scenes.map(s => [s.id, s.title])), count = prep.beats.filter(b => !b.sceneId || !namesScene(b, named.get(b.sceneId) ?? "")).length;
  useEffect(() => {
    if (open && open !== "loose" && !prep.scenes.some(scene => scene.id === open)) onOpen(prep.scenes[0]?.id ?? null);
  }, [onOpen, open, prep.scenes]);

  return <section className={styles.section} aria-label="Scenes and beats" onDragOver={event => { if (carried.current) { const spot = spotAt(event); setOver(spot?.before === null ? "end" : spot?.before ?? null); } }} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(null); }} onDrop={() => setOver(null)}>
    <Head title="Scenes & beats" meta={[prep.scenes.length ? `${prep.scenes.length} scene${prep.scenes.length === 1 ? "" : "s"}` : "", count ? `${count} beat${count === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ")}>
      <IconButton className={styles.headAction} label="Add a scene" aria-expanded={!!children} onClick={onFind}><Glyph name="plus" size={16} /></IconButton>
    </Head>
    {children}
    {prep.scenes.length === 0 && loose.length === 0 && !children
      ? <p className={styles.empty}>No scenes yet</p> : null}
    <ul className={styles.scenes} data-over={over === "end" || undefined}>
      {prep.scenes.map((scene, at) => <SceneRow key={scene.id} scene={scene} at={at} count={prep.scenes.length} over={over === scene.id} carried={carried} beats={prep.beats.filter(beat => beat.sceneId === scene.id)}
        tie={<StoryTie scene={scene} source={sources.get(scene.id)} story={story} prep={prep} />}
        open={open === scene.id} onToggle={() => onOpen(open === scene.id ? null : scene.id)} prep={prep} selected={selected} onAsk={onAsk} />)}
      {loose.length ? <SceneRow scene={null} beats={loose} open={open === "loose"} onToggle={() => onOpen(open === "loose" ? null : "loose")} prep={prep} selected={selected} /> : null}
    </ul>
  </section>;
}

function SceneRow({ scene, at = 0, count = 0, over, carried, tie, beats: held, open, onToggle, prep, selected, onAsk }: {
  scene: Scene | null; /** Its place in the running order. */ at?: number; count?: number; /** Something held would land in front of it. */ over?: boolean; carried?: RefObject<Carried | null>; tie?: ReactNode; beats: readonly Beat[]; open: boolean; onToggle: () => void; prep: PrepStore; selected: readonly ObjectRef[]; onAsk?: (text: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [leaving, setLeaving] = useState(false), leave = useRef<HTMLButtonElement>(null);
  const title = scene?.title ?? "Other beats";
  const sceneId = scene?.id ?? null;
  const missing = scene ? lacks(scene, held) : [], head = scene && held.find(b => namesScene(b, scene.title)), beats = head ? held.filter(b => b !== head) : held;
  const place = selected.length === 1 && selected[0]!.kind === "place" && selected[0]!.objectId !== scene?.place?.objectId ? selected[0]! : null;
  const step = (by: number) => { const ids = prep.scenes.map(s => s.id), [moved] = ids.splice(at, 1); ids.splice(at + by, 0, moved!); prep.orderScenes(ids); };
  return <li className={styles.scene} data-session-scene={scene?.id} data-over={over || undefined}>
    {renaming && scene ? <LineInput label="Scene name" initial={scene.title} onDone={value => { setRenaming(false); if (value) prep.renameScene(scene.id, value); }} />
      : <button type="button" className={styles.sceneRow} aria-expanded={open} data-open={open || undefined} onClick={onToggle} draggable={!!scene && count > 1}
        onDragStart={event => { if (!scene || !carried) return; carried.current = { scene: scene.id }; event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", scene.title); }} onDragEnd={() => { if (carried) carried.current = null; }}>
        <Glyph name="stage" size={16} />
        <span className={styles.sceneTitle}>{title}</span>
        <span className={styles.meta}>{beats.length} {beats.length === 1 ? "beat" : "beats"}</span>
      </button>}
    {tie}
    {scene && missing.length ? <p className={styles.missing}><span>{sentence(missing)}</span>{onAsk ? <button type="button" aria-label={`Fill in “${scene.title}”`} onClick={() => onAsk(fixWords(scene.title, missing))}>Fill in</button> : null}</p> : null}
    {open ? <div className={styles.sceneBody}>
      {scene?.place ? <p className={styles.meta}>{scene.place.label}</p> : null}
      {scene?.purpose ? <p className={styles.purpose}>{scene.purpose}</p> : null}
      {beats.length ? <ol className={styles.beats}>{beats.map((beat, index) => <BeatLine key={beat.id} beat={beat} first={index === 0} last={index === beats.length - 1} prep={prep} />)}</ol> : null}
      {adding ? <LineInput label="New beat" placeholder="What happens?" multiline onDone={value => { setAdding(false); if (value) prep.add(value, selected, sceneId); }} /> : null}
      <div className={styles.sceneActions}>
        <button type="button" onClick={() => setAdding(true)}>{selected.length ? `Add beat about ${selected.length === 1 ? selected[0]!.label : `${selected.length} cards`}` : "Add beat"}</button>
        {scene && place ? <button type="button" onClick={() => prep.placeScene(scene.id, place)}>Set it at {place.label}</button> : null}
        {scene ? <>{at > 0 ? <><button type="button" onClick={() => prep.moveScene(scene.id, prep.scenes[0]!.id)}>Start here</button><button type="button" onClick={() => step(-1)}>Earlier</button></> : null}
          {at < count - 1 ? <button type="button" onClick={() => step(1)}>Later</button> : null}
          {head ? <a href={"/narrative?source=" + encodeURIComponent(head.storySource!)}>Edit in Story</a> : null}
          <button type="button" onClick={() => setRenaming(true)}>Rename</button>
          <button ref={leave} type="button" aria-haspopup="dialog" onClick={() => setLeaving(true)}>Remove scene</button></>
          : <button ref={leave} type="button" aria-haspopup="dialog" onClick={() => setLeaving(true)}>{beats.length === 1 ? "Remove" : "Remove all"}</button>}
        {leaving ? <Confirm triggerRef={leave} title={scene ? `Remove “${scene.title}”?` : beats.length === 1 ? "Remove this beat?" : `Remove these ${beats.length} beats?`} act="Remove" onClose={restore => { setLeaving(false); if (restore) leave.current?.focus(); }}
          onConfirm={() => { setLeaving(false); if (scene) prep.removeScene(scene.id); else beats.forEach(beat => prep.drop(beat.id)); }}>
          {scene ? head ? "It leaves this session and stays in Story." : `It leaves this session${beats.length ? `, with its ${beats.length === 1 ? "beat" : `${beats.length} beats`}` : ""}. It isn’t in Story, so you can’t bring it back.` : "They’re only in this session, so you can’t bring them back."}</Confirm> : null}
      </div>
    </div> : null}
  </li>;
}

const sentence = (parts: readonly string[]) => { const said = parts.join(", "); return said[0]!.toUpperCase() + said.slice(1); };

function BeatLine({ beat, first, last, prep }: { beat: Beat; first: boolean; last: boolean; prep: PrepStore }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <li className={styles.beatEditing}>
    {beat.storySource?<p className={styles.meta}><a onMouseDown={e=>e.preventDefault()} href={"/narrative?source="+encodeURIComponent(beat.storySource)}>Edit in Story</a></p>:null}
    <LineInput label="Beat" initial={beat.body} multiline onDone={value => { setEditing(false); if (value) prep.reword(beat.id, value); }} />
    <div className={styles.sceneActions}>
      <button type="button" disabled={first} onMouseDown={event => event.preventDefault()} onClick={() => prep.shift(beat.id, -1)}>Earlier</button>
      <button type="button" disabled={last} onMouseDown={event => event.preventDefault()} onClick={() => prep.shift(beat.id, 1)}>Later</button>
      <button type="button" onMouseDown={event => event.preventDefault()} onClick={() => { setEditing(false); prep.drop(beat.id); }}>Remove</button>
    </div>
  </li>;
  return <li className={styles.beat}>
    <button type="button" className={styles.beatButton} onClick={() => setEditing(true)} title={[beat.refs.length ? `About ${beat.refs.map(ref => ref.label).join(", ")}` : "", beat.author === "librarian" ? "By the Librarian" : ""].filter(Boolean).join(". ") || undefined}>
      · {beat.body}{beat.sourceChange === null ? <span className={styles.proposed}> · removed from Story</span> : null}
    </button>
  </li>;
}

// In context (PREP-006) ------------------------------------------------------

function InContext({ prep, objects, selected, onReveal }: { prep: PrepStore; objects: readonly ObjectRef[]; selected: readonly ObjectRef[]; onReveal: (ref: ObjectRef) => void }) {
  const sections = prep.context.flatMap(entry => (entry.target.kind === "section" ? [{ entry, target: entry.target }] : []));
  const shown = objects.slice(0, FACES);
  return <section className={styles.section} aria-label="Session cards">
    <Head title="Session cards" meta={objects.length ? String(objects.length) : ""}>
      <IconButton className={styles.headAction} label={selected.length ? `Add ${selected.length === 1 ? selected[0]!.label : `${selected.length} cards`} to this session` : "Select cards to add"}
        disabled={selected.length === 0} onClick={() => prep.bring(selected)}><Glyph name="plus" size={16} /></IconButton>
    </Head>
    {objects.length === 0 ? <p className={styles.empty}>No cards yet</p> : <>
      <ul className={styles.faces} aria-label={`${objects.length} session cards`}>
        {shown.map(ref => <li key={ref.objectId}>
          <button type="button" className={styles.face} aria-label={ref.label} title={ref.label} data-initials={ref.image ? undefined : initials(ref.label)} onClick={() => onReveal(ref)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {ref.image ? <img src={ref.image} alt="" draggable={false} /> : null}
          </button>
        </li>)}
        {objects.length > shown.length ? <li className={styles.more} aria-hidden="true">+{objects.length - shown.length}</li> : null}
      </ul>
      {sections.length ? <div className={styles.chips}>{sections.map(({ entry, target }) =>
        <span key={entry.id} className={styles.chip}><Glyph name="canvas" size={14} />{target.title}</span>)}</div> : null}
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
      <IconButton className={styles.headAction} label="Add to checklist" onClick={() => setAdding(true)}><Glyph name="plus" size={16} /></IconButton>
    </Head>
    {prep.checklist.length === 0 && !adding ? <p className={styles.empty}>Nothing to do yet</p> : null}
    <ul className={styles.checklist}>
      {prep.checklist.map(item => <li key={item.id} className={styles.item} data-done={item.done || undefined}>
        <label>
          <input type="checkbox" checked={item.done} onChange={() => prep.toggleItem(item.id)} />
          <span>{item.body}</span>
        </label>
        <button type="button" className={styles.itemRemove} aria-label={`Remove “${item.body}”`} onClick={() => prep.dropItem(item.id)}><Glyph name="close" size={12} /></button>
      </li>)}
    </ul>
    {adding ? <LineInput label="New checklist item" placeholder="To do" onDone={value => { setAdding(false); if (value) prep.addItem(value); }} /> : null}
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
    <p>{live ? "Live now" : readinessLine(value)}</p>
    <div className={styles.readinessActions}>
      <Button variant="secondary" aria-pressed={state === "ready"} disabled={moving || live}
        onClick={() => void go(state === "ready" ? "unready" : "ready")}>{state === "ready" ? "Ready" : "Mark ready"}</Button>
      <Button variant="primary" disabled={moving} onClick={() => live ? onEnterStage?.(prep.session) : void go("start")}>
        <Glyph name="stage" size={16} />{live ? "Return to Stage" : "Start session"}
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
