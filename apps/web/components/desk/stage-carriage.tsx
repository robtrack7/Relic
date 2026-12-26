"use client";
import {readPlayPreference,savePlayPreference} from "./play-preferences";

import { useEffect, useImperativeHandle, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";

import { CarriageHeader, CarriageShell } from "@/components/carriage/carriage";
import { Button } from "@/components/ui/control";
import { Glyph, type GlyphName } from "@/components/ui/glyph";
import type { WorkspaceCarriageRenderProps } from "@/components/workspace/workspace-shell";
import { DiceError, readReceipt, roll, rollReceipt } from "@/lib/mechanics/dice";
import { Rolled } from "./rolled";
import type { Beat, Capture, ObjectRef, Participant, ParticipantId, Prep, Scene, Session } from "@/lib/world/model";
import { contextObjects, undoRemaining } from "@/lib/world/session";

import { hereIn, reachedIn, wayBack, waysOn, type Here, type Route } from "@/lib/story/route";
import { BoardMark } from "./board-mark";
import type { PrepControls, PrepLens } from "./prepare-carriage";
import { StageFocus } from "./stage-focus";
import {Transcripts} from "./transcripts";
import { LocalRecordings } from "./local-recordings";
import { useStageAudio } from "./use-stage-audio";
import { usePrep, type PrepStore } from "./use-prep";
import styles from "./stage.module.css";

/**
 * The Stage carriage (STG-002, Figma 370:535): the compact live-play surface
 * at the left of the same Desk. Session clock and LIVE, where the table is in
 * the plan, the encounter, what is in this scene, what was captured, and the
 * persistent live actions.
 *
 * Stage changes attention, never identity: every face here is a reference to
 * the same World Object the Canvas shows, and nothing here writes truth.
 */
export function StageCarriage({
  initial,
  controls,
  onReveal,
  onOpen,
  onBuilder,
  onLens,
  onEnded,
  onCollapse,
  route,
  onPlay,
  onStore,
  carriage
}: {
  initial: Prep;
  controls: RefObject<PrepControls | null>;
  /** Locate an object on the Canvas (bringing it there if it is not). */
  onReveal: (ref: ObjectRef) => void;
  /** Deep activation: open the object in Focus; a participant opens on its mechanics (STG-013). */
  onOpen: (ref: ObjectRef, page?: "overview" | "mechanics") => void;
  onBuilder: (ref: ObjectRef) => void;
  onLens?: (lens: PrepLens) => void;
  /** The undo window has passed: Settlement takes it from here. */
  onEnded: (session: Session) => void;
  onCollapse: () => void;
  /** The story behind tonight's scenes, so what comes next follows its lines and branches. */
  route?: Route;
  /** Goes there, when the surface beside it has something to save first. */
  onPlay?: (here: Here) => void;
  /** Tells the surface beside it where play has got to. */
  onStore?: (store: PrepStore) => void;
  carriage?: WorkspaceCarriageRenderProps;
}) {
  const prep = usePrep(initial);
  // The surface draws from what this holds, so it hears of every change.
  useEffect(() => { onStore?.(prep); }, [onStore, prep.prep]); // eslint-disable-line react-hooks/exhaustive-deps
  const rollSheet = async (expression:string) => {
    if(prep.session.state!=="in_play") return "Session ended.";
    try {
      const receipt=rollReceipt(roll(expression, Math.random, "Sheet"));
      const saved=await prep.capture("roll",receipt);
      return saved ? receipt : receipt+" · May not be saved";
    } catch { return "Couldn’t roll that."; }
  };
  useImperativeHandle(controls, () => ({ absorb: prep.absorb, reread: prep.reread, rollSheet }));
  const now = useNow();
  const { session, stage } = prep;
  const scene = prep.scenes.find(item => item.id === stage.sceneId) ?? null;
  const sceneRefs = useMemo(() => refsOf(scene, prep.beats), [scene, prep.beats]);

  // Stage foregrounds the scene, the encounter and what was prepared (STG-003).
  const lensIds = useMemo(() => {
    const ids = new Set<string>([...sceneRefs, ...contextObjects(prep.prep)].map(ref => ref.objectId as string));
    for (const participant of stage.encounter?.participants ?? []) if (participant.subject.kind === "object") ids.add(participant.subject.object.objectId);
    return ids;
  }, [sceneRefs, prep.prep, stage.encounter]);
  const lensKey = [...lensIds].join("|");
  useEffect(() => {
    onLens?.({ objectIds: lensIds, count: lensIds.size, sessionNumber: session.number });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lensKey, session.number, onLens]);

  // Focus, centred in Stage (STG-013): one participant's Encounter Reference.
  const [focusId, setFocusId] = useState<ParticipantId | null>(null);
  const [stageLayout, setStageLayout] = useState<StageLayout>("focused");
  const focused = stage.encounter?.participants.find(item => item.id === focusId) ?? null;
  const slot = useSlot("stage-focus-slot");

  const ended = session.state === "played";
  const elapsed = session.startedAt ? (ended && session.endedAt ? Date.parse(session.endedAt) : now) - Date.parse(session.startedAt) : 0;

  return (
    <CarriageShell {...carriage} side="left" id="carriage-stage" variant="stage" ariaLabel="Stage"
      header={<CarriageHeader side="left" title="Stage" variant="stage" icon={<Glyph name="stage" size={18} />}
        eyebrow={`Session ${session.number} · ${clock(elapsed)}`}
        actions={ended ? <span className={styles.endedPill}>Ended</span> : <span className={styles.livePill}><i aria-hidden="true" />Live</span>}
        onCollapse={onCollapse} />}
      footer={<LiveActions prep={prep} now={now} onEnded={onEnded} />}
    >
      <div className={styles.body}>
        {prep.problem ? <p className={styles.problem} role="alert">{prep.problem} <button type="button" onClick={prep.dismissProblem}>Dismiss</button></p> : null}
        {initial.sheet && !ended ? <a className={styles.sheetLink} href={`/session/${session.id}/sheet`} target="_blank" rel="noreferrer">Open run sheet</a> : null}
        <Now prep={prep} scene={scene} route={route} onPlay={onPlay ?? (here => void prep.play(here))} layout={stageLayout} onLayout={setStageLayout} />
        <EncounterSection prep={prep} sceneRefs={sceneRefs} onReveal={onReveal} onFocus={setFocusId} />
        {sceneRefs.length ? <section className={styles.section} aria-label="In this scene">
          <Head title="In this scene" />
          <ul className={styles.rail}>
            {sceneRefs.map(ref => <li key={ref.objectId}>
              <button type="button" className={styles.bubble} aria-label={ref.label} title={`${ref.label} · double-click to open`} data-initials={ref.image ? undefined : initials(ref.label)}
                onClick={() => onReveal(ref)} onDoubleClick={() => onOpen(ref)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {ref.image ? <img src={ref.image} alt="" draggable={false} /> : null}
              </button>
            </li>)}
          </ul>
        </section> : null}
        <Transcripts sessionId={session.id}/>
        {!stage.recording && <LocalRecordings sessionId={session.id} />}
        <Captured captures={stage.captures} now={now} onReveal={onReveal} />
      </div>
      {focused && slot ? createPortal(<StageFocus key={focused.id} worldId={session.worldId} participant={focused}
        returnTo={scene?.title ?? "Desk"} asOf={session.number > 1 ? `Present · Session ${session.number - 1}` : "Present"}
        onClose={() => setFocusId(null)}
        onFullFocus={ref => { setFocusId(null); onOpen(ref, "mechanics"); }}
        onBuilder={ref => { setFocusId(null); onBuilder(ref); }}
        onRoll={ended ? undefined : rollSheet}
        onHp={value => prep.setHp(focused.id, value)} />, slot) : null}
    </CarriageShell>
  );
}

function Head({ title, meta, children }: { title: string; meta?: string; children?: React.ReactNode }) {
  return <div className={styles.head}><h3>{title}</h3>{meta ? <span className={styles.meta}>{meta}</span> : null}<span className={styles.fill} />{children}</div>;
}

/** What a scene is about: its place and every object its beats name, once each. */
function refsOf(scene: Scene | null, beats: readonly Beat[]): ObjectRef[] {
  if (!scene) return [];
  const seen = new Map<string, ObjectRef>();
  if (scene.place) seen.set(scene.place.objectId, scene.place);
  for (const beat of beats) if (beat.sceneId === scene.id) for (const ref of beat.refs) if (!seen.has(ref.objectId)) seen.set(ref.objectId, ref);
  return [...seen.values()];
}

// Now (STG-004) --------------------------------------------------------------

type StageLayout = "focused" | "current-next" | "running-order";

function Now({ prep, scene, route, onPlay, layout, onLayout }: { prep: PrepStore; scene: Scene | null; route?: Route; onPlay: (here: Here) => void; layout: StageLayout; onLayout: (layout: StageLayout) => void }) {
  const [choosing, setChoosing] = useState(false);
  const beats = prep.beats.filter(beat => beat.sceneId === (scene?.id??null));
  const at = beats.findIndex(beat => beat.id === prep.stage.beatId);
  const index = scene ? prep.scenes.indexOf(scene) : -1;
  const current = beats[at];
  const linked = prep.beats.some(b => b.storySource) && prep.session.state === "in_play", { reread } = prep;
  // The story may have been changed in another tab. What was planned there is what is played here.
  useEffect(() => {
    if (!linked) return;
    const refresh = () => void reread();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [linked, reread]);
  const change = current?.sourceChange;
  const following = scene ? prep.scenes[index+1] : undefined;
  const next = current ? beats[at+1] : beats[0];
  const firstLoose = prep.beats.find(beat=>!beat.sceneId);
  const preview = next?.body ?? following?.title ?? (scene ? firstLoose?.body : undefined);
  /** A scene that came from the story is played along its lines rather than down a list. */
  const here = useMemo(() => { const at = hereIn(prep.prep); return at && route?.scenes.some(s => s.id === at.scene) ? at : null; }, [prep.prep, route]);
  const ways = here ? waysOn(route!, here) : [], back = here ? wayBack(route!, here, reachedIn(prep.prep)) : null;
  const live = prep.session.state === "in_play";
  const jump = (beat:Beat) => {
    setChoosing(false);
    prep.setPosition(beat.sceneId,beat.id);
  };
  const choose = (next: Scene) => {
    setChoosing(false);
    prep.setPosition(next.id, prep.beats.find(beat => beat.sceneId === next.id)?.id ?? null);
  };
  return <section className={styles.section} aria-label="Current scene">
    <Head title="Current scene" meta={scene ? `${index + 1} of ${prep.scenes.length}` : prep.scenes.length ? `${prep.scenes.length} ${prep.scenes.length === 1 ? "scene" : "scenes"}` : undefined}>
      <label className={styles.layoutPicker}><span className={styles.srOnly}>Stage layout</span><select aria-label="Stage layout" value={layout} onChange={event => onLayout(event.target.value as StageLayout)}>
        <option value="focused">This scene</option><option value="current-next">This and next</option><option value="running-order">All scenes</option>
      </select></label>
    </Head>
    {prep.scenes.length === 0 && !beats.length ? <p className={styles.empty}>No scenes yet</p> : <>
      <button type="button" className={styles.sceneTitle} aria-expanded={choosing} aria-label={scene ? `${scene.title}: change scene` : `${current ? "Other beats" : "No scene"}: choose a scene`} onClick={() => setChoosing(was => !was)}>
        {scene ? scene.title : current ? "Other beats" : "No scene"}
      </button>
      {scene && !here ? <div className={styles.sceneNav} aria-label="Scene navigation">
        <Button density="compact" variant="quiet" aria-label="Previous scene" disabled={index <= 0}
          onClick={() => choose(prep.scenes[index - 1]!)}><span aria-hidden="true">‹</span></Button>
        <span className={styles.sceneNavLabel}>Scene {index + 1} of {prep.scenes.length}</span>
        <Button density="compact" variant="quiet" aria-label="Next scene" disabled={index === prep.scenes.length - 1}
          onClick={() => choose(prep.scenes[index + 1]!)}><Glyph name="chevron-right" size={14} /></Button>
      </div> : null}
      {scene?.purpose && !choosing ? <p className={styles.purpose}>{scene.purpose}</p> : null}
      {choosing ? <ul className={styles.sceneChoices} aria-label="Scenes">
        <li><button type="button" onClick={()=>{setChoosing(false);prep.setPosition(null,null);}}>No scene</button></li>
        {prep.beats.filter(beat=>!beat.sceneId).map(beat=><li key={beat.id}><button type="button" onClick={()=>{setChoosing(false);prep.setPosition(null,beat.id);}}>Other beat · {beat.body}</button></li>)}
        {prep.scenes.map(item => <li key={item.id}>
          <button type="button" aria-current={item.id === scene?.id || undefined} onClick={() => choose(item)}>{item.title}</button>
          {prep.beats.filter(b=>b.sceneId===item.id).map((beat,i)=>
            <button type="button" key={beat.id} onClick={()=>jump(beat)} aria-current={current?.id===beat.id?"step":undefined}>Beat {i+1} · {beat.body}</button>)}
        </li>)}
      </ul> : null}
      {beats.length && !here ? <div className={styles.progress}>
        <span className={styles.segments}>
          {beats.map((beat, position) => <button key={beat.id} type="button" className={styles.segment} data-on={position <= at || undefined}
            aria-label={`Beat ${position + 1}: ${beat.body}`} aria-current={position === at ? "step" : undefined} onClick={() => prep.setPosition(scene?.id??null, beat.id)} />)}
        </span>
        <span className={styles.beatLine}>{at >= 0 ? `Beat ${at + 1} of ${beats.length}` : `${beats.length} ${beats.length === 1 ? "beat" : "beats"} prepared`}</span>
      </div> : null}
      {at >= 0 ? <div className={styles.beatDetail}>
        {beats[at]!.body === scene?.title ? null : <p>{beats[at]!.body}</p>}
        {current&&change!==undefined&&<aside className={styles.sourceNotice}>
          <strong>Changed in Story</strong>
          {change===null?"Removed from Story":<a href={"/narrative?source="+encodeURIComponent(current.storySource!)}>
            {change.title}
          </a>}
        </aside>}
        {here ? null : <div className={styles.beatNav}><Button density="compact" variant="secondary" disabled={at === 0} onClick={() => prep.setPosition(scene?.id??null, beats[at - 1]!.id)}>Previous beat</Button><Button density="compact" variant="secondary" disabled={at === beats.length - 1} onClick={() => prep.setPosition(scene?.id??null, beats[at + 1]!.id)}>Next beat</Button></div>}
      </div> : null}
      {here && live ? <div className={styles.ways} role="group" aria-label="Up next">
        <span className={styles.meta}>Up next</span>
        {ways.map(way => <button key={way.beat ?? way.scene} type="button" onClick={() => onPlay(way.beat ? { scene: way.scene, beat: way.beat } : { scene: way.scene })}>
          {way.beat ? null : <BoardMark size={13} />}<span>{way.title}{way.condition ? <small>{way.condition}</small> : null}</span>
        </button>)}
        {!ways.length && following ? <button type="button" onClick={() => choose(following)}><BoardMark size={13} /><span>{following.title}</span></button> : null}
        {!ways.length && !following ? <p className={styles.empty}>Nothing planned</p> : null}
        {back ? <button type="button" className={styles.wayBack} onClick={() => onPlay(back)}>Back a beat</button> : null}
      </div> : null}
      {layout === "current-next" && !here && preview ? <div className={styles.nextBeat}>
        <span className={styles.meta}>{next?"Up next":following?"Next scene":"Other beat"}</span><p>{preview}</p>
      </div> : null}
      {layout === "running-order" && <ol className={styles.runningOrder} aria-label="Running order">
        {[...prep.scenes,null].map(group=>{
          const entries=prep.beats.filter(beat=>beat.sceneId===(group?.id??null));
          if(group&&!entries.length)return <li key={group.id}><button type="button" aria-current={group.id===scene?.id||undefined}
            onClick={()=>choose(group)}><span>{group.title}</span>No beats</button></li>;
          return entries.map(beat=><li key={beat.id}><button type="button" aria-current={current?.id===beat.id||undefined}
            onClick={()=>jump(beat)}><span>{group?.title??"Other beat"}</span>{beat.body}</button></li>);
        })}
        <li><button type="button" aria-current={!scene&&!current||undefined} onClick={()=>{setChoosing(false);prep.setPosition(null,null);}}>No scene</button></li>
      </ol>}
    </>}
  </section>;
}

// Encounter (STG-009, STG-012, STG-013) --------------------------------------

function EncounterSection({ prep, sceneRefs, onReveal, onFocus }: { prep: PrepStore; sceneRefs: readonly ObjectRef[]; onReveal: (ref: ObjectRef) => void; onFocus: (participant: ParticipantId) => void }) {
  const encounter = prep.stage.encounter;
  if (!encounter) {
    const people = sceneRefs.filter(ref => ref.kind === "character");
    return people.length ? <section className={styles.section} aria-label="Encounter">
      <Head title="Encounter" />
      <Button variant="secondary" className={styles.quietButton} onClick={() => prep.startEncounter(people)}>Start with this scene’s {people.length === 1 ? "character" : `${people.length} characters`}</Button>
    </section> : null;
  }
  const tracking = encounter.tracking === "essentials";
  return <section className={styles.section} aria-label="Encounter">
    <Head title="Encounter" meta={`round ${encounter.round}`}>
      <button type="button" className={styles.textAction} onClick={prep.endEncounter}>End</button>
    </Head>
    <ol className={styles.order}>
      {encounter.participants.map(participant => <ParticipantRow key={participant.id} participant={participant} acting={participant.id === encounter.current}
        tracking={tracking} prep={prep} onReveal={onReveal} onFocus={onFocus} />)}
    </ol>
    <div className={styles.flowActions}>
      <Button variant="secondary" className={styles.nextTurn} onClick={prep.nextTurn}><Glyph name="chevron-right" size={16} />Next turn</Button>
      <button type="button" className={styles.textAction} aria-pressed={!tracking} onClick={() => prep.setTracking(tracking ? "flow" : "essentials")}>
        {tracking ? "Cast" : "Track hit points"}
      </button>
    </div>
  </section>;
}

function ParticipantRow({ participant, acting, tracking, prep, onReveal, onFocus }: {
  participant: Participant; acting: boolean; tracking: boolean; prep: PrepStore; onReveal: (ref: ObjectRef) => void; onFocus: (participant: ParticipantId) => void;
}) {
  const [editing, setEditing] = useState<"initiative" | "hp" | null>(null);
  const subject = participant.subject;
  const ref = subject.kind === "object" ? subject.object : subject.instance.template;
  const name = subject.kind === "object" ? subject.object.label : `${subject.instance.name} · instance`;
  const image = subject.kind === "object" ? subject.object.image : subject.instance.template?.image;
  const hp = tracking ? participant.hp : null;
  return <li className={styles.participant} data-acting={acting || undefined} aria-current={acting ? "step" : undefined}>
    {editing === "initiative" ? <NumberInput label={`Initiative for ${name}`} initial={participant.initiative} onDone={value => { setEditing(null); if (value !== undefined) prep.setInitiative(participant.id, value); }} />
      : <button type="button" className={styles.initiative} aria-label={`Initiative ${participant.initiative ?? "not rolled"} for ${name}: edit`} onClick={() => setEditing("initiative")}>{participant.initiative ?? "–"}</button>}
    <button type="button" className={styles.who} title={ref ? "Click to find, double-click to open" : "Double-click to open"}
      onClick={() => ref && onReveal(ref)} onDoubleClick={() => onFocus(participant.id)}
      onKeyDown={event => { if (event.key === "Enter" && event.shiftKey) { event.preventDefault(); onFocus(participant.id); } }}>
      <span className={styles.avatar} data-initials={image ? undefined : initials(name)} aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {image ? <img src={image} alt="" draggable={false} /> : null}
      </span>
      <span className={styles.name}>
        <span>{name}</span>
        {hp ? <span className={styles.hpBar} role="img" aria-label={`${hp.current} of ${hp.max} hit points`}><i style={{ width: `${(hp.current / hp.max) * 100}%` }} /></span> : null}
      </span>
    </button>
    {acting ? <span className={styles.acting}>Acting</span>
      : hp ? editing === "hp"
        ? <NumberInput label={`Hit points for ${name}`} initial={hp.current} onDone={value => { setEditing(null); if (typeof value === "number") prep.setHp(participant.id, value); }} />
        : <button type="button" className={styles.hp} aria-label={`${hp.current} / ${hp.max} hit points, ${name}: edit`} onClick={() => setEditing("hp")}>{hp.current} / {hp.max}</button>
      : null}
  </li>;
}

function NumberInput({ label, initial, onDone }: { label: string; initial: number | null; onDone: (value: number | null | undefined) => void }) {
  const [value, setValue] = useState(initial === null ? "" : String(initial));
  const done = useRef(false);
  const finish = (commit: boolean) => {
    if (done.current) return;
    done.current = true;
    if (!commit) return onDone(undefined);
    const trimmed = value.trim();
    onDone(trimmed === "" ? null : Number.isFinite(Number(trimmed)) ? Math.round(Number(trimmed)) : undefined);
  };
  return <input className={styles.number} aria-label={label} inputMode="numeric" autoFocus value={value}
    onChange={event => setValue(event.target.value)} onBlur={() => finish(true)}
    onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); finish(true); } else if (event.key === "Escape") { event.preventDefault(); finish(false); } }} />;
}

