import type { Sql } from "postgres";
import type { WorldId } from "./model";
import type { DeskRepository } from "./repository";

// Resolve the owning world from the operation's existing parent. Child references
// are checked by the repository inside each write. New IDs confer no authority.
export function scopedRepository(repo: DeskRepository, sql: Sql, active: () => Promise<WorldId>): DeskRepository {
  const sessionTables = {
    beatId: "session_beats", sceneId: "session_scenes", entryId: "session_context",
    itemId: "session_checklist", encounterId: "session_encounters"
  } as const;
  type Scope = keyof typeof sessionTables | "participantId" | "claimId" | "representationId" |
    "worldId" | "objectId" | "subjectId" | "sessionId" | "compositionId";
  async function belongs(key: Scope, id: string) {
    const world = await active();
    if (key === "worldId") return world === id;
    const rows = key === "compositionId" ? await sql`select 1 from compositions where id = ${id} and world_id = ${world}`
      : key === "sessionId" ? await sql`select 1 from sessions where id = ${id} and world_id = ${world}`
      : key === "objectId" || key === "subjectId" ? await sql`select 1 from world_objects where id = ${id} and world_id = ${world}`
      : key === "representationId" ? await sql`select 1 from representations r join world_objects o on o.id = r.object_id where r.id = ${id} and o.world_id = ${world}`
      : key === "claimId" ? await sql`select 1 from claims c join world_objects o on o.id = c.subject_id where c.id = ${id} and o.world_id = ${world}`
      : key === "participantId" ? await sql`select 1 from encounter_participants p join session_encounters e on e.id = p.encounter_id
          join sessions s on s.id = e.session_id where p.id = ${id} and s.world_id = ${world}`
      : await sql`select 1 from ${sql(sessionTables[key])} child join sessions s on s.id = child.session_id
          where child.id = ${id} and s.world_id = ${world}`;
    return rows.length === 1;
  }
  async function scoped<T>(key: Scope, id: string, operation: () => Promise<T>) {
    if (!await belongs(key, id)) throw new Error("This item is unavailable in the active world.");
    return operation();
  }
  return {
    openComposition: async id => await belongs("compositionId", id) ? repo.openComposition(id) : null,
    openPrep: async id => await belongs("compositionId", id) ? repo.openPrep(id) : null,
    objectLifecycle: async id => await belongs("objectId", id) ? repo.objectLifecycle(id) : null,
    openDesk: (...args) => scoped("worldId", args[0], () => repo.openDesk(...args)),
    openWorld: (...args) => scoped("worldId", args[0], () => repo.openWorld(...args)),
    librarianHistory: (...args) => scoped("worldId", args[0], () => repo.librarianHistory(...args)),
    librarianSpend: (...args) => scoped("worldId", args[0], () => repo.librarianSpend(...args)),
    inspectObject: (...args) => scoped("worldId", args[0], () => repo.inspectObject(...args)),
    loadEntity: (...args) => scoped("worldId", args[0], () => repo.loadEntity(...args)),
    createSession: input => scoped("worldId", input.worldId, () => repo.createSession(input)),
    createBoard: input => scoped("worldId", input.worldId, () => repo.createBoard(input)),
    openBoardFor: input => scoped("worldId", input.worldId, () => repo.openBoardFor(input)),
    setPin: input => scoped("worldId", input.worldId, () => repo.setPin(input)),
    removePin: input => scoped("worldId", input.worldId, () => repo.removePin(input)),
    createEntity: input => scoped("worldId", input.worldId, () => repo.createEntity(input)),
    saveEntityDocument: input => scoped("worldId", input.worldId, () => repo.saveEntityDocument(input)),
    saveEntityMechanics: input => scoped("worldId", input.worldId, () => repo.saveEntityMechanics(input)),
    saveEntityIdentity: input => scoped("worldId", input.worldId, () => repo.saveEntityIdentity(input)),
    renameWorld: input => scoped("worldId", input.worldId, () => repo.renameWorld(input)),
    searchWorld: input => scoped("worldId", input.worldId, () => repo.searchWorld(input)),
    objectCards: (...args) => scoped("worldId", args[0], () => repo.objectCards(...args)),
    threadTies: (...args) => scoped("worldId", args[0], () => repo.threadTies(...args)),
    countWorld: (...args) => scoped("worldId", args[0], () => repo.countWorld(...args)),
    recordExchange: input => scoped("worldId", input.worldId, () => repo.recordExchange(input)),
    moveCollectionCards: input => scoped("compositionId", input.compositionId, () => repo.moveCollectionCards(input)),
    setColours: input => scoped("worldId", input.worldId, () => repo.setColours(input)),
    setCardFace: input => scoped("compositionId", input.compositionId, () => repo.setCardFace(input)),
    changeCollection: input => scoped("compositionId", input.compositionId, () => repo.changeCollection(input)),
    replaceSpatial: input => scoped("compositionId", input.compositionId, () => repo.replaceSpatial(input)),
    referenceObjects: input => scoped("compositionId", input.compositionId, () => repo.referenceObjects(input)),
    captureCard: input => scoped("compositionId", input.compositionId, () => repo.captureCard(input)),
    editCardBody: input => scoped("compositionId", input.compositionId, () => repo.editCardBody(input)),
    moveCards: input => scoped("compositionId", input.compositionId, () => repo.moveCards(input)),
    setRelationshipVisibility: input => scoped("compositionId", input.compositionId, () => repo.setRelationshipVisibility(input)),
    removeCards: input => scoped("compositionId", input.compositionId, () => repo.removeCards(input)),
    editSession: input => scoped("sessionId", input.sessionId, () => repo.editSession(input)),
    setBeat: input => scoped("sessionId", input.sessionId, () => repo.setBeat(input)),
    reorderBeats: input => scoped("sessionId", input.sessionId, () => repo.reorderBeats(input)),
    setScene: input => scoped("sessionId", input.sessionId, () => repo.setScene(input)),
    reorderScenes: input => scoped("sessionId", input.sessionId, () => repo.reorderScenes(input)),
    setContextEntry: input => scoped("sessionId", input.sessionId, () => repo.setContextEntry(input)),
    setChecklistItem: input => scoped("sessionId", input.sessionId, () => repo.setChecklistItem(input)),
    moveSession: input => scoped("sessionId", input.sessionId, () => repo.moveSession(input)),
    setStagePosition: input => scoped("sessionId", input.sessionId, () => repo.setStagePosition(input)),
    createInstance: input => scoped("sessionId", input.sessionId, () => repo.createInstance(input)),
    startEncounter: input => scoped("sessionId", input.sessionId, () => repo.startEncounter(input)),
    capture: input => scoped("sessionId", input.sessionId, () => repo.capture(input)),
    startRecording: input => scoped("sessionId", input.sessionId, () => repo.startRecording(input)),
    stopRecording: input => scoped("sessionId", input.sessionId, () => repo.stopRecording(input)),
    advanceEncounter: input => scoped("encounterId", input.encounterId, () => repo.advanceEncounter(input)),
    setEncounterTracking: input => scoped("encounterId", input.encounterId, () => repo.setEncounterTracking(input)),
    endEncounter: input => scoped("encounterId", input.encounterId, () => repo.endEncounter(input)),
    setParticipant: input => scoped("participantId", input.participantId, () => repo.setParticipant(input)),
    representObject: input => scoped("objectId", input.objectId, () => repo.representObject(input)),
    settleTruth: input => scoped("objectId", input.objectId, () => repo.settleTruth(input)),
    setClaim: input => scoped("subjectId", input.subjectId, () => repo.setClaim(input)),
    editRepresentation: input => scoped("representationId", input.representationId, () => repo.editRepresentation(input)),
    removeClaim: input => scoped("claimId", input.claimId, () => repo.removeClaim(input)),
    endRelationship: input => scoped("claimId", input.claimId, () => repo.endRelationship(input)),
    removeBeat: input => scoped("beatId", input.beatId, () => repo.removeBeat(input)),
    removeScene: input => scoped("sceneId", input.sceneId, () => repo.removeScene(input)),
    removeContextEntry: input => scoped("entryId", input.entryId, () => repo.removeContextEntry(input)),
    removeChecklistItem: input => scoped("itemId", input.itemId, () => repo.removeChecklistItem(input)),
  };
}
