// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { closeDb } from "@/lib/world/db";
import {
  asBeatId,
  asCaptureId,
  asCardId,
  asCompositionId,
  asEncounterId,
  asInstanceId,
  asParticipantId,
  asRecordingId,
  asSceneId,
  asSessionId,
  asWorldId,
  emptyLayoutAt,
  type Prep,
  type WorldId,
  type WorldObjectId
} from "@/lib/world/model";
import type { DeskRepository, EncounterSubjectInput } from "@/lib/world/repository";

import { must, testRepository } from "./support";

/**
 * Stage runtime (SYS-11): position, Session Instances, Encounter Flow, live
 * capture and recording. All Session-local attention; the only world write is
 * a captured Fragment.
 */

let WORLD: WorldId;
let repo: DeskRepository;

beforeEach(() => {
  WORLD = asWorldId(randomUUID());
  repo = testRepository();
});

afterAll(async () => {
  await closeDb();
});

async function session(title = "Session"): Promise<Prep> {
  await repo.openDesk(WORLD);
  return must(await repo.createSession({
    worldId: WORLD,
    sessionId: asSessionId(randomUUID()),
    compositionId: asCompositionId(randomUUID()),
    title
  }), "create the session");
}

async function live(title = "Session"): Promise<Prep> {
  const prep = await session(title);
  must(await repo.moveSession({ sessionId: prep.session.id, move: "start", observedVersion: prep.session.version }), "enter Stage");
  return await reopen(prep);
}

async function object(body: string): Promise<WorldObjectId> {
  const desk = await repo.openDesk(WORLD);
  return must(await repo.captureCard({
    compositionId: desk.compositionId,
    cardId: asCardId(randomUUID()),
    objectId: randomUUID() as WorldObjectId,
    body,
    layout: emptyLayoutAt(0, 0),
    author: "gm"
  }), `capture ${body}`).objectId;
}

const reopen = async (prep: Prep) => (await repo.openPrep(prep.session.compositionId))!;

const participant = (subject: EncounterSubjectInput, initiative: number | null, hp: { current: number; max: number } | null = null) => ({
  participantId: asParticipantId(randomUUID()),
  subject,
  initiative,
  hp
});

describe("Stage position", () => {
  it("allows live adjustments but protects the final running order from stale Prepare tabs",async()=>{
    const prep=await live();
    const sessionId=prep.session.id,sceneId=asSceneId(randomUUID()),beatId=asBeatId(randomUUID());
    const scene={sessionId,sceneId,title:"The harbour",purpose:null,placeId:null};
    const beat={sessionId,sceneId,beatId,body:"Bribe the guard",author:"gm" as const,refs:[]};
    must(await repo.setScene(scene),"live scene");
    must(await repo.setBeat(beat),"live beat");
    must(await repo.moveSession({sessionId,move:"end",observedVersion:prep.session.version}),"end");
    const snapshot=await reopen(prep);
    expect((await repo.setBeat({...beat,body:"A later draft"})).state).toBe("refused");
    expect((await repo.setScene({...scene,title:"A later title"})).state).toBe("refused");
    expect((await repo.reorderBeats({sessionId,sceneId,beatIds:[beatId]})).state).toBe("refused");
    expect((await repo.reorderScenes({sessionId,sceneIds:[sceneId]})).state).toBe("refused");
    expect((await repo.removeBeat({beatId})).state).toBe("refused");
    expect((await repo.removeScene({sceneId})).state).toBe("refused");
    expect((await reopen(prep)).beats).toEqual(snapshot.beats);
    expect((await reopen(prep)).scenes).toEqual(snapshot.scenes);
  });
  it("starts empty and reads back what was set", async () => {
    const prep = await session();
    expect(prep.stage).toEqual({ sceneId: null, beatId: null, encounter: null, instances: [], captures: [], consentAt: null, recording: null });

    const sessionId = prep.session.id;
    const scene = asSceneId(randomUUID());
    const beat = asBeatId(randomUUID());
    must(await repo.setScene({ sessionId, sceneId: scene, title: "Harbour", purpose: null, placeId: null }), "scene");
    must(await repo.setBeat({ sessionId, sceneId: scene, beatId: beat, body: "The chain comes down", refs: [], author: "gm" }), "beat");

    const set = await repo.setStagePosition({ sessionId, sceneId: scene, beatId: beat });
    expect(set).toEqual({ state: "ok", data: { sceneId: scene, beatId: beat } });
    const after = await reopen(prep);
    expect([after.stage.sceneId, after.stage.beatId]).toEqual([scene, beat]);
    // Position is attention, not an edit: the session's version is untouched.
    expect(after.session.version).toBe(prep.session.version);
  });

  it("refuses a scene or beat that is not this session's, or a beat from another scene", async () => {
    const prep = await session();
    const other = await session("Other");
    const sessionId = prep.session.id;
    const scene = asSceneId(randomUUID());
    const elsewhere = asSceneId(randomUUID());
    const loose = asBeatId(randomUUID());
    const foreign = asSceneId(randomUUID());
    must(await repo.setScene({ sessionId, sceneId: scene, title: "Harbour", purpose: null, placeId: null }), "scene");
    must(await repo.setScene({ sessionId, sceneId: elsewhere, title: "Spire", purpose: null, placeId: null }), "elsewhere");
    must(await repo.setBeat({ sessionId, sceneId: elsewhere, beatId: loose, body: "Stair", refs: [], author: "gm" }), "beat");
    must(await repo.setScene({ sessionId: other.session.id, sceneId: foreign, title: "Away", purpose: null, placeId: null }), "foreign");

    expect((await repo.setStagePosition({ sessionId, sceneId: foreign, beatId: null })).state).toBe("missing");
    expect((await repo.setStagePosition({ sessionId, sceneId: scene, beatId: loose })).state).toBe("missing");
    expect((await repo.setStagePosition({ sessionId, sceneId: null, beatId: loose })).state).toBe("ok");
    expect((await reopen(prep)).stage).toMatchObject({ sceneId: null, beatId: loose });
  });
});