// Captured (STG-006) ---------------------------------------------------------

const CAPTURE_GLYPH: Record<Capture["kind"], GlyphName> = { fragment: "fragment", mark: "pin", roll: "stack" };

function Captured({ captures, now, onReveal }: { captures: readonly Capture[]; now: number; onReveal: (ref: ObjectRef) => void }) {
  return <section className={styles.section} aria-label="Captured">
    <Head title="Captured" meta={String(captures.length)} />
    {captures.length === 0 ? <p className={styles.empty}>Nothing captured yet</p>
      : <ul className={styles.captures}>{captures.map(item => {
        const content = <><Glyph name={CAPTURE_GLYPH[item.kind]} size={16} />{item.kind === "roll" ? <Rolled body={item.body} /> : <span className={styles.captureText}>{item.body || "Marked"}</span>}<Since at={item.capturedAt} now={now} /></>;
        return <li key={item.id}>{item.object
          ? <button type="button" className={styles.capture} onClick={() => onReveal(item.object!)}>{content}</button>
          : <div className={styles.capture}>{content}</div>}</li>;
      })}</ul>}
  </section>;
}

/** How long ago, which the server and the browser can disagree about by a moment. */
const Since = ({ at, now }: { at: string; now: number }) => <span className={styles.meta} suppressHydrationWarning>{ago(now - Date.parse(at))}</span>;

