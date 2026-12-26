import { randomUUID } from "node:crypto";
import {threadPressure,type ThreadPlan} from "@/lib/narrative/thread-plan";

import type postgres from "postgres";

import { db } from "@/lib/world/db";
import { applyCollectionCommand, type CollectionCommand } from "@/lib/desk/collections";
import { readColours, type WorldColours } from "./world-colours";
import { firstBoard, linkedTo } from "@/lib/desk/first-board";
import { cardSheet, type BoardFace, type PicturePin, type SpatialCollection, type SpatialState } from "./model";
import {
  asLibrarianMessageId,
  type LibrarianMessage,
  type Source,
  type Speaker
} from "@/lib/librarian/model";
import type { Spend, SpendTally } from "@/lib/librarian/spend";
import {
  asBeatId,
  asCaptureId,
  asEncounterId,
  asInstanceId,
  asParticipantId,
  asRecordingId,
  EMPTY_STAGE,
  type Capture,
  type CaptureKind,
  type Encounter,
  type EncounterId,
  type InstanceKind,
  type Participant,
  type Recording,
  type SessionInstance,
  type StageState,
  type TrackingLevel,
  asChecklistItemId,
  asContextEntryId,
  asSceneId,
  type ChecklistItem,
  type ChecklistItemId,
  type ContextEntry,
  type ContextEntryId,
  type ContextTarget,
  type Scene,
  type SceneId,
  asCardId,
  asClaimId,
  asCompositionId,
  asRepresentationId,
  cardReading,
  asRelationshipId,
  asSessionId,
  asTemplateId,
  asWorldId,
  asWorldObjectId,
  assertedBy,
  capturedBy,
  type AuthorKind,
  type Authorship,
  type Beat,
  type BeatId,
  type CardId,
  type CardTint,
  type Claim,
  type ClaimId,
  type CompositionId,
  type CompositionKind,
  type CompositionSummary,
  type DeskCard,
  type DeskView,
  type Lifecycle,
  type Link,
  type Maturity,
  type ObjectRef,
  type Prep,
  type ProvenanceKind,
  captureLine,
  type FragmentSheet,
  type Representation,
  type RepresentationKind,
  type RelationshipId,
  type Session,
  type SessionId,
  type SessionState,
  type SessionSummary,
  type Settlement,
  type StoryPosition,
  type TruthState,
  type Workspace,
  type WorldCounts,
  type WorldEntry,
  type WorldId,
  type WorldObjectId
} from "@/lib/world/model";
import { emptyRichText, legacyDocument, narrativeBody, richText, validEntityDocument, validMechanicsProfile, type EntityBlock, type EntityDocument, type EntitySnapshot, type MechanicsProfile, type RichNode } from "@/lib/world/entity-document";
import { relationshipCardinality, relationshipTypeFor } from "@/lib/world/relationship-types";
import { moveRefusal, moveStamps, moveTarget } from "@/lib/world/session";
import { clampHp, flowOrder, nextTurn } from "@/lib/world/encounter";
import {
  conflict,
  missing,
  ok,
  refused,
  worldNameRefusal,
  type CaptureCardInput,
  type RenameWorldInput,
  type CreateEntityInput,
  type CreateBoardInput,
  type SetPinInput,
  type CreateSessionInput,
  type DeskRepository,
  type EditBodyInput,
  type EditRepresentationInput,
  type SaveEntityDocumentInput,
  type SaveEntityIdentityInput,
  type SaveEntityMechanicsInput,
  type EditSessionInput,
  type MoveCardsInput,
  type RecordExchangeInput,
  type ReferenceObjectsInput,
  type RemoveBeatInput,
  type RemoveCardsInput,
  type EndRelationshipInput,
  type RemoveClaimInput,
  type ReorderBeatsInput,
  type RepresentObjectInput,
  type SearchWorldInput,
  type ThreadTie,
  type SetBeatInput,
  type MoveSessionInput,
  type RemoveChecklistItemInput,
  type RemoveContextEntryInput,
  type RemoveSceneInput,
  type ReorderScenesInput,
  type SetChecklistItemInput,
  type SetContextEntryInput,
  type SetSceneInput,
  type SetClaimInput,
  type SettleTruthInput,
  type Settled,
  type AdvanceEncounterInput,
  type CaptureInput,
  type CreateInstanceInput,
  type EndEncounterInput,
  type SetEncounterTrackingInput,
  type SetParticipantInput,
  type SetStagePositionInput,
  type StagePosition,
  type StartEncounterInput,
  type StartRecordingInput,
  type StopRecordingInput,
  type WriteResult
} from "@/lib/world/repository";

/**
 * Postgres implementation of `DeskRepository`, against the local Supabase stack
 * in development. The schema lives in `supabase/migrations/`; this file assumes
 * it and never creates it.
 *
 * ## Locking
 *
 * One part of this is deliberately *not* a translation of the SQLite original.
 * SQLite took a whole-database write lock, which made read-verify-then-write
 * atomic against other writers for free. Postgres does not: under READ
 * COMMITTED two transactions can both read version 3, both pass their optimistic
 * check, and both write — the second landing on top of the first. The port's
 * promise that "a mismatch is reported, never overwritten" would become false.
 *
 * So every verify phase takes explicit row locks. `for no key update` rather
 * than `for update`, because it does not block the `for key share` that foreign
 * key checks take. Under READ COMMITTED a blocked lock waiter re-evaluates its
 * row once the blocker commits, so it sees the *new* version and correctly
 * reports `conflict` — or sees the row no longer matches `lifecycle = 'active'`
 * and correctly reports `missing`.
 *
 * **Lock order, globally:** `compositions` → `composition_items` → `sessions` →
 * `session_encounters` → `world_objects` → `fragments`, ids ascending within a
 * table. Nothing here violates it, and nothing new should. Stage writes that
 * touch a session's recording or captures lock the session row first; an
 * encounter's turn, tracking and participants lock only the encounter.
 *
 * `editCardBody` locks the fragment; `moveCards` locks the composition item.
 * They never contend — the composition does not own world truth, and now the
 * locks say so too.
 *
 * ## Returning commits
 *
 * Returning normally from inside a transaction **commits**, including when the
 * value is a `conflict` or `missing`. Every method therefore verifies before it
 * writes. No write may precede its verification.
 */

type Sql = postgres.Sql | postgres.TransactionSql;
type Tx = postgres.TransactionSql;

type CardRow = {
  card_id: string;
  object_id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  z: number;
  card_version: number;
  body: string;
  maturity: string;
  settled_by: string | null;
  settled_at: string | Date | null;
  body_version: number;
  edited_by: string | null;
  edited_at: string | Date | null;
  superseded_body: string | null;
  presentation: unknown;
  sheet: unknown;
};

type EntityRow = {
  object_id: string;
  world_id: string;
  lifecycle: string;
  maturity: string;
  settled_by: string | null;
  settled_at: string | Date | null;
  body: string;
  body_version: number;
  edited_by: string | null;
  edited_at: string | Date | null;
  superseded_body: string | null;
  sheet: unknown;
};

/**
 * The card projection, as a composable fragment rather than a string constant.
 * Interpolating a plain string into a tagged template would send the whole
 * SELECT as a bind parameter.
 *
 * Maturity comes off the object, not the Fragment. The Fragment holds prose and
 * nothing else — how settled the thing is belongs to the thing.
 */
const cardSelect = (sql: Sql) => sql`
  select
    ci.id          as card_id,
    ci.object_id   as object_id,
    ci.x, ci.y, ci.width, ci.height, ci.z,
    ci.presentation,
    ci.version     as card_version,
    f.body         as body,
    f.sheet        as sheet,
    wo.maturity    as maturity,
    wo.settled_by  as settled_by,
    wo.settled_at  as settled_at,
    f.version      as body_version,
    f.edited_by    as edited_by,
    f.edited_at    as edited_at,
    f.superseded_body as superseded_body
  from composition_items ci
  join world_objects wo on wo.id = ci.object_id
  join fragments f on f.object_id = ci.object_id
  where ci.lifecycle = 'active' and wo.lifecycle = 'active'
`;

const asTimestamp = (value: string | Date): string =>
  value instanceof Date ? value.toISOString() : String(value);

type LibrarianMessageRow = {
  id: string;
  composition_id: string | null;
  role: string;
  body: string;
  sources: unknown;
  provider: string | null;
  model: string | null;
  tokens_input: number | null;
  tokens_cache_write: number | null;
  tokens_cache_read: number | null;
  tokens_output: number | null;
  said_at: string | Date;
};

function toLibrarianMessage(row: LibrarianMessageRow): LibrarianMessage {
  return {
    id: asLibrarianMessageId(row.id),
    speaker: row.role as Speaker,
    body: row.body,
    // The column is jsonb and its shape is Relic's own, written by
    // `recordExchange` one statement away. Read back as what it was stored as.
    sources: (Array.isArray(row.sources) ? row.sources : []) as readonly Source[],
    compositionId: row.composition_id === null ? null : asCompositionId(row.composition_id),
    spend: toSpend(row),
    saidAt: asTimestamp(row.said_at)
  };
}

/**
 * What a message cost, or nothing.
 *
 * `librarian_messages_spend_whole` guarantees all six columns arrive together
 * or not at all, so one null is enough to decide — the same shape as
 * `toSettlement` and `toAuthorship` above, for the same reason.
 */
function toSpend(row: LibrarianMessageRow): Spend | null {
  if (row.provider === null || row.model === null) return null;
  return {
    provider: row.provider,
    model: row.model,
    input: row.tokens_input ?? 0,
    cacheWrite: row.tokens_cache_write ?? 0,
    cacheRead: row.tokens_cache_read ?? 0,
    output: row.tokens_output ?? 0
  };
}

/** Who settled something and when, or null where nothing has been settled. */
function toSettlement(by: string | null, at: string | Date | null): Settlement | null {
  if (by === null || at === null) return null;
  return { by: by as AuthorKind, at: asTimestamp(at) };
}

/**
 * Authorship is recorded only when the writer was not the GM, so a null here is
 * the ordinary case rather than missing data. `fragments_authorship_whole`
 * guarantees the two halves agree, which is why one null is enough to check.
 */
function toAuthorship(
  by: string | null,
  at: string | Date | null,
  superseded: string | null
): Authorship | null {
  if (by === null || at === null) return null;
  return { by: by as AuthorKind, at: asTimestamp(at), superseded };
}

type RepresentationRow = {
  id: string;
  object_id: string;
  kind: string;
  label: string | null;
  template_id: string | null;
  fields: Record<string, string | number>;
  mechanics?: unknown;
  version: number;
};

type ClaimRow = {
  id: string;
  relationship_id: string | null;
  subject_id: string;
  claim_kind: string;
  value: string;
  object_value: string | null;
  truth_state: string;
  truth_by: string | null;
  truth_at: string | Date | null;
  authored_by: string;
  provenance: string;
  recorded_at: string | Date;
  story_order: string | number | null;
  story_precision: string;
  story_label: string | null;
  version: number;
  ended_at: string | Date | null;
  ended_label: string | null;
};

const claimColumns = (sql: Sql) => sql`
  id, relationship_id, subject_id, claim_kind, value, object_value, truth_state, truth_by,
  truth_at, authored_by, provenance, recorded_at, story_order, story_precision,
  story_label, version, ended_at, ended_label
`;

type ObjectRefRow = {
  id: string;
  kind: string | null;
  label: string | null;
  body: string | null;
  image?: string | null;
};

/**
 * What an object is *called*, which is not stored anywhere as such.
 *
 * A name lives on a representation, and an object that has not been deepened
 * into anything has no name — only the thought it was captured as. The fallback
 * is the same one the card uses, stated here so an object with no card on this
 * composition still reads as something.
 *
 * `scope` widens the fallback to material that has been archived. A
 * relationship to something cleared off every composition is best left unnamed
 * — the neighbourhood is a live property of the world. A *beat* naming it is
 * the GM's own plan for tonight, and dropping the chip because they tidied the
 * Desk last week would be Relic editing their notes.
 */
const objectRefSelect = (sql: Sql, scope: "active" | "present" = "active") => sql`
  select wo.id as id, r.kind as kind, coalesce(r.label, case when r.kind is null then f.sheet->>'label' end) as label, f.body as body,
         coalesce(r.image, case when r.kind is null then coalesce(f.sheet->'fields'->>'image', substring(f.body from '^!\\[[^]]*\\]\\(([^[:space:])]+)\\)')) end) as image
    from world_objects wo
    left join fragments f on f.object_id = wo.id
    left join lateral (
      select kind, label, fields->>'image' as image
        from representations
       where object_id = wo.id and lifecycle = 'active'
       order by seq asc
       limit 1
    ) r on true
   where ${scope === "active" ? sql`wo.lifecycle = 'active'` : sql`wo.lifecycle <> 'deleted'`}
`;

/** What a board is the inside of. Its name is the board's name, so renaming the place renames both. */
const boardFocus = (sql: Sql) => sql`(
  select r.kind, coalesce(r.label, case when r.kind is null then f.sheet->>'label' end) as label
    from world_objects wo
    left join fragments f on f.object_id = wo.id
    left join lateral (select kind, label from representations where object_id = wo.id and lifecycle = 'active' order by seq asc limit 1) r on true
   where wo.id = c.focus_object_id
)`;

type WorldEntryRow = ObjectRefRow & {
  maturity: string;
  lifecycle: string;
  kinds: string[] | null;
  created_at: string | Date;
  updated_at: string | Date;
  card_here: string | null;
};

/** Enough prose to recognise a thing by, on one line. Never the whole body. */
function toSnippet(body: string | null): string {
  return (body ?? "").replace(/\s+/g, " ").trim().slice(0, 220);
}

function toWorldEntry(row: WorldEntryRow): WorldEntry {
  return {
    ref: toObjectRef(row),
    maturity: row.maturity as Maturity,
    lifecycle: row.lifecycle as Lifecycle,
    kinds: (row.kinds ?? []) as readonly RepresentationKind[],
    snippet: toSnippet(row.body),
    updatedAt: asTimestamp(row.updated_at),
    cardHere: row.card_here ? asCardId(row.card_here) : null
  };
}

function toObjectRef(row: ObjectRefRow): ObjectRef {
  const named = row.label?.trim() ?? "";
  const firstLine = captureLine(row.body);
  const image = row.image?.trim();
  return {
    objectId: asWorldObjectId(row.id),
    label: named !== "" ? named : firstLine !== "" ? firstLine : "Unnamed",
    kind: (row.kind as RepresentationKind | null) ?? null,
    ...(image ? { image } : {})
  };
}

function toSheet(value: unknown): { sheet?: FragmentSheet } {
  const sheet = value as FragmentSheet | null;
  return sheet ? { sheet: { version: sheet.version, label: sheet.label ?? null, fields: sheet.fields ?? {} } } : {};
}

function toRepresentation(row: RepresentationRow): Representation {
  return {
    id: asRepresentationId(row.id),
    objectId: asWorldObjectId(row.object_id),
    kind: row.kind as RepresentationKind,
    label: row.label,
    templateId: row.template_id ? asTemplateId(row.template_id) : null,
    fields: row.fields ?? {},
    ...(validMechanicsProfile(row.mechanics) ? { mechanics: row.mechanics } : {}),
    version: row.version
  };
}

function toClaim(row: ClaimRow): Claim {
  return {
    id: asClaimId(row.id),
    relationshipId: row.relationship_id === null ? null : asRelationshipId(row.relationship_id),
    subjectId: asWorldObjectId(row.subject_id),
    claimKind: row.claim_kind,
    value: row.value,
    objectValue: row.object_value === null ? null : asWorldObjectId(row.object_value),
    truthState: row.truth_state as TruthState,
    provenance: {
      kind: row.provenance as ProvenanceKind,
      authoredBy: row.authored_by as AuthorKind,
      recordedAt: asTimestamp(row.recorded_at)
    },
    settled: toSettlement(row.truth_by, row.truth_at),
    story: {
      // bigint arrives as a string from postgres.js; the ordering axis is a
      // number to everything above the store.
      order: row.story_order === null ? null : Number(row.story_order),
      precision: row.story_precision as StoryPosition["precision"],
      label: row.story_label
    },
    version: row.version
  };
}

function toDeskCard(
  row: CardRow,
  representation: Representation | null,
  claims: readonly Claim[],
  links: readonly Link[],
  former?: readonly Link[]
): DeskCard {
  const rawPresentation = row.presentation && typeof row.presentation === "object" ? row.presentation as { tint?: unknown; reading?: unknown; semanticEdges?: unknown } : {};
  const tint = ["paper", "sand", "sage", "slate", "rose"].includes(String(rawPresentation.tint)) ? String(rawPresentation.tint) as CardTint : null;
  return {
    cardId: asCardId(row.card_id),
    objectId: asWorldObjectId(row.object_id),
    layout: { x: row.x, y: row.y, width: row.width, height: row.height },
    presentation: { tint, ...(cardReading(rawPresentation.reading) ? { reading: cardReading(rawPresentation.reading) } : {}), ...(Array.isArray(rawPresentation.semanticEdges) ? { semanticEdges: rawPresentation.semanticEdges.filter((id): id is string => typeof id === "string").map(asRelationshipId) } : {}) },
    z: row.z,
    body: row.body,
    maturity: row.maturity as Maturity,
    settled: toSettlement(row.settled_by, row.settled_at),
    written: toAuthorship(row.edited_by, row.edited_at, row.superseded_body),
    cardVersion: row.card_version,
    bodyVersion: row.body_version,
    ...toSheet(row.sheet),
    representation,
    claims,
    links,
    ...(former ? { former } : {})
  };
}

const endedOf = (row: ClaimRow) => row.ended_at === null ? {} : { ended: { at: asTimestamp(row.ended_at), label: row.ended_label } };

type SessionRow = {
  id: string;
  world_id: string;
  composition_id: string;
  number: number;
  title: string;
  intent: string | null;
  state: string;
  ready_at: string | Date | null;
  started_at: string | Date | null;
  ended_at: string | Date | null;
  settlement_confirmed_at: string | Date | null;
  version: number;
  created_at: string | Date;
  current_scene_id: string | null;
  current_beat_id: string | null;
  recording_consent_at: string | Date | null;
};

const sessionColumns = (sql: Sql) => sql`
  id, world_id, composition_id, number, title, intent, state, ready_at, started_at, ended_at, settlement_confirmed_at, version, created_at,
  current_scene_id, current_beat_id, recording_consent_at
`;

const stamp = (value: string | Date | null) => (value === null ? null : asTimestamp(value));

function toSession(row: SessionRow): Session {
  return {
    id: asSessionId(row.id),
    worldId: asWorldId(row.world_id),
    compositionId: asCompositionId(row.composition_id),
    number: row.number,
    title: row.title,
    intent: row.intent,
    state: row.state as SessionState,
    readyAt: stamp(row.ready_at),
    startedAt: stamp(row.started_at),
    endedAt: stamp(row.ended_at),
    settlementConfirmedAt: stamp(row.settlement_confirmed_at),
    version: row.version,
    createdAt: asTimestamp(row.created_at)
  };
}

type BeatRow = {
  story_source?:string|null; story_revision?:number;source_title?:string;
  current_revision?:number|null;current_title?:string|null;
  story_beat?:string|null;reached_at?:Date|string|null;
  id: string;
  session_id: string;
  scene_id: string | null;
  body: string;
  position: number;
  author: string;
  version: number;
};

function toBeat(row: BeatRow, refs: readonly ObjectRef[]): Beat {
  return {
    ...(row.story_source?{storySource:row.story_source,storyRevision:row.story_revision,sourceTitle:row.source_title}:{}),
    ...(row.story_source && row.current_revision!==undefined && row.current_revision!==row.story_revision
      ? {sourceChange:row.current_revision===null?null:{revision:row.current_revision,title:row.current_title!}} : {}),
    ...(row.story_beat ? { storyBeat: row.story_beat } : {}),
    ...(row.reached_at ? { reachedAt: new Date(row.reached_at).toISOString() } : {}),
    id: asBeatId(row.id),
    sessionId: asSessionId(row.session_id),
    sceneId: row.scene_id ? asSceneId(row.scene_id) : null,
    body: row.body,
    position: row.position,
    refs,
    author: row.author as AuthorKind,
    version: row.version
  };
}