describe("Session Instances", () => {
  it("runs on a persistent object's mechanics without becoming one", async () => {
    const prep = await session();
    const bellringer = await object("The Drowned Bellringer");
    const instance = must(await repo.createInstance({
      sessionId: prep.session.id,
      instanceId: asInstanceId(randomUUID()),
      name: "  Bellringer (b)  ",
      kind: "creature",
      templateId: bellringer,
      notes: null
    }), "instance");
    expect(instance).toMatchObject({ name: "Bellringer (b)", kind: "creature", template: { objectId: bellringer, label: "The Drowned Bellringer" } });
    expect((await reopen(prep)).stage.instances.map(item => item.id)).toEqual([instance.id]);
    expect(await repo.loadEntity(WORLD, instance.id as unknown as WorldObjectId)).toBeNull();
  });

  it("refuses an empty name and a template from another world", async () => {
    const prep = await session();
    const base = { sessionId: prep.session.id, kind: "npc" as const, notes: null };
    expect((await repo.createInstance({ ...base, instanceId: asInstanceId(randomUUID()), name: "  ", templateId: null })).state).toBe("refused");
    const mine = WORLD;
    WORLD = asWorldId(randomUUID());
    const foreign = await object("Not here");
    WORLD = mine;
    expect((await repo.createInstance({ ...base, instanceId: asInstanceId(randomUUID()), name: "Guard", templateId: foreign })).state).toBe("missing");
  });
});