// Live actions: Capture, Mark, Roll, Rec, End (STG-002) -------------------------

type Panel = "capture" | "mark" | "roll" | "consent" | "transcript" | "end" | null;

function LiveActions({ prep, now, onEnded }: { prep: PrepStore; now: number; onEnded: (session: Session) => void }) {
  const [panel, setPanel] = useState<Panel>(null);
  const [rolled, setRolled] = useState<string | null>(null);
  const [rollError, setRollError] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const failedSegment = useRef<string | null>(null);
  const { session, stage } = prep;
  const recording = stage.recording;
  const audio = useStageAudio({ onError: setAudioError });
  const [starting, setStarting] = useState(false);
  useEffect(() => { if (audio.state.status === "error") {
    setPanel("transcript");
    if (recording && failedSegment.current !== recording.id) {
      failedSegment.current = recording.id;
      prep.stopRecording();
    }
  } }, [audio.state.status, recording, prep.stopRecording]);
  const ended = session.state === "played";
  const remaining = undoRemaining(session, now);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const announced = useRef(false);

  // When the undo window closes, Settlement takes the Session from here.
  useEffect(() => {
    if (ended && session.endedAt && remaining === 0 && !announced.current) {
      announced.current = true;
      onEnded(session);
    }
  }, [ended, remaining, session, onEnded]);

  const [changingEnd, setChangingEnd] = useState(false);
  const changeEnd = async (move: "confirm_end" | "undo_end") => {
    setChangingEnd(true);
    try { await prep.move(move); }
    finally { if (mounted.current) setChangingEnd(false); }
  };

  if (ended) return <footer className={styles.undoBar}>
    <span role="status" suppressHydrationWarning>Session ended · {clock(remaining)}</span>
    <Button variant="primary" disabled={!remaining || changingEnd} onClick={() => void changeEnd("confirm_end")}>Settle session</Button>
    <Button variant="secondary" disabled={!remaining || changingEnd} onClick={() => void changeEnd("undo_end")}>Undo</Button>
  </footer>;

  const toggle = (next: Panel) => { setRolled(null); setRollError(null); setAudioError(null); setPanel(was => (was === next ? null : next)); };
  const beginRecording = async (consent: boolean,cloud=false) => {
    setStarting(true);
    const saved = await prep.startRecording(consent);
    if (!mounted.current) {
      if (saved) prep.stopRecording();
      return;
    }
    setStarting(false);
    if (!saved) return;
    const started = await audio.start(String(session.id), String(saved.id),cloud);
    if (!started) setPanel("transcript");
  };
  const record = () => {
    if (recording) { audio.stop(); prep.stopRecording(); setPanel("transcript"); }
    else toggle("consent");
  };

  return <footer className={styles.live}>
    {recording&&audio.cloudMessage?<p role="status">{audio.cloudMessage} {!audio.paused?<button type="button" onClick={audio.pauseCloud}>Pause uploads</button>:null}</p>:null}
    {recording && audio.state.status === "recording" && audio.state.message && <p role="status" className={styles.meta}>{audio.state.message}</p>}
    {recording && audio.state.status === "idle" && <p className={styles.notice} role="status">Microphone unavailable. End this recording, then start another.</p>}
    {panel === "capture" ? <LinePanel label="Capture" placeholder="What happened?" onDone={async value => {
      if (!value || await prep.capture("fragment", value)) setPanel(null);
    }} /> : null}
    {panel === "mark" ? <LinePanel label="Mark this moment" placeholder="Note (optional)" allowEmpty onDone={value => { setPanel(null); if (value !== null) void prep.capture("mark", value || "a moment"); }} /> : null}
    {panel === "roll" ? <DiceTray onRoll={result => { setRolled(result.text); setRollError(null); void prep.capture("roll", rollReceipt(result)); }} onError={message => setRollError(message)} rolled={rolled} error={rollError} /> : null}
    {panel === "consent" ? <div className={styles.panel} role="dialog" aria-label="Recording consent">
      <p>Does everyone at the table agree to be recorded? A local recording stays in this browser.</p>
      <p>With OpenAI, clips are also sent there to transcribe, and kept under OpenAI’s terms. Relic saves the text.</p>
      <div className={styles.panelActions} style={{flexDirection:"column"}}>
        <Button variant="primary" onClick={() => { setPanel(null); void beginRecording(true); }}>Everyone agrees · Record locally</Button>
        <Button variant="secondary" onClick={() => { setPanel(null); void beginRecording(true,true); }}>Everyone agrees · OpenAI</Button>
        <Button variant="secondary" onClick={() => setPanel(null)}>Not now</Button>
      </div>
    </div> : null}
    {panel === "transcript" ? <TranscriptPanel onClose={() => setPanel(null)} audio={audio} error={audioError} onCapture={async text => { const saved = await prep.capture("fragment", text); if (saved) { audio.updateTranscript(""); setPanel(null); } }} /> : null}
    {panel === "end" ? <div className={styles.panel} role="dialog" aria-label="End the session">
      <p>End Session {session.number}?{recording ? " Recording stops." : ""} You can undo for a minute.</p>
      <div className={styles.panelActions}>
        <Button variant="primary" onClick={() => { setPanel(null); void prep.move("end"); }}>End session</Button>
        <Button variant="secondary" onClick={() => setPanel(null)}>Keep playing</Button>
      </div>
      <p className={styles.backOut}>Started too soon? Your notes and rolls stay, but not your place in the story.</p>
      <div className={styles.panelActions}>
        <Button variant="secondary" onClick={() => { setPanel(null); void prep.move("unstart"); }}>Back to Prepare</Button>
      </div>
    </div> : null}
    <div className={styles.actions} role="group" aria-label="Live actions">
      <Action glyph="fragment" label="Capture" disabled={panel === "transcript"} pressed={panel === "capture"} onClick={() => toggle("capture")} />
      <Action glyph="pin" label="Mark" pressed={panel === "mark"} disabled={!recording} title={recording ? undefined : "Mark needs a recording"} onClick={() => toggle("mark")} />
      <Action glyph="stack" label="Roll" disabled={panel === "transcript"} pressed={panel === "roll"} onClick={() => toggle("roll")} />
      <button type="button" className={styles.action} data-recording={recording ? true : undefined} aria-pressed={Boolean(recording)}
        aria-label={recording ? `Rec ${clock(now - Date.parse(recording.startedAt))}: stop recording` : "Rec: start recording"} disabled={starting || panel === "transcript"} onClick={record}>
        <span className={styles.recDot} aria-hidden="true" />
        <span suppressHydrationWarning>{recording ? `Rec ${clock(now - Date.parse(recording.startedAt))}` : "Rec"}</span>
      </button>
      <Action glyph="sessions" label="End" pressed={panel === "end"} disabled={starting || panel === "transcript" || Boolean(recording)} title={recording ? "Stop recording first" : undefined} onClick={() => toggle("end")} />
    </div>
  </footer>;
}