type SceneRow = {
  id: string;
  session_id: string;
  title: string;
  purpose: string | null;
  place_id: string | null;
  position: number;
  version: number;
};

function toScene(row: SceneRow, place: ObjectRef | null): Scene {
  return {
    id: asSceneId(row.id),
    sessionId: asSessionId(row.session_id),
    title: row.title,
    purpose: row.purpose,
    place,
    position: row.position,
    version: row.version
  };
}

type ContextRow = {
  id: string;
  session_id: string;
  object_id: string | null;
  composition_id: string | null;
  section_id: string | null;
  relevance: string | null;
  position: number;
};

function toContextEntry(row: ContextRow, target: ContextTarget): ContextEntry {
  return {
    id: asContextEntryId(row.id),
    sessionId: asSessionId(row.session_id),
    target,
    relevance: row.relevance,
    position: row.position
  };
}

type ChecklistRow = {
  id: string;
  session_id: string;
  body: string;
  done: boolean;
  in_stage: boolean;
  position: number;
  version: number;
};

function toChecklistItem(row: ChecklistRow): ChecklistItem {
  return {
    id: asChecklistItemId(row.id),
    sessionId: asSessionId(row.session_id),
    body: row.body,
    done: row.done,
    inStage: row.in_stage,
    position: row.position,
    version: row.version
  };
}

type InstanceRow = {
  id: string;
  session_id: string;
  name: string;
  kind: string;
  template_id: string | null;
  notes: string | null;
};

function toInstance(row: InstanceRow, template: ObjectRef | null): SessionInstance {
  return {
    id: asInstanceId(row.id),
    sessionId: asSessionId(row.session_id),
    name: row.name,
    kind: row.kind as InstanceKind,
    template,
    notes: row.notes
  };
}

type EncounterRow = {
  id: string;
  session_id: string;
  scene_id: string | null;
  tracking: string;
  round: number;
  current_participant_id: string | null;
  status: string;
  version: number;
};

const encounterColumns = (sql: Sql) => sql`
  id, session_id, scene_id, tracking, round, current_participant_id, status, version
`;

type ParticipantRow = {
  id: string;
  encounter_id: string;
  object_id: string | null;
  instance_id: string | null;
  initiative: number | null;
  position: number;
  hp_current: number | null;
  hp_max: number | null;
};

type RecordingRow = {
  id: string;
  session_id: string;
  started_at: string | Date;
  ended_at: string | Date | null;
};

function toRecording(row: RecordingRow): Recording {
  return {
    id: asRecordingId(row.id),
    sessionId: asSessionId(row.session_id),
    startedAt: asTimestamp(row.started_at),
    endedAt: stamp(row.ended_at)
  };
}

type CaptureRow = {
  id: string;
  session_id: string;
  kind: string;
  body: string;
  object_id: string | null;
  scene_id: string | null;
  /** `bigint`, which postgres.js hands back as a string. */
  elapsed_ms: string | number;
  recording_offset_ms: string | number | null;
  captured_at: string | Date;
};

function toCapture(row: CaptureRow, object: ObjectRef | null): Capture {
  return {
    id: asCaptureId(row.id),
    sessionId: asSessionId(row.session_id),
    kind: row.kind as CaptureKind,
    body: row.body,
    object,
    sceneId: row.scene_id ? asSceneId(row.scene_id) : null,
    elapsedMs: Number(row.elapsed_ms),
    recordingOffsetMs: row.recording_offset_ms === null ? null : Number(row.recording_offset_ms),
    capturedAt: asTimestamp(row.captured_at)
  };
}

/** Milliseconds from `from` to `to`, never negative. */
const since = (from: string | Date | null, to: string): number =>
  from === null ? 0 : Math.max(0, Date.parse(to) - new Date(from).getTime());

/** A Section on a composition's spatial state, by id. */
function sectionIn(collections: unknown, sectionId: string): { title: string; cardIds: readonly string[] } | null {
  if (!Array.isArray(collections)) return null;
  const found = collections.find(
    (item) => item !== null && typeof item === "object" && (item as { id?: unknown }).id === sectionId
  ) as { title?: unknown; cardIds?: unknown } | undefined;
  if (!found) return null;
  return {
    title: typeof found.title === "string" ? found.title : "Section",
    cardIds: Array.isArray(found.cardIds) ? found.cardIds.filter((id): id is string => typeof id === "string") : []
  };
}

/** The same ids, each once, with nothing missing and nothing extra. */
function sameSet(current: readonly string[], wanted: readonly string[]): boolean {
  const here = new Set(current);
  const asked = [...new Set(wanted)];
  return asked.length === here.size && asked.every((id) => here.has(id));
}

const now = () => new Date().toISOString();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function richReferenceIds(node: RichNode, output: string[] = []): string[] {
  if (node.type === "entityReference" && typeof node.attrs?.objectId === "string") output.push(node.attrs.objectId);
  node.content?.forEach(child => richReferenceIds(child, output));
  return output;
}

function documentReferenceIds(document: EntityDocument): readonly string[] {
  const ids: string[] = [];
  document.blocks.forEach(block => { if (block.kind === "text") richReferenceIds(block.content, ids); });
  return [...new Set(ids)];
}

function mechanicsReferenceIds(profile: MechanicsProfile): readonly string[] {
  const ids = profile.equipment.flatMap(item => item.objectId ? [item.objectId] : []);
  profile.features.forEach(feature => richReferenceIds(feature.description, ids));
  richReferenceIds(profile.notes, ids);
  return [...new Set(ids)];
}

export class PostgresDeskRepository implements DeskRepository {
  readonly #sql: postgres.Sql;

  constructor(sql: postgres.Sql, private readonly transaction?: Tx) {
    this.#sql = sql;
  }

  static within(tx: Tx) {
    return new PostgresDeskRepository(tx as unknown as postgres.Sql, tx);
  }

  static open(sql: postgres.Sql = db()): PostgresDeskRepository {
    return new PostgresDeskRepository(sql);
  }