describe("Encounter Flow", () => {
  async function fight() {
    const prep = await session();
    const [mara, oren, ilse] = [await object("Mara"), await object("Oren"), await object("Ilse")];
    const guard = must(await repo.createInstance({
      sessionId: prep.session.id, instanceId: asInstanceId(randomUUID()), name: "Guard", kind: "npc", templateId: null, notes: null
    }), "guard");
    const joined = [
      participant({ kind: "object", objectId: oren }, 11),
      participant({ kind: "instance", instanceId: guard.id }, 9, { current: 7, max: 7 }),
      participant({ kind: "object", objectId: mara }, 18),
      participant({ kind: "object", objectId: ilse }, 14)
    ];
    const encounter = must(await repo.startEncounter({
      sessionId: prep.session.id, encounterId: asEncounterId(randomUUID()), sceneId: null, tracking: "flow", participants: joined
    }), "start");
    return { prep, encounter, joined, guard };
  }

  it("orders by initiative, the first acting, and refuses a second", async () => {
    const { prep, encounter, guard } = await fight();
    expect(encounter.participants.map(p => p.initiative)).toEqual([18, 14, 11, 9]);
    expect(encounter).toMatchObject({ round: 1, version: 1, tracking: "flow", flow: "ranked" });
    expect(encounter.current).toBe(encounter.participants[0]!.id);
    expect(encounter.participants[3]!.subject).toMatchObject({ kind: "instance", instance: { id: guard.id, name: "Guard" } });
    expect(encounter.participants[0]!.subject).toMatchObject({ kind: "object", object: { label: "Mara" } });

    expect((await reopen(prep)).stage.encounter).toEqual(encounter);
    const second = await repo.startEncounter({
      sessionId: prep.session.id, encounterId: asEncounterId(randomUUID()), sceneId: null, tracking: "flow", participants: []
    });
    expect(second).toEqual({ state: "refused", reason: "an encounter is already running" });
  });

  it("walks the order and wraps into round 2", async () => {
    const { encounter } = await fight();
    const order = encounter.participants.map(p => p.id);
    let current = encounter;
    const seen = [current.current];
    for (let step = 0; step < 4; step++) {
      current = must(await repo.advanceEncounter({ encounterId: current.id, observedVersion: current.version }), `advance ${step}`);
      seen.push(current.current);
    }
    expect(seen).toEqual([...order, order[0]]);
    expect(current).toMatchObject({ round: 2, version: 5 });
  });

  it("refuses an advance from a stale version", async () => {
    const { encounter } = await fight();
    must(await repo.advanceEncounter({ encounterId: encounter.id, observedVersion: encounter.version }), "first");
    expect(await repo.advanceEncounter({ encounterId: encounter.id, observedVersion: encounter.version }))
      .toEqual({ state: "refused", reason: "this encounter was changed somewhere else" });
  });

  it("clamps hand-edited hit points and keeps whose turn it is when initiative changes", async () => {
    const { prep, encounter, joined } = await fight();
    const guard = joined[1]!.participantId;
    const hurt = must(await repo.setParticipant({ participantId: guard, hp: { current: -4, max: 7 } }), "hurt");
    expect(hurt.participants.find(p => p.id === guard)!.hp).toEqual({ current: 0, max: 7 });
    expect(hurt.version).toBe(encounter.version + 1);

    const healed = must(await repo.setParticipant({ participantId: guard, hp: { current: 30, max: 7 } }), "healed");
    expect(healed.participants.find(p => p.id === guard)!.hp).toEqual({ current: 7, max: 7 });

    const quick = must(await repo.setParticipant({ participantId: guard, initiative: 20 }), "quick");
    expect(quick.participants[0]!.id).toBe(guard);
    expect(quick.participants[0]!.hp).toEqual({ current: 7, max: 7 });
    expect(quick.current).toBe(encounter.current);

    const cleared = must(await repo.setParticipant({ participantId: guard, hp: null }), "cleared");
    expect(cleared.participants[0]!.hp).toBeNull();
    expect((await reopen(prep)).stage.encounter).toEqual(cleared);
  });

  it("switches tracking and ends, leaving no encounter on Stage", async () => {
    const { prep, encounter } = await fight();
    const essentials = must(await repo.setEncounterTracking({ encounterId: encounter.id, tracking: "essentials" }), "essentials");
    expect(essentials).toMatchObject({ tracking: "essentials", version: encounter.version + 1 });

    expect(await repo.endEncounter({ encounterId: encounter.id })).toEqual({ state: "ok", data: encounter.id });
    expect((await reopen(prep)).stage.encounter).toBeNull();
    expect((await repo.advanceEncounter({ encounterId: encounter.id, observedVersion: essentials.version })).state).toBe("missing");
    // The participants' identities are untouched.
    expect(await repo.loadEntity(WORLD, (encounter.participants[0]!.subject as { object: { objectId: WorldObjectId } }).object.objectId)).not.toBeNull();
  });

  it("refuses a subject from another session or world", async () => {
    const prep = await session();
    const other = await session("Other");
    const theirs = must(await repo.createInstance({
      sessionId: other.session.id, instanceId: asInstanceId(randomUUID()), name: "Theirs", kind: "npc", templateId: null, notes: null
    }), "theirs");
    const start = (subject: EncounterSubjectInput) => repo.startEncounter({
      sessionId: prep.session.id, encounterId: asEncounterId(randomUUID()), sceneId: null, tracking: "flow", participants: [participant(subject, 10)]
    });
    expect((await start({ kind: "instance", instanceId: theirs.id })).state).toBe("missing");
    WORLD = asWorldId(randomUUID());
    expect((await start({ kind: "object", objectId: await object("Elsewhere") })).state).toBe("missing");
  });
});