type DiceTrayProps = { onRoll: (result: ReturnType<typeof roll>) => void; onError: (message: string) => void; rolled: string | null; error: string | null };
/** Shared graphical 2D tray. It produces one engine result and never mutates mechanics. */
export function DiceTray({ onRoll, onError, rolled, error }: DiceTrayProps) {
  const [mode, setMode] = useState<"animated" | "instant">("animated");
  const [dice, setDice] = useState<Record<number, number>>({ 4: 0, 6: 0, 8: 0, 10: 0, 12: 0, 20: 1, 100: 0 });
  const [modifier, setModifier] = useState(0);
  const [rolling, setRolling] = useState(false);
  const [outcome,setOutcome]=useState<ReturnType<typeof roll>|null>(null);
  const [sequence,setSequence]=useState(0);
  useEffect(()=>{
    const stored=readPlayPreference("relic.dice.mode");
    if(stored==="instant")setMode(stored);
  },[]);
  useEffect(()=>{
    if(!rolling)return;
    const timer=window.setTimeout(()=>setRolling(false),680);
    return ()=>window.clearTimeout(timer);
  },[rolling]);
  const expression = Object.entries(dice).filter(([, count]) => count > 0).map(([sides, count]) => `${count === 1 ? "" : count}d${sides}`).join(" + ") + (modifier ? `${modifier >= 0 ? " + " : " - "}${Math.abs(modifier)}` : "");
  // The result waits for the dice to land. The dice and what was asked of them are already in the tray.
  const landed = Boolean(rolled) && !rolling;
  const rollNow = () => {
    if (!Object.values(dice).some(Boolean)) return onError("Choose a die first.");
    try {
      const result = roll(expression);
      onError("");
      setOutcome(result);
      setSequence(s=>s+1);
      const animate = mode === "animated" && !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      setRolling(animate);
      // Persist immediately so a carriage close or route change cannot lose a roll.
      onRoll(result);
    } catch (e) { onError(e instanceof DiceError ? e.message : "Couldn’t roll that."); }
  };
  return <div className={styles.diceTray} role="group" aria-label="Dice tray">
    <div className={styles.diceTrayHead}><strong>Roll dice</strong><label><span className={styles.srOnly}>Dice result mode</span><select aria-label="Dice result mode" value={mode} onChange={e => {setMode(e.target.value as typeof mode);savePlayPreference("relic.dice.mode",e.target.value);}}><option value="animated">Animated</option><option value="instant">Instant</option></select></label></div>
    <div className={styles.dieButtons}>{[4, 6, 8, 10, 12, 20, 100].map(sides => <button key={sides} type="button" className={styles.dieButton} data-sides={sides} data-active={Boolean(dice[sides])} onClick={() => setDice(current => ({ ...current, [sides]: (current[sides] ?? 0) + 1 }))}><span><b className={styles.srOnly}>Add </b>{`d${sides}`}</span>{dice[sides] ? <small> {dice[sides]}<b className={styles.srOnly}> selected</b></small> : null}</button>)}</div>
    <div className={styles.diceExpression} aria-live="polite" title={expression || undefined}>{expression || "Choose a die"}</div>
    <div className={styles.modifier}><span>Modifier</span><button type="button" aria-label="Decrease modifier" onClick={() => setModifier(value => value - 1)}>−</button><strong>{modifier >= 0 ? "+" : ""}{modifier}</strong><button type="button" aria-label="Increase modifier" onClick={() => setModifier(value => value + 1)}>+</button></div>
    <div className={styles.rollActions}><Button variant="secondary" onClick={() => { setDice({}); setModifier(0); }}>Clear</Button>{rolling?<Button variant="quiet" onClick={()=>setRolling(false)}>Skip</Button>:<Button variant="primary" onClick={rollNow}>Roll dice</Button>}</div>
    {/* Two rows of dice and one line of result, there from the start: more dice scroll inside, so nothing around them moves. */}
    <div key={sequence} className={styles.faces} data-rolling={rolling||undefined} aria-hidden={!outcome} {...(outcome ? { role: "group", "aria-label": "Dice rolled", tabIndex: 0 } : {})}>
      {outcome ? outcome.terms.flatMap(t=>t.kind==="dice"?t.rolls:[]).map((die,i)=><span key={die.id} data-sides={die.sides} data-kept={die.kept} data-critical={die.kept&&die.sides===20&&die.value===20||undefined} style={{animationDelay:Math.min(i,6)*32+"ms"}} title={"d"+die.sides+(die.kept?"":" · discarded")}>{die.value}</span>) : null}
    </div>
    {error ? <p className={styles.rolled} data-error role="alert">{error}</p>
      : <p className={styles.rolled} role={landed ? "status" : undefined} aria-hidden={!landed} title={landed ? rolled! : undefined}>{landed ? <strong>{readReceipt(rolled!).result}</strong> : "\u00a0"}</p>}
  </div>;
}

