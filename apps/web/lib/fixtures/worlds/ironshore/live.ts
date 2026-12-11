import {
  asCaptureId,
  asEncounterId,
  asInstanceId,
  asParticipantId,
  asRecordingId,
  asWorldObjectId,
  type WorldId
} from "@/lib/world/model";
import type { DeskRepository, EncounterSubjectInput, WriteResult } from "@/lib/world/repository";

import { fixtureId } from "../ids";
import { IRONSHORE_SESSIONS } from "./sessions";

/**
 * Plays a seeded Ironshore to the moment Figma 65:509 draws: Session 12 live,
 * the table at "Night at the Spire", beat 2, the encounter in round 2 with
 * Kael acting, the Bellringer and its second instance tracked, recording on,
 * a mark and a capture behind it.
 *
 * Everything goes through the port, as a GM at the table would have done it,
 * so the base world stays the planned Session 12 of the Prepare frame (64:69).
 * The clock reads real time since this ran, not the frame's 1:42:08.
 */
export async function playIronshoreToStage(repo: DeskRepository, world: WorldId): Promise<void> {
  const id = (...parts: (string | number)[]) => fixtureId(world, ...parts);
  const object = (key: string) => asWorldObjectId(id("object", key));
  const twelve = IRONSHORE_SESSIONS.find(session => session.number === 12)!;
  const encounter = twelve.encounter!;

  const summary = (await repo.openWorld(world)).sessions.find(session => session.number === 12);
  if (!summary) throw new Error("live: Ironshore has no Session 12; seed it first");
  const prep = (await repo.openPrep(summary.compositionId))!;
  const sessionId = prep.session.id;

  const live = must(await repo.moveSession({ sessionId, move: "start", observedVersion: prep.session.version }), "enter Stage");
  void live;

  const scene = prep.scenes.find(item => item.title === encounter.scene)!;
  const beats = prep.beats.filter(beat => beat.sceneId === scene.id);
  must(await repo.setStagePosition({ sessionId, sceneId: scene.id, beatId: beats[1]?.id ?? beats[0]?.id ?? null }), "position");

  // A second Bellringer the GM needed tonight: Session-scoped, on the creature's mechanics.
  const subjects = new Map<string, EncounterSubjectInput>();
  for (const participant of encounter.participants) {
    if (!participant.instance) continue;
    const instanceId = asInstanceId(id("instance", 12, participant.entity, participant.instance));
    must(await repo.createInstance({ sessionId, instanceId, name: `Bellringer (${participant.instance})`, kind: "creature", templateId: object(participant.entity), notes: null }), "instance");
    subjects.set(`${participant.entity}/${participant.instance}`, { kind: "instance", instanceId });
  }

  const started = must(await repo.startEncounter({
    sessionId,
    encounterId: asEncounterId(id("encounter", 12)),
    sceneId: scene.id,
    tracking: "essentials",
    participants: encounter.participants.map((participant, index) => ({
      participantId: asParticipantId(id("participant", 12, index)),
      subject: participant.instance ? subjects.get(`${participant.entity}/${participant.instance}`)! : { kind: "object", objectId: object(participant.entity) },
      initiative: participant.initiative,
      hp: participant.hp ?? null
    }))
  }), "start the encounter");

  // Round 1 has gone round once; round 2 opens on Kael.
  let version = started.version;
  for (let turn = 1; turn < encounter.participants.length * (encounter.round - 1) + 1; turn++) {
    version = must(await repo.advanceEncounter({ encounterId: started.id, observedVersion: version }), "next turn").version;
  }

  must(await repo.startRecording({ sessionId, recordingId: asRecordingId(id("recording", 12, 1)), consent: true }), "record");
  must(await repo.capture({ sessionId, captureId: asCaptureId(id("capture", 12, 1)), kind: "mark", body: "the bell rang twice", sceneId: scene.id }), "mark");
  must(await repo.capture({ sessionId, captureId: asCaptureId(id("capture", 12, 2)), kind: "fragment", body: "Kael lied about the ledger", objectId: asWorldObjectId(id("object", "capture", 12, 2)), sceneId: scene.id }), "capture");
}

function must<T>(result: WriteResult<T>, what: string): T {
  if (result.state !== "ok") throw new Error(`live: ${what} came back ${result.state}${result.state === "refused" ? `: ${result.reason}` : ""}`);
  return result.data;
}
