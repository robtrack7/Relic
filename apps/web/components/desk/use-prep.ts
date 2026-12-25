"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  editSessionAction,
  moveSessionAction,
  removeBeatAction,
  removeChecklistItemAction,
  removeContextEntryAction,
  removeSceneAction,
  reorderBeatsAction,
  setBeatAction,
  setChecklistItemAction,
  setContextEntryAction,
  setSceneAction,
  advanceEncounterAction,
  captureAction,
  endEncounterAction,
  setEncounterTrackingAction,
  setParticipantAction,
  setStagePositionAction,
  startEncounterAction,
  startRecordingAction,
  stopRecordingAction,
  type ActionResult
} from "@/app/actions";
import { clampHp, flowOrder, nextTurn } from "@/lib/world/encounter";
import {
  asBeatId,
  asChecklistItemId,
  asContextEntryId,
  asSceneId,
  type Beat,
  type BeatId,
  type Capture,
  type CaptureKind,
  type Encounter,
  type ParticipantId,
  type Recording,
  type TrackingLevel,
  type ChecklistItemId,
  type CompositionId,
  type ContextEntryId,
  type ObjectRef,
  type Prep,
  type SceneId,
  type Session,
  type WorldObjectId
} from "@/lib/world/model";
import { playAction } from "@/app/narrative/shelf";
import { sceneBehind, type Here } from "@/lib/story/route";
import { orderBeats, type SessionMove } from "@/lib/world/session";

/**
 * Tonight's preparation, held in the browser: the Session, its scenes and
 * beats, what is in context, and the checklist.
 *
 * It paints first and writes behind, as everything else in Relic does. When a
 * write comes back refused it puts the last confirmed Prep back rather than
 * leaving the GM reading a plan the world does not hold.
 *
 * Nothing here can reach world truth. Scenes, beats, context and checklist are
 * Session-local composition; none of them has a route into `claims`.
 */
export type PrepStore = ReturnType<typeof usePrep>;