function Action({ glyph, label, pressed, disabled, title, onClick }: { glyph: GlyphName; label: string; pressed: boolean; disabled?: boolean; title?: string; onClick: () => void }) {
  return <button type="button" className={styles.action} aria-pressed={pressed} disabled={disabled} title={title} onClick={onClick}>
    <Glyph name={glyph} size={18} /><span>{label}</span>
  </button>;
}

function LinePanel({ label, placeholder, allowEmpty = false, keepOpen = false, onDone }: {
  label: string; placeholder: string; allowEmpty?: boolean; keepOpen?: boolean; onDone: (value: string | null) => void;
}) {
  const [value, setValue] = useState("");
  return <form className={styles.linePanel} onSubmit={event => {
    event.preventDefault();
    const trimmed = value.trim();
    if (!trimmed && !allowEmpty) return onDone(null);
    onDone(trimmed);
    if (keepOpen) setValue("");
  }}>
    <input className={styles.input} aria-label={label} placeholder={placeholder} value={value} autoFocus maxLength={500}
      onChange={event => setValue(event.target.value)} onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); onDone(null); } }} />
  </form>;
}

type TranscriptAudio = Pick<ReturnType<typeof useStageAudio>, "state" | "updateTranscript"> & { discard: () => Promise<boolean | void> };