describe("Live capture", () => {
  it("captures a Fragment as a new unplaced object while live, and not before", async () => {
    const planned = await session();
    const objectId = randomUUID() as WorldObjectId;
    const early = await repo.capture({
      sessionId: planned.session.id, captureId: asCaptureId(randomUUID()), kind: "fragment", body: "Too soon", objectId, sceneId: null
    });
    expect(early).toEqual({ state: "refused", reason: "the session is not live" });
    expect(await repo.loadEntity(WORLD, objectId)).toBeNull();

    const prep = await live();
    const cards = (await repo.openDesk(WORLD)).cards.length;
    const captured = must(await repo.capture({
      sessionId: prep.session.id, captureId: asCaptureId(randomUUID()), kind: "fragment", body: "  The ferryman lied about the toll  ", objectId, sceneId: null
    }), "fragment");
    expect(captured).toMatchObject({ kind: "fragment", body: "The ferryman lied about the toll", object: { objectId, label: "The ferryman lied about the toll" } });
    expect(captured.elapsedMs).toBeGreaterThanOrEqual(0);

    const entity = await repo.loadEntity(WORLD, objectId);
    expect(entity).toMatchObject({ body: "The ferryman lied about the toll", maturity: "pencil", lifecycle: "active" });
    expect((await repo.openDesk(WORLD)).cards.length).toBe(cards);
    expect((await reopen(prep)).stage.captures.map(item => item.id)).toEqual([captured.id]);
  });

  it("keeps captures newest first and refuses an empty one", async () => {
    const prep = await live();
    const roll = (body: string) => repo.capture({ sessionId: prep.session.id, captureId: asCaptureId(randomUUID()), kind: "roll", body, sceneId: null });
    const first = must(await roll("d20 + 7 = 19"), "first");
    const second = must(await roll("2d6 = 8"), "second");
    expect((await roll("   ")).state).toBe("refused");
    expect((await reopen(prep)).stage.captures.map(item => item.id)).toEqual([second.id, first.id]);
  });

  it("marks a moment only while recording, pointing into the recording", async () => {
    const prep = await live();
    const mark = () => repo.capture({ sessionId: prep.session.id, captureId: asCaptureId(randomUUID()), kind: "mark", body: "The vow", sceneId: null });
    expect(await mark()).toEqual({ state: "refused", reason: "Mark needs an active recording" });

    must(await repo.startRecording({ sessionId: prep.session.id, recordingId: asRecordingId(randomUUID()), consent: true }), "record");
    const marked = must(await mark(), "mark");
    expect(marked.recordingOffsetMs).not.toBeNull();
    expect(marked.recordingOffsetMs!).toBeGreaterThanOrEqual(0);
  });
});

describe("Recording", () => {
  it("needs the table's consent once, then remembers it", async () => {
    const prep = await live();
    const sessionId = prep.session.id;
    const start = (consent: boolean) => repo.startRecording({ sessionId, recordingId: asRecordingId(randomUUID()), consent });

    expect(await start(false)).toEqual({ state: "refused", reason: "confirm the table consents to recording first" });
    const first = must(await start(true), "with consent");
    expect(await start(true)).toEqual({ state: "refused", reason: "already recording" });
    const after = await reopen(prep);
    expect(after.stage.recording).toEqual(first);
    expect(after.stage.consentAt).not.toBeNull();

    const stopped = must(await repo.stopRecording({ sessionId }), "stop");
    expect(stopped.endedAt).not.toBeNull();
    expect((await repo.stopRecording({ sessionId })).state).toBe("missing");
    expect((await start(false)).state).toBe("ok");
    expect((await reopen(prep)).session.state).toBe("in_play");
  });

  it("is refused before the session is live", async () => {
    const prep = await session();
    expect(await repo.startRecording({ sessionId: prep.session.id, recordingId: asRecordingId(randomUUID()), consent: true }))
      .toEqual({ state: "refused", reason: "the session is not live" });
  });

  it("stops when the session ends, and undo does not restart it", async () => {
    const prep = await live();
    const sessionId = prep.session.id;
    must(await repo.startRecording({ sessionId, recordingId: asRecordingId(randomUUID()), consent: true }), "record");
    const ended = must(await repo.moveSession({ sessionId, move: "end", observedVersion: prep.session.version }), "end");
    expect((await reopen(prep)).stage.recording).toBeNull();

    must(await repo.moveSession({ sessionId, move: "undo_end", observedVersion: ended.version }), "undo");
    expect((await reopen(prep)).stage.recording).toBeNull();
  });
});