export function usePrep(initial: Prep) {
  const [prep, setPrep] = useState<Prep>(initial);
  const [problem, setProblem] = useState<string | null>(null);

  /** The last state the server confirmed. Where a refused write reverts to. */
  const confirmed = useRef<Prep>(initial);
  const sessionSaves = useRef<Promise<void>>(Promise.resolve());
  const sessionRevision = useRef(0);
  const current = useRef(prep);
  current.current = prep;

  // A fresh server render — after a lifecycle move, or a navigation back — is
  // the truth. The prop is a new object only when the server has re-read it.
  useEffect(() => {
    confirmed.current = initial;
    setPrep(initial);
  }, [initial]);

  const revert = useCallback((message: string) => {
    setPrep(confirmed.current);
    setProblem(message);
  }, []);

  /**
   * One optimistic change: show it, write it, then fold the server's answer
   * into both the confirmed Prep and what is on screen.
   */
  const change = useCallback(async <T,>(
    optimistic: (prep: Prep) => Prep,
    request: () => Promise<ActionResult<T>>,
    confirm: (prep: Prep, data: T) => Prep,
    failure: string
  ): Promise<T | null> => {
    setPrep(optimistic);
    try {
      const result = await request();
      if (result.state !== "ok") {
        revert(result.state === "refused" ? `${failure} ${result.reason}.` : failure);
        return null;
      }
      confirmed.current = confirm(confirmed.current, result.data);
      setPrep(was => confirm(was, result.data));
      setProblem(null);
      return result.data;
    } catch {
      revert(failure);
      return null;
    }
  }, [revert]);

  const withBeats = (was: Prep, beats: readonly Beat[]): Prep => ({ ...was, beats: orderBeats(was.scenes, beats) });
  const putBeat = (was: Prep, beat: Beat): Prep =>
    withBeats(was, was.beats.some(b => b.id === beat.id) ? was.beats.map(b => (b.id === beat.id ? beat : b)) : [...was.beats, beat]);

  /**
   * Beats that arrived from somewhere this carriage did not write — the
   * Librarian planning one mid-sentence. Already committed, so nothing can
   * conflict; they are folded in where the running order puts them.
   */
  const absorb = useCallback((arriving: readonly Beat[], capture?: Capture) => {
    const fold = (was: Prep) => {
      const next=arriving.reduce(putBeat, was);
      if (!capture || capture.sessionId!==next.session.id) return next;
      return withStage(next,{captures:[capture,...next.stage.captures.filter(c=>c.id!==capture.id)]});
    };
    confirmed.current = fold(confirmed.current);
    setPrep(fold);
  }, []);

  /**
   * What the session is called and what it is for. Committed on blur;
   * successive saves are serialised against the last confirmed version so a
   * second field can be edited while the first is still saving.
   */
  const describe = useCallback(async (title: string, intent: string) => {
    const session = current.current.session;
    const optimistic: Session = { ...session, title: title.trim() || session.title, intent: intent.trim() || null };
    if (optimistic.title === session.title && optimistic.intent === session.intent) return;
    const revision = ++sessionRevision.current;
    setPrep(was => ({ ...was, session: optimistic }));
    const save = async () => {
      try {
        const result = await editSessionAction({ sessionId: session.id, title, intent, observedVersion: confirmed.current.session.version });
        if (result.state === "ok") {
          confirmed.current = { ...confirmed.current, session: result.data };
          if (revision === sessionRevision.current) setPrep(was => ({ ...was, session: result.data }));
          setProblem(null);
        } else if (revision === sessionRevision.current) {
          revert(result.state === "refused" ? "This session was changed somewhere else." : "Couldn’t save that.");
        }
      } catch {
        if (revision === sessionRevision.current) revert("Couldn’t save that.");
      }
    };
    const queued = sessionSaves.current.then(save);
    sessionSaves.current = queued;
    await queued;
  }, [revert]);

  // Scenes ----------------------------------------------------------------

  const addScene = useCallback((title: string): SceneId => {
    const sceneId = asSceneId(crypto.randomUUID());
    const sessionId = current.current.session.id;
    const position = current.current.scenes.length + 1;
    void change(
      was => ({ ...was, scenes: [...was.scenes, { id: sceneId, sessionId, title, purpose: null, place: null, position, version: 1 }] }),
      () => setSceneAction({ sessionId, sceneId, title }),
      (was, scene) => ({ ...was, scenes: was.scenes.map(item => (item.id === scene.id ? scene : item)) }),
      "Couldn’t add that scene."
    );
    return sceneId;
  }, [change]);

  const renameScene = useCallback((sceneId: SceneId, title: string) => {
    const scene = current.current.scenes.find(item => item.id === sceneId);
    if (!scene || !title.trim() || title.trim() === scene.title) return;
    void change(
      was => ({ ...was, scenes: was.scenes.map(item => (item.id === sceneId ? { ...item, title: title.trim() } : item)) }),
      () => setSceneAction({ sessionId: scene.sessionId, sceneId, title, purpose: scene.purpose, placeId: scene.place?.objectId ?? null }),
      (was, saved) => ({ ...was, scenes: was.scenes.map(item => (item.id === saved.id ? saved : item)) }),
      "Couldn’t rename that scene."
    );
  }, [change]);

  /** A scene and the beats in it leave together: they were that scene's plan. */
  const removeScene = useCallback((sceneId: SceneId) => {
    void change(
      was => ({ ...was, scenes: was.scenes.filter(item => item.id !== sceneId), beats: was.beats.filter(beat => beat.sceneId !== sceneId) }),
      () => removeSceneAction({ sceneId }),
      was => ({ ...was, scenes: was.scenes.filter(item => item.id !== sceneId), beats: was.beats.filter(beat => beat.sceneId !== sceneId) }),
      "Couldn’t remove that scene."
    );
  }, [change]);

  // Beats -----------------------------------------------------------------

  const write = useCallback((beat: Beat, sceneId?: SceneId | null, creating=false) => change(
    was => putBeat(was, beat),
    () => setBeatAction({
      sessionId: beat.sessionId, beatId: beat.id, body: beat.body,
      ...(creating?{storySource:beat.storySource,storyRevision:beat.storyRevision}:beat.storySource?{observedVersion:beat.version}:{}),
      refs: beat.refs.map(ref => ref.objectId as string),
      ...(sceneId === undefined ? {} : { sceneId })
    }),
    putBeat,
    "Couldn’t save that beat."
  ), [change]);

  const add = useCallback((body: string, refs: readonly ObjectRef[] = [], sceneId: SceneId | null = null,source?:{id:string;revision:number}): BeatId => {
    const beatId = asBeatId(crypto.randomUUID());
    const was = current.current;
    const position = was.beats.filter(beat => beat.sceneId === sceneId).reduce((top, beat) => Math.max(top, beat.position), 0) + 1;
    void write({ id: beatId, sessionId: was.session.id, sceneId, body, position, refs, author: "gm", version: 1,...(source?{storySource:source.id,storyRevision:source.revision,sourceTitle:body}:{}) }, sceneId,true);
    return beatId;
  }, [write]);

  const reword = useCallback((beatId: BeatId, body: string) => {
    const beat = current.current.beats.find(b => b.id === beatId);
    if (!beat || beat.body === body.trim() || body.trim() === "") return;
    void write({ ...beat, body: body.trim() });
  }, [write]);

  /** Attaching says nothing about the object: tonight is meant to involve it. */
  const attach = useCallback((beatId: BeatId, refs: readonly ObjectRef[]) => {
    const beat = current.current.beats.find(b => b.id === beatId);
    if (!beat) return;
    const here = new Set(beat.refs.map(ref => ref.objectId as string));
    const added = refs.filter(ref => !here.has(ref.objectId as string));
    if (added.length) void write({ ...beat, refs: [...beat.refs, ...added] });
  }, [write]);

  const detach = useCallback((beatId: BeatId, objectId: WorldObjectId) => {
    const beat = current.current.beats.find(b => b.id === beatId);
    if (beat) void write({ ...beat, refs: beat.refs.filter(ref => ref.objectId !== objectId) });
  }, [write]);

  const drop = useCallback((beatId: BeatId) => {
    void change(
      was => ({ ...was, beats: was.beats.filter(beat => beat.id !== beatId) }),
      () => removeBeatAction({ beatId }),
      was => ({ ...was, beats: was.beats.filter(beat => beat.id !== beatId) }),
      "Couldn’t remove that beat."
    );
  }, [change]);

  /** Moves a beat up or down within its scene. Crossing scenes is a move, not a reorder. */
  const shift = useCallback((beatId: BeatId, direction: -1 | 1) => {
    const was = current.current;
    const beat = was.beats.find(item => item.id === beatId);
    if (!beat) return;
    const group = was.beats.filter(item => item.sceneId === beat.sceneId);
    const at = group.indexOf(beat);
    const to = at + direction;
    if (to < 0 || to >= group.length) return;
    const order = [...group];
    order.splice(at, 1);
    order.splice(to, 0, beat);
    const position = new Map(order.map((item, index) => [item.id as string, index + 1]));
    void change(
      prep => withBeats(prep, prep.beats.map(item => (position.has(item.id) ? { ...item, position: position.get(item.id)! } : item))),
      () => reorderBeatsAction({ sessionId: was.session.id, sceneId: beat.sceneId, beatIds: order.map(item => item.id) }),
      withBeats,
      "Couldn’t reorder those."
    );
  }, [change]);

  // Context ---------------------------------------------------------------

  /** Brings objects into tonight's context. What is already there stays as it is. */
  const bring = useCallback((refs: readonly ObjectRef[]) => {
    const was = current.current;
    const here = new Set(was.context.flatMap(entry => (entry.target.kind === "object" ? [entry.target.object.objectId as string] : [])));
    for (const object of refs.filter(ref => !here.has(ref.objectId))) {
      const entryId = asContextEntryId(crypto.randomUUID());
      void change(
        prep => ({ ...prep, context: [...prep.context, { id: entryId, sessionId: was.session.id, target: { kind: "object", object }, relevance: null, position: prep.context.length + 1 }] }),
        () => setContextEntryAction({ sessionId: was.session.id, entryId, target: { kind: "object", objectId: object.objectId }, relevance: null }),
        (prep, entry) => ({ ...prep, context: prep.context.some(item => item.id === entry.id) ? prep.context.map(item => (item.id === entry.id ? entry : item)) : [...prep.context, entry] }),
        "Couldn’t add that to the session."
      );
    }
  }, [change]);

  /** Brings a whole Board Section: it reads whatever the Section holds now. */
  const bringSection = useCallback((compositionId: CompositionId, sectionId: string) => {
    const was = current.current;
    const entryId = asContextEntryId(crypto.randomUUID());
    void change(
      prep => prep,
      () => setContextEntryAction({ sessionId: was.session.id, entryId, target: { kind: "section", compositionId, sectionId }, relevance: null }),
      (prep, entry) => ({ ...prep, context: prep.context.some(item => item.id === entry.id) ? prep.context.map(item => (item.id === entry.id ? entry : item)) : [...prep.context, entry] }),
      "Couldn’t add that section."
    );
  }, [change]);

  /** Out of tonight's context. The object itself is untouched. */
  const release = useCallback((entryId: ContextEntryId) => {
    void change(
      prep => ({ ...prep, context: prep.context.filter(entry => entry.id !== entryId) }),
      () => removeContextEntryAction({ entryId }),
      prep => ({ ...prep, context: prep.context.filter(entry => entry.id !== entryId) }),
      "Couldn’t remove that from the session."
    );
  }, [change]);

  // Checklist -------------------------------------------------------------

  const addItem = useCallback((body: string) => {
    const was = current.current;
    const itemId = asChecklistItemId(crypto.randomUUID());
    void change(
      prep => ({ ...prep, checklist: [...prep.checklist, { id: itemId, sessionId: was.session.id, body, done: false, inStage: false, position: prep.checklist.length + 1, version: 1 }] }),
      () => setChecklistItemAction({ sessionId: was.session.id, itemId, body, done: false }),
      (prep, item) => ({ ...prep, checklist: prep.checklist.map(entry => (entry.id === item.id ? item : entry)) }),
      "Couldn’t add that to the checklist."
    );
  }, [change]);

  const toggleItem = useCallback((itemId: ChecklistItemId) => {
    const item = current.current.checklist.find(entry => entry.id === itemId);
    if (!item) return;
    void change(
      prep => ({ ...prep, checklist: prep.checklist.map(entry => (entry.id === itemId ? { ...entry, done: !item.done } : entry)) }),
      () => setChecklistItemAction({ sessionId: item.sessionId, itemId, body: item.body, done: !item.done, inStage: item.inStage }),
      (prep, saved) => ({ ...prep, checklist: prep.checklist.map(entry => (entry.id === saved.id ? saved : entry)) }),
      "Couldn’t update the checklist."
    );
  }, [change]);

  const dropItem = useCallback((itemId: ChecklistItemId) => {
    void change(
      prep => ({ ...prep, checklist: prep.checklist.filter(entry => entry.id !== itemId) }),
      () => removeChecklistItemAction({ itemId }),
      prep => ({ ...prep, checklist: prep.checklist.filter(entry => entry.id !== itemId) }),
      "Couldn’t remove that item."
    );
  }, [change]);

  // Lifecycle -------------------------------------------------------------

  /** Mark ready, go back to planning, or enter Stage. Waits for the store: a move is not optimistic. */
  const move = useCallback(async (to: SessionMove): Promise<Session | null> => {
    const session = current.current.session;
    return change(
      prep => prep,
      () => moveSessionAction({ sessionId: session.id, move: to, observedVersion: confirmed.current.session.version }),
      (prep, saved) => {
        // The store opens play on the first prepared scene. Show the same.
        const first = to === "start" && !prep.stage.sceneId && !prep.stage.beatId ? prep.scenes[0] : undefined;
        return { ...prep, session: saved, ...(first ? { stage: { ...prep.stage, sceneId: first.id, beatId: prep.beats.find(beat => beat.sceneId === first.id)?.id ?? null } } : {}) };
      },
      to === "start" ? "Couldn’t start the session." : "Couldn’t change the session."
    );
  }, [change]);

  // Stage (SYS-11) -------------------------------------------------------

  const withStage = (was: Prep, stage: Partial<Prep["stage"]>): Prep => ({ ...was, stage: { ...was.stage, ...stage } });

  /** The first time the table gets to a beat is kept. */
  const reach = (was: Prep, beatId: BeatId | null): Prep => ({ ...was, beats: was.beats.map(b => b.id === beatId && !b.reachedAt ? { ...b, reachedAt: new Date().toISOString() } : b) });

  /**
   * Goes to a scene of the story, or a beat of it, wherever it stands in the running order. What isn't in the session yet
   * joins it. `first` is anything that has to be saved before the server reads the story.
   */
  const plays = useRef(0);
  const play = useCallback(async (here: Here, { unplayed, first }: { unplayed?: boolean; first?: () => Promise<unknown> } = {}): Promise<boolean> => {
    const sessionId = current.current.session.id, turn = ++plays.current;
    const saved = await change<Prep>(
      was => {
        const sceneId = was.beats.find(b => sceneBehind(b) === here.scene)?.sceneId, beat = was.beats.find(b => b.sceneId === sceneId && (here.beat ? b.storyBeat === here.beat : !!b.storySource));
        if (!sceneId || !beat) return was;
        return unplayed ? { ...was, beats: was.beats.map(b => b.id === beat.id ? { ...b, reachedAt: undefined } : b) } : withStage(reach(was, beat.id), { sceneId, beatId: beat.id });
      },
      async () => {
        await first?.();
        const answer = await playAction({ sessionId, scene: here.scene, ...(here.beat ? { beat: here.beat } : {}), ...(unplayed ? { unplayed } : {}) });
        return "prep" in answer ? { state: "ok", data: answer.prep } : { state: "refused", reason: answer.problem.replace(/\.$/, "") };
      },
      // Someone already further on isn't pulled back by an earlier answer.
      (was, fresh) => ({ ...was, scenes: fresh.scenes, beats: turn === plays.current ? fresh.beats : was.beats, context: fresh.context, stage: turn === plays.current ? { ...was.stage, sceneId: fresh.stage.sceneId, beatId: fresh.stage.beatId } : was.stage }),
      "Couldn’t go there."
    );
    return !!saved;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [change]);

  /** Where the table is (STG-004). Attention state: shown at once, written behind. */
  const setPosition = useCallback((sceneId: SceneId | null, beatId: BeatId | null) => {
    const sessionId = current.current.session.id;
    void change(
      was => withStage(reach(was, beatId), { sceneId, beatId }),
      () => setStagePositionAction({ sessionId, sceneId, beatId }),
      (was, saved) => withStage(was, saved),
      "Couldn’t move the session on."
    );
  }, [change]);

  const encounterChange = useCallback((optimistic: (encounter: Encounter) => Encounter, request: (encounter: Encounter) => Promise<ActionResult<Encounter>>, failure: string) => {
    const encounter = current.current.stage.encounter;
    if (!encounter) return;
    void change(
      was => withStage(was, { encounter: was.stage.encounter ? optimistic(was.stage.encounter) : null }),
      () => request(encounter),
      (was, saved) => withStage(was, { encounter: saved }),
      failure
    );
  }, [change]);

  /** Next turn (STG-009): flow order, wrapping into the next round. */
  const nextTurnInFlow = useCallback(() => encounterChange(
    encounter => ({ ...encounter, ...nextTurn(encounter), version: encounter.version + 1 }),
    encounter => advanceEncounterAction({ encounterId: encounter.id, observedVersion: encounter.version }),
    "Couldn’t move to the next turn."
  ), [encounterChange]);

  /** Hit points edited by hand. Nothing applies damage. */
  const setHp = useCallback((participantId: ParticipantId, currentHp: number) => {
    const participant = current.current.stage.encounter?.participants.find(item => item.id === participantId);
    if (!participant?.hp) return;
    const hp = clampHp(currentHp, participant.hp.max);
    encounterChange(
      encounter => ({ ...encounter, participants: encounter.participants.map(item => (item.id === participantId ? { ...item, hp } : item)) }),
      () => setParticipantAction({ participantId, hp }),
      "Couldn’t change those hit points."
    );
  }, [encounterChange]);

  const setInitiative = useCallback((participantId: ParticipantId, initiative: number | null) => encounterChange(
    encounter => ({ ...encounter, participants: flowOrder(encounter.participants.map(item => (item.id === participantId ? { ...item, initiative } : item))) }),
    () => setParticipantAction({ participantId, initiative }),
    "Couldn’t change that initiative."
  ), [encounterChange]);

  const setTracking = useCallback((tracking: TrackingLevel) => encounterChange(
    encounter => ({ ...encounter, tracking }),
    encounter => setEncounterTrackingAction({ encounterId: encounter.id, tracking }),
    "Couldn’t change what is tracked."
  ), [encounterChange]);

  /** Starts an encounter with these objects, unrolled; the GM sets initiative as it is rolled. */
  const startEncounter = useCallback((objects: readonly ObjectRef[]) => {
    const was = current.current;
    if (was.stage.encounter || objects.length === 0) return;
    void change(
      prep => prep,
      () => startEncounterAction({
        sessionId: was.session.id, encounterId: crypto.randomUUID(), sceneId: was.stage.sceneId, tracking: "flow",
        participants: objects.map(ref => ({ participantId: crypto.randomUUID(), subject: { kind: "object", objectId: ref.objectId }, initiative: null, hp: null }))
      }),
      (prep, encounter) => withStage(prep, { encounter }),
      "Couldn’t start the encounter."
    );
  }, [change]);

  const endEncounter = useCallback(() => {
    const encounter = current.current.stage.encounter;
    if (!encounter) return;
    void change(
      was => withStage(was, { encounter: null }),
      () => endEncounterAction({ encounterId: encounter.id }),
      was => withStage(was, { encounter: null }),
      "Couldn’t end the encounter."
    );
  }, [change]);

  /** Capture, Mark or Roll (STG-006, STG-008). Newest first. */
  const capture = useCallback(async (kind: CaptureKind, body: string): Promise<Capture | null> => {
    const was = current.current;
    return change(
      prep => prep,
      () => captureAction({
        sessionId: was.session.id, captureId: crypto.randomUUID(), kind, body,
        ...(kind === "fragment" ? { objectId: crypto.randomUUID() } : {}),
        sceneId: was.stage.sceneId
      }),
      (prep, saved) => withStage(prep, { captures: [saved, ...prep.stage.captures.filter(item => item.id !== saved.id)] }),
      kind === "mark" ? "Couldn’t mark that moment." : kind === "roll" ? "Couldn’t save that roll." : "Couldn’t capture that."
    );
  }, [change]);

  /** Rec (STG-007). The first segment carries the GM's consent confirmation. */
  const startRecording = useCallback(async (consent: boolean): Promise<Recording | null> => {
    const sessionId = current.current.session.id;
    return change(
      prep => prep,
      () => startRecordingAction({ sessionId, recordingId: crypto.randomUUID(), consent }),
      (prep, recording) => withStage(prep, { recording, consentAt: prep.stage.consentAt ?? recording.startedAt }),
      "Couldn’t start recording."
    );
  }, [change]);

  const stopRecording = useCallback(() => {
    const sessionId = current.current.session.id;
    void change(
      was => withStage(was, { recording: null }),
      () => stopRecordingAction({ sessionId }),
      was => withStage(was, { recording: null }),
      "Couldn’t stop recording."
    );
  }, [change]);

  return {
    ...prep,
    prep,
    setPosition,
    play,
    nextTurn: nextTurnInFlow,
    setHp,
    setInitiative,
    setTracking,
    startEncounter,
    endEncounter,
    capture,
    startRecording,
    stopRecording,
    problem,
    dismissProblem: useCallback(() => setProblem(null), []),
    absorb,
    describe,
    addScene,
    renameScene,
    removeScene,
    add,
    reword,
    attach,
    detach,
    drop,
    shift,
    bring,
    bringSection,
    release,
    addItem,
    toggleItem,
    dropItem,
    move
  };
}