  /**
   * One semantic intent, one transaction.
   *
   * `lock_timeout` turns a pathological lock wait into a fast, legible error
   * rather than a server action that hangs. The cast is because postgres.js
   * types `begin` as returning `T | T[]` — a callback is allowed to return an
   * array of queries. Ours never does.
   */
  async #tx<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    if (this.transaction) return work(this.transaction);
    return (await this.#sql.begin(async (tx) => {
      await tx`set local lock_timeout = '5s'`;
      return await work(tx as Tx);
    })) as T;
  }

  /**
   * Attaches each object's representation, claims, and neighbourhood.
   *
   * A fixed number of queries for the whole composition rather than a few per
   * card. The same object referenced from several cards is fetched once and
   * shared, which is the read-side shape of "one identity, many placements".
   */
  async #hydrate(sql: Sql, rows: readonly CardRow[]): Promise<DeskCard[]> {
    if (rows.length === 0) return [];

    const objectIds = [...new Set(rows.map((row) => row.object_id))];

    const representationRows = (await sql`
      select id, object_id, kind, label, template_id, fields, mechanics, version
        from representations
       where object_id = any(${objectIds}::uuid[]) and lifecycle = 'active'
       order by object_id, seq asc
    `) as unknown as RepresentationRow[];

    const claimRows = (await sql`
      select ${claimColumns(sql)}
        from claims
       where subject_id = any(${objectIds}::uuid[]) and lifecycle = 'active'
       order by subject_id, claim_kind, story_order asc nulls first, seq asc
    `) as unknown as ClaimRow[];

    // The inbound half. Asked separately because it is a different question:
    // not "what does this object assert" but "what does the world assert about
    // it", and the answer is not scoped to this composition.
    const inboundRows = (await sql`
      select ${claimColumns(sql)}
        from claims
       where object_value = any(${objectIds}::uuid[]) and lifecycle = 'active'
       order by object_value, claim_kind, seq asc
    `) as unknown as ClaimRow[];

    // An object may hold several kinds at once. The one a card shows is the
    // earliest — the way it was first understood — until something explicitly
    // says otherwise, which is a Focus concern rather than a card one.
    const representations = new Map<string, Representation>();
    for (const row of representationRows) {
      if (!representations.has(row.object_id)) {
        representations.set(row.object_id, toRepresentation(row));
      }
    }

    const claims = new Map<string, Claim[]>();
    for (const row of claimRows) {
      const list = claims.get(row.subject_id) ?? [];
      list.push(toClaim(row));
      claims.set(row.subject_id, list);
    }

    const links = await this.#linksFor(sql, objectIds, claimRows, inboundRows);
    const former = await this.#formerFor(sql, objectIds);

    // Read all visible thread plans together. Recount accepted events on read
    // so withdrawing evidence doesn't leave a stale pressure meter on a Board.
    const threads=representationRows.filter(r=>r.kind==="thread").map(r=>r.object_id);
    const plans=new Map<string,DeskCard["threadPlan"]>();
    if(threads.length){
      const records=await sql<{id:string;plan:ThreadPlan;progress:number}[]>`
        with latest as (
          select distinct on(p.thread_id) p.thread_id id,o.world_id,p.plan
          from thread_plans p join world_objects o on o.id=p.thread_id
          where p.thread_id=any(${threads}::uuid[]) order by p.thread_id,p.revision desc
        ), accepted as (
          select s.world_id,e->>'id' event from sessions s
          join lateral (select entries from session_reviews where session_id=s.id order by revision desc limit 1) r on true
          cross join lateral jsonb_array_elements(r.entries) e
          where s.world_id in (select world_id from latest) and s.state='played' and e->>'decision'='accepted'
        )
        select l.id,l.plan,(
          select count(*)::int from (
            select event from accepted where world_id=l.world_id and (l.plan->'evidence') ? event
            union
            select i.id::text from story_items i where i.world_id=l.world_id and i.state='established'
              and i.kind<>'arc' and i.thread_ids ? l.id::text
            union
            select o.id::text from claims link
              join world_objects o on o.id=case when link.subject_id=l.id then link.object_value else link.subject_id end
              join representations r on r.object_id=o.id and r.kind='event' and r.lifecycle='active'
              where (link.subject_id=l.id or link.object_value=l.id) and link.lifecycle='active'
                and o.world_id=l.world_id and o.lifecycle='active'
                and exists(select 1 from claims fact where fact.subject_id=o.id and fact.truth_state='ink'
                  and fact.lifecycle='active' and fact.story_order=(select min(c.story_order) from claims c
                    where c.lifecycle='active' and (c.subject_id=o.id or c.object_value=o.id)))
          ) linked
        ) progress from latest l`;
      for(const {id,plan,progress} of records)plans.set(id,{
        question:plan.question,pressure:threadPressure(plan,progress),threshold:plan.threshold,established:progress
      });
    }
    return rows.map((row) => {
      const card=toDeskCard(
        row,
        representations.get(row.object_id) ?? null,
        claims.get(row.object_id) ?? [],
        links.get(row.object_id) ?? [],
        former.get(row.object_id)
      );
      const threadPlan=plans.get(row.object_id);
      return threadPlan?{...card,threadPlan}:card;
    });
  }

  /** Relationships that ended, newest ending first. */
  async #formerFor(sql: Sql, objectIds: readonly string[]): Promise<Map<string, Link[]>> {
    const rows = (await sql`
      select ${claimColumns(sql)} from claims
       where lifecycle = 'ended' and (subject_id = any(${objectIds}::uuid[]) or object_value = any(${objectIds}::uuid[]))
       order by ended_at desc, seq desc
    `) as unknown as ClaimRow[];
    return this.#linksFor(sql, objectIds, rows.filter((row) => objectIds.includes(row.subject_id)), rows.filter((row) => objectIds.includes(row.object_value as string)));
  }

  /**
   * Resolves both halves of each object's neighbourhood into named ends.
   *
   * The name comes from the object *now*, never from the text stored on the
   * claim: identity is stable and names are not, so renaming Mara renames her
   * everywhere she is referred to. An end that no longer resolves — archived, or
   * cleared by `on delete set null` — drops out rather than dangling; the claim
   * itself survives and still reads as words.
   */
  async #linksFor(
    sql: Sql,
    objectIds: readonly string[],
    outbound: readonly ClaimRow[],
    inbound: readonly ClaimRow[]
  ): Promise<Map<string, Link[]>> {
    const links = new Map<string, Link[]>();

    const relational = outbound.filter((row) => row.object_value !== null);
    if (relational.length === 0 && inbound.length === 0) return links;

    const otherIds = [
      ...new Set([
        ...relational.map((row) => row.object_value as string),
        ...inbound.map((row) => row.subject_id)
      ])
    ].filter((id) => !objectIds.includes(id));

    const known = new Map<string, ObjectRef>();
    if (otherIds.length > 0) {
      const refRows = (await sql`
        ${objectRefSelect(sql)}
          and wo.id = any(${otherIds}::uuid[])
      `) as unknown as ObjectRefRow[];
      for (const row of refRows) known.set(row.id, toObjectRef(row));
    }

    // Ends that are already on this composition are named from what was fetched
    // for them, so a card and the link pointing at it can never disagree.
    const localRefs = (await sql`
      ${objectRefSelect(sql)}
        and wo.id = any(${objectIds}::uuid[])
    `) as unknown as ObjectRefRow[];
    for (const row of localRefs) known.set(row.id, toObjectRef(row));

    const add = (owner: string, link: Link) => {
      const list = links.get(owner) ?? [];
      list.push(link);
      links.set(owner, list);
    };

    for (const row of relational) {
      const other = known.get(row.object_value as string);
      if (!other) continue;
      add(row.subject_id, {
        provenance: toClaim(row).provenance,
        story: toClaim(row).story,
        settled: toClaim(row).settled,
        claimId: asClaimId(row.id),
        relationshipId: row.relationship_id === null ? null : asRelationshipId(row.relationship_id),
        claimKind: row.claim_kind,
        direction: "out",
        other,
        truthState: row.truth_state as TruthState,
        ...endedOf(row)
      });
    }

    for (const row of inbound) {
      const other = known.get(row.subject_id);
      if (!other) continue;
      add(row.object_value as string, {
        provenance: toClaim(row).provenance,
        story: toClaim(row).story,
        settled: toClaim(row).settled,
        claimId: asClaimId(row.id),
        relationshipId: row.relationship_id === null ? null : asRelationshipId(row.relationship_id),
        claimKind: row.claim_kind,
        direction: "in",
        other,
        truthState: row.truth_state as TruthState,
        ...endedOf(row)
      });
    }

    return links;
  }

  async #hydrateOne(sql: Sql, row: CardRow): Promise<DeskCard> {
    const [card] = await this.#hydrate(sql, [row]);
    if (!card) throw new Error("hydrate: a card resolved to nothing");
    return card;
  }

  async #entitySnapshot(sql: Sql, worldId: WorldId, objectId: WorldObjectId, document?: EntityDocument): Promise<EntitySnapshot | null> {
    const rows = (await sql`
      select wo.id as object_id, wo.world_id, wo.lifecycle, wo.maturity,
             wo.settled_by, wo.settled_at,
             f.body, f.sheet, f.version as body_version,
             f.edited_by, f.edited_at, f.superseded_body
        from world_objects wo
        join fragments f on f.object_id = wo.id
       where wo.id = ${objectId} and wo.world_id = ${worldId}
         and wo.lifecycle <> 'deleted'
    `) as unknown as EntityRow[];
    const row = rows[0];
    if (!row) return null;

    const representationRows = (await sql`
      select id, object_id, kind, label, template_id, fields, mechanics, version
        from representations
       where object_id = ${objectId} and lifecycle = 'active'
       order by seq asc
       limit 1
    `) as unknown as RepresentationRow[];
    const claimRows = (await sql`
      select ${claimColumns(sql)} from claims
       where subject_id = ${objectId} and lifecycle = 'active'
       order by claim_kind, story_order asc nulls first, seq asc
    `) as unknown as ClaimRow[];
    const inboundRows = (await sql`
      select ${claimColumns(sql)} from claims
       where object_value = ${objectId} and lifecycle = 'active'
       order by claim_kind, seq asc
    `) as unknown as ClaimRow[];
    const claims = claimRows.map(toClaim);
    const links = await this.#linksFor(sql, [objectId], claimRows, inboundRows);
    const former = (await this.#formerFor(sql, [objectId])).get(objectId);
    const content = {
      objectId: asWorldObjectId(row.object_id), body: row.body, bodyVersion: row.body_version, ...toSheet(row.sheet),
      maturity: row.maturity as Maturity,
      settled: toSettlement(row.settled_by, row.settled_at),
      written: toAuthorship(row.edited_by, row.edited_at, row.superseded_body),
      representation: representationRows[0] ? toRepresentation(representationRows[0]) : null,
      claims,
      links: links.get(objectId) ?? [],
      ...(former ? { former } : {})
    };
    let resolvedDocument = document;
    if (!resolvedDocument) {
      const stored = (await sql`
        select document from entity_documents where object_id = ${objectId}
      `) as unknown as { document: unknown }[];
      resolvedDocument = validEntityDocument(stored[0]?.document) ? stored[0].document : legacyDocument(content);
    }
    return { worldId, lifecycle: row.lifecycle as Lifecycle, ...content, document: resolvedDocument };
  }

  /**
   * Relationships embedded in authored rich content are references, not
   * implicit claims. Resolve them at the repository boundary so internal
   * callers cannot bypass world tenancy or point at archived identities.
   */
  async #validateEntityReferences(tx: Tx, worldId: WorldId, ids: readonly string[]): Promise<string | null> {
    const unique = [...new Set(ids)];
    if (unique.some(id => !UUID.test(id))) return "Entity references must use stable world-object ids.";
    if (unique.length === 0) return null;
    const rows = (await tx`
      select id from world_objects
       where id = any(${unique}::uuid[])
         and world_id = ${worldId} and lifecycle = 'active'
    `) as unknown as { id: string }[];
    if (rows.length !== unique.length) return "Every referenced entity must be active and belong to this world.";
    return null;
  }

  async #cardsOf(sql: Sql, compositionId: CompositionId): Promise<DeskCard[]> {
    const rows = (await sql`
      ${cardSelect(sql)}
        and ci.composition_id = ${compositionId}
      order by ci.z asc, ci.seq asc
    `) as unknown as CardRow[];
    return await this.#hydrate(sql, rows);
  }

  async #cardById(
    sql: Sql,
    compositionId: CompositionId,
    cardId: CardId
  ): Promise<CardRow | null> {
    const rows = (await sql`
      ${cardSelect(sql)}
        and ci.composition_id = ${compositionId}
        and ci.id = ${cardId}
    `) as unknown as CardRow[];
    return rows[0] ?? null;
  }

  /**
   * Locks a composition for the rest of the transaction, and returns the world
   * it belongs to.
   *
   * Every method that allocates a `z` needs this. `max(z)` is an aggregate and
   * cannot be row-locked, so two concurrent captures would both read `max = 3`
   * and both insert `z = 4`. Serialising writers per composition is the
   * faithful analogue of SQLite's whole-database lock, scoped so that
   * concurrency across compositions and worlds survives.
   */
  async #lockComposition(tx: Tx, compositionId: CompositionId): Promise<string | null> {
    const rows = (await tx`
      select world_id from compositions where id = ${compositionId}
      for no key update
    `) as unknown as { world_id: string }[];
    return rows[0]?.world_id ?? null;
  }

  /**
   * Lifecycle of an identity, independent of any composition that references
   * it. Removing every card is an archival, not a destruction — this is how you
   * see that the object is still there.
   */
  async objectLifecycle(objectId: WorldObjectId): Promise<Lifecycle | null> {
    const rows = (await this.#sql`
      select lifecycle from world_objects where id = ${objectId}
    `) as unknown as { lifecycle: string }[];
    return (rows[0]?.lifecycle as Lifecycle) ?? null;
  }

  async #maxZ(sql: Sql, compositionId: CompositionId): Promise<number> {
    const rows = (await sql`
      select coalesce(max(z), 0)::int as top
        from composition_items
       where composition_id = ${compositionId} and lifecycle = 'active'
    `) as unknown as { top: number }[];
    return rows[0]?.top ?? 0;
  }

  async #findDesk(sql: Sql, worldId: WorldId): Promise<CompositionId | null> {
    const rows = (await sql`
      select id from compositions
       where world_id = ${worldId} and kind = 'desk'
    `) as unknown as { id: string }[];
    const id = rows[0]?.id;
    return id ? asCompositionId(id) : null;
  }

  /**
   * Creates the world and its Desk on first visit. Idempotent, and safe against
   * two first visits racing: there is no row to lock for a world that does not
   * exist yet, so the unique index on one desk per world arbitrates instead and
   * the loser's insert becomes a no-op.
   */
  async #ensureDesk(worldId: WorldId): Promise<CompositionId> {
    // Fast path first. The desk exists on every visit but the first, and this
    // read should not open a write transaction to discover that.
    const found = await this.#findDesk(this.#sql, worldId);
    if (found) return found;

    return await this.#tx(async (tx) => {
      await tx`
        insert into worlds (id, name, created_at)
        values (${worldId}, ${"Untitled world"}, ${now()})
        on conflict (id) do nothing
      `;
      await tx`
        insert into compositions (id, world_id, kind, name, version, created_at)
        values (${randomUUID()}, ${worldId}, 'desk', ${"Desk"}, 1, ${now()})
        on conflict do nothing
      `;
      const desk = await this.#findDesk(tx, worldId);
      if (!desk) throw new Error("ensureDesk: the world has no Desk after creating one");
      return desk;
    });
  }

  async openDesk(worldId: WorldId): Promise<DeskView> {
    const compositionId = await this.#ensureDesk(worldId);
    return {
      worldId,
      compositionId,
      kind: "desk",
      name: "Desk",
      cards: await this.#cardsOf(this.#sql, compositionId),
      spatial: await this.#spatialOf(this.#sql, compositionId),
      cardFace: await this.#cardFaceOf(compositionId),
      pins: await this.#pinsOf(worldId)
    };
  }

  async #pinsOf(worldId: WorldId, sql: Sql = this.#sql): Promise<readonly PicturePin[]> {
    const pins = (await sql`
      select id, picture_id, target_id, x, y from picture_pins where world_id = ${worldId} order by seq
    `) as unknown as { id: string; picture_id: string; target_id: string; x: number; y: number }[];
    if (!pins.length) return [];
    const refs = new Map(((await sql`
      ${objectRefSelect(sql, "present")} and wo.id = any(${pins.map(pin => pin.target_id)}::uuid[])
    `) as unknown as ObjectRefRow[]).map(row => [row.id, toObjectRef(row)]));
    return pins.flatMap(pin => {
      const target = refs.get(pin.target_id);
      return target ? [{ id: pin.id, pictureId: asWorldObjectId(pin.picture_id), target, x: pin.x, y: pin.y }] : [];
    });
  }

  async openWorld(worldId: WorldId): Promise<Workspace> {
    await this.#ensureDesk(worldId);

    const worlds = (await this.#sql`
      select name, colours from worlds where id = ${worldId}
    `) as unknown as { name: string | null; colours: unknown }[];

    const rows = (await this.#sql`
      select c.id, c.kind, coalesce(nullif(btrim(inside.label), ''), c.name) as name, c.focus_object_id, inside.kind as focus_kind,
             (select count(*) from composition_items ci
                join world_objects wo on wo.id = ci.object_id
               where ci.composition_id = c.id
                 and ci.lifecycle = 'active'
                 and wo.lifecycle = 'active')::int as card_count
        from compositions c
        left join lateral ${boardFocus(this.#sql)} inside on true
       where c.world_id = ${worldId}
       order by case c.kind when 'desk' then 0 else 1 end, c.seq asc
    `) as unknown as {
      id: string;
      kind: string;
      name: string | null;
      focus_object_id: string | null;
      focus_kind: string | null;
      card_count: number;
    }[];

    const sessions = (await this.#sql`
      select s.id, s.composition_id, s.number, s.title, s.state,
             (select count(*) from session_beats b
               where b.session_id = s.id and b.lifecycle = 'active')::int as beat_count
        from sessions s
       where s.world_id = ${worldId}
       order by s.seq desc
    `) as unknown as {
      id: string;
      composition_id: string;
      number: number;
      title: string;
      state: string;
      beat_count: number;
    }[];

    return {
      worldId,
      name: worlds[0]?.name ?? null,
      colours: readColours(worlds[0]?.colours),
      compositions: rows.map((row) => ({
        compositionId: asCompositionId(row.id),
        kind: row.kind as CompositionKind,
        name: row.name ?? "Untitled",
        cardCount: row.card_count,
        ...(row.focus_object_id ? { focus: { objectId: asWorldObjectId(row.focus_object_id), kind: row.focus_kind as RepresentationKind | null } } : {})
      })),
      // Newest first: the session a GM wants is almost always the next one, and
      // it is the one most recently started.
      sessions: sessions.map(
        (row): SessionSummary => ({
          sessionId: asSessionId(row.id),
          compositionId: asCompositionId(row.composition_id),
          number: row.number,
          title: row.title,
          state: row.state as SessionState,
          beatCount: row.beat_count
        })
      )
    };
  }

  async renameWorld(input: RenameWorldInput): Promise<WriteResult<Workspace>> {
    const name = input.name.trim();
    const refusal = worldNameRefusal(name);
    if (refusal) return refused<Workspace>(refusal);
    await this.#ensureDesk(input.worldId);
    await this.#sql`update worlds set name = ${name} where id = ${input.worldId}`;
    return ok(await this.openWorld(input.worldId));
  }

  async openComposition(compositionId: CompositionId): Promise<DeskView | null> {
    const rows = (await this.#sql`
      select c.world_id, c.kind, coalesce(nullif(btrim(inside.label), ''), c.name) as name
        from compositions c left join lateral ${boardFocus(this.#sql)} inside on true
       where c.id = ${compositionId}
    `) as unknown as { world_id: string; kind: string; name: string | null }[];

    const row = rows[0];
    if (!row) return null;

    return {
      worldId: asWorldId(row.world_id),
      compositionId,
      kind: row.kind as CompositionKind,
      name: row.name,
      cards: await this.#cardsOf(this.#sql, compositionId),
      spatial: await this.#spatialOf(this.#sql, compositionId),
      cardFace: await this.#cardFaceOf(compositionId),
      pins: await this.#pinsOf(asWorldId(row.world_id))
    };
  }

  async inspectObject(worldId: WorldId, objectId: WorldObjectId): Promise<DeskView | null> {
    // Resolve an existing placement solely as the editing adapter. Reading a
    // dossier never creates, restores, or rearranges a Board reference.
    const rows = await this.#sql`
      select c.id, c.kind, c.name, ci.id as card_id
      from compositions c join composition_items ci on ci.composition_id = c.id
      join world_objects wo on wo.id = ci.object_id
      where c.world_id = ${worldId} and wo.world_id = ${worldId}
        and wo.id = ${objectId} and wo.lifecycle = 'active' and ci.lifecycle = 'active'
      order by ci.seq limit 1`;
    const row = rows[0];
    if (!row) return null;
    const compositionId = asCompositionId(row.id);
    const card = await this.#cardById(this.#sql, compositionId, asCardId(row.card_id));
    if (!card) return null;
    return { worldId, compositionId, kind: row.kind as CompositionKind, name: row.name,
      cards: [await this.#hydrateOne(this.#sql, card)] };
  }

  async loadEntity(worldId: WorldId, objectId: WorldObjectId): Promise<EntitySnapshot | null> {
    return await this.#entitySnapshot(this.#sql, worldId, objectId);
  }

  async createEntity(input: CreateEntityInput): Promise<WriteResult<EntitySnapshot>> {
    return await this.#tx(async tx => {
      const world = await tx`select id from worlds where id = ${input.worldId}`;
      if (!world[0]) return missing<EntitySnapshot>();
      const existing = (await tx`
        select id, world_id, lifecycle
          from world_objects
         where id = ${input.objectId}
         for no key update
      `) as unknown as { id: string; world_id: string; lifecycle: string }[];
      if (existing[0]) {
        if (existing[0].world_id !== input.worldId) return refused<EntitySnapshot>("That identity belongs to another world.");
        if (existing[0].lifecycle !== "active") return refused<EntitySnapshot>("That identity is not active.");
        const replay = await this.#entitySnapshot(tx, input.worldId, input.objectId);
        if (!replay) throw new Error("createEntity: existing identity has no Fragment");
        return ok(replay);
      }
      const timestamp = now();
      await tx`
        insert into world_objects
          (id, world_id, lifecycle, version, creation_kind, creation_author, creation_recorded_at)
        values (${input.objectId}, ${input.worldId}, 'active', 1, 'gm_capture', 'gm', ${timestamp})
      `;
      await tx`
        insert into fragments (id, object_id, body, version, updated_at, edited_by, edited_at)
        values (${randomUUID()}, ${input.objectId}, '', 1, ${timestamp}, null, null)
      `;
      if (input.kind) {
        await tx`
          insert into representations (id, object_id, kind, label, fields, version, lifecycle, created_at)
          values (${randomUUID()}, ${input.objectId}, ${input.kind}, ${input.label ?? null}, '{}'::jsonb, 1, 'active', ${timestamp})
        `;
      }
      const initial: EntityDocument = {
        schemaVersion: 1,
        version: 1,
        blocks: [{ id: `${input.objectId}:narrative`, kind: "text", role: "narrative", title: "Narrative", content: emptyRichText() }]
      };
      await tx`
        insert into entity_documents (object_id, document, version, updated_at, updated_by)
        values (${input.objectId}, ${tx.json(initial as never)}, 1, ${timestamp}, 'gm')
      `;
      const snapshot = await this.#entitySnapshot(tx, input.worldId, input.objectId, initial);
      if (!snapshot) throw new Error("createEntity: identity vanished inside its own transaction");
      return ok(snapshot);
    });
  }

  async saveEntityDocument(input: SaveEntityDocumentInput): Promise<WriteResult<EntitySnapshot>> {
    if (!validEntityDocument(input.document)) return refused<EntitySnapshot>("This document is not valid.");
    return await this.#tx(async tx => {
      const objects = (await tx`
        select wo.id, wo.lifecycle, f.body, f.version as body_version
          from world_objects wo join fragments f on f.object_id = wo.id
         where wo.id = ${input.objectId} and wo.world_id = ${input.worldId}
         for no key update of wo, f
      `) as unknown as { id: string; lifecycle: string; body: string; body_version: number }[];
      const object = objects[0];
      if (!object || object.lifecycle !== "active") return missing<EntitySnapshot>();
      const referenceError = await this.#validateEntityReferences(tx, input.worldId, documentReferenceIds(input.document));
      if (referenceError) return refused<EntitySnapshot>(referenceError);
      const stored = (await tx`
        select document, version from entity_documents where object_id = ${input.objectId} for update
      `) as unknown as { document: unknown; version: number }[];
      const current = stored[0]?.version ?? 0;
      if (current !== input.observedVersion) return conflict<EntitySnapshot>([]);
      const nextVersion = current + 1;
      const next: EntityDocument = { ...input.document, version: nextVersion };
      const body = `${/^!\[[^\]]*\]\([^\s)]+\)\s*/.exec(object.body)?.[0] ?? ""}${narrativeBody(next)}`;
      const scribe = input.author && input.author !== "gm" ? input.author : null;
      const timestamp = now();
      await tx`
        insert into entity_documents (object_id, document, version, updated_at, updated_by)
        values (${input.objectId}, ${tx.json(next as never)}, ${nextVersion}, ${timestamp}, ${scribe ?? "gm"})
        on conflict (object_id) do update
          set document = excluded.document, version = excluded.version,
              updated_at = excluded.updated_at, updated_by = excluded.updated_by
      `;
      if (body !== object.body) {
        await tx`
          update fragments
             set body = ${body}, version = version + 1, updated_at = ${timestamp},
                 edited_by = ${scribe}, edited_at = ${scribe === null ? null : timestamp},
                 superseded_body = ${scribe === null ? null : object.body}
           where object_id = ${input.objectId}
        `;
      }
      const snapshot = await this.#entitySnapshot(tx, input.worldId, input.objectId, next);
      if (!snapshot) throw new Error("saveEntityDocument: identity vanished inside its own transaction");
      return ok(snapshot);
    });
  }

  async saveEntityIdentity(input: SaveEntityIdentityInput): Promise<WriteResult<EntitySnapshot>> {
    return await this.#tx(async tx => {
      const rows = (await tx`
        select r.id, r.object_id, r.kind, r.label, r.template_id, r.fields, r.mechanics, r.version
          from representations r join world_objects wo on wo.id = r.object_id
         where r.object_id = ${input.objectId} and wo.world_id = ${input.worldId}
           and r.lifecycle = 'active' and wo.lifecycle = 'active'
         order by r.seq asc limit 1 for no key update of r
      `) as unknown as RepresentationRow[];
      const row = rows[0];
      // No type yet: what is written is kept on the fragment itself.
      const loose = row ? undefined : ((await tx`
        select f.sheet from fragments f join world_objects wo on wo.id = f.object_id
         where f.object_id = ${input.objectId} and wo.world_id = ${input.worldId} and wo.lifecycle = 'active'
         for no key update of f
      `) as unknown as { sheet: FragmentSheet | null }[])[0];
      if (!row && !loose) return missing<EntitySnapshot>();
      const held = row ?? loose!.sheet ?? { version: 1, fields: {} };
      if (held.version !== input.observedVersion) return conflict<EntitySnapshot>([]);
      const mergedFields: Record<string, string | number> = { ...(held.fields ?? {}) };
      for (const [key, value] of Object.entries(input.fields)) {
        if (value === "") delete mergedFields[key];
        else mergedFields[key] = value;
      }
      if (row) await tx`
        update representations
           set label = ${input.label}, fields = ${JSON.stringify(mergedFields)}::text::jsonb,
               version = version + 1
         where id = ${row.id}
      `;
      else await tx`
        update fragments
           set sheet = ${JSON.stringify({ version: held.version + 1, label: input.label, fields: mergedFields })}::text::jsonb, updated_at = ${now()}
         where object_id = ${input.objectId}
      `;
      const snapshot = await this.#entitySnapshot(tx, input.worldId, input.objectId);
      if (!snapshot) throw new Error("saveEntityIdentity: identity vanished inside its own transaction");
      return ok(snapshot);
    });
  }

  async saveEntityMechanics(input: SaveEntityMechanicsInput): Promise<WriteResult<EntitySnapshot>> {
    if (!validMechanicsProfile(input.profile)) return refused<EntitySnapshot>("This mechanics profile is not valid.");
    return await this.#tx(async tx => {
      const rows = (await tx`
        select r.id, r.object_id, r.kind, r.label, r.template_id, r.fields, r.mechanics, r.version
          from representations r join world_objects wo on wo.id = r.object_id
         where r.object_id = ${input.objectId} and wo.world_id = ${input.worldId}
           and r.lifecycle = 'active' and wo.lifecycle = 'active'
         order by r.seq asc limit 1 for no key update of r
      `) as unknown as RepresentationRow[];
      const row = rows[0];
      if (!row) return missing<EntitySnapshot>();
      if (row.version !== input.observedVersion) return conflict<EntitySnapshot>([]);
      const referenceError = await this.#validateEntityReferences(tx, input.worldId, mechanicsReferenceIds(input.profile));
      if (referenceError) return refused<EntitySnapshot>(referenceError);
      const legacy = { ...(row.fields ?? {}) };
      for (const field of input.profile.fields) legacy[field.id] = field.value;
      await tx`
        update representations
           set mechanics = ${JSON.stringify(input.profile)}::text::jsonb,
               fields = ${JSON.stringify(legacy)}::text::jsonb,
               version = version + 1
         where id = ${row.id}
      `;
      const snapshot = await this.#entitySnapshot(tx, input.worldId, input.objectId);
      if (!snapshot) throw new Error("saveEntityMechanics: identity vanished inside its own transaction");
      return ok(snapshot);
    });
  }

  async #cardFaceOf(compositionId: CompositionId): Promise<BoardFace> {
    const rows = await this.#sql`select card_face from compositions where id = ${compositionId}`;
    return (rows[0]?.card_face ?? "editorial") as BoardFace;
  }

  async setColours({ worldId, colours }: { worldId: WorldId; colours: WorldColours }): Promise<WorldColours> {
    await this.#sql`update worlds set colours = ${this.#sql.json(colours)} where id = ${worldId}`;
    return colours;
  }

  async setCardFace({ compositionId, face }: { compositionId: CompositionId; face: BoardFace }): Promise<BoardFace> {
    const rows = await this.#sql`update compositions set card_face = ${face} where id = ${compositionId} returning card_face`;
    return (rows[0]?.card_face ?? face) as BoardFace;
  }

  async #spatialOf(sql: Sql, compositionId: CompositionId): Promise<SpatialState> {
    const rows = await sql`select spatial_collections, spatial_version from compositions where id = ${compositionId}`;
    return { collections: (rows[0]?.spatial_collections ?? []) as SpatialCollection[], version: Number(rows[0]?.spatial_version ?? 1) };
  }

  async changeCollection(input: { compositionId: CompositionId; observedVersion: number; command: CollectionCommand }): Promise<WriteResult<SpatialState>> {
    return this.#tx(async tx => {
      if (!await this.#lockComposition(tx, input.compositionId)) return missing<SpatialState>();
      const state = await this.#spatialOf(tx, input.compositionId);
      if (state.version !== input.observedVersion) return refused<SpatialState>("This board changed elsewhere. Reload to continue.");
      let next: SpatialState;
      try { next = applyCollectionCommand(state, input.command, await this.#cardsOf(tx, input.compositionId)); }
      catch (error) { return refused<SpatialState>(error instanceof Error ? error.message : "Couldn’t change that group."); }
      await tx`update compositions set spatial_collections = ${tx.json(next.collections as never)}, spatial_version = ${next.version} where id = ${input.compositionId}`;
      return ok(next);
    });
  }

  async replaceSpatial(input: { compositionId: CompositionId; observedVersion: number; spatial: SpatialState }): Promise<WriteResult<SpatialState>> {
    return this.#tx(async tx => {
      if (!await this.#lockComposition(tx, input.compositionId)) return missing<SpatialState>();
      const current = await this.#spatialOf(tx, input.compositionId);
      if (current.version !== input.observedVersion) return refused<SpatialState>("This board changed elsewhere. Reload to continue.");
      const cards = await this.#cardsOf(tx, input.compositionId);
      let next: SpatialState = { version: current.version, collections: [] };
      try {
        for (const collection of input.spatial.collections) {
          next = applyCollectionCommand(next, { kind: "create", id: collection.id, title: collection.title, cardIds: collection.cardIds, collapsed: collection.collapsed, anchor: collection.anchor }, cards);
        }
      } catch (error) {
        return refused<SpatialState>(error instanceof Error ? error.message : "Couldn’t restore that group.");
      }
      next = { version: current.version + 1, collections: next.collections };
      await tx`update compositions set spatial_collections = ${tx.json(next.collections as never)}, spatial_version = ${next.version} where id = ${input.compositionId}`;
      return ok(next);
    });
  }

  async openBoardFor({ worldId, objectId }: { worldId: WorldId; objectId: WorldObjectId }): Promise<WriteResult<{ compositionId: CompositionId; created: boolean }>> {
    type Result = { compositionId: CompositionId; created: boolean };
    return await this.#tx(async (tx) => {
      // Two first visits at once queue here, so the second finds what the first made.
      const objects = await tx`select id from world_objects where id = ${objectId} and world_id = ${worldId} and lifecycle <> 'deleted' for no key update`;
      if (!objects[0]) return missing<Result>();
      const found = await tx`select id from compositions where focus_object_id = ${objectId}`;
      if (found[0]) return ok({ compositionId: asCompositionId(found[0].id), created: false });

      const here = PostgresDeskRepository.within(tx);
      const [card] = await here.objectCards(worldId, [objectId]);
      const name = card ? cardSheet(card).label?.trim() : "";
      if (!card || !name) return refused<Result>("Give this a name first. Its board is named after it.");

      const compositionId = asCompositionId(randomUUID()), board = firstBoard(linkedTo(objectId, card.links));
      await tx`
        insert into compositions (id, world_id, kind, name, version, created_at, focus_object_id)
        values (${compositionId}, ${worldId}, 'board', ${name.slice(0, 120)}, 1, ${now()}, ${objectId})
      `;
      const groups = board.groups.map(group => ({ title: group.title, placements: group.members.map(({ ref, layout }) => ({ cardId: asCardId(randomUUID()), objectId: ref.objectId, layout })) }));
      const placed = await here.referenceObjects({ compositionId, placements: [{ cardId: asCardId(randomUUID()), objectId, layout: board.centre }, ...groups.flatMap(group => group.placements)] });
      if (placed.state !== "ok") throw new Error("openBoardFor: what it is linked to could not be laid out");
      const collections: SpatialCollection[] = groups.map(group => ({ id: randomUUID(), title: group.title, cardIds: group.placements.map(item => item.cardId), collapsed: false }));
      await tx`update compositions set spatial_collections = ${tx.json(collections as never)} where id = ${compositionId}`;
      return ok({ compositionId, created: true });
    });
  }

  async setPin(input: SetPinInput): Promise<WriteResult<PicturePin>> {
    return await this.#tx(async (tx) => {
      if (input.pictureId === input.targetId) return refused<PicturePin>("A picture can’t be pinned to itself.");
      const held = await tx`select id from world_objects where id = any(${[input.pictureId, input.targetId]}::uuid[]) and world_id = ${input.worldId} and lifecycle <> 'deleted' for key share`;
      if (held.length !== 2) return missing<PicturePin>();
      const rows = await tx`
        insert into picture_pins (id, world_id, picture_id, target_id, x, y, created_at)
        values (${input.pinId}, ${input.worldId}, ${input.pictureId}, ${input.targetId}, ${input.x}, ${input.y}, ${now()})
        on conflict (picture_id, target_id) do update set x = excluded.x, y = excluded.y
        returning id
      `;
      const pin = (await this.#pinsOf(input.worldId, tx)).find(item => item.id === rows[0]!.id);
      return pin ? ok(pin) : missing<PicturePin>();
    });
  }

  async removePin({ worldId, pinId }: { worldId: WorldId; pinId: string }): Promise<WriteResult<string>> {
    const rows = await this.#sql`delete from picture_pins where id = ${pinId} and world_id = ${worldId} returning id`;
    return rows[0] ? ok(pinId) : missing<string>();
  }

  async createBoard(input: CreateBoardInput): Promise<CompositionSummary> {
    return await this.#tx(async (tx) => {
      const worlds = (await tx`
        select id from worlds where id = ${input.worldId}
      `) as unknown as { id: string }[];
      if (!worlds[0]) throw new Error("createBoard: world does not exist");

      await tx`
        insert into compositions (id, world_id, kind, name, version, created_at)
        values (${input.compositionId}, ${input.worldId}, 'board', ${input.name}, 1, ${now()})
      `;

      return {
        compositionId: input.compositionId,
        kind: "board" as const,
        name: input.name,
        cardCount: 0
      };
    });
  }

  // Sessions and Prep --------------------------------------------------------

  /**
   * Object ids resolved to names, skipping any that are gone. `present` rather
   * than `active`: a plan keeps naming what the GM tidied off the Desk.
   */
  async #resolveRefs(sql: Sql, objectIds: readonly string[]): Promise<Map<string, ObjectRef>> {
    const ids = [...new Set(objectIds)];
    if (ids.length === 0) return new Map();
    const rows = (await sql`
      ${objectRefSelect(sql, "present")}
        and wo.id = any(${ids}::uuid[])
    `) as unknown as ObjectRefRow[];
    return new Map(rows.map((row) => [row.id, toObjectRef(row)]));
  }

  /**
   * The names behind a beat's references.
   *
   * Resolved on read, exactly as a `Link`'s far end is, and for the same reason:
   * identity is stable and names are not, so a beat about the Harbour Guild
   * still reads correctly after the Guild is renamed.
   */
  async #refsFor(sql: Sql, beatIds: readonly string[]): Promise<Map<string, ObjectRef[]>> {
    const out = new Map<string, ObjectRef[]>();
    if (beatIds.length === 0) return out;

    const rows = (await sql`
      select beat_id, object_id, seq
        from session_beat_refs
       where beat_id = any(${beatIds}::uuid[])
       order by beat_id, seq asc
    `) as unknown as { beat_id: string; object_id: string; seq: number }[];
    if (rows.length === 0) return out;

    const known = await this.#resolveRefs(sql, rows.map((row) => row.object_id));
    for (const row of rows) {
      const ref = known.get(row.object_id);
      if (!ref) continue;
      const list = out.get(row.beat_id) ?? [];
      list.push(ref);
      out.set(row.beat_id, list);
    }
    return out;
  }

  /** The whole running order: scene by scene, then the beats in no scene. */
  async #beatsOf(sql: Sql, sessionId: SessionId): Promise<Beat[]> {
    const rows = (await sql`
      select b.id, b.session_id, b.scene_id, b.body, b.position, b.author, b.version,b.story_source,b.story_revision,b.source_title,b.story_beat,b.reached_at,
             src.revision as current_revision,src.title as current_title
        from session_beats b
        join sessions session on session.id=b.session_id
        left join lateral (
          select revision,title from current_story_sources
          where world_id=session.world_id and source=b.story_source and b.story_source is not null
          order by revision desc limit 1
        ) src on true
        left join session_scenes sc on sc.id = b.scene_id
       where b.session_id = ${sessionId} and b.lifecycle = 'active'
       order by sc.position asc nulls last, sc.seq asc, b.position asc, b.seq asc
    `) as unknown as BeatRow[];
    if (rows.length === 0) return [];

    const refs = await this.#refsFor(sql, rows.map((row) => row.id));
    return rows.map((row) => toBeat(row, refs.get(row.id) ?? []));
  }

  async #scenesOf(sql: Sql, sessionId: SessionId): Promise<Scene[]> {
    const rows = (await sql`
      select id, session_id, title, purpose, place_id, position, version
        from session_scenes
       where session_id = ${sessionId} and lifecycle = 'active'
       order by position asc, seq asc
    `) as unknown as SceneRow[];
    const places = await this.#resolveRefs(sql, rows.flatMap((row) => (row.place_id ? [row.place_id] : [])));
    return rows.map((row) => toScene(row, row.place_id ? places.get(row.place_id) ?? null : null));
  }

  /**
   * Tonight's context, resolved now. A Section reads whatever it holds today:
   * the entry names the Section, not a snapshot of its members.
   */
  async #contextOf(sql: Sql, sessionId: SessionId): Promise<ContextEntry[]> {
    const rows = (await sql`
      select sc.id, sc.session_id, sc.object_id, sc.composition_id, sc.section_id, sc.relevance, sc.position,
             c.spatial_collections
        from session_context sc
        left join compositions c on c.id = sc.composition_id
       where sc.session_id = ${sessionId}
       order by sc.position asc, sc.seq asc
    `) as unknown as (ContextRow & { spatial_collections: unknown })[];
    if (rows.length === 0) return [];

    const sections = new Map<string, { title: string; cardIds: readonly string[] }>();
    const cardIds: string[] = [];
    for (const row of rows) {
      if (!row.section_id) continue;
      const found = sectionIn(row.spatial_collections, row.section_id);
      if (!found) continue;
      sections.set(row.id, found);
      cardIds.push(...found.cardIds);
    }
    const cards = cardIds.length === 0 ? [] : ((await sql`
      select id, object_id from composition_items
       where id = any(${cardIds}::uuid[]) and lifecycle = 'active'
    `) as unknown as { id: string; object_id: string }[]);
    const objectOfCard = new Map(cards.map((card) => [card.id, card.object_id]));
    const refs = await this.#resolveRefs(sql, [
      ...rows.flatMap((row) => (row.object_id ? [row.object_id] : [])),
      ...cards.map((card) => card.object_id)
    ]);

    return rows.flatMap((row): ContextEntry[] => {
      if (row.object_id) {
        const object = refs.get(row.object_id);
        return object ? [toContextEntry(row, { kind: "object", object })] : [];
      }
      const section = sections.get(row.id);
      if (!section || !row.composition_id || !row.section_id) return [];
      const members = section.cardIds.flatMap((cardId) => {
        const ref = refs.get(objectOfCard.get(cardId) ?? "");
        return ref ? [ref] : [];
      });
      return [toContextEntry(row, {
        kind: "section",
        compositionId: asCompositionId(row.composition_id),
        sectionId: row.section_id,
        title: section.title,
        members
      })];
    });
  }

  async #checklistOf(sql: Sql, sessionId: SessionId): Promise<ChecklistItem[]> {
    const rows = (await sql`
      select id, session_id, body, done, in_stage, position, version
        from session_checklist
       where session_id = ${sessionId}
       order by position asc, seq asc
    `) as unknown as ChecklistRow[];
    return rows.map(toChecklistItem);
  }

  async #prepOf(sql: Sql, row: SessionRow): Promise<Prep> {
    const sessionId = asSessionId(row.id);
    const scenes = await this.#scenesOf(sql, sessionId);
    const beats = await this.#beatsOf(sql, sessionId);
    return {
      session: toSession(row),
      scenes,
      beats,
      context: await this.#contextOf(sql, sessionId),
      checklist: await this.#checklistOf(sql, sessionId),
      stage: await this.#stageOf(sql, row, scenes, beats)
    };
  }

  // Stage reads ---------------------------------------------------------------

  /**
   * What Stage adds to the session. The position is read through the plan, so
   * a scene or beat retired since it was current reads as no position rather
   * than pointing at something Prepare no longer shows.
   */
  async #stageOf(sql: Sql, row: SessionRow, scenes: readonly Scene[], beats: readonly Beat[]): Promise<StageState> {
    const sessionId = asSessionId(row.id);
    const sceneId = scenes.find((scene) => scene.id === row.current_scene_id)?.id ?? null;
    const beatId = beats.find((beat) => beat.id === row.current_beat_id)?.id ?? null;

    const active = (await sql`
      select ${encounterColumns(sql)} from session_encounters
       where session_id = ${sessionId} and status = 'active'
    `) as unknown as EncounterRow[];
    const recordings = (await sql`
      select id, session_id, started_at, ended_at from session_recordings
       where session_id = ${sessionId} and ended_at is null
    `) as unknown as RecordingRow[];

    return {
      sceneId,
      beatId,
      encounter: active[0] ? await this.#encounterOf(sql, active[0]) : null,
      instances: await this.#instancesOf(sql, sessionId),
      captures: await this.#capturesOf(sql, sessionId),
      consentAt: stamp(row.recording_consent_at),
      recording: recordings[0] ? toRecording(recordings[0]) : null
    };
  }

  /** Instances with their templates resolved. */
  async #instancesFrom(sql: Sql, rows: readonly InstanceRow[]): Promise<SessionInstance[]> {
    const templates = await this.#resolveRefs(sql, rows.flatMap((row) => (row.template_id ? [row.template_id] : [])));
    return rows.map((row) => toInstance(row, row.template_id ? templates.get(row.template_id) ?? null : null));
  }

  /** A session's instances, in the order they were made. */
  async #instancesOf(sql: Sql, sessionId: SessionId): Promise<SessionInstance[]> {
    const rows = (await sql`
      select id, session_id, name, kind, template_id, notes
        from session_instances where session_id = ${sessionId}
       order by seq asc
    `) as unknown as InstanceRow[];
    return await this.#instancesFrom(sql, rows);
  }

  /** Newest first, each Fragment named as it is called now. */
  async #capturesOf(sql: Sql, sessionId: SessionId): Promise<Capture[]> {
    const rows = (await sql`
      select id, session_id, kind, body, object_id, scene_id, elapsed_ms, recording_offset_ms, captured_at
        from session_captures where session_id = ${sessionId}
       order by seq desc
    `) as unknown as CaptureRow[];
    const objects = await this.#resolveRefs(sql, rows.flatMap((row) => (row.object_id ? [row.object_id] : [])));
    return rows.map((row) => toCapture(row, row.object_id ? objects.get(row.object_id) ?? null : null));
  }

  /**
   * An encounter with its participants resolved, in flow order. A participant
   * whose object has since been deleted drops out of the read; its row stays.
   */
  async #encounterOf(sql: Sql, row: EncounterRow): Promise<Encounter> {
    const rows = (await sql`
      select id, encounter_id, object_id, instance_id, initiative, position, hp_current, hp_max
        from encounter_participants where encounter_id = ${row.id}
       order by position asc, seq asc
    `) as unknown as ParticipantRow[];
    const objects = await this.#resolveRefs(sql, rows.flatMap((item) => (item.object_id ? [item.object_id] : [])));
    const instanceIds = rows.flatMap((item) => (item.instance_id ? [item.instance_id] : []));
    const instanceRows = instanceIds.length === 0 ? [] : ((await sql`
      select id, session_id, name, kind, template_id, notes
        from session_instances where id = any(${instanceIds}::uuid[])
    `) as unknown as InstanceRow[]);
    const instances = new Map((await this.#instancesFrom(sql, instanceRows)).map((instance) => [instance.id as string, instance]));

    const participants = rows.flatMap((item): Participant[] => {
      const object = item.object_id ? objects.get(item.object_id) : undefined;
      const instance = item.instance_id ? instances.get(item.instance_id) : undefined;
      const subject: Participant["subject"] | null = object
        ? { kind: "object", object }
        : instance ? { kind: "instance", instance } : null;
      if (!subject) return [];
      return [{
        id: asParticipantId(item.id),
        subject,
        initiative: item.initiative,
        hp: item.hp_current === null || item.hp_max === null ? null : { current: item.hp_current, max: item.hp_max },
        position: item.position
      }];
    });

    return {
      id: asEncounterId(row.id),
      sessionId: asSessionId(row.session_id),
      sceneId: row.scene_id ? asSceneId(row.scene_id) : null,
      flow: "ranked",
      tracking: row.tracking as TrackingLevel,
      round: row.round,
      current: row.current_participant_id ? asParticipantId(row.current_participant_id) : null,
      participants: flowOrder(participants),
      version: row.version
    };
  }

  /** Locks a running encounter for a write to its flow. Null when it is not running. */
  async #lockEncounter(tx: Sql, encounterId: string): Promise<EncounterRow | null> {
    const rows = (await tx`
      select ${encounterColumns(tx)} from session_encounters
       where id = ${encounterId} and status = 'active'
      for no key update
    `) as unknown as EncounterRow[];
    return rows[0] ?? null;
  }

  async #encounterById(tx: Sql, encounterId: string): Promise<Encounter> {
    const rows = (await tx`
      select ${encounterColumns(tx)} from session_encounters where id = ${encounterId}
    `) as unknown as EncounterRow[];
    if (!rows[0]) throw new Error("encounter vanished inside its own transaction");
    return await this.#encounterOf(tx, rows[0]);
  }

  /** Locks a session row for a write to its plan. Null when it does not exist. */
  async #lockSession(tx: Sql, sessionId: SessionId): Promise<SessionRow | null> {
    const rows = (await tx`
      select ${sessionColumns(tx)} from sessions where id = ${sessionId}
      for no key update
    `) as unknown as SessionRow[];
    return rows[0] ?? null;
  }

  /** Every id is an object of `worldId` that has not been deleted. */
  async #objectsInWorld(tx: Sql, worldId: string, ids: readonly string[]): Promise<boolean> {
    if (ids.length === 0) return true;
    const objects = (await tx`
      select id, world_id from world_objects
       where id = any(${ids}::uuid[]) and lifecycle <> 'deleted'
    `) as unknown as { id: string; world_id: string }[];
    return objects.length === ids.length && objects.every((row) => row.world_id === worldId);
  }

  /** An active scene of this session. */
  async #hasScene(tx: Sql, sessionId: SessionId, sceneId: SceneId): Promise<boolean> {
    const rows = (await tx`
      select id from session_scenes
       where id = ${sceneId} and session_id = ${sessionId} and lifecycle = 'active'
    `) as unknown as { id: string }[];
    return rows.length > 0;
  }

  /**
   * A session and the composition it is prepared on, created together.
   *
   * The prep composition takes the session's title as its name, because the
   * switcher and "add these cards to…" both read composition names and
   * "Untitled" is not what a GM called their evening. `editSession` keeps the
   * two in step for the same reason.
   *
   * The world row is locked because the session's number is the world's next
   * one, and `max(number)` is an aggregate no row lock can hold still.
   */
  async createSession(input: CreateSessionInput): Promise<WriteResult<Prep>> {
    return await this.#tx(async (tx) => {
      const worlds = (await tx`
        select id from worlds where id = ${input.worldId}
        for no key update
      `) as unknown as { id: string }[];
      if (!worlds[0]) return missing<Prep>();

      await tx`
        insert into compositions (id, world_id, kind, name, version, created_at)
        values (${input.compositionId}, ${input.worldId}, 'prep', ${input.title}, 1, ${now()})
      `;

      const rows = (await tx`
        insert into sessions (
          id, world_id, composition_id, number, title, intent, state, version, created_at
        )
        values (
          ${input.sessionId}, ${input.worldId}, ${input.compositionId},
          (select coalesce(max(number), 0) + 1 from sessions where world_id = ${input.worldId}),
          ${input.title}, null, 'planned', 1, ${now()}
        )
        returning ${sessionColumns(tx)}
      `) as unknown as SessionRow[];

      const row = rows[0];
      if (!row) throw new Error("createSession: session vanished inside its own transaction");
      return ok({ session: toSession(row), scenes: [], beats: [], context: [], checklist: [], stage: EMPTY_STAGE });
    });
  }

  async openPrep(compositionId: CompositionId): Promise<Prep | null> {
    const rows = (await this.#sql`
      select ${sessionColumns(this.#sql)}
        from sessions where composition_id = ${compositionId}
    `) as unknown as SessionRow[];

    const row = rows[0];
    if (!row) return null;
    return await this.#prepOf(this.#sql, row);
  }

  async editSession(input: EditSessionInput): Promise<WriteResult<Session>> {
    return await this.#tx(async (tx) => {
      const row = await this.#lockSession(tx, input.sessionId);
      if (!row) return missing<Session>();
      // No composition to hand back, so a stale edit reports the versions it
      // clashed with rather than a card list it has no business inventing.
      if (row.version !== input.observedVersion) {
        return refused<Session>("this session was changed somewhere else");
      }

      const updated = (await tx`
        update sessions
           set title = ${input.title}, intent = ${input.intent}, version = version + 1
         where id = ${input.sessionId}
        returning ${sessionColumns(tx)}
      `) as unknown as SessionRow[];

      // The composition carries the same name, so renaming the session renames
      // what the switcher shows. One intent, one change set.
      await tx`
        update compositions set name = ${input.title}, version = version + 1
         where id = ${row.composition_id}
      `;

      const after = updated[0];
      if (!after) throw new Error("editSession: session vanished inside its own transaction");
      return ok(toSession(after));
    });
  }

  /**
   * Moves a session through its life. The rule is `moveRefusal`; this method
   * only makes it durable. A second session going live in the same world is
   * refused here, and the partial unique index refuses it again underneath.
   */
  async moveSession(input: MoveSessionInput): Promise<WriteResult<Session>> {
    return await this.#tx(async (tx) => {
      const row = await this.#lockSession(tx, input.sessionId);
      if (!row) return missing<Session>();
      if (row.version !== input.observedVersion) {
        return refused<Session>("this session was changed somewhere else");
      }
      const session = toSession(row);
      const refusal = moveRefusal(session, input.move, Date.now());
      if (refusal) return refused<Session>(refusal);

      const to = moveTarget(input.move);
      if (to === "in_play") {
        const live = (await tx`
          select id from sessions
           where world_id = ${row.world_id} and state = 'in_play' and id <> ${row.id}
        `) as unknown as { id: string }[];
        if (live[0]) return refused<Session>("another session is already live");
      }

      const stamps = moveStamps(session, input.move, now());
      const updated = (await tx`
        update sessions
           set state = ${to}, ready_at = ${stamps.readyAt}, started_at = ${stamps.startedAt},
               ended_at = ${stamps.endedAt}, settlement_confirmed_at = ${stamps.settlementConfirmedAt}, version = version + 1
         where id = ${input.sessionId}
        returning ${sessionColumns(tx)}
      `) as unknown as SessionRow[];
      const after = updated[0];
      if (!after) throw new Error("moveSession: session vanished inside its own transaction");
      // Play opens on the first prepared scene. The GM can move anywhere from there.
      if (input.move === "start") await tx`
        update sessions s set current_scene_id = first.id,
               current_beat_id = (select id from session_beats where scene_id = first.id and lifecycle = 'active' order by position, seq limit 1)
          from (select id from session_scenes where session_id = ${input.sessionId} and lifecycle = 'active' order by position, seq limit 1) first
         where s.id = ${input.sessionId} and s.current_scene_id is null and s.current_beat_id is null
      `;
      if (input.move === "start") await tx`
        update session_beats set reached_at = now()
         where id = (select current_beat_id from sessions where id = ${input.sessionId}) and reached_at is null
      `;
      // Leaving play finalizes recording (STG-015). Undo does not start it again:
      // recording is something the GM turns on, never something Relic resumes.
      if (input.move === "unstart") {
        await tx`update sessions set current_scene_id = null, current_beat_id = null where id = ${input.sessionId}`;
        await tx`update session_beats set reached_at = null where session_id = ${input.sessionId} and reached_at is not null`;
      }
      if (input.move === "end" || input.move === "unstart") {
        await tx`
          update session_recordings set ended_at = ${after.ended_at ?? now()}
           where session_id = ${input.sessionId} and ended_at is null
        `;
      }
      return ok(toSession(after));
    });
  }

  // Stage (SYS-11) ------------------------------------------------------------
  //
  // Session-local attention and history. Nothing here writes a claim; the only
  // world write is a captured Fragment, which is Pencil like every capture.
  // Position and recording consent are not edits to the session, so they do
  // not bump its version: a GM moving through the plan must not make their
  // own End button stale.

  async setStagePosition(input: SetStagePositionInput): Promise<WriteResult<StagePosition>> {
    return await this.#tx(async (tx) => {
      if (!(await this.#lockSession(tx, input.sessionId))) return missing<StagePosition>();
      if (input.sceneId && !(await this.#hasScene(tx, input.sessionId, input.sceneId))) return missing<StagePosition>();
      if (input.beatId) {
        const beats = (await tx`
          select scene_id from session_beats
           where id = ${input.beatId} and session_id = ${input.sessionId} and lifecycle = 'active'
        `) as unknown as { scene_id: string | null }[];
        const beat = beats[0];
        if (!beat) return missing<StagePosition>();
        if (input.sceneId && beat.scene_id !== input.sceneId) return missing<StagePosition>();
      }

      await tx`
        update sessions set current_scene_id = ${input.sceneId}, current_beat_id = ${input.beatId}
         where id = ${input.sessionId}
      `;
      // The first time only: going back to a beat doesn't change when the table got there.
      if (input.beatId) await tx`update session_beats set reached_at = now() where id = ${input.beatId} and reached_at is null`;
      return ok<StagePosition>({ sceneId: input.sceneId, beatId: input.beatId });
    });
  }

  async createInstance(input: CreateInstanceInput): Promise<WriteResult<SessionInstance>> {
    return await this.#tx(async (tx) => {
      const session = await this.#lockSession(tx, input.sessionId);
      if (!session) return missing<SessionInstance>();
      if (input.templateId && !(await this.#objectsInWorld(tx, session.world_id, [input.templateId]))) {
        return missing<SessionInstance>();
      }
      const name = input.name.trim();
      if (name === "") return refused<SessionInstance>("an instance needs a name");
      const notes = input.notes?.trim() || null;

      const rows = (await tx`
        insert into session_instances (id, session_id, name, kind, template_id, notes, created_at)
        values (${input.instanceId}, ${input.sessionId}, ${name}, ${input.kind}, ${input.templateId}, ${notes}, ${now()})
        returning id, session_id, name, kind, template_id, notes
      `) as unknown as InstanceRow[];
      const [instance] = await this.#instancesFrom(tx, rows);
      if (!instance) throw new Error("createInstance: instance vanished inside its own transaction");
      return ok(instance);
    });
  }

  /**
   * The session row is locked so two starts cannot both see no encounter
   * running; the partial unique index refuses the second again underneath.
   */
  async startEncounter(input: StartEncounterInput): Promise<WriteResult<Encounter>> {
    return await this.#tx(async (tx) => {
      const session = await this.#lockSession(tx, input.sessionId);
      if (!session) return missing<Encounter>();
      const running = (await tx`
        select id from session_encounters where session_id = ${input.sessionId} and status = 'active'
      `) as unknown as { id: string }[];
      if (running[0]) return refused<Encounter>("an encounter is already running");
      if (input.sceneId && !(await this.#hasScene(tx, input.sessionId, input.sceneId))) return missing<Encounter>();

      const objectIds = [...new Set(input.participants.flatMap((p) => (p.subject.kind === "object" ? [p.subject.objectId as string] : [])))];
      if (!(await this.#objectsInWorld(tx, session.world_id, objectIds))) return missing<Encounter>();
      const instanceIds = [...new Set(input.participants.flatMap((p) => (p.subject.kind === "instance" ? [p.subject.instanceId as string] : [])))];
      if (instanceIds.length > 0) {
        const found = (await tx`
          select id from session_instances
           where id = any(${instanceIds}::uuid[]) and session_id = ${input.sessionId}
        `) as unknown as { id: string }[];
        if (found.length !== instanceIds.length) return missing<Encounter>();
      }

      const joined = input.participants.map((p, position) => ({ id: p.participantId, initiative: p.initiative, position }));
      const first = flowOrder(joined)[0]?.id ?? null;

      await tx`
        insert into session_encounters
          (id, session_id, scene_id, flow, tracking, round, current_participant_id, status, version, created_at)
        values (${input.encounterId}, ${input.sessionId}, ${input.sceneId}, 'ranked', ${input.tracking}, 1,
                ${first}, 'active', 1, ${now()})
      `;
      for (const [position, p] of input.participants.entries()) {
        const hp = p.hp ? clampHp(p.hp.current, p.hp.max) : null;
        await tx`
          insert into encounter_participants
            (id, encounter_id, object_id, instance_id, initiative, position, hp_current, hp_max)
          values (
            ${p.participantId}, ${input.encounterId},
            ${p.subject.kind === "object" ? p.subject.objectId : null},
            ${p.subject.kind === "instance" ? p.subject.instanceId : null},
            ${p.initiative}, ${position}, ${hp?.current ?? null}, ${hp?.max ?? null}
          )
        `;
      }
      return ok(await this.#encounterById(tx, input.encounterId));
    });
  }

  async advanceEncounter(input: AdvanceEncounterInput): Promise<WriteResult<Encounter>> {
    return await this.#tx(async (tx) => {
      const row = await this.#lockEncounter(tx, input.encounterId);
      if (!row) return missing<Encounter>();
      if (row.version !== input.observedVersion) return refused<Encounter>("this encounter was changed somewhere else");

      const turn = nextTurn(await this.#encounterOf(tx, row));
      await tx`
        update session_encounters
           set round = ${turn.round}, current_participant_id = ${turn.current}, version = version + 1
         where id = ${row.id}
      `;
      return ok(await this.#encounterById(tx, row.id));
    });
  }

  /**
   * Hand edits to one participant. The encounter is locked before the
   * participant is read, so two edits to the same hit points serialise rather
   * than one silently replacing the other's starting value.
   */
  async setParticipant(input: SetParticipantInput): Promise<WriteResult<Encounter>> {
    return await this.#tx(async (tx) => {
      const owners = (await tx`
        select encounter_id from encounter_participants where id = ${input.participantId}
      `) as unknown as { encounter_id: string }[];
      const owner = owners[0];
      if (!owner) return missing<Encounter>();
      const encounter = await this.#lockEncounter(tx, owner.encounter_id);
      if (!encounter) return missing<Encounter>();

      const rows = (await tx`
        select hp_current, hp_max, initiative from encounter_participants where id = ${input.participantId}
      `) as unknown as { hp_current: number | null; hp_max: number | null; initiative: number | null }[];
      const before = rows[0];
      if (!before) return missing<Encounter>();

      const hp = input.hp === undefined
        ? (before.hp_current === null || before.hp_max === null ? null : { current: before.hp_current, max: before.hp_max })
        : input.hp === null ? null : clampHp(input.hp.current, input.hp.max);
      const initiative = input.initiative === undefined ? before.initiative : input.initiative;

      await tx`
        update encounter_participants
           set hp_current = ${hp?.current ?? null}, hp_max = ${hp?.max ?? null}, initiative = ${initiative}
         where id = ${input.participantId}
      `;
      await tx`update session_encounters set version = version + 1 where id = ${encounter.id}`;
      return ok(await this.#encounterById(tx, encounter.id));
    });
  }

  async setEncounterTracking(input: SetEncounterTrackingInput): Promise<WriteResult<Encounter>> {
    return await this.#tx(async (tx) => {
      const row = await this.#lockEncounter(tx, input.encounterId);
      if (!row) return missing<Encounter>();
      await tx`
        update session_encounters set tracking = ${input.tracking}, version = version + 1
         where id = ${row.id}
      `;
      return ok(await this.#encounterById(tx, row.id));
    });
  }

  async endEncounter(input: EndEncounterInput): Promise<WriteResult<EncounterId>> {
    return await this.#tx(async (tx) => {
      const row = await this.#lockEncounter(tx, input.encounterId);
      if (!row) return missing<EncounterId>();
      await tx`
        update session_encounters set status = 'ended', version = version + 1
         where id = ${row.id}
      `;
      return ok(asEncounterId(row.id));
    });
  }

  /**
   * A captured Fragment is the same object `captureCard` makes — Pencil, the
   * GM's, with a Fragment body — but placed on no composition: it is waiting
   * in the session's captures, not on the Desk.
   */
  async capture(input: CaptureInput): Promise<WriteResult<Capture>> {
    const moment = now();
    return await this.#tx(async (tx) => {
      const session = await this.#lockSession(tx, input.sessionId);
      if (!session) return missing<Capture>();
      if (session.state !== "in_play") return refused<Capture>("the session is not live");
      const body = input.body.trim();
      if (body === "") return refused<Capture>("a capture needs something written");
      if (input.sceneId && !(await this.#hasScene(tx, input.sessionId, input.sceneId))) return missing<Capture>();

      let objectId: string | null = null;
      let recordingId: string | null = null;
      let offset: number | null = null;

      if (input.kind === "fragment") {
        if (!input.objectId) return refused<Capture>("a captured fragment needs an id");
        objectId = input.objectId;
        await tx`
          insert into world_objects
            (id, world_id, lifecycle, maturity, version, created_at,
             creation_kind, creation_author, creation_recorded_at)
          values (${objectId}, ${session.world_id}, 'active', 'pencil', 1, ${moment},
                  ${capturedBy(input.author ?? "gm")}, ${input.author ?? "gm"}, ${moment})
        `;
        await tx`
          insert into fragments (id, object_id, body, version, updated_at, edited_by, edited_at)
          values (${randomUUID()}, ${objectId}, ${body}, 1, ${moment}, null, null)
        `;
      } else if (input.kind === "mark") {
        const recordings = (await tx`
          select id, session_id, started_at, ended_at from session_recordings
           where session_id = ${input.sessionId} and ended_at is null
        `) as unknown as RecordingRow[];
        const recording = recordings[0];
        if (!recording) return refused<Capture>("Mark needs an active recording");
        recordingId = recording.id;
        offset = since(recording.started_at, moment);
      }

      const rows = (await tx`
        insert into session_captures
          (id, session_id, kind, body, object_id, scene_id, elapsed_ms, recording_id, recording_offset_ms, captured_at)
        values (${input.captureId}, ${input.sessionId}, ${input.kind}, ${body}, ${objectId}, ${input.sceneId},
                ${since(session.started_at, moment)}, ${recordingId}, ${offset}, ${moment})
        returning id, session_id, kind, body, object_id, scene_id, elapsed_ms, recording_offset_ms, captured_at
      `) as unknown as CaptureRow[];
      const row = rows[0];
      if (!row) throw new Error("capture: capture vanished inside its own transaction");
      const objects = await this.#resolveRefs(tx, objectId ? [objectId] : []);
      return ok(toCapture(row, objectId ? objects.get(objectId) ?? null : null));
    });
  }

  async startRecording(input: StartRecordingInput): Promise<WriteResult<Recording>> {
    const moment = now();
    return await this.#tx(async (tx) => {
      const session = await this.#lockSession(tx, input.sessionId);
      if (!session) return missing<Recording>();
      if (session.state !== "in_play") return refused<Recording>("the session is not live");
      const active = (await tx`
        select id from session_recordings where session_id = ${input.sessionId} and ended_at is null
      `) as unknown as { id: string }[];
      if (active[0]) return refused<Recording>("already recording");
      if (session.recording_consent_at === null) {
        if (input.consent !== true) return refused<Recording>("confirm the table consents to recording first");
        await tx`update sessions set recording_consent_at = ${moment} where id = ${input.sessionId}`;
      }

      const rows = (await tx`
        insert into session_recordings (id, session_id, started_at)
        values (${input.recordingId}, ${input.sessionId}, ${moment})
        returning id, session_id, started_at, ended_at
      `) as unknown as RecordingRow[];
      const row = rows[0];
      if (!row) throw new Error("startRecording: segment vanished inside its own transaction");
      return ok(toRecording(row));
    });
  }

  async stopRecording(input: StopRecordingInput): Promise<WriteResult<Recording>> {
    return await this.#tx(async (tx) => {
      if (!(await this.#lockSession(tx, input.sessionId))) return missing<Recording>();
      const rows = (await tx`
        update session_recordings set ended_at = ${now()}
         where session_id = ${input.sessionId} and ended_at is null
        returning id, session_id, started_at, ended_at
      `) as unknown as RecordingRow[];
      const row = rows[0];
      if (!row) return missing<Recording>();
      return ok(toRecording(row));
    });
  }

  /**
   * Writes one beat, new or revised.
   *
   * The session row is locked because `max(position)` is an aggregate and
   * cannot be — the same argument that serialises `max(z)` on the composition.
   *
   * The referenced objects are checked but deliberately **not** locked. A beat
   * pointing at something archived while it is being written is a beat pointing
   * at archived material, which is allowed and is the ordinary state of a plan
   * about something the GM tidied away last week.
   *
   * A shared plan can refresh while the GM edits the session. Require the
   * observed beat version for linked edits to protect both wording and cast.
   */
  async setBeat(input: SetBeatInput): Promise<WriteResult<Beat>> {
    return await this.#tx(async (tx) => {
      const session = await this.#lockSession(tx, input.sessionId);
      if (!session) return missing<Beat>();
      if (session.state === "played") return refused<Beat>("The session has ended. Review outcomes in Settlement.");

      const refs = [...new Set(input.refs as readonly string[])];
      // The same seam `referenceObjects` holds: a beat may not reach into
      // another world, and the store decides that rather than the caller.
      if (!(await this.#objectsInWorld(tx, session.world_id, refs))) return missing<Beat>();
      if (input.sceneId && !(await this.#hasScene(tx, input.sessionId, input.sceneId))) return missing<Beat>();

      const existing = (await tx`
        select position, scene_id,version,story_source from session_beats
         where id = ${input.beatId} and session_id = ${input.sessionId} and lifecycle = 'active'
      `) as unknown as { position: number; scene_id: string | null; version:number;story_source:string|null }[];
      const before = existing[0];
      if(before&&(before.story_source||input.observedVersion!==undefined)&&input.observedVersion!==before.version)return refused<Beat>("This beat changed. Reload before editing.");
      let sourceTitle:string|null=null;
      if(input.storySource){
        if(before&&before.story_source!==input.storySource)return refused<Beat>("Choose a new beat for this source.");
        if(session.state==="in_play"&&!input.inPlay)return refused<Beat>("The session has already started.");
        const [source]=await tx`select title,revision from current_story_sources where world_id=${session.world_id} and source=${input.storySource}`;
        if(!source||source.revision!==input.storyRevision)return refused<Beat>("This plan changed. Reload before adding it.");
        const [duplicate]=await tx`select id from session_beats where session_id=${input.sessionId} and story_source=${input.storySource} and lifecycle='active' and id<>${input.beatId}`;
        if(duplicate)return refused<Beat>("This plan is already in the session.");
        sourceTitle=source.title;
      }

      const sceneId = input.sceneId === undefined ? before?.scene_id ?? null : input.sceneId;
      const tail = (await tx`
        select coalesce(max(position), 0)::int as last
          from session_beats
         where session_id = ${input.sessionId} and lifecycle = 'active'
           and scene_id is not distinct from ${sceneId}
      `) as unknown as { last: number }[];
      // Kept where it is unless it moves scene; a move goes to the new scene's end.
      const position = before && before.scene_id === sceneId ? before.position : (tail[0]?.last ?? 0) + 1;

      const written = (await tx`
        insert into session_beats (
          id, session_id, scene_id, body, position, author, lifecycle, version, created_at,story_source,story_revision,source_title,story_beat,story_words
        )
        values (
          ${input.beatId}, ${input.sessionId}, ${sceneId}, ${input.body}, ${position},
          ${input.author}, 'active', 1, ${now()},${input.storySource??null},${input.storyRevision??null},${sourceTitle},
          ${input.storyBeat??null},${input.storyBeat?input.body:null}
        )
        on conflict (id) do update
           set body = excluded.body,
               scene_id = excluded.scene_id,
               position = excluded.position,
               -- A GM revising a beat the Librarian proposed has made it
               -- theirs. The mark says "you did not write this"; once they
               -- have, they did.
               author = excluded.author,
               version = session_beats.version + 1
         where session_beats.session_id = ${input.sessionId}
           and session_beats.lifecycle = 'active'
        returning id, session_id, scene_id, body, position, author, version,story_source,story_revision,source_title,story_beat,reached_at
      `) as unknown as BeatRow[];

      const row = written[0];
      // The conflict target matched but the guard did not: this id is another
      // session's beat, or one that has been retired. Neither is ours to move.
      if (!row) return missing<Beat>();

      // Replaced wholesale. What a beat is about is one judgment, and merging
      // would make removing the last reference impossible to express.
      await tx`delete from session_beat_refs where beat_id = ${input.beatId}`;
      for (const [seq, objectId] of refs.entries()) {
        await tx`
          insert into session_beat_refs (beat_id, object_id, seq)
          values (${input.beatId}, ${objectId}, ${seq})
        `;
      }

      const resolved = await this.#refsFor(tx, [row.id]);
      return ok(toBeat(row, resolved.get(row.id) ?? []));
    });
  }

  async removeBeat(input: RemoveBeatInput): Promise<WriteResult<BeatId>> {
    return await this.#tx(async (tx) => {
      const [session] = await tx`
        select s.state from sessions s join session_beats item on item.session_id=s.id
        where item.id=${input.beatId} and item.lifecycle='active' for no key update of s
      `;
      if (!session) return missing<BeatId>();
      if (session.state === "played") return refused<BeatId>("The session has ended. Review outcomes in Settlement.");
      const updated = (await tx`
        update session_beats
           set lifecycle = 'archived', version = version + 1
         where id = ${input.beatId} and lifecycle = 'active'
        returning id
      `) as unknown as { id: string }[];

      const row = updated[0];
      if (!row) return missing<BeatId>();
      return ok(asBeatId(row.id));
    });
  }

  async reorderBeats(input: ReorderBeatsInput): Promise<WriteResult<readonly Beat[]>> {
    return await this.#tx(async (tx) => {
      const session = await this.#lockSession(tx, input.sessionId);
      if (!session) return missing<readonly Beat[]>();
      if (session.state === "played") return refused<readonly Beat[]>("The session has ended. Review outcomes in Settlement.");
      const sceneId = input.sceneId ?? null;

      const current = (await tx`
        select id from session_beats
         where session_id = ${input.sessionId} and lifecycle = 'active'
           and scene_id is not distinct from ${sceneId}
      `) as unknown as { id: string }[];

      // Refused rather than repaired. A list that is not exactly this scene's
      // running order is a caller working from a stale rail, and inventing an
      // order for the beats it forgot would be Relic deciding what happens
      // tonight.
      if (!sameSet(current.map((row) => row.id), input.beatIds)) {
        return refused<readonly Beat[]>("that is not this session's running order");
      }

      for (const [index, beatId] of [...new Set(input.beatIds)].entries()) {
        await tx`
          update session_beats
             set position = ${index + 1}, version = version + 1
           where id = ${beatId}
        `;
      }

      return ok(await this.#beatsOf(tx, input.sessionId));
    });
  }

  async setScene(input: SetSceneInput): Promise<WriteResult<Scene>> {
    return await this.#tx(async (tx) => {
      const session = await this.#lockSession(tx, input.sessionId);
      if (!session) return missing<Scene>();
      if (session.state === "played") return refused<Scene>("The session has ended. Review outcomes in Settlement.");
      if (input.placeId && !(await this.#objectsInWorld(tx, session.world_id, [input.placeId]))) return missing<Scene>();

      const tail = (await tx`
        select coalesce(max(position), 0)::int as last
          from session_scenes
         where session_id = ${input.sessionId} and lifecycle = 'active'
      `) as unknown as { last: number }[];

      const written = (await tx`
        insert into session_scenes (id, session_id, title, purpose, place_id, position, lifecycle, version, created_at)
        values (
          ${input.sceneId}, ${input.sessionId}, ${input.title}, ${input.purpose}, ${input.placeId},
          ${(tail[0]?.last ?? 0) + 1}, 'active', 1, ${now()}
        )
        on conflict (id) do update
           set title = excluded.title, purpose = excluded.purpose, place_id = excluded.place_id,
               version = session_scenes.version + 1
         where session_scenes.session_id = ${input.sessionId}
           and session_scenes.lifecycle = 'active'
        returning id, session_id, title, purpose, place_id, position, version
      `) as unknown as SceneRow[];
      const row = written[0];
      if (!row) return missing<Scene>();
      const place = row.place_id ? (await this.#resolveRefs(tx, [row.place_id])).get(row.place_id) ?? null : null;
      return ok(toScene(row, place));
    });
  }

  /** Retires a scene and its beats together: they were that scene's plan. */
  async removeScene(input: RemoveSceneInput): Promise<WriteResult<SceneId>> {
    return await this.#tx(async (tx) => {
      const [session] = await tx`
        select s.state from sessions s join session_scenes item on item.session_id=s.id
        where item.id=${input.sceneId} and item.lifecycle='active' for no key update of s
      `;
      if (!session) return missing<SceneId>();
      if (session.state === "played") return refused<SceneId>("The session has ended. Review outcomes in Settlement.");
      const updated = (await tx`
        update session_scenes
           set lifecycle = 'archived', version = version + 1
         where id = ${input.sceneId} and lifecycle = 'active'
        returning id
      `) as unknown as { id: string }[];
      const row = updated[0];
      if (!row) return missing<SceneId>();
      await tx`
        update session_beats set lifecycle = 'archived', version = version + 1
         where scene_id = ${input.sceneId} and lifecycle = 'active'
      `;
      return ok(asSceneId(row.id));
    });
  }

  async reorderScenes(input: ReorderScenesInput): Promise<WriteResult<readonly Scene[]>> {
    return await this.#tx(async (tx) => {
      const session = await this.#lockSession(tx, input.sessionId);
      if (!session) return missing<readonly Scene[]>();
      if (session.state === "played") return refused<readonly Scene[]>("The session has ended. Review outcomes in Settlement.");
      const current = (await tx`
        select id from session_scenes
         where session_id = ${input.sessionId} and lifecycle = 'active'
      `) as unknown as { id: string }[];
      if (!sameSet(current.map((row) => row.id), input.sceneIds)) {
        return refused<readonly Scene[]>("that is not this session's scenes");
      }
      for (const [index, sceneId] of [...new Set(input.sceneIds)].entries()) {
        await tx`
          update session_scenes set position = ${index + 1}, version = version + 1
           where id = ${sceneId}
        `;
      }
      return ok(await this.#scenesOf(tx, input.sessionId));
    });
  }

  /**
   * Brings an object or a Section into tonight's context. Bringing what is
   * already there revises that entry's relevance instead of adding a twin.
   */
  async setContextEntry(input: SetContextEntryInput): Promise<WriteResult<ContextEntry>> {
    return await this.#tx(async (tx) => {
      const session = await this.#lockSession(tx, input.sessionId);
      if (!session) return missing<ContextEntry>();
      const target = input.target;

      if (target.kind === "object") {
        if (!(await this.#objectsInWorld(tx, session.world_id, [target.objectId]))) return missing<ContextEntry>();
      } else {
        const compositions = (await tx`
          select world_id, spatial_collections from compositions where id = ${target.compositionId}
        `) as unknown as { world_id: string; spatial_collections: unknown }[];
        const composition = compositions[0];
        if (!composition || composition.world_id !== session.world_id) return missing<ContextEntry>();
        if (!sectionIn(composition.spatial_collections, target.sectionId)) return missing<ContextEntry>();
      }

      const objectId = target.kind === "object" ? target.objectId : null;
      const compositionId = target.kind === "section" ? target.compositionId : null;
      const sectionId = target.kind === "section" ? target.sectionId : null;

      const twin = (await tx`
        select id from session_context
         where session_id = ${input.sessionId}
           and object_id is not distinct from ${objectId}
           and composition_id is not distinct from ${compositionId}
           and section_id is not distinct from ${sectionId}
      `) as unknown as { id: string }[];
      const mine = (await tx`
        select id, session_id from session_context where id = ${input.entryId}
      `) as unknown as { id: string; session_id: string }[];

      let id: string;
      if (twin[0]) {
        id = twin[0].id;
        await tx`update session_context set relevance = ${input.relevance} where id = ${id}`;
      } else if (mine[0]) {
        if (mine[0].session_id !== input.sessionId) return missing<ContextEntry>();
        id = mine[0].id;
        await tx`
          update session_context
             set object_id = ${objectId}, composition_id = ${compositionId}, section_id = ${sectionId},
                 relevance = ${input.relevance}
           where id = ${id}
        `;
      } else {
        id = input.entryId;
        await tx`
          insert into session_context (id, session_id, object_id, composition_id, section_id, relevance, position)
          values (
            ${id}, ${input.sessionId}, ${objectId}, ${compositionId}, ${sectionId}, ${input.relevance},
            (select coalesce(max(position), 0) + 1 from session_context where session_id = ${input.sessionId})
          )
        `;
      }

      const entry = (await this.#contextOf(tx, input.sessionId)).find((item) => item.id === id);
      if (!entry) throw new Error("setContextEntry: entry vanished inside its own transaction");
      return ok(entry);
    });
  }

  async removeContextEntry(input: RemoveContextEntryInput): Promise<WriteResult<ContextEntryId>> {
    return await this.#tx(async (tx) => {
      const removed = (await tx`
        delete from session_context where id = ${input.entryId} returning id
      `) as unknown as { id: string }[];
      if (!removed[0]) return missing<ContextEntryId>();
      return ok(asContextEntryId(removed[0].id));
    });
  }

  async setChecklistItem(input: SetChecklistItemInput): Promise<WriteResult<ChecklistItem>> {
    return await this.#tx(async (tx) => {
      if (!(await this.#lockSession(tx, input.sessionId))) return missing<ChecklistItem>();
      const written = (await tx`
        insert into session_checklist (id, session_id, body, done, in_stage, position, version, created_at)
        values (
          ${input.itemId}, ${input.sessionId}, ${input.body}, ${input.done}, ${input.inStage},
          (select coalesce(max(position), 0) + 1 from session_checklist where session_id = ${input.sessionId}),
          1, ${now()}
        )
        on conflict (id) do update
           set body = excluded.body, done = excluded.done, in_stage = excluded.in_stage,
               version = session_checklist.version + 1
         where session_checklist.session_id = ${input.sessionId}
        returning id, session_id, body, done, in_stage, position, version
      `) as unknown as ChecklistRow[];
      const row = written[0];
      if (!row) return missing<ChecklistItem>();
      return ok(toChecklistItem(row));
    });
  }

  async removeChecklistItem(input: RemoveChecklistItemInput): Promise<WriteResult<ChecklistItemId>> {
    return await this.#tx(async (tx) => {
      const removed = (await tx`
        delete from session_checklist where id = ${input.itemId} returning id
      `) as unknown as { id: string }[];
      if (!removed[0]) return missing<ChecklistItemId>();
      return ok(asChecklistItemId(removed[0].id));
    });
  }

  async referenceObjects(
    input: ReferenceObjectsInput
  ): Promise<WriteResult<readonly DeskCard[]>> {
    if (input.placements.length === 0) return ok([]);

    return await this.#tx(async (tx) => {
      const worldId = await this.#lockComposition(tx, input.compositionId);
      if (!worldId) return missing<readonly DeskCard[]>();

      // Validate the whole batch before writing any of it. The SQLite original
      // checked each placement as it inserted, so a mixed batch could refuse
      // halfway and still commit what it had already placed — a partial
      // application of one gesture, which is what the change-set invariant
      // exists to forbid.
      const objectIds = input.placements.map((p) => p.objectId);
      const objects = (await tx`
        select id, world_id, lifecycle
          from world_objects
         where id = any(${objectIds}::uuid[])
      `) as unknown as { id: string; world_id: string; lifecycle: string }[];

      const byId = new Map(objects.map((o) => [o.id, o]));
      for (const placement of input.placements) {
        const object = byId.get(placement.objectId);
        // An object may only be referenced by compositions of its own world.
        // This is the tenancy seam: it is checked here, in the store, not in
        // the caller that happens to know both ids.
        if (!object || object.world_id !== worldId) {
          return missing<readonly DeskCard[]>();
        }
      }

      let z = await this.#maxZ(tx, input.compositionId);
      const placed: DeskCard[] = [];

      for (const placement of input.placements) {
        const object = byId.get(placement.objectId)!;
        // Deleted is gone. Archived is not — `removeCards` archives an object
        // that loses its last reference, and referencing it again is the
        // deliberate act that brings it back. "Archived, not destroyed" is only
        // a true promise if there is a way back, and this is the way: the
        // Library finds it, and pulling it onto a composition restores it.
        if (object.lifecycle === "deleted") continue;

        // Already on this composition: referencing it again is a no-op that
        // returns what is already there, so a repeated gesture is harmless.
        // The composition lock above is what stops this racing into a unique
        // violation on `composition_items_one_active_reference`.
        const existing = (await tx`
          ${cardSelect(tx)}
            and ci.composition_id = ${input.compositionId}
            and ci.object_id = ${placement.objectId}
        `) as unknown as CardRow[];
        if (existing[0]) {
          placed.push(await this.#hydrateOne(tx, existing[0]));
          continue;
        }

        await tx`
          insert into composition_items
            (id, composition_id, object_id, x, y, width, height, z, version, lifecycle)
          values (
            ${placement.cardId}, ${input.compositionId}, ${placement.objectId},
            ${placement.layout.x}, ${placement.layout.y},
            ${placement.layout.width}, ${placement.layout.height},
            ${++z}, 1, 'active'
          )
        `;

        // After the item, never before it: the global lock order is
        // `composition_items` → `world_objects`, and `removeCards` takes them
        // in exactly that order to decide the opposite question.
        if (object.lifecycle === "archived") {
          await tx`
            update world_objects
               set lifecycle = 'active', version = version + 1
             where id = ${placement.objectId}
          `;
        }

        const row = await this.#cardById(tx, input.compositionId, placement.cardId);
        if (!row) throw new Error("referenceObjects: card vanished inside its own transaction");
        placed.push(await this.#hydrateOne(tx, row));
      }

      return ok<readonly DeskCard[]>(placed);
    });
  }

  async captureCard(input: CaptureCardInput): Promise<WriteResult<DeskCard>> {
    const timestamp = now();

    return await this.#tx(async (tx) => {
      const worldId = await this.#lockComposition(tx, input.compositionId);
      if (!worldId) return missing<DeskCard>();

      // Captured thought is unresolved, so the object is Pencil with no
      // settlement recorded against it. Nothing on this path may write 'ink' —
      // and now nothing on it *can*: the insert names no settling author, and
      // `world_objects_ink_is_deliberate` refuses Ink without one.
      //
      // The author is a parameter rather than a constant because the Librarian
      // captures too, and a world that could not tell the two apart would be a
      // world where the GM cannot find their own writing.
      await tx`
        insert into world_objects
          (id, world_id, lifecycle, maturity, version, created_at,
           creation_kind, creation_author, creation_recorded_at)
        values (${input.objectId}, ${worldId}, 'active', 'pencil', 1, ${timestamp},
                ${capturedBy(input.author)}, ${input.author}, ${timestamp})
      `;

      // Prose authorship is recorded only when it was not the GM's. Their own
      // writing is the unmarked case, and marking it would make every card in
      // an ordinary world carry an attribution nobody asked for.
      const scribe = input.author === "gm" ? null : input.author;

      await tx`
        insert into fragments
          (id, object_id, body, version, updated_at, edited_by, edited_at)
        values (
          ${randomUUID()}, ${input.objectId}, ${input.body}, 1, ${timestamp},
          ${scribe}, ${scribe === null ? null : timestamp}
        )
      `;

      // An optional first representation is part of capture's one change set.
      // If this insert fails, the object, Fragment, and placement all roll back
      // together rather than leaving a half-deepened identity behind.
      if (input.initialRepresentation) {
        await tx`
          insert into representations
            (id, object_id, kind, label, fields, version, lifecycle, created_at)
          values (
            ${input.initialRepresentation.representationId}, ${input.objectId},
            ${input.initialRepresentation.kind}, ${input.initialRepresentation.label},
            '{}'::jsonb, 1, 'active', ${timestamp}
          )
        `;
      }

      const z = (await this.#maxZ(tx, input.compositionId)) + 1;

      await tx`
        insert into composition_items
          (id, composition_id, object_id, x, y, width, height, z, version, lifecycle)
        values (
          ${input.cardId}, ${input.compositionId}, ${input.objectId},
          ${input.layout.x}, ${input.layout.y},
          ${input.layout.width}, ${input.layout.height},
          ${z}, 1, 'active'
        )
      `;

      const row = await this.#cardById(tx, input.compositionId, input.cardId);
      if (!row) throw new Error("captureCard: card vanished inside its own transaction");
      return ok(await this.#hydrateOne(tx, row));
    });
  }

  async editCardBody(input: EditBodyInput): Promise<WriteResult<DeskCard>> {
    return await this.#tx(async (tx) => {
      // The Fragment is world truth, reachable from every composition that
      // references the object, so the lock belongs on `f` — not on the card
      // that happens to be the way in.
      const locked = (await tx`
        ${cardSelect(tx)}
          and ci.composition_id = ${input.compositionId}
          and ci.id = ${input.cardId}
        for no key update of f
      `) as unknown as CardRow[];

      const row = locked[0];
      if (!row) return missing<DeskCard>();
      if (row.body_version !== input.observedBodyVersion) {
        return conflict<DeskCard>(await this.#cardsOf(tx, input.compositionId));
      }

      // Once an entity document exists, the legacy card editor is a narrow
      // compatibility path: it replaces only the canonical narrative block,
      // never the other authored sections.
      const documents = (await tx`
        select document, version from entity_documents where object_id = ${row.object_id} for update
      `) as unknown as { document: unknown; version: number }[];
      const stored = documents[0];
      const parsed = validEntityDocument(stored?.document) ? stored.document : null;
      let nextDocument: EntityDocument | null = null;
      if (parsed) {
        let replaced = false;
        const blocks = parsed.blocks.map((block): EntityBlock => {
          if (!replaced && block.kind === "text" && block.role === "narrative") {
            replaced = true;
            return { ...block, content: richText(input.body.replace(/^!\[[^\]]*\]\([^\s)]+\)\s*/, "")) };
          }
          return block;
        });
        nextDocument = {
          ...parsed,
          version: parsed.version + 1,
          blocks: replaced ? blocks : [{ id: `${row.object_id}:narrative`, kind: "text", role: "narrative", title: "Narrative", content: richText(input.body.replace(/^!\[[^\]]*\]\([^\s)]+\)\s*/, "")) }, ...blocks]
        };
      }

      /*
       * Keyed on the object, not the card. This is what makes an edit through
       * any composition an edit of the one Fragment.
       *
       * Three columns move together and only when the author is not the GM.
       * The GM typing over their own prose is the unmarked case: it needs no
       * attribution, and keeping a superseded copy of every keystroke would
       * turn the debounced capture path into a revision log nobody asked for.
       * A rewrite by anyone else is a different act — it destroys words the GM
       * may not have chosen to lose — so it records who, when, and what stood
       * there before, which is what the restore control reads.
       */
      const scribe = input.author === "gm" ? null : input.author;
      const moment = now();

      const nextBody = nextDocument
        ? `${/^!\[[^\]]*\]\([^\s)]+\)\s*/.exec(row.body)?.[0] ?? ""}${narrativeBody(nextDocument)}`
        : input.body;
      await tx`
        update fragments
           set body = ${nextBody},
               version = version + 1,
               updated_at = ${moment},
               edited_by = ${scribe},
               edited_at = ${scribe === null ? null : moment},
               superseded_body = ${scribe === null ? null : row.body}
         where object_id = ${row.object_id}
      `;
      if (nextDocument && stored) {
        await tx`
          update entity_documents
             set document = ${tx.json(nextDocument as never)}, version = ${nextDocument.version},
                 updated_at = ${moment}, updated_by = ${input.author === "gm" ? "gm" : input.author}
           where object_id = ${row.object_id}
        `;
      }

      const after = await this.#cardById(tx, input.compositionId, input.cardId);
      if (!after) throw new Error("editCardBody: card vanished inside its own transaction");
      return ok(await this.#hydrateOne(tx, after));
    });
  }

  async moveCards(input: MoveCardsInput): Promise<WriteResult<readonly DeskCard[]>> {
    if (input.moves.length === 0) return ok([]);
    return this.#tx(tx => this.#moveCards(tx, input));
  }

  async setRelationshipVisibility(input: { compositionId: CompositionId; cardId: CardId; relationshipId: RelationshipId; visible: boolean; observedCardVersion: number }): Promise<WriteResult<DeskCard>> {
    return this.#tx(async tx => {
      if (!await this.#lockComposition(tx, input.compositionId)) return missing();
      const rows = await tx`select object_id, version from composition_items where id = ${input.cardId} and composition_id = ${input.compositionId} and lifecycle = 'active' for no key update`;
      const row = rows[0];
      if (!row) return missing();
      if (row.version !== input.observedCardVersion) return conflict([]);
      const related = await tx`select id from claims where relationship_id = ${input.relationshipId} and lifecycle = 'active' and (subject_id = ${row.object_id} or object_value = ${row.object_id})`;
      if (input.visible && !related.length) return refused("This relationship is unavailable from this object.");
      await tx`update composition_items set presentation = jsonb_set(presentation, '{semanticEdges}',
        coalesce((select jsonb_agg(value) from (select distinct value from jsonb_array_elements(coalesce(presentation->'semanticEdges', '[]'::jsonb)) where value <> to_jsonb(${input.relationshipId}::text) union select to_jsonb(${input.relationshipId}::text) where ${input.visible}) edges), '[]'::jsonb)), version = version + 1 where id = ${input.cardId}`;
      const after = await this.#cardById(tx, input.compositionId, input.cardId);
      return after ? ok(await this.#hydrateOne(tx, after)) : missing();
    });
  }

  async moveCollectionCards(input: MoveCardsInput & { observedSpatialVersion: number; command: CollectionCommand | null; spatial?: SpatialState }): Promise<WriteResult<{ cards: readonly DeskCard[]; spatial: SpatialState }>> {
    return this.#tx(async tx => {
      if (!await this.#lockComposition(tx, input.compositionId)) return missing();
      const current = await this.#spatialOf(tx, input.compositionId);
      if (current.version !== input.observedSpatialVersion) return refused("This board changed elsewhere. Reload to continue.");
      let spatial = current;
      let shiftedAnchor = false;
      try {
        const cards = await this.#cardsOf(tx, input.compositionId);
        if (input.spatial) {
          const used = new Set<CardId>();
          spatial = { version: current.version, collections: [] };
          for (const group of input.spatial.collections) {
            if (group.cardIds.some(id => used.has(id))) throw new Error("A card can be in only one group.");
            group.cardIds.forEach(id => used.add(id));
            spatial = applyCollectionCommand(spatial, { kind: "create", ...group }, cards);
          }
          spatial = { ...spatial, version: current.version + 1 };
        } else if (input.command) spatial = applyCollectionCommand(current, input.command, cards);
        else {
          spatial = { ...current, collections: current.collections.map(group => {
            if (!group.anchor || !group.cardIds.length) return group;
            const deltas = group.cardIds.map(id => {
              const move = input.moves.find(item => item.cardId === id);
              const card = cards.find(item => item.cardId === id);
              return move && card ? { x: move.x - card.layout.x, y: move.y - card.layout.y } : null;
            });
            const delta = deltas[0];
            if (!delta || (!delta.x && !delta.y) || deltas.some(item => !item || Math.abs(item.x - delta.x) > .01 || Math.abs(item.y - delta.y) > .01)) return group;
            shiftedAnchor = true;
            return { ...group, anchor: { x: group.anchor.x + delta.x, y: group.anchor.y + delta.y } };
          }) };
          if (shiftedAnchor) spatial = { ...spatial, version: current.version + 1 };
        }
      }
      catch (error) { return refused(error instanceof Error ? error.message : "Couldn’t change that group."); }
      const moved = await this.#moveCards(tx, input);
      if (moved.state !== "ok") return moved;
      if (input.command || input.spatial || shiftedAnchor) await tx`update compositions set spatial_collections = ${tx.json(spatial.collections as never)}, spatial_version = ${spatial.version} where id = ${input.compositionId}`;
      return ok({ cards: moved.data, spatial });
    });
  }

  async #moveCards(tx: Tx, input: MoveCardsInput): Promise<WriteResult<readonly DeskCard[]>> {
      if (new Set(input.moves.map(move => move.cardId)).size !== input.moves.length) return refused("A placement may appear only once in a move.");
      const ids = [...new Set(input.moves.map(move => move.cardId))].sort();
      // Take the locks in one dedicated single-table statement, in primary-key
      // order, before reading anything. `order by` in the same query as
      // `for ... update` does not guarantee acquisition order — where the
      // LockRows node sits relative to the sort is a planner decision. On this
      // shape the plan is unambiguously an index scan in id order, so two
      // overlapping gestures queue rather than deadlock.
      await tx`
        select id from composition_items
         where id = any(${ids}::uuid[])
         order by id
         for no key update
      `;

      const locked = (await tx`
        ${cardSelect(tx)}
          and ci.composition_id = ${input.compositionId}
          and ci.id = any(${ids}::uuid[])
      `) as unknown as CardRow[];

      const rows = new Map(locked.map((row) => [row.card_id, row]));

      let stale = false;
      for (const move of input.moves) {
        const row = rows.get(move.cardId);
        if (!row) return missing<readonly DeskCard[]>();
        if (row.card_version !== move.observedCardVersion) stale = true;
      }

      // One intent, one change set: if any card in the gesture is stale the
      // whole move is refused rather than half-applied.
      if (stale) {
        return conflict<readonly DeskCard[]>(await this.#cardsOf(tx, input.compositionId));
      }

      let z = input.bringToFront ? await this.#maxZ(tx, input.compositionId) : 0;

      for (const move of input.moves) {
        await tx`
          update composition_items
             set x = ${move.x}, y = ${move.y},
                 width = ${move.width ?? rows.get(move.cardId)!.width},
                 height = ${move.height ?? rows.get(move.cardId)!.height},
                 z = ${move.z ?? rows.get(move.cardId)!.z},
                 presentation = presentation || ${tx.json({ ...(move.tint === undefined ? {} : { tint: move.tint }), ...(move.reading ? { reading: move.reading } : {}) } as never)},
                 version = version + 1
           where id = ${move.cardId}
        `;
        if (input.bringToFront) {
          // A separate statement that deliberately does not bump `version`:
          // raising a card is part of the same gesture as moving it, so it is
          // one version bump per card, not two.
          await tx`
            update composition_items set z = ${++z} where id = ${move.cardId}
          `;
        }
      }

      const moved: DeskCard[] = [];
      for (const move of input.moves) {
        const row = await this.#cardById(tx, input.compositionId, move.cardId);
        if (row) moved.push(await this.#hydrateOne(tx, row));
      }
      return ok<readonly DeskCard[]>(moved);
  }

  async removeCards(input: RemoveCardsInput): Promise<WriteResult<readonly CardId[]>> {
    if (input.cardIds.length === 0) return ok([]);

    // Sorted so two concurrent removals cannot take the same locks in
    // opposite orders.
    const ids = [...new Set(input.cardIds)].sort();

    return await this.#tx(async (tx) => {
      if (!await this.#lockComposition(tx, input.compositionId)) return missing<readonly CardId[]>();
      const removed: CardId[] = [];

      for (const cardId of ids) {
        const row = await this.#cardById(tx, input.compositionId, cardId);
        if (!row) continue;

        await tx`
          update composition_items
             set lifecycle = 'deleted', version = version + 1
           where id = ${cardId}
        `;
        removed.push(asCardId(cardId));

        // Lock the object *before* counting. The archival decision spans every
        // composition, so a per-composition lock cannot cover it: two removals
        // of the last two references, on different Boards, would each see one
        // reference remaining and neither would archive. Holding the object row
        // makes the count trustworthy — a blocked writer re-reads on a fresh
        // snapshot once it acquires, and sees the other's committed delete.
        await tx`
          select id from world_objects where id = ${row.object_id} for no key update
        `;

        // The object outlives the card unless this was its last reference —
        // anywhere, not merely on this composition.
        const remaining = (await tx`
          select count(*)::int as n
            from composition_items
           where object_id = ${row.object_id} and lifecycle = 'active'
        `) as unknown as { n: number }[];

        if ((remaining[0]?.n ?? 0) === 0) {
          await tx`
            update world_objects
               set lifecycle = 'archived', version = version + 1
             where id = ${row.object_id}
               -- Set aside on the shelf, or in a scene of the story, it still has somewhere to be.
               and not exists (select 1 from story_canvas s where s.world_id = world_objects.world_id
                 and s.canvas->'kept' @> to_jsonb(world_objects.id::text))
               and not exists (select 1 from story_items i where i.world_id = world_objects.world_id
                 and (i.state <> 'retired' or i.metadata ? 'aside') and i.metadata->'participants' @> to_jsonb(world_objects.id::text))
          `;
        }
      }

      const spatial = await this.#spatialOf(tx, input.compositionId);
      const removedSet = new Set(removed);
      const collections = spatial.collections.map(collection => ({ ...collection, cardIds: collection.cardIds.filter(id => !removedSet.has(id)) })).filter(collection => collection.cardIds.length > 0);
      if (JSON.stringify(collections) !== JSON.stringify(spatial.collections)) await tx`update compositions set spatial_collections = ${tx.json(collections as never)}, spatial_version = spatial_version + 1 where id = ${input.compositionId}`;
      return ok<readonly CardId[]>(removed);
    });
  }

  // Representations and claims ---------------------------------------------

  async representObject(
    input: RepresentObjectInput
  ): Promise<WriteResult<Representation>> {
    return await this.#tx(async (tx) => {
      // Lock the identity, not a card. Deepening is an act on the object, and
      // every composition referencing it sees the result.
      const objects = (await tx`
        select id from world_objects
         where id = ${input.objectId} and lifecycle = 'active'
         for no key update
      `) as unknown as { id: string }[];
      if (!objects[0]) return missing<Representation>();

      // Idempotent: asking for a kind the object already has returns what is
      // there, so a repeated gesture is harmless.
      const existing = (await tx`
        select id, object_id, kind, label, template_id, fields, mechanics, version
          from representations
         where object_id = ${input.objectId}
           and kind = ${input.kind}
           and lifecycle = 'active'
      `) as unknown as RepresentationRow[];
      if (existing[0]) return ok(toRepresentation(existing[0]));

      // Its first type takes over whatever name and picture the fragment already had.
      const sheet = ((await tx`
        select sheet from fragments
         where object_id = ${input.objectId}
           and not exists (select 1 from representations where object_id = ${input.objectId} and lifecycle = 'active')
      `) as unknown as { sheet: FragmentSheet | null }[])[0]?.sheet;
      const inserted = (await tx`
        insert into representations (id, object_id, kind, label, fields, version, lifecycle, created_at)
        values (${input.representationId}, ${input.objectId}, ${input.kind},
                ${input.label?.trim() ? input.label : sheet?.label ?? input.label}, ${JSON.stringify(sheet?.fields ?? {})}::text::jsonb, 1, 'active', ${now()})
        returning id, object_id, kind, label, template_id, fields, mechanics, version
      `) as unknown as RepresentationRow[];

      const row = inserted[0];
      if (!row) throw new Error("representObject: representation vanished inside its own transaction");
      return ok(toRepresentation(row));
    });
  }

  async editRepresentation(
    input: EditRepresentationInput
  ): Promise<WriteResult<Representation>> {
    return await this.#tx(async (tx) => {
      const locked = (await tx`
        select id, object_id, kind, label, template_id, fields, mechanics, version
          from representations
         where id = ${input.representationId} and lifecycle = 'active'
         for no key update
      `) as unknown as RepresentationRow[];

      const row = locked[0];
      if (!row) return missing<Representation>();
      if (row.version !== input.observedVersion) {
        return conflict<Representation>([]);
      }

      const updated = (await tx`
        update representations
           set label = ${input.label},
               -- Cast through text deliberately: handed a bare string,
               -- postgres.js encodes it as a jsonb string rather than parsing
               -- it, and the object check would reject that.
               fields = ${JSON.stringify(input.fields)}::text::jsonb,
               version = version + 1
         where id = ${input.representationId}
        returning id, object_id, kind, label, template_id, fields, mechanics, version
      `) as unknown as RepresentationRow[];

      const after = updated[0];
      if (!after) throw new Error("editRepresentation: representation vanished inside its own transaction");
      return ok(toRepresentation(after));
    });
  }

  async setClaim(input: SetClaimInput): Promise<WriteResult<Claim>> {
    return await this.#tx(async (tx) => {
      const target = input.objectValue ?? null;
      const type = target ? relationshipTypeFor(input.claimKind) : undefined;
      const claimKind = type?.key ?? input.claimKind;
      const equivalentKinds = type ? [type.key, type.label] : [claimKind];
      const projection = input.boardProjection;
      if (projection) {
        if (!target) return refused<Claim>("Only a semantic relationship can be shown on a Board.");
        if (!await this.#lockComposition(tx, projection.compositionId)) return missing<Claim>();
        const placements = await tx`select id, object_id, version from composition_items where id = ${projection.cardId} and composition_id = ${projection.compositionId} and lifecycle = 'active' for no key update`;
        const placement = placements[0];
        if (!placement || placement.object_id !== input.subjectId) return refused<Claim>("The source placement does not belong to this object.");
        if (placement.version !== projection.observedCardVersion) return conflict<Claim>([]);
        const other = await tx`select id from composition_items where composition_id = ${projection.compositionId} and object_id = ${target} and lifecycle = 'active'`;
        if (!other.length) return refused<Claim>("Both objects must be placed on this Board before drawing a semantic edge.");
      }

      /*
       * Both ends are locked, in ascending id order — the global rule for
       * `world_objects`, and the only thing standing between two overlapping
       * relationship assertions and a deadlock.
       *
       * The foreign key would catch an id that never existed. It would not
       * catch one that has been archived, nor one belonging to another world,
       * so both are checked here. A relationship crossing worlds is refused for
       * exactly the reason `referenceObjects` refuses a cross-world placement:
       * the seam belongs in the store, not in whichever caller happened to hold
       * both ids.
       */
      // Deduplicated before it is counted. A self-edge would otherwise lock one
      // row, count two, and be reported as `missing` — which would be a lie
      // about an object that is plainly there. It is refused by the database
      // constraint instead, because a caller sending one has a bug rather than
      // an outcome.
      const ids = [
        ...new Set(target === null ? [input.subjectId as string] : [input.subjectId as string, target as string])
      ].sort();

      const objects = (await tx`
        select id, world_id from world_objects
         where id = any(${ids}::uuid[]) and lifecycle = 'active'
         order by id
         for no key update
      `) as unknown as { id: string; world_id: string }[];

      if (objects.length !== ids.length) return missing<Claim>();
      if (new Set(objects.map((row) => row.world_id)).size > 1) return missing<Claim>();

      let relationshipId: string | null = target === null ? null : input.claimId as string;
      if (input.expectedClaim) {
        const observed = (await tx`
          select id, relationship_id, subject_id, claim_kind, object_value, truth_state, story_order, version from claims
           where id = ${input.expectedClaim.claimId} and lifecycle = 'active'
           for no key update
        `) as unknown as { id: string; relationship_id: string | null; subject_id: string; claim_kind: string; object_value: string | null; truth_state: string; story_order: string | number | null; version: number }[];
        const previous = observed[0];
        if (!previous) return missing<Claim>();
        // A claim observation still protects the subject and version. Predicate
        // edits are deliberate corrections: the old claim is archived below and
        // the replacement receives a fresh identity, preserving the relationship
        // history while allowing the sentence to be meaningfully repaired.
        if (previous.subject_id !== input.subjectId) return refused<Claim>("That assertion belongs to a different subject.");
        if (previous.version !== input.expectedClaim.version) return conflict<Claim>([]);
        if (input.expectedClaim.relationshipId && previous.relationship_id !== input.expectedClaim.relationshipId) return conflict<Claim>([]);
        if (previous.object_value !== null && (previous.truth_state === "ink" || previous.story_order !== null)) {
          return refused<Claim>(previous.truth_state === "ink"
            ? "This relationship is established. Review it before changing it."
            : "This historical relationship is anchored in story time and cannot be changed here.");
        }
        // A relationship correction keeps its semantic identity even though
        // the claim revision receives a new row id. Legacy non-relational
        // claims remain ordinary claims and never acquire one accidentally.
        relationshipId = target === null ? null : previous.relationship_id ?? input.claimId as string;
      }

      const story = input.story;

      // With no ordered story position, this is a correction: the GM is fixing what
      // they said, not recording that the world changed. Retire the current
      // claim of this kind rather than accumulating contradictions at the same
      // point in time. Provenance survives — the old row is archived, never
      // deleted.
      //
      // With an ordered story position, append. Mara's allegiance before the cathedral
      // and after it are two claims, both true.
      //
      // Plain attributes and registry-declared single-valued relationships
      // replace their standing value. Semantic relationships default to many,
      // so Event participants, Faction members, and multiple social ties can
      // accumulate without one endpoint silently deleting another.
      // Relative/unknown labels are preserved, but null order uses the same
      // correction policy in the client and store; a label cannot invent order.
      const shouldReplace = story?.order == null &&
        (target === null || relationshipCardinality(claimKind) === "one");
      if (shouldReplace) {
        const protectedStanding = (await tx`
          select id, truth_state, story_order
            from claims
           where subject_id = ${input.subjectId}
             and (case when ${Boolean(type)} then lower(claim_kind) else claim_kind end) = any(${equivalentKinds}::text[])
             and lifecycle = 'active'
             and object_value is not null
             and story_order is null
             and truth_state = 'ink'
           for no key update
        `) as unknown as { id: string; truth_state: string; story_order: string | number | null }[];
        const protectedOther = protectedStanding.some((row) => row.id !== input.expectedClaim?.claimId);
        if (protectedOther) {
          return refused<Claim>("This relationship is established. Review it before replacing it.");
        }
        await tx`
          update claims
             set lifecycle = 'archived', version = version + 1
           where subject_id = ${input.subjectId}
             and (case when ${Boolean(type)} then lower(claim_kind) else claim_kind end) = any(${equivalentKinds}::text[])
             and lifecycle = 'active'
             and story_order is null
        `;
      }

      // When the observed claim changes predicate, retire that exact row too.
      // This is intentionally inside the same transaction as the replacement
      // insert, so a predicate edit cannot leave two active identities for one
      // sentence or lose the old relationship without its replacement.
      if (input.expectedClaim) {
        await tx`
          update claims
             set lifecycle = 'archived', version = version + 1
           where id = ${input.expectedClaim.claimId}
             and lifecycle = 'active'
        `;
      }

      const inserted = (await tx`
        insert into claims (
          id, relationship_id, subject_id, claim_kind, value, object_value, truth_state,
          authored_by, provenance, recorded_at,
          story_order, story_precision, story_label,
          version, lifecycle
        )
        values (
          ${input.claimId}, ${relationshipId}::uuid, ${input.subjectId}, ${claimKind}, ${input.value},
          -- A relationship is this column and nothing else. Everything a claim
          -- already carries — truth, provenance, story position — applies to it
          -- unchanged, which is the reason it is not its own table.
          ${target}::uuid,
          -- A claim asserted by hand is not thereby established. Asserting is
          -- saying it; establishing is deciding it is so, and that is
          -- settleTruth and nothing else. No settling author is written here,
          -- which is what makes claims_ink_is_deliberate refuse this row if
          -- 'pencil' ever became 'ink' by accident.
          'pencil',
          -- Who asserted it, and how it arrived. Both are parameters because
          -- the Librarian may assert too — and "the Librarian inferred this"
          -- is the fact that keeps its contribution distinguishable from the
          -- GM's without making it a lesser kind of claim.
          ${input.author}, ${assertedBy(input.author)}, ${now()},
          ${story?.order ?? null}, ${story?.precision ?? "unknown"}, ${story?.label ?? null},
          1, 'active'
        )
        returning ${claimColumns(tx)}
      `) as unknown as ClaimRow[];

      const row = inserted[0];
      if (!row) throw new Error("setClaim: claim vanished inside its own transaction");
      if (projection && relationshipId) await tx`update composition_items set presentation = jsonb_set(presentation, '{semanticEdges}',
        coalesce(presentation->'semanticEdges', '[]'::jsonb) || jsonb_build_array(${relationshipId}::text)), version = version + 1 where id = ${projection.cardId}`;
      return ok(toClaim(row));
    });
  }

  async removeClaim(input: RemoveClaimInput): Promise<WriteResult<ClaimId>> {
    return await this.#tx(async (tx) => {
      const current = (await tx`
        select object_value, truth_state, story_order, version
          from claims
         where id = ${input.claimId} and lifecycle = 'active'
         for no key update
      `) as unknown as { object_value: string | null; truth_state: string; story_order: string | number | null; version: number }[];
      const claim = current[0];
      if (!claim) return missing<ClaimId>();
      if (claim.object_value !== null && (claim.truth_state === "ink" || claim.story_order !== null)) {
        return refused<ClaimId>(claim.truth_state === "ink"
          ? "This relationship is established. Review it before removing it."
          : "This historical relationship is anchored in story time and cannot be removed here.");
      }
      const updated = (await tx`
        update claims
           set lifecycle = 'archived', version = version + 1
         where id = ${input.claimId} and lifecycle = 'active'
           and (${input.observedVersion ?? null}::integer is null or version = ${input.observedVersion ?? null})
        returning id
      `) as unknown as { id: string }[];

      const row = updated[0];
      if (!row) return missing<ClaimId>();
      return ok(asClaimId(row.id));
    });
  }

  async endRelationship(input: EndRelationshipInput): Promise<WriteResult<ClaimId>> {
    const label = input.ended?.label?.trim() || null;
    if (label && label.length > 200) return refused<ClaimId>("Say when it ended in 200 characters or fewer.");
    return await this.#tx(async (tx) => {
      const claim = ((await tx`
        select subject_id, claim_kind, object_value, lifecycle, story_order, version from claims
         where id = ${input.claimId} and lifecycle in ('active', 'ended')
         for no key update
      `) as unknown as { subject_id: string; claim_kind: string; object_value: string | null; lifecycle: string; story_order: string | number | null; version: number }[])[0];
      if (!claim) return missing<ClaimId>();
      if (claim.object_value === null) return refused<ClaimId>("Only a relationship can end.");
      if (input.observedVersion != null && claim.version !== input.observedVersion) return conflict<ClaimId>([]);
      if (!input.ended && claim.lifecycle === "ended" && claim.story_order === null && relationshipCardinality(claim.claim_kind) === "one") {
        const type = relationshipTypeFor(claim.claim_kind);
        const kinds = type ? [type.key.toLowerCase(), type.label.toLowerCase()] : [claim.claim_kind.toLowerCase()];
        const standing = await tx`select 1 from claims where subject_id = ${claim.subject_id} and lifecycle = 'active' and story_order is null and lower(claim_kind) = any(${kinds}::text[]) limit 1`;
        if (standing.length) return refused<ClaimId>("Another relationship took its place. End that one first.");
      }
      await tx`
        update claims
           set lifecycle = ${input.ended ? "ended" : "active"}, ended_at = ${input.ended ? now() : null}, ended_label = ${label}, version = version + 1
         where id = ${input.claimId}`;
      return ok(asClaimId(input.claimId));
    });
  }

  // Truth ------------------------------------------------------------------

  /**
   * The only path in Relic that writes Ink.
   *
   * Everything else — capture, body edits, assertions, and whatever the
   * Librarian becomes — produces Pencil. That is not a convention this method
   * relies on: no other write names a settling author, and the database refuses
   * Ink without one. So the rule holds even against a write path that has
   * forgotten it exists.
   *
   * Locks in the global order: `world_objects` first, then `claims`. Nothing
   * else in this file locks claims, so there is no ordering to violate; stated
   * anyway because the next thing that touches them will need to know.
   */
  async settleTruth(input: SettleTruthInput): Promise<WriteResult<Settled>> {
    const wantsInk =
      input.maturity === "ink" || input.claims.some((claim) => claim.truth === "ink");

    // Refused before the transaction opens. Establishment is a GM act by
    // definition — the Librarian may assert, infer, and propose all it likes,
    // and none of that is deciding something is so. This is the invariant's
    // enforcement point, and it is deliberately not a database check: which
    // actors may establish is a judgment about actors, which will grow roles
    // and permissions, while the row-level rule stays "somebody deliberate".
    if (wantsInk && input.author !== "gm") {
      return refused<Settled>("Only the GM may establish. Ink is a deliberate act.");
    }

    const at = now();
    const claimIds = [...new Set(input.claims.map((claim) => claim.claimId as string))].sort();

    return await this.#tx(async (tx) => {
      const objects = (await tx`
        select id, maturity, settled_by, settled_at
          from world_objects
         where id = ${input.objectId} and lifecycle = 'active'
         for no key update
      `) as unknown as {
        id: string;
        maturity: string;
        settled_by: string | null;
        settled_at: string | Date | null;
      }[];

      const object = objects[0];
      if (!object) return missing<Settled>();

      let maturity = object.maturity as Maturity;
      let settled = toSettlement(object.settled_by, object.settled_at);

      /*
       * Everything is verified before anything is written — including the
       * object's maturity, which is why that write waits below rather than
       * happening here where it was read.
       *
       * A confirmed preview is one intent. Settling the object and then
       * refusing its claims would leave the world in a state nobody chose:
       * Mara established, her assertions untouched, and the GM told it failed.
       * Returning from inside a transaction commits, so a refusal that came
       * after a write would keep the write.
       */
      const claimRows = new Map<string, ClaimRow>();

      if (claimIds.length > 0) {
        const locked = (await tx`
          select ${claimColumns(tx)}
            from claims
           where id = any(${claimIds}::uuid[]) and lifecycle = 'active'
           order by id
           for no key update
        `) as unknown as ClaimRow[];

        for (const row of locked) claimRows.set(row.id, row);

        for (const wanted of input.claims) {
          const row = claimRows.get(wanted.claimId);
          if (!row) return missing<Settled>();
          // Sent ids are not trusted to belong to the subject. Without this, a
          // caller holding any claim id could establish assertions about an
          // object it never named — the same seam `referenceObjects` holds
          // between worlds, one level down.
          if (row.subject_id !== input.objectId) {
            return refused<Settled>("That assertion is about something else.");
          }
          if (row.version !== wanted.observedVersion) {
            return conflict<Settled>([]);
          }
        }
      }

      // Verified. From here on the transaction only writes.

      if (input.maturity !== null && input.maturity !== maturity) {
        // Unsettling is an act too, and it is recorded as one. Clearing the
        // author on the way back to Pencil would lose the fact that somebody
        // deliberately withdrew this, which is exactly the kind of thing a GM
        // returns to a world wanting to know.
        await tx`
          update world_objects
             set maturity = ${input.maturity},
                 settled_by = ${input.author},
                 settled_at = ${at},
                 version = version + 1
           where id = ${input.objectId}
        `;
        maturity = input.maturity;
        settled = { by: input.author, at };
      }

      const touched: Claim[] = [];

      for (const wanted of input.claims) {
        const before = claimRows.get(wanted.claimId)!;

        // A claim already at the truth being asked for is left alone. A preview
        // where three of six were already established should not bump three
        // versions and restamp three rulings for saying nothing new.
        if (before.truth_state === wanted.truth) {
          touched.push(toClaim(before));
          continue;
        }

        const updated = (await tx`
          update claims
             set truth_state = ${wanted.truth},
                 -- Recorded for every ruling, not only for Ink. Disputing
                 -- something and withdrawing it are deliberate acts, and the
                 -- question "why does Relic believe this" is asked just as
                 -- often about a claim that stopped being believed.
                 truth_by = ${input.author},
                 truth_at = ${at},
                 version = version + 1
           where id = ${wanted.claimId}
          returning ${claimColumns(tx)}
        `) as unknown as ClaimRow[];

        const row = updated[0];
        if (!row) throw new Error("settleTruth: claim vanished inside its own transaction");
        touched.push(toClaim(row));
      }

      return ok<Settled>({
        objectId: input.objectId,
        maturity,
        settled,
        claims: touched
      });
    });
  }

  /**
   * The world's index.
   *
   * Matches on names and on the captured text alike, because an object that has
   * not been deepened into anything has no name — and "that thing I wrote about
   * the harbour" has to be findable, or the index would only ever reach material
   * that had already been classified.
   *
   * Ranked rather than merely filtered: a GM typing "mara" means the person
   * called Mara, not the seventh Fragment that mentions her. An exact name beats
   * a prefix, a prefix beats a name containing it, and a name of any kind beats
   * a mention in prose. With no query at all this is a browse, so it orders by
   * name — an index reads alphabetically, not by whatever was touched last.
   *
   * Matching reaches every representation's label, not only the one a card
   * shows. An object that is both a Place called "The Quay" and a Faction called
   * "Quay Wardens" must be findable by either, or search would depend on which
   * way the object happened to be understood first.
   */
  async searchWorld(input: SearchWorldInput): Promise<readonly WorldEntry[]> {
    const sql = this.#sql;
    const limit = Math.min(Math.max(Math.trunc(input.limit ?? 12), 1), 100);
    const offset = Math.min(Math.max(Math.trunc(input.offset ?? 0), 0), 10_000);
    const query = input.query.trim();
    // The query is text. Escaping the wildcards is what keeps it text: a GM
    // searching for "%" is looking for a per-cent sign, not for everything.
    const escaped = query.replace(/[\\%_]/g, "\\$&");
    const like = `%${escaped}%`;
    const prefix = `${escaped}%`;

    const kinds = input.kinds ?? [];
    const named = kinds.filter((kind): kind is RepresentationKind => kind !== "unclassified");
    const loose = kinds.includes("unclassified");

    const rows = (await sql`
      select
        wo.id            as id,
        wo.maturity      as maturity,
        wo.lifecycle     as lifecycle,
        wo.created_at    as created_at,
        r.kind           as kind,
        coalesce(r.label, f.sheet->>'label') as label,
        k.kinds          as kinds,
        f.body           as body,
        coalesce(f.updated_at, wo.created_at) as updated_at,
        ci.id            as card_here,
        case
          when ${query === ""} then 4
          when lower(coalesce(r.label, f.sheet->>'label', '')) = lower(${query}) then 0
          when coalesce(r.label, f.sheet->>'label', '') ilike ${prefix} then 1
          when coalesce(r.label, f.sheet->>'label', '') ilike ${like} then 2
          when exists (
            select 1 from representations rl
             where rl.object_id = wo.id and rl.lifecycle = 'active'
               and coalesce(rl.label, '') ilike ${like}
          ) then 3
          else 4
        end as rank
      from world_objects wo
      left join fragments f on f.object_id = wo.id
      left join lateral (
        select kind, label
          from representations
         where object_id = wo.id and lifecycle = 'active'
         order by seq asc
         limit 1
      ) r on true
      left join lateral (
        select array_agg(kind order by seq) as kinds
          from representations
         where object_id = wo.id and lifecycle = 'active'
      ) k on true
      left join composition_items ci
        on ${input.compositionId ? sql`ci.composition_id = ${input.compositionId}` : sql`false`}
       and ci.object_id = wo.id
       and ci.lifecycle = 'active'
      where wo.world_id = ${input.worldId}
        ${
          input.include === "archived"
            ? sql`and wo.lifecycle = 'archived'`
            : input.include === "all"
              ? sql`and wo.lifecycle <> 'deleted'`
              : sql`and wo.lifecycle = 'active'`
        }
        ${input.excludeId ? sql`and wo.id <> ${input.excludeId}` : sql``}
        ${input.maturity ? sql`and wo.maturity = ${input.maturity}` : sql``}
        ${input.among ? sql`and wo.id = any(${[...input.among]}::uuid[])` : sql``}
        ${input.placedOn ? sql`and exists (
          select 1 from composition_items placed
           where placed.composition_id = ${input.placedOn} and placed.object_id = wo.id and placed.lifecycle = 'active'
        )` : sql``}
        ${
          kinds.length === 0
            ? sql``
            : loose && named.length > 0
              ? sql`and (k.kinds is null or k.kinds && ${named}::text[])`
              : loose
                ? sql`and k.kinds is null`
                : sql`and k.kinds && ${named}::text[]`
        }
        ${
          query === ""
            ? sql``
            : sql`and (
                coalesce(r.label, f.sheet->>'label', '') ilike ${like}
                or coalesce(f.body, '') ilike ${like}
                or exists (
                  select 1 from representations rl
                   where rl.object_id = wo.id and rl.lifecycle = 'active'
                     and coalesce(rl.label, '') ilike ${like}
                )
              )`
        }
      order by
        rank asc,
        ${(input.sort ?? (query === "" ? "name" : "recent")) === "name" ? sql`coalesce(r.label, f.sheet->>'label') asc nulls last` : sql`coalesce(f.updated_at, wo.created_at) desc`},
        wo.created_at desc,
        wo.id asc
      limit ${limit} offset ${offset}
    `) as unknown as WorldEntryRow[];

    return rows.map(toWorldEntry);
  }

  async objectCards(worldId: WorldId, objectIds: readonly WorldObjectId[]): Promise<readonly DeskCard[]> {
    const ids = [...new Set(objectIds)].slice(0, 100);
    if (ids.length === 0) return [];
    const rows = (await this.#sql`
      select wo.id as card_id, wo.id as object_id, 0 as x, 0 as y, 0 as width, 0 as height, 0 as z,
             null as presentation, 1 as card_version, f.body as body, f.sheet as sheet, wo.maturity as maturity,
             wo.settled_by as settled_by, wo.settled_at as settled_at, f.version as body_version,
             f.edited_by as edited_by, f.edited_at as edited_at, f.superseded_body as superseded_body
        from world_objects wo join fragments f on f.object_id = wo.id
       where wo.world_id = ${worldId} and wo.id = any(${ids}::uuid[]) and wo.lifecycle <> 'deleted'
    `) as unknown as CardRow[];
    const cards = new Map((await this.#hydrate(this.#sql, rows)).map((card) => [card.objectId, card]));
    return ids.flatMap((id) => cards.get(id) ?? []);
  }

  async threadTies(worldId: WorldId): Promise<readonly ThreadTie[]> {
    const rows = (await this.#sql`
      with live as (
        select o.id, coalesce((select array_agg(r.kind) from representations r where r.object_id = o.id and r.lifecycle = 'active'), '{}') as kinds
          from world_objects o where o.world_id = ${worldId} and o.lifecycle <> 'deleted'
      ), pair as (
        select c.subject_id as a, c.object_value as b from claims c join live on live.id = c.subject_id
         where c.lifecycle = 'active' and c.object_value is not null
        union
        select c.object_value, c.subject_id from claims c join live on live.id = c.subject_id
         where c.lifecycle = 'active' and c.object_value is not null
      ), direct as (
        select pair.a as thread, pair.b as object from pair join live on live.id = pair.a and 'thread' = any(live.kinds)
      ), through_events as (
        select direct.thread, pair.b as object from direct
          join live event on event.id = direct.object and 'event' = any(event.kinds)
          join pair on pair.a = event.id
          join live reached on reached.id = pair.b and not 'thread' = any(reached.kinds)
      ), planned as (
        select live.id as thread, member.id::uuid as object
          from story_items item
          cross join lateral jsonb_array_elements_text(case when jsonb_typeof(item.thread_ids) = 'array' then item.thread_ids else '[]'::jsonb end) along(id)
          cross join lateral jsonb_array_elements_text(case when jsonb_typeof(item.metadata->'participants') = 'array' then item.metadata->'participants' else '[]'::jsonb end) member(id)
          join live on live.id::text = along.id
         where item.world_id = ${worldId} and item.state <> 'retired' and member.id ~ '^[0-9a-f-]{36}$'
      )
      select tie.thread, tie.object from (select * from direct union select * from through_events union select * from planned) tie
        join live on live.id = tie.object
       where tie.thread <> tie.object
    `) as unknown as { thread: string; object: string }[];
    return rows.map((row) => ({ threadId: asWorldObjectId(row.thread), objectId: asWorldObjectId(row.object) }));
  }

  async countWorld(worldId: WorldId, include: SearchWorldInput["include"] = "active"): Promise<WorldCounts> {
    const sql = this.#sql;
    const rows = (await sql`
      select k.kind as kind, count(distinct wo.id)::int as total, grouping(k.kind)::int as whole
        from world_objects wo
        left join representations k on k.object_id = wo.id and k.lifecycle = 'active'
       where wo.world_id = ${worldId}
         ${include === "all" ? sql`and wo.lifecycle <> 'deleted'` : sql`and wo.lifecycle = ${include}`}
       group by grouping sets ((k.kind), ())
    `) as unknown as { kind: string | null; total: number; whole: number }[];
    return {
      all: rows.find((row) => row.whole === 1)?.total ?? 0,
      kinds: Object.fromEntries(rows.filter((row) => row.whole === 0).map((row) => [row.kind ?? "unclassified", row.total]))
    };
  }

  /**
   * The Librarian's conversation in this world, oldest first.
   *
   * `seq` rather than `said_at`, because an exchange writes both messages in one
   * transaction and their timestamps can be identical — ordering on the clock is
   * how an answer ends up printed above its question. The newest window is taken
   * with a descending limit and then reversed, so a long conversation costs the
   * same read as a short one.
   */
  async librarianHistory(
    worldId: WorldId,
    limit = 40,
    within?: { chat: string; after?: number }
  ): Promise<readonly LibrarianMessage[]> {
    const window = Math.min(Math.max(Math.trunc(limit), 1), 1000);

    const rows = (await this.#sql`
      select id, composition_id, role, body, sources, said_at,
             provider, model,
             tokens_input, tokens_cache_write, tokens_cache_read, tokens_output
        from public.librarian_messages
       where world_id = ${worldId}
         ${within ? this.#sql`and chat_id = ${within.chat} and seq > ${within.after ?? 0}` : this.#sql``}
       order by seq desc
       limit ${window}
    `) as unknown as LibrarianMessageRow[];

    return rows.reverse().map(toLibrarianMessage);
  }

  /**
   * What this world has spent on its Librarian, over its whole life.
   *
   * Grouped by model rather than summed flat, because pricing is per model and
   * a world may have been spoken to through more than one over time. Summing
   * first and pricing after would silently apply one world's last model's rate
   * to every token that came before it.
   *
   * Not scoped by the history window, deliberately. The transcript is read as
   * the most recent forty messages because that is what a prompt needs; spend
   * is a lifetime question and reading only the visible tail would answer a
   * different one — and answer it low, which is the wrong direction to be wrong
   * for somebody watching a limit.
   */
  async librarianSpend(worldId: WorldId): Promise<SpendTally> {
    const rows = (await this.#sql`
      select provider,
             model,
             count(*)                       as turns,
             sum(tokens_input)              as input,
             sum(tokens_cache_write)        as cache_write,
             sum(tokens_cache_read)         as cache_read,
             sum(tokens_output)             as output
        from public.librarian_messages
       where world_id = ${worldId}
         and provider is not null
       group by provider, model
       order by provider, model
    `) as unknown as {
      provider: string;
      model: string;
      // `count` and `sum` come back as numeric, which postgres.js hands over as
      // a string rather than risking precision it cannot promise.
      turns: string;
      input: string;
      cache_write: string;
      cache_read: string;
      output: string;
    }[];

    return {
      turns: rows.reduce((n, row) => n + Number(row.turns), 0),
      byModel: rows.map((row) => ({
        provider: row.provider,
        model: row.model,
        input: Number(row.input),
        cacheWrite: Number(row.cache_write),
        cacheRead: Number(row.cache_read),
        output: Number(row.output)
      }))
    };
  }

  async recordExchange(input: RecordExchangeInput): Promise<readonly LibrarianMessage[]> {
    const sql = this.#sql;

    // Two statements rather than one multi-row insert, because `returning` makes
    // no promise about row order and the order here is the conversation. The
    // transaction is what makes it one change set; the round trip is noise
    // beside the model call that just finished.
    return await this.#tx(async (tx) => {
      const [open] = input.chat
        ? await tx`select id from public.librarian_chats where id = ${input.chat.id} and world_id = ${input.worldId}`
        : await tx`select id from public.librarian_chats where world_id = ${input.worldId} and archived_at is null order by opened_at desc limit 1`;
      const chat = open ?? (await tx`insert into public.librarian_chats (world_id) values (${input.worldId}) returning id`)[0]!;
      await tx`
        update public.librarian_chats
           set spoke_at = now(), title = case when title = '' then ${(input.chat?.name ?? "").slice(0, 120)} else title end
         where id = ${chat.id}
      `;
      const said = async (
        role: "gm" | "librarian",
        body: string,
        sources: unknown,
        // Only the Librarian's half carries a cost; saying a thing to yourself
        // is free, and the database refuses a GM row that claims otherwise.
        spend: Spend | null
      ) =>
        (
          (await tx`
            insert into public.librarian_messages
              (world_id, chat_id, composition_id, role, body, sources,
               provider, model,
               tokens_input, tokens_cache_write, tokens_cache_read, tokens_output)
            values (
              ${input.worldId},
              ${chat.id},
              ${input.compositionId},
              ${role},
              ${body},
              ${sql.json(sources as postgres.JSONValue)},
              ${spend?.provider ?? null},
              ${spend?.model ?? null},
              ${spend?.input ?? null},
              ${spend?.cacheWrite ?? null},
              ${spend?.cacheRead ?? null},
              ${spend?.output ?? null}
            )
            returning id, composition_id, role, body, sources, said_at,
                      provider, model,
                      tokens_input, tokens_cache_write, tokens_cache_read, tokens_output
          `) as unknown as LibrarianMessageRow[]
        )[0]!;

      const ask = await said("gm", input.ask, [], null);
      const answer = await said("librarian", input.answer, input.sources, input.spend ?? null);
      return [ask, answer].map(toLibrarianMessage);
    });
  }
}