export function TranscriptPanel({ audio, error, onCapture, onClose }: { onClose?: () => void; audio: TranscriptAudio; error: string | null; onCapture: (text: string) => Promise<void> }) {
  const [saving, setSaving] = useState(false);
  const { state } = audio;
  const transcript = state.transcript.trim();
  const ready = state.status === "review" || state.status === "error" || state.status === "idle";
  return <div className={styles.panel} role="dialog" aria-label="Check the transcript">
    <p><strong>Check the transcript</strong></p>
    {state.status === "stopping" ? <p role="status">Finishing the recording…</p> : null}
    <textarea className={styles.input} aria-label="Transcript draft" rows={5} value={state.transcript} onChange={event => audio.updateTranscript(event.target.value)} placeholder={state.message ?? "Transcript"} disabled={!ready || saving} />
    {error ? <p className={styles.rollError} role="alert">{error}</p> : null}
    {state.message && !error ? <p className={styles.meta}>{state.message}</p> : null}
    {state.audioUrl && <><audio controls src={state.audioUrl} style={{width:"100%"}} />
      <a download="session-audio" href={state.audioUrl}>Download audio</a>
      <p className={styles.meta}>Discard deletes this recording.</p></>}
    {transcript.length > 12000 && <p role="alert">Shorten to 12,000 characters to capture. Download the audio to keep it all.</p>}
    <div className={styles.panelActions} style={{flexDirection:"column"}}>
      <Button variant="primary" disabled={!ready || !transcript || transcript.length > 12000 || saving} onClick={() => { setSaving(true); void onCapture(transcript).finally(() => setSaving(false)); }}>{saving ? "Saving…" : "Capture transcript"}</Button>
      {onClose?<Button variant="quiet" disabled={!ready || saving} onClick={onClose}>Keep audio</Button>:null}
      <Button variant="secondary" disabled={!ready || saving} onClick={() => { void audio.discard().then(ok => { if (ok !== false) onClose?.(); }); }}>Discard</Button>
    </div>
  </div>;
}

/** A mounted element to portal into, found once it exists. */
function useSlot(id: string): HTMLElement | null {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => { setSlot(document.getElementById(id)); }, [id]);
  return slot;
}

// Time -----------------------------------------------------------------------

/** The current time, ticking once a second while the carriage is mounted. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** 1:42:08, or 0:42 under an hour. */
export function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

/** "now", "3m", "2h". */
export function ago(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h`;
}

const initials = (label: string) => label.split(/\s+/).filter(word => /^[\p{L}]/u.test(word)).slice(0, 2).map(word => word[0]!.toUpperCase()).join("");
