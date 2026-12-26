import { firstBoard, linkedTo } from "@/lib/desk/first-board";
import { cardSheet, type Layout, type PicturePin } from "@/lib/world/model";
import { applyCollectionCommand, type CollectionCommand } from "@/lib/desk/collections";
import {
  asLibrarianMessageId,
  type LibrarianMessage,
  type Source,
  type Speaker
} from "@/lib/librarian/model";
import type { Spend, SpendTally } from "@/lib/librarian/spend";
import {
  emptyRichText,
  legacyDocument,
  narrativeBody,
  richText,
  validEntityDocument,
  validMechanicsProfile,
  type EntityBlock,
  type EntityDocument,
  type EntitySnapshot,
  type MechanicsProfile,
  type RichNode
} from "@/lib/world/entity-document";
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
  cardReading,
  asRelationshipId,
  asRepresentationId,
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
  BOARD_FACES,
  type BoardFace,
  type Lifecycle,
  type Link,
  type KindFilter,
  type Maturity,
  type ObjectRef,
  type Prep,
  type ProvenanceKind,
  type RelationshipId,
  captureLine,
  type FragmentSheet,
  type Representation,
  type RepresentationKind,
  type Session,
  type SessionId,
  type SessionState,
  type Settlement,
  type SpatialCollection,
  type SpatialState,
  type StoryPosition,
  type TruthState,
  type Workspace,
  type WorldCounts,
  type WorldEntry,
  type WorldId,
  type WorldObjectId
} from "@/lib/world/model";
import type { WorldColours } from "@/lib/world/world-colours";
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
  type CreateBoardInput,
  type SetPinInput,
  type CreateEntityInput,
  type CreateSessionInput,
  type DeskRepository,
  type EditBodyInput,
  type EditRepresentationInput,
  type EditSessionInput,
  type MoveCardsInput,
  type RecordExchangeInput,
  type ReferenceObjectsInput,
  type RemoveBeatInput,
  type RemoveCardsInput,
  type EndRelationshipInput,
  type RemoveClaimInput,
  type RenameWorldInput,
  type ReorderBeatsInput,
  type RepresentObjectInput,
  type SaveEntityDocumentInput,
  type SaveEntityIdentityInput,
  type SaveEntityMechanicsInput,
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
  type Settled,
  type SettleTruthInput,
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
 * In-memory implementation of `DeskRepository`.
 *
 * For Storybook (in the browser) and fixture seeding, where there is no
 * Postgres. `postgres-store.ts` is the reference: every method here mirrors its
 * verify-then-write order, its refusals, and its row ordering, and the schema's
 * constraints (see `supabase/migrations/`) are enforced by throwing, exactly as
 * the database would.
 *
 * Browser-safe: no node imports. Every method runs synchronously inside
 * `#tx`, so a method is atomic against every other one, and a throw restores
 * the state it started from — the in-memory analogue of a rolled-back
 * transaction. Returning normally commits, including `conflict` and `missing`.
 *
 * Rows are never mutated in place; an update replaces the row. That is what
 * makes the snapshot a cheap shallow copy of each table. Everything handed back
 * to a caller is a fresh deep copy, so a caller cannot reach store state.
 */

const AUTHORS = ["gm", "player", "librarian", "system"] as const;
const TRUTHS = ["ink", "pencil", "disputed"] as const;
const MATURITIES = ["pencil", "ink"] as const;
const KINDS = ["character", "place", "faction", "artifact", "event", "thread", "source", "note"] as const;
const PRECISIONS = ["exact", "day", "month", "year", "relative", "unknown"] as const;
const TINTS = ["paper", "sand", "sage", "slate", "rose"] as const;
const PG_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The stricter check `postgres-store` applies to rich-content references. */
const REFERENCE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IMAGE_PREFIX = /^!\[[^\]]*\]\([^\s)]+\)\s*/;

type WorldRow = Readonly<{ id: string; name: string | null; createdAt: string; colours?: WorldColours }>;

type ObjectRow = Readonly<{
  id: string;
  worldId: string;
  lifecycle: Lifecycle;
  maturity: Maturity;
  settledBy: AuthorKind | null;
  settledAt: string | null;
  version: number;
  createdAt: string;
  creationKind: ProvenanceKind;
  creationAuthor: AuthorKind;
}>;

type FragmentRow = Readonly<{
  id: string;
  objectId: string;
  body: string;
  version: number;
  updatedAt: string;
  editedBy: AuthorKind | null;
  editedAt: string | null;
  supersededBody: string | null;
  sheet?: FragmentSheet;
}>;

type CompositionRow = Readonly<{
  id: string;
  worldId: string;
  kind: CompositionKind;
  name: string | null;
  version: number;
  createdAt: string;
  seq: number;
  collections: unknown;
  spatialVersion: number;
  cardFace?: BoardFace;
  focusObjectId?: string;
}>;

type PinRow = Readonly<{ id: string; worldId: string; pictureId: string; targetId: string; x: number; y: number }>;

type ItemRow = Readonly<{
  id: string;
  compositionId: string;
  objectId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  z: number;
  version: number;
  lifecycle: Lifecycle;
  seq: number;
  presentation: Record<string, unknown>;
}>;

type RepresentationRow = Readonly<{
  id: string;
  objectId: string;
  kind: RepresentationKind;
  label: string | null;
  templateId: string | null;
  fields: Record<string, string | number>;
  mechanics: unknown;
  version: number;
  lifecycle: Lifecycle;
  createdAt: string;
  seq: number;
}>;

type ClaimRow = Readonly<{
  id: string;
  relationshipId: string | null;
  subjectId: string;
  claimKind: string;
  value: string;
  objectValue: string | null;
  truthState: TruthState;
  truthBy: AuthorKind | null;
  truthAt: string | null;
  authoredBy: AuthorKind;
  provenance: ProvenanceKind;
  recordedAt: string;
  storyOrder: number | null;
  storyPrecision: StoryPosition["precision"];
  storyLabel: string | null;
  version: number;
  lifecycle: Lifecycle | "ended";
  endedAt?: string | null;
  endedLabel?: string | null;
  seq: number;
}>;

type DocumentRow = Readonly<{
  objectId: string;
  document: unknown;
  version: number;
  updatedAt: string;
  updatedBy: AuthorKind;
}>;

type SessionRow = Readonly<{
  id: string;
  worldId: string;
  compositionId: string;
  number: number;
  title: string;
  intent: string | null;
  state: SessionState;
  readyAt: string | null;
  startedAt: string | null;
  endedAt: string | null;
  settlementConfirmedAt: string | null;
  version: number;
  createdAt: string;
  seq: number;
  currentSceneId: string | null;
  currentBeatId: string | null;
  recordingConsentAt: string | null;
}>;

type InstanceRow = Readonly<{
  id: string;
  sessionId: string;
  name: string;
  kind: InstanceKind;
  templateId: string | null;
  notes: string | null;
  createdAt: string;
  seq: number;
}>;

type EncounterRow = Readonly<{
  id: string;
  sessionId: string;
  sceneId: string | null;
  tracking: TrackingLevel;
  round: number;
  currentParticipantId: string | null;
  status: "active" | "ended";
  version: number;
  createdAt: string;
  seq: number;
}>;

type ParticipantRow = Readonly<{
  id: string;
  encounterId: string;
  objectId: string | null;
  instanceId: string | null;
  initiative: number | null;
  position: number;
  hpCurrent: number | null;
  hpMax: number | null;
  seq: number;
}>;

type RecordingRow = Readonly<{
  id: string;
  sessionId: string;
  startedAt: string;
  endedAt: string | null;
  seq: number;
}>;

type CaptureRow = Readonly<{
  id: string;
  sessionId: string;
  kind: CaptureKind;
  body: string;
  objectId: string | null;
  sceneId: string | null;
  elapsedMs: number;
  recordingId: string | null;
  recordingOffsetMs: number | null;
  capturedAt: string;
  seq: number;
}>;

type BeatRow = Readonly<{
  id: string;
  sessionId: string;
  sceneId: string | null;
  body: string;
  position: number;
  author: AuthorKind;
  lifecycle: Lifecycle;
  version: number;
  createdAt: string;
  seq: number;
  storyBeat?: string;
  reachedAt?: string;
}>;

type SceneRow = Readonly<{
  id: string;
  sessionId: string;
  title: string;
  purpose: string | null;
  placeId: string | null;
  position: number;
  lifecycle: Lifecycle;
  version: number;
  createdAt: string;
  seq: number;
}>;

type ContextRow = Readonly<{
  id: string;
  sessionId: string;
  objectId: string | null;
  compositionId: string | null;
  sectionId: string | null;
  relevance: string | null;
  position: number;
  seq: number;
}>;

type ChecklistRow = Readonly<{
  id: string;
  sessionId: string;
  body: string;
  done: boolean;
  inStage: boolean;
  position: number;
  version: number;
  seq: number;
}>;

type MessageRow = Readonly<{
  id: string;
  worldId: string;
  compositionId: string | null;
  role: "gm" | "librarian";
  body: string;
  sources: unknown;
  spend: Spend | null;
  saidAt: string;
  seq: number;
  chat: string | null;
}>;

type Tables = {
  worlds: Map<string, WorldRow>;
  objects: Map<string, ObjectRow>;
  /** Keyed by object id: `fragments.object_id` is unique. */
  fragments: Map<string, FragmentRow>;
  compositions: Map<string, CompositionRow>;
  items: Map<string, ItemRow>;
  pins: Map<string, PinRow>;
  representations: Map<string, RepresentationRow>;
  claims: Map<string, ClaimRow>;
  documents: Map<string, DocumentRow>;
  sessions: Map<string, SessionRow>;
  beats: Map<string, BeatRow>;
  /** Beat id to referenced object ids, in `seq` order. */
  beatRefs: Map<string, readonly string[]>;
  scenes: Map<string, SceneRow>;
  context: Map<string, ContextRow>;
  checklist: Map<string, ChecklistRow>;
  instances: Map<string, InstanceRow>;
  encounters: Map<string, EncounterRow>;
  participants: Map<string, ParticipantRow>;
  recordings: Map<string, RecordingRow>;
  captures: Map<string, CaptureRow>;
  messages: MessageRow[];
};

type CardJoin = Readonly<{ item: ItemRow; object: ObjectRow; fragment: FragmentRow }>;

const emptyTables = (): Tables => ({
  worlds: new Map(),
  objects: new Map(),
  fragments: new Map(),
  compositions: new Map(),
  items: new Map(),
  pins: new Map(),
  representations: new Map(),
  claims: new Map(),
  documents: new Map(),
  sessions: new Map(),
  beats: new Map(),
  beatRefs: new Map(),
  scenes: new Map(),
  context: new Map(),
  checklist: new Map(),
  instances: new Map(),
  encounters: new Map(),
  participants: new Map(),
  recordings: new Map(),
  captures: new Map(),
  messages: []
});

const copyTables = (tables: Tables): Tables => ({
  worlds: new Map(tables.worlds),
  objects: new Map(tables.objects),
  fragments: new Map(tables.fragments),
  compositions: new Map(tables.compositions),
  items: new Map(tables.items),
  pins: new Map(tables.pins),
  representations: new Map(tables.representations),
  claims: new Map(tables.claims),
  documents: new Map(tables.documents),
  sessions: new Map(tables.sessions),
  beats: new Map(tables.beats),
  beatRefs: new Map(tables.beatRefs),
  scenes: new Map(tables.scenes),
  context: new Map(tables.context),
  checklist: new Map(tables.checklist),
  instances: new Map(tables.instances),
  encounters: new Map(tables.encounters),
  participants: new Map(tables.participants),
  recordings: new Map(tables.recordings),
  captures: new Map(tables.captures),
  messages: [...tables.messages]
});

/** A deep copy of plain data, preserving `undefined` the way a returned JS value would. */
function clone<T>(value: T): T {
  if (Array.isArray(value)) return value.map(clone) as T;
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) out[key] = clone(entry);
    return out as T;
  }
  return value;
}

/** What a jsonb column holds after a round trip: no `undefined`, no functions. */
function json<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

/** Constraint and type failures, thrown the way Postgres reports them. */
function violation(constraint: string, table: string): never {
  throw new Error(`new row for relation "${table}" violates check constraint "${constraint}"`);
}

function duplicate(constraint: string): never {
  throw new Error(`duplicate key value violates unique constraint "${constraint}"`);
}

function foreignKey(constraint: string, table: string): never {
  throw new Error(`insert or update on table "${table}" violates foreign key constraint "${constraint}"`);
}

function uuid(value: unknown): string {
  if (typeof value !== "string" || !PG_UUID.test(value)) {
    throw new Error(`invalid input syntax for type uuid: "${String(value)}"`);
  }
  return value;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], constraint: string, table: string): T {
  if (!allowed.includes(value as T)) violation(constraint, table);
  return value as T;
}

/** `length(btrim(x))` — btrim strips spaces only. */
const btrimLength = (value: string): number => [...value.replace(/^ +| +$/g, "")].length;

const collator = new Intl.Collator("en-US");
/** en_US.UTF-8 text order, as the local database sorts. */
const text = (a: string, b: string): number => collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);

let lastMoment = 0;
/**
 * Strictly increasing wall-clock time. In memory, consecutive writes land in
 * the same millisecond; Postgres orders them by when they happened, and so
 * must this.
 */
function now(): string {
  const moment = Math.max(Date.now(), lastMoment + 1);
  lastMoment = moment;
  return new Date(moment).toISOString();
}

/**
 * A v4 UUID. `randomUUID` exists only in secure contexts, and Storybook may be
 * opened over plain http from another machine; `getRandomValues` exists in both.
 */
function randomId(): string {
  const crypto = globalThis.crypto;
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function toSettlement(by: AuthorKind | null, at: string | null): Settlement | null {
  if (by === null || at === null) return null;
  return { by, at };
}

function toAuthorship(by: AuthorKind | null, at: string | null, superseded: string | null): Authorship | null {
  if (by === null || at === null) return null;
  return { by, at, superseded };
}

function toRepresentation(row: RepresentationRow): Representation {
  return {
    id: asRepresentationId(row.id),
    objectId: asWorldObjectId(row.objectId),
    kind: row.kind,
    label: row.label,
    templateId: row.templateId ? asTemplateId(row.templateId) : null,
    fields: clone(row.fields ?? {}),
    ...(validMechanicsProfile(row.mechanics) ? { mechanics: clone(row.mechanics) } : {}),
    version: row.version
  };
}

function toClaim(row: ClaimRow): Claim {
  return {
    id: asClaimId(row.id),
    relationshipId: row.relationshipId === null ? null : asRelationshipId(row.relationshipId),
    subjectId: asWorldObjectId(row.subjectId),
    claimKind: row.claimKind,
    value: row.value,
    objectValue: row.objectValue === null ? null : asWorldObjectId(row.objectValue),
    truthState: row.truthState,
    provenance: { kind: row.provenance, authoredBy: row.authoredBy, recordedAt: row.recordedAt },
    settled: toSettlement(row.truthBy, row.truthAt),
    story: { order: row.storyOrder, precision: row.storyPrecision, label: row.storyLabel },
    version: row.version
  };
}

function toSession(row: SessionRow): Session {
  return {
    id: asSessionId(row.id),
    worldId: asWorldId(row.worldId),
    compositionId: asCompositionId(row.compositionId),
    number: row.number,
    title: row.title,
    intent: row.intent,
    state: row.state,
    readyAt: row.readyAt,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    settlementConfirmedAt: row.settlementConfirmedAt,
    version: row.version,
    createdAt: row.createdAt
  };
}

const INSTANCE_KINDS = ["npc", "creature", "summon", "hazard", "environment", "object", "custom"] as const;
const TRACKING = ["flow", "essentials"] as const;
const CAPTURE_KINDS = ["fragment", "mark", "roll"] as const;

function toInstance(row: InstanceRow, template: ObjectRef | null): SessionInstance {
  return { id: asInstanceId(row.id), sessionId: asSessionId(row.sessionId), name: row.name, kind: row.kind, template, notes: row.notes };
}

function toRecording(row: RecordingRow): Recording {
  return { id: asRecordingId(row.id), sessionId: asSessionId(row.sessionId), startedAt: row.startedAt, endedAt: row.endedAt };
}

function toCapture(row: CaptureRow, object: ObjectRef | null): Capture {
  return {
    id: asCaptureId(row.id),
    sessionId: asSessionId(row.sessionId),
    kind: row.kind,
    body: row.body,
    object,
    sceneId: row.sceneId ? asSceneId(row.sceneId) : null,
    elapsedMs: row.elapsedMs,
    recordingOffsetMs: row.recordingOffsetMs,
    capturedAt: row.capturedAt
  };
}

/** Milliseconds from `from` to `to`, never negative. */
const since = (from: string | null, to: string): number => (from === null ? 0 : Math.max(0, Date.parse(to) - Date.parse(from)));

/** An `integer` column: what Postgres would refuse to store. */
function integer(value: number | null, column: string): number | null {
  if (value !== null && !Number.isInteger(value)) throw new Error(`invalid input syntax for type integer: "${value}" (${column})`);
  return value;
}

function toBeat(row: BeatRow, refs: readonly ObjectRef[]): Beat {
  return {
    ...(row.storyBeat ? { storyBeat: row.storyBeat } : {}),
    ...(row.reachedAt ? { reachedAt: row.reachedAt } : {}),
    id: asBeatId(row.id),
    sessionId: asSessionId(row.sessionId),
    sceneId: row.sceneId === null ? null : asSceneId(row.sceneId),
    body: row.body,
    position: row.position,
    refs,
    author: row.author,
    version: row.version
  };
}

function toScene(row: SceneRow, place: ObjectRef | null): Scene {
  return {
    id: asSceneId(row.id),
    sessionId: asSessionId(row.sessionId),
    title: row.title,
    purpose: row.purpose,
    place,
    position: row.position,
    version: row.version
  };
}

function toContextEntry(row: ContextRow, target: ContextTarget): ContextEntry {
  return {
    id: asContextEntryId(row.id),
    sessionId: asSessionId(row.sessionId),
    target,
    relevance: row.relevance,
    position: row.position
  };
}

function toChecklistItem(row: ChecklistRow): ChecklistItem {
  return {
    id: asChecklistItemId(row.id),
    sessionId: asSessionId(row.sessionId),
    body: row.body,
    done: row.done,
    inStage: row.inStage,
    position: row.position,
    version: row.version
  };
}

/** The same ids, each once, with nothing missing and nothing extra. */
function sameSet(current: readonly string[], wanted: readonly string[]): boolean {
  const here = new Set(current);
  const asked = [...new Set(wanted)];
  return asked.length === here.size && asked.every(id => here.has(id));
}

function toLibrarianMessage(row: MessageRow): LibrarianMessage {
  return {
    id: asLibrarianMessageId(row.id),
    speaker: row.role as Speaker,
    body: row.body,
    sources: (Array.isArray(row.sources) ? clone(row.sources) : []) as readonly Source[],
    compositionId: row.compositionId === null ? null : asCompositionId(row.compositionId),
    spend: row.spend ? { ...row.spend } : null,
    saidAt: row.saidAt
  };
}

function objectRef(id: string, kind: RepresentationKind | null, label: string | null, body: string | null, image?: unknown): ObjectRef {
  const named = label?.trim() ?? "";
  const firstLine = captureLine(body);
  const picture = typeof image === "string" ? image.trim() : kind === null ? /^!\[[^\]]*\]\(([^\s)]+)\)/.exec(body ?? "")?.[1] ?? "" : "";
  return {
    objectId: asWorldObjectId(id),
    label: named !== "" ? named : firstLine !== "" ? firstLine : "Unnamed",
    kind,
    ...(picture ? { image: picture } : {})
  };
}

const toSnippet = (body: string | null): string => (body ?? "").replace(/\s+/g, " ").trim().slice(0, 220);

/** `claim_kind, story_order asc nulls first, seq asc` */
function outboundOrder(a: ClaimRow, b: ClaimRow): number {
  const kind = text(a.claimKind, b.claimKind);
  if (kind !== 0) return kind;
  if (a.storyOrder !== b.storyOrder) {
    if (a.storyOrder === null) return -1;
    if (b.storyOrder === null) return 1;
    return a.storyOrder - b.storyOrder;
  }
  return a.seq - b.seq;
}

/** `claim_kind, seq asc` */
const inboundOrder = (a: ClaimRow, b: ClaimRow): number => text(a.claimKind, b.claimKind) || a.seq - b.seq;

const bySeq = (a: { seq: number }, b: { seq: number }): number => a.seq - b.seq;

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

function checkPresentation(presentation: Record<string, unknown>): void {
  if ("tint" in presentation && presentation.tint !== null && !TINTS.includes(presentation.tint as CardTint)) {
    violation("composition_items_presentation_shape", "composition_items");
  }
}

function checkFields(fields: unknown): Record<string, string | number> {
  if (fields === null || typeof fields !== "object" || Array.isArray(fields)) {
    violation("representations_fields_check", "representations");
  }
  return json(fields as Record<string, string | number>);
}

function checkLabel(label: string | null): string | null {
  if (label !== null && (btrimLength(label) < 1 || btrimLength(label) > 200)) {
    violation("representations_label_check", "representations");
  }
  return label;
}

export class MemoryDeskRepository implements DeskRepository {
  #t: Tables = emptyTables();
  #seq = 0;

  /** An empty store: no worlds, no compositions. */
  static empty(): MemoryDeskRepository {
    return new MemoryDeskRepository();
  }

  /**
   * One semantic intent, one change set. `work` is synchronous, so nothing can
   * interleave with it; a throw puts every table back as it was.
   */
  #tx<T>(work: () => T): T {
    const saved = copyTables(this.#t);
    const seq = this.#seq;
    try {
      return clone(work());
    } catch (error) {
      this.#t = saved;
      this.#seq = seq;
      throw error;
    }
  }

  #next(): number {
    return ++this.#seq;
  }

  // Reads ---------------------------------------------------------------------

  /** `cardSelect`: an active placement of an active object that has a Fragment. */
  #join(item: ItemRow | undefined): CardJoin | null {
    if (!item || item.lifecycle !== "active") return null;
    const object = this.#t.objects.get(item.objectId);
    if (!object || object.lifecycle !== "active") return null;
    const fragment = this.#t.fragments.get(item.objectId);
    if (!fragment) return null;
    return { item, object, fragment };
  }

  #cardById(compositionId: string, cardId: string): CardJoin | null {
    const item = this.#t.items.get(cardId);
    if (!item || item.compositionId !== compositionId) return null;
    return this.#join(item);
  }

  #cardRows(compositionId: string): CardJoin[] {
    const joins: CardJoin[] = [];
    for (const item of this.#t.items.values()) {
      if (item.compositionId !== compositionId) continue;
      const join = this.#join(item);
      if (join) joins.push(join);
    }
    return joins.sort((a, b) => a.item.z - b.item.z || a.item.seq - b.item.seq);
  }

  #cardsOf(compositionId: string): DeskCard[] {
    return this.#hydrate(this.#cardRows(compositionId));
  }

  /** The earliest active representation: the way the object was first understood. */
  #firstRepresentation(objectId: string): RepresentationRow | null {
    let first: RepresentationRow | null = null;
    for (const row of this.#t.representations.values()) {
      if (row.objectId !== objectId || row.lifecycle !== "active") continue;
      if (!first || row.seq < first.seq) first = row;
    }
    return first;
  }

  #activeRepresentations(objectId: string): RepresentationRow[] {
    return [...this.#t.representations.values()]
      .filter(row => row.objectId === objectId && row.lifecycle === "active")
      .sort(bySeq);
  }

  /** `objectRefSelect`: what an object is called, `active` or merely `present`. */
  #ref(objectId: string, scope: "active" | "present" = "active"): ObjectRef | null {
    const object = this.#t.objects.get(objectId);
    if (!object) return null;
    if (scope === "active" ? object.lifecycle !== "active" : object.lifecycle === "deleted") return null;
    const representation = this.#firstRepresentation(objectId);
    const fragment = this.#t.fragments.get(objectId), sheet = representation ?? fragment?.sheet;
    return objectRef(object.id, representation?.kind ?? null, sheet?.label ?? null, fragment?.body ?? null, sheet?.fields?.image);
  }

  #claimsAbout(objectId: string): ClaimRow[] {
    return [...this.#t.claims.values()]
      .filter(row => row.subjectId === objectId && row.lifecycle === "active")
      .sort(outboundOrder);
  }

  #claimsPointingAt(objectId: string): ClaimRow[] {
    return [...this.#t.claims.values()]
      .filter(row => row.objectValue === objectId && row.lifecycle === "active")
      .sort(inboundOrder);
  }

  /** Relationships that ended, newest ending first. */
  #formerFor(objectId: string): { former?: readonly Link[] } {
    const rows = [...this.#t.claims.values()].filter(row => row.lifecycle === "ended").sort((a, b) => (b.endedAt ?? "").localeCompare(a.endedAt ?? "") || b.seq - a.seq);
    const former = this.#linksFor(rows.filter(row => row.subjectId === objectId), rows.filter(row => row.objectValue === objectId));
    return former.length ? { former } : {};
  }

  /**
   * Both halves of an object's neighbourhood, named from the object now. An end
   * that no longer resolves drops out; the claim survives.
   */
  #linksFor(outbound: readonly ClaimRow[], inbound: readonly ClaimRow[]): Link[] {
    const links: Link[] = [];
    const link = (row: ClaimRow, direction: "out" | "in", other: ObjectRef): Link => {
      const claim = toClaim(row);
      return {
        provenance: claim.provenance,
        story: claim.story,
        settled: claim.settled,
        claimId: claim.id,
        relationshipId: claim.relationshipId,
        claimKind: row.claimKind,
        direction,
        other,
        truthState: row.truthState,
        ...(row.endedAt ? { ended: { at: row.endedAt, label: row.endedLabel ?? null } } : {})
      };
    };
    for (const row of outbound) {
      if (row.objectValue === null) continue;
      const other = this.#ref(row.objectValue);
      if (other) links.push(link(row, "out", other));
    }
    for (const row of inbound) {
      const other = this.#ref(row.subjectId);
      if (other) links.push(link(row, "in", other));
    }
    return links;
  }

  #hydrate(joins: readonly CardJoin[]): DeskCard[] {
    return joins.map(({ item, object, fragment }) => {
      const outbound = this.#claimsAbout(object.id);
      const representation = this.#firstRepresentation(object.id);
      const raw = item.presentation ?? {};
      const tint = TINTS.includes(String(raw.tint) as CardTint) ? (String(raw.tint) as CardTint) : null;
      return {
        cardId: asCardId(item.id),
        objectId: asWorldObjectId(item.objectId),
        layout: { x: item.x, y: item.y, width: item.width, height: item.height },
        presentation: {
          tint,
          ...(cardReading(raw.reading) ? { reading: cardReading(raw.reading) } : {}),
          ...(Array.isArray(raw.semanticEdges)
            ? { semanticEdges: raw.semanticEdges.filter((id): id is string => typeof id === "string").map(asRelationshipId) }
            : {})
        },
        z: item.z,
        body: fragment.body,
        maturity: object.maturity,
        settled: toSettlement(object.settledBy, object.settledAt),
        written: toAuthorship(fragment.editedBy, fragment.editedAt, fragment.supersededBody),
        cardVersion: item.version,
        bodyVersion: fragment.version,
        ...(fragment.sheet ? { sheet: fragment.sheet } : {}),
        representation: representation ? toRepresentation(representation) : null,
        claims: outbound.map(toClaim),
        links: this.#linksFor(outbound, this.#claimsPointingAt(object.id)),
        ...this.#formerFor(object.id)
      };
    });
  }

  #hydrateOne(join: CardJoin): DeskCard {
    const [card] = this.#hydrate([join]);
    if (!card) throw new Error("hydrate: a card resolved to nothing");
    return card;
  }

  #entitySnapshot(worldId: string, objectId: string, document?: EntityDocument): EntitySnapshot | null {
    const object = this.#t.objects.get(objectId);
    if (!object || object.worldId !== worldId || object.lifecycle === "deleted") return null;
    const fragment = this.#t.fragments.get(objectId);
    if (!fragment) return null;
    const representation = this.#firstRepresentation(objectId);
    const outbound = this.#claimsAbout(objectId);
    const content = {
      objectId: asWorldObjectId(object.id),
      body: fragment.body,
      bodyVersion: fragment.version,
      ...(fragment.sheet ? { sheet: fragment.sheet } : {}),
      maturity: object.maturity,
      settled: toSettlement(object.settledBy, object.settledAt),
      written: toAuthorship(fragment.editedBy, fragment.editedAt, fragment.supersededBody),
      representation: representation ? toRepresentation(representation) : null,
      claims: outbound.map(toClaim),
      links: this.#linksFor(outbound, this.#claimsPointingAt(objectId)),
      ...this.#formerFor(objectId)
    };
    let resolved = document;
    if (!resolved) {
      const stored = this.#t.documents.get(objectId)?.document;
      resolved = validEntityDocument(stored) ? clone(stored) : legacyDocument(content);
    }
    return { worldId: asWorldId(worldId), lifecycle: object.lifecycle, ...content, document: resolved };
  }

  #validateEntityReferences(worldId: string, ids: readonly string[]): string | null {
    const unique = [...new Set(ids)];
    if (unique.some(id => !REFERENCE_UUID.test(id))) return "Entity references must use stable world-object ids.";
    const found = unique.filter(id => {
      const object = this.#t.objects.get(id);
      return object && object.worldId === worldId && object.lifecycle === "active";
    });
    if (found.length !== unique.length) return "Every referenced entity must be active and belong to this world.";
    return null;
  }

  #maxZ(compositionId: string): number {
    let top = 0;
    for (const item of this.#t.items.values()) {
      if (item.compositionId === compositionId && item.lifecycle === "active" && item.z > top) top = item.z;
    }
    return top;
  }

  #spatialOf(compositionId: string): SpatialState {
    const row = this.#t.compositions.get(compositionId);
    return {
      collections: clone((row?.collections ?? []) as SpatialCollection[]),
      version: row?.spatialVersion ?? 1
    };
  }

  #setSpatial(compositionId: string, collections: readonly SpatialCollection[], version: number): void {
    const row = this.#t.compositions.get(compositionId);
    if (!row) return;
    if (version <= 0) violation("compositions_spatial_version_check", "compositions");
    this.#t.compositions.set(compositionId, { ...row, collections: json(collections), spatialVersion: version });
  }

  #findDesk(worldId: string): string | null {
    for (const row of this.#t.compositions.values()) {
      if (row.worldId === worldId && row.kind === "desk") return row.id;
    }
    return null;
  }

  #ensureDesk(worldId: string): string {
    uuid(worldId);
    const found = this.#findDesk(worldId);
    if (found) return found;
    const moment = now();
    if (!this.#t.worlds.has(worldId)) this.#t.worlds.set(worldId, { id: worldId, name: "Untitled world", createdAt: moment });
    const id = randomId();
    this.#insertComposition({ id, worldId, kind: "desk", name: "Desk", createdAt: moment });
    return id;
  }

  // Inserts, with the schema's constraints -------------------------------------

  #insertComposition(row: { id: string; worldId: string; kind: CompositionKind; name: string | null; createdAt: string }): void {
    uuid(row.id);
    if (this.#t.compositions.has(row.id)) duplicate("compositions_pkey");
    if (!this.#t.worlds.has(row.worldId)) foreignKey("compositions_world_id_fkey", "compositions");
    oneOf(row.kind, ["desk", "board", "prep", "session"], "compositions_kind_check", "compositions");
    if (row.kind === "desk" && this.#findDesk(row.worldId)) duplicate("compositions_one_desk_per_world");
    this.#t.compositions.set(row.id, { ...row, version: 1, seq: this.#next(), collections: [], spatialVersion: 1 });
  }

  #insertObject(row: Omit<ObjectRow, "version" | "settledBy" | "settledAt" | "maturity">): void {
    uuid(row.id);
    if (this.#t.objects.has(row.id)) duplicate("world_objects_pkey");
    if (!this.#t.worlds.has(row.worldId)) foreignKey("world_objects_world_id_fkey", "world_objects");
    oneOf(row.creationAuthor, AUTHORS, "world_objects_creation_author_check", "world_objects");
    this.#t.objects.set(row.id, { ...row, maturity: "pencil", settledBy: null, settledAt: null, version: 1 });
  }

  #insertFragment(row: Omit<FragmentRow, "version" | "supersededBody">): void {
    if (this.#t.fragments.has(row.objectId)) duplicate("fragments_object_id_key");
    if (row.editedBy !== null) oneOf(row.editedBy, AUTHORS, "fragments_edited_by_check", "fragments");
    this.#t.fragments.set(row.objectId, { ...row, version: 1, supersededBody: null });
  }

  #insertRepresentation(row: { id: string; objectId: string; kind: RepresentationKind; label: string | null; createdAt: string }): RepresentationRow {
    uuid(row.id);
    oneOf(row.kind, KINDS, "representations_kind_check", "representations");
    checkLabel(row.label);
    if (this.#t.representations.has(row.id)) duplicate("representations_pkey");
    if (!this.#t.objects.has(row.objectId)) foreignKey("representations_object_id_fkey", "representations");
    for (const other of this.#t.representations.values()) {
      if (other.objectId === row.objectId && other.kind === row.kind) duplicate("representations_object_id_kind_key");
    }
    const inserted: RepresentationRow = {
      ...row,
      templateId: null,
      fields: {},
      mechanics: null,
      version: 1,
      lifecycle: "active",
      seq: this.#next()
    };
    this.#t.representations.set(row.id, inserted);
    return inserted;
  }

  #insertItem(row: { id: string; compositionId: string; objectId: string; x: number; y: number; width: number; height: number; z: number }): void {
    uuid(row.id);
    if (this.#t.items.has(row.id)) duplicate("composition_items_pkey");
    if (!this.#t.compositions.has(row.compositionId)) foreignKey("composition_items_composition_id_fkey", "composition_items");
    if (!this.#t.objects.has(row.objectId)) foreignKey("composition_items_object_id_fkey", "composition_items");
    for (const other of this.#t.items.values()) {
      if (other.compositionId === row.compositionId && other.objectId === row.objectId && other.lifecycle === "active") {
        duplicate("composition_items_one_active_reference");
      }
    }
    this.#t.items.set(row.id, { ...row, version: 1, lifecycle: "active", seq: this.#next(), presentation: {} });
  }

  #updateObject(id: string, patch: Partial<ObjectRow>): void {
    const row = this.#t.objects.get(id);
    if (!row) return;
    const next = { ...row, ...patch };
    oneOf(next.maturity, MATURITIES, "world_objects_maturity_check", "world_objects");
    if (next.settledBy !== null) oneOf(next.settledBy, AUTHORS, "world_objects_settled_by_check", "world_objects");
    if ((next.settledBy === null) !== (next.settledAt === null)) violation("world_objects_settlement_whole", "world_objects");
    if (next.maturity === "ink" && next.settledBy === null) violation("world_objects_ink_is_deliberate", "world_objects");
    this.#t.objects.set(id, next);
  }

  #updateItem(id: string, patch: Partial<ItemRow>): void {
    const row = this.#t.items.get(id);
    if (!row) return;
    const next = { ...row, ...patch };
    checkPresentation(next.presentation);
    this.#t.items.set(id, next);
  }

  #updateClaim(id: string, patch: Partial<ClaimRow>): ClaimRow | null {
    const row = this.#t.claims.get(id);
    if (!row) return null;
    const next = { ...row, ...patch };
    oneOf(next.truthState, TRUTHS, "claims_truth_state_check", "claims");
    if (next.truthBy !== null) oneOf(next.truthBy, AUTHORS, "claims_truth_by_check", "claims");
    if ((next.truthBy === null) !== (next.truthAt === null)) violation("claims_truth_settlement_whole", "claims");
    if (next.truthState === "ink" && next.truthBy === null) violation("claims_ink_is_deliberate", "claims");
    this.#t.claims.set(id, next);
    return next;
  }

  #updateFragment(objectId: string, body: string, scribe: AuthorKind | null, moment: string, superseded: string): void {
    const row = this.#t.fragments.get(objectId);
    if (!row) return;
    this.#t.fragments.set(objectId, {
      ...row,
      body,
      version: row.version + 1,
      updatedAt: moment,
      editedBy: scribe,
      editedAt: scribe === null ? null : moment,
      supersededBody: scribe === null ? null : superseded
    });
  }

  // The port ------------------------------------------------------------------

  async objectLifecycle(objectId: WorldObjectId): Promise<Lifecycle | null> {
    uuid(objectId);
    return this.#t.objects.get(objectId)?.lifecycle ?? null;
  }

  async openDesk(worldId: WorldId): Promise<DeskView> {
    return this.#tx(() => {
      const compositionId = this.#ensureDesk(worldId);
      return {
        worldId,
        compositionId: asCompositionId(compositionId),
        kind: "desk" as const,
        name: "Desk",
        cards: this.#cardsOf(compositionId),
        spatial: this.#spatialOf(compositionId),
        cardFace: this.#t.compositions.get(compositionId)?.cardFace ?? "editorial",
        pins: this.#pinsOf(worldId)
      };
    });
  }

  #boardName(row: CompositionRow): string | null {
    const inside = row.focusObjectId ? (this.#firstRepresentation(row.focusObjectId) ?? this.#t.fragments.get(row.focusObjectId)?.sheet)?.label?.trim() : "";
    return inside || row.name;
  }

  #pinsOf(worldId: string): PicturePin[] {
    return [...this.#t.pins.values()].filter(pin => pin.worldId === worldId).flatMap(({ id, pictureId, targetId, x, y }) => {
      const target = this.#ref(targetId, "present");
      return target ? [{ id, pictureId: asWorldObjectId(pictureId), target, x, y }] : [];
    });
  }

  async openBoardFor({ worldId, objectId }: { worldId: WorldId; objectId: WorldObjectId }): Promise<WriteResult<{ compositionId: CompositionId; created: boolean }>> {
    type Result = { compositionId: CompositionId; created: boolean };
    uuid(objectId);
    const [card] = await this.objectCards(worldId, [objectId]);
    return this.#tx(() => {
      if (!card) return missing<Result>();
      const found = [...this.#t.compositions.values()].find(row => row.focusObjectId === objectId);
      if (found) return ok({ compositionId: asCompositionId(found.id), created: false });
      const name = cardSheet(card).label?.trim();
      if (!name) return refused<Result>("Give this a name first. Its board is named after it.");
      const id = crypto.randomUUID(), board = firstBoard(linkedTo(objectId, card.links));
      this.#insertComposition({ id, worldId, kind: "board", name: name.slice(0, 120), createdAt: now() });
      let z = 0;
      const place = (target: string, layout: Layout) => { const cardId = crypto.randomUUID(); this.#insertItem({ id: cardId, compositionId: id, objectId: target, ...layout, z: ++z }); return asCardId(cardId); };
      place(objectId, board.centre);
      const collections = board.groups.map(group => ({ id: crypto.randomUUID(), title: group.title, cardIds: group.members.map(({ ref, layout }) => place(ref.objectId, layout)), collapsed: false }));
      this.#t.compositions.set(id, { ...this.#t.compositions.get(id)!, collections: json(collections), focusObjectId: objectId });
      return ok({ compositionId: asCompositionId(id), created: true });
    });
  }

  async setPin(input: SetPinInput): Promise<WriteResult<PicturePin>> {
    uuid(input.pinId);
    return this.#tx(() => {
      if (input.pictureId === input.targetId) return refused<PicturePin>("A picture can’t be pinned to itself.");
      for (const id of [input.pictureId, input.targetId]) {
        const object = this.#t.objects.get(uuid(id));
        if (!object || object.worldId !== input.worldId || object.lifecycle === "deleted") return missing<PicturePin>();
      }
      const held = [...this.#t.pins.values()].find(pin => pin.pictureId === input.pictureId && pin.targetId === input.targetId);
      const id = held?.id ?? input.pinId;
      this.#t.pins.set(id, { id, worldId: input.worldId, pictureId: input.pictureId, targetId: input.targetId, x: input.x, y: input.y });
      return ok(this.#pinsOf(input.worldId).find(pin => pin.id === id)!);
    });
  }

  async removePin({ worldId, pinId }: { worldId: WorldId; pinId: string }): Promise<WriteResult<string>> {
    return this.#tx(() => {
      if (this.#t.pins.get(uuid(pinId))?.worldId !== worldId) return missing<string>();
      this.#t.pins.delete(pinId);
      return ok(pinId);
    });
  }

  #workspace(worldId: WorldId): Workspace {
    const compositions = [...this.#t.compositions.values()]
      .filter(row => row.worldId === worldId)
      .sort((a, b) => (a.kind === "desk" ? 0 : 1) - (b.kind === "desk" ? 0 : 1) || a.seq - b.seq);
    const sessions = [...this.#t.sessions.values()]
      .filter(row => row.worldId === worldId)
      .sort((a, b) => b.seq - a.seq);
    return {
      worldId,
      name: this.#t.worlds.get(worldId)?.name ?? null,
      colours: this.#t.worlds.get(worldId)?.colours ?? null,
      compositions: compositions.map(row => ({
        compositionId: asCompositionId(row.id),
        kind: row.kind,
        name: this.#boardName(row) ?? "Untitled",
        ...(row.focusObjectId ? { focus: { objectId: asWorldObjectId(row.focusObjectId), kind: this.#firstRepresentation(row.focusObjectId)?.kind ?? null } } : {}),
        cardCount: [...this.#t.items.values()].filter(item =>
          item.compositionId === row.id &&
          item.lifecycle === "active" &&
          this.#t.objects.get(item.objectId)?.lifecycle === "active"
        ).length
      })),
      sessions: sessions.map(row => ({
        sessionId: asSessionId(row.id),
        compositionId: asCompositionId(row.compositionId),
        number: row.number,
        title: row.title,
        state: row.state,
        beatCount: [...this.#t.beats.values()].filter(beat => beat.sessionId === row.id && beat.lifecycle === "active").length
      }))
    };
  }

  async openWorld(worldId: WorldId): Promise<Workspace> {
    return this.#tx(() => {
      this.#ensureDesk(worldId);
      return this.#workspace(worldId);
    });
  }

  async renameWorld(input: RenameWorldInput): Promise<WriteResult<Workspace>> {
    const name = input.name.trim();
    const refusal = worldNameRefusal(name);
    if (refusal) return refused<Workspace>(refusal);
    return this.#tx(() => {
      this.#ensureDesk(input.worldId);
      const world = this.#t.worlds.get(input.worldId);
      if (world) this.#t.worlds.set(input.worldId, { ...world, name });
      return ok(this.#workspace(input.worldId));
    });
  }

  async openComposition(compositionId: CompositionId): Promise<DeskView | null> {
    uuid(compositionId);
    return this.#tx(() => {
      const row = this.#t.compositions.get(compositionId);
      if (!row) return null;
      return {
        worldId: asWorldId(row.worldId),
        compositionId,
        kind: row.kind,
        name: this.#boardName(row),
        cards: this.#cardsOf(compositionId),
        spatial: this.#spatialOf(compositionId),
        cardFace: row.cardFace ?? "editorial",
        pins: this.#pinsOf(row.worldId)
      };
    });
  }

  async setColours({ worldId, colours }: { worldId: WorldId; colours: WorldColours }): Promise<WorldColours> {
    return this.#tx(() => {
      const world = this.#t.worlds.get(worldId);
      if (world) this.#t.worlds.set(worldId, { ...world, colours });
      return colours;
    });
  }

  async setCardFace({ compositionId, face }: { compositionId: CompositionId; face: BoardFace }): Promise<BoardFace> {
    uuid(compositionId);
    return this.#tx(() => {
      oneOf(face, [...BOARD_FACES], "compositions_card_face_check", "compositions");
      const row = this.#t.compositions.get(compositionId);
      if (row) this.#t.compositions.set(compositionId, { ...row, cardFace: face });
      return face;
    });
  }

  async inspectObject(worldId: WorldId, objectId: WorldObjectId): Promise<DeskView | null> {
    uuid(worldId);
    uuid(objectId);
    return this.#tx(() => {
      const object = this.#t.objects.get(objectId);
      if (!object || object.worldId !== worldId || object.lifecycle !== "active") return null;
      const item = [...this.#t.items.values()]
        .filter(row =>
          row.objectId === objectId &&
          row.lifecycle === "active" &&
          this.#t.compositions.get(row.compositionId)?.worldId === worldId
        )
        .sort(bySeq)[0];
      if (!item) return null;
      const composition = this.#t.compositions.get(item.compositionId)!;
      const card = this.#cardById(item.compositionId, item.id);
      if (!card) return null;
      return {
        worldId,
        compositionId: asCompositionId(composition.id),
        kind: composition.kind,
        name: composition.name,
        cards: [this.#hydrateOne(card)]
      };
    });
  }

  async loadEntity(worldId: WorldId, objectId: WorldObjectId): Promise<EntitySnapshot | null> {
    uuid(worldId);
    uuid(objectId);
    return this.#tx(() => this.#entitySnapshot(worldId, objectId));
  }

  async createEntity(input: CreateEntityInput): Promise<WriteResult<EntitySnapshot>> {
    uuid(input.worldId);
    uuid(input.objectId);
    return this.#tx(() => {
      if (!this.#t.worlds.has(input.worldId)) return missing<EntitySnapshot>();
      const existing = this.#t.objects.get(input.objectId);
      if (existing) {
        if (existing.worldId !== input.worldId) return refused<EntitySnapshot>("That identity belongs to another world.");
        if (existing.lifecycle !== "active") return refused<EntitySnapshot>("That identity is not active.");
        const replay = this.#entitySnapshot(input.worldId, input.objectId);
        if (!replay) throw new Error("createEntity: existing identity has no Fragment");
        return ok(replay);
      }
      const moment = now();
      this.#insertObject({
        id: input.objectId,
        worldId: input.worldId,
        lifecycle: "active",
        createdAt: moment,
        creationKind: "gm_capture",
        creationAuthor: "gm"
      });
      this.#insertFragment({ id: randomId(), objectId: input.objectId, body: "", updatedAt: moment, editedBy: null, editedAt: null });
      if (input.kind) {
        this.#insertRepresentation({ id: randomId(), objectId: input.objectId, kind: input.kind, label: input.label ?? null, createdAt: moment });
      }
      const initial: EntityDocument = {
        schemaVersion: 1,
        version: 1,
        blocks: [{ id: `${input.objectId}:narrative`, kind: "text", role: "narrative", title: "Narrative", content: emptyRichText() }]
      };
      this.#t.documents.set(input.objectId, { objectId: input.objectId, document: json(initial), version: 1, updatedAt: moment, updatedBy: "gm" });
      const snapshot = this.#entitySnapshot(input.worldId, input.objectId, initial);
      if (!snapshot) throw new Error("createEntity: identity vanished inside its own transaction");
      return ok(snapshot);
    });
  }

  async saveEntityDocument(input: SaveEntityDocumentInput): Promise<WriteResult<EntitySnapshot>> {
    if (!validEntityDocument(input.document)) return refused<EntitySnapshot>("This document is not valid.");
    uuid(input.worldId);
    uuid(input.objectId);
    return this.#tx(() => {
      const object = this.#t.objects.get(input.objectId);
      const fragment = this.#t.fragments.get(input.objectId);
      if (!object || object.worldId !== input.worldId || !fragment || object.lifecycle !== "active") return missing<EntitySnapshot>();
      const referenceError = this.#validateEntityReferences(input.worldId, documentReferenceIds(input.document));
      if (referenceError) return refused<EntitySnapshot>(referenceError);
      const current = this.#t.documents.get(input.objectId)?.version ?? 0;
      if (current !== input.observedVersion) return conflict<EntitySnapshot>([]);
      const nextVersion = current + 1;
      const next: EntityDocument = json({ ...input.document, version: nextVersion });
      const body = `${IMAGE_PREFIX.exec(fragment.body)?.[0] ?? ""}${narrativeBody(next)}`;
      const scribe = input.author && input.author !== "gm" ? input.author : null;
      const moment = now();
      if (scribe !== null) oneOf(scribe, AUTHORS, "entity_documents_updated_by_check", "entity_documents");
      this.#t.documents.set(input.objectId, { objectId: input.objectId, document: next, version: nextVersion, updatedAt: moment, updatedBy: scribe ?? "gm" });
      if (body !== fragment.body) this.#updateFragment(input.objectId, body, scribe, moment, fragment.body);
      const snapshot = this.#entitySnapshot(input.worldId, input.objectId, next);
      if (!snapshot) throw new Error("saveEntityDocument: identity vanished inside its own transaction");
      return ok(snapshot);
    });
  }

  /** The representation an entity edit targets: the first active one of an active object in this world. */
  #entityRepresentation(worldId: string, objectId: string): RepresentationRow | null {
    const object = this.#t.objects.get(objectId);
    if (!object || object.worldId !== worldId || object.lifecycle !== "active") return null;
    return this.#firstRepresentation(objectId);
  }

  async saveEntityIdentity(input: SaveEntityIdentityInput): Promise<WriteResult<EntitySnapshot>> {
    uuid(input.worldId);
    uuid(input.objectId);
    return this.#tx(() => {
      const row = this.#entityRepresentation(input.worldId, input.objectId);
      const object = this.#t.objects.get(input.objectId), fragment = this.#t.fragments.get(input.objectId);
      // No type yet: what is written is kept on the fragment itself.
      if (!row && (!fragment || object?.worldId !== input.worldId || object.lifecycle !== "active")) return missing<EntitySnapshot>();
      const held = row ?? fragment?.sheet ?? { version: 1, fields: {} };
      if (held.version !== input.observedVersion) return conflict<EntitySnapshot>([]);
      const merged: Record<string, string | number> = { ...(held.fields ?? {}) };
      for (const [key, value] of Object.entries(input.fields)) {
        if (value === "") delete merged[key];
        else merged[key] = value;
      }
      if (row) this.#t.representations.set(row.id, { ...row, label: checkLabel(input.label), fields: checkFields(merged), version: row.version + 1 });
      else this.#t.fragments.set(input.objectId, { ...fragment!, sheet: { version: held.version + 1, label: checkLabel(input.label), fields: checkFields(merged) ?? {} }, updatedAt: now() });
      const snapshot = this.#entitySnapshot(input.worldId, input.objectId);
      if (!snapshot) throw new Error("saveEntityIdentity: identity vanished inside its own transaction");
      return ok(snapshot);
    });
  }

  async saveEntityMechanics(input: SaveEntityMechanicsInput): Promise<WriteResult<EntitySnapshot>> {
    if (!validMechanicsProfile(input.profile)) return refused<EntitySnapshot>("This mechanics profile is not valid.");
    uuid(input.worldId);
    uuid(input.objectId);
    return this.#tx(() => {
      const row = this.#entityRepresentation(input.worldId, input.objectId);
      if (!row) return missing<EntitySnapshot>();
      if (row.version !== input.observedVersion) return conflict<EntitySnapshot>([]);
      const referenceError = this.#validateEntityReferences(input.worldId, mechanicsReferenceIds(input.profile));
      if (referenceError) return refused<EntitySnapshot>(referenceError);
      const legacy: Record<string, string | number> = { ...(row.fields ?? {}) };
      for (const field of input.profile.fields) legacy[field.id] = field.value;
      this.#t.representations.set(row.id, { ...row, mechanics: json(input.profile), fields: checkFields(legacy), version: row.version + 1 });
      const snapshot = this.#entitySnapshot(input.worldId, input.objectId);
      if (!snapshot) throw new Error("saveEntityMechanics: identity vanished inside its own transaction");
      return ok(snapshot);
    });
  }

  async changeCollection(input: { compositionId: CompositionId; observedVersion: number; command: CollectionCommand }): Promise<WriteResult<SpatialState>> {
    uuid(input.compositionId);
    return this.#tx(() => {
      if (!this.#t.compositions.has(input.compositionId)) return missing<SpatialState>();
      const state = this.#spatialOf(input.compositionId);
      if (state.version !== input.observedVersion) return refused<SpatialState>("This board changed elsewhere. Reload to continue.");
      let next: SpatialState;
      try { next = applyCollectionCommand(state, input.command, this.#cardsOf(input.compositionId)); }
      catch (error) { return refused<SpatialState>(error instanceof Error ? error.message : "Couldn’t change that group."); }
      this.#setSpatial(input.compositionId, next.collections, next.version);
      return ok(next);
    });
  }

  async replaceSpatial(input: { compositionId: CompositionId; observedVersion: number; spatial: SpatialState }): Promise<WriteResult<SpatialState>> {
    uuid(input.compositionId);
    return this.#tx(() => {
      if (!this.#t.compositions.has(input.compositionId)) return missing<SpatialState>();
      const current = this.#spatialOf(input.compositionId);
      if (current.version !== input.observedVersion) return refused<SpatialState>("This board changed elsewhere. Reload to continue.");
      const cards = this.#cardsOf(input.compositionId);
      let next: SpatialState = { version: current.version, collections: [] };
      try {
        for (const collection of input.spatial.collections) {
          next = applyCollectionCommand(next, { kind: "create", id: collection.id, title: collection.title, cardIds: collection.cardIds, collapsed: collection.collapsed, anchor: collection.anchor }, cards);
        }
      } catch (error) {
        return refused<SpatialState>(error instanceof Error ? error.message : "Couldn’t restore that group.");
      }
      next = { version: current.version + 1, collections: next.collections };
      this.#setSpatial(input.compositionId, next.collections, next.version);
      return ok(next);
    });
  }

  async moveCollectionCards(input: MoveCardsInput & { observedSpatialVersion: number; command: CollectionCommand | null; spatial?: SpatialState }): Promise<WriteResult<{ cards: readonly DeskCard[]; spatial: SpatialState }>> {
    uuid(input.compositionId);
    return this.#tx(() => {
      type Result = { cards: readonly DeskCard[]; spatial: SpatialState };
      if (!this.#t.compositions.has(input.compositionId)) return missing<Result>();
      const current = this.#spatialOf(input.compositionId);
      if (current.version !== input.observedSpatialVersion) return refused<Result>("This board changed elsewhere. Reload to continue.");
      let spatial = current;
      let shiftedAnchor = false;
      try {
        const cards = this.#cardsOf(input.compositionId);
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
      } catch (error) {
        return refused<Result>(error instanceof Error ? error.message : "Couldn’t change that group.");
      }
      const moved = this.#moveCards(input);
      if (moved.state !== "ok") return moved as WriteResult<Result>;
      if (input.command || input.spatial || shiftedAnchor) this.#setSpatial(input.compositionId, spatial.collections, spatial.version);
      return ok<Result>({ cards: moved.data, spatial });
    });
  }

  async createBoard(input: CreateBoardInput): Promise<CompositionSummary> {
    uuid(input.worldId);
    return this.#tx(() => {
      if (!this.#t.worlds.has(input.worldId)) throw new Error("createBoard: world does not exist");
      this.#insertComposition({ id: input.compositionId, worldId: input.worldId, kind: "board", name: input.name, createdAt: now() });
      return { compositionId: input.compositionId, kind: "board" as const, name: input.name, cardCount: 0 };
    });
  }

  // Sessions and Prep ---------------------------------------------------------

  #refsFor(beatId: string): ObjectRef[] {
    return (this.#t.beatRefs.get(beatId) ?? []).flatMap(id => {
      const ref = this.#ref(id, "present");
      return ref ? [ref] : [];
    });
  }

  #activeScenes(sessionId: string): SceneRow[] {
    return [...this.#t.scenes.values()]
      .filter(row => row.sessionId === sessionId && row.lifecycle === "active")
      .sort((a, b) => a.position - b.position || a.seq - b.seq);
  }

  /** The whole running order: scene by scene, then the beats in no scene. */
  #beatsOf(sessionId: string): Beat[] {
    const order = new Map(this.#activeScenes(sessionId).map((scene, index) => [scene.id, index]));
    const rank = (row: BeatRow) => (row.sceneId === null ? Number.MAX_SAFE_INTEGER : order.get(row.sceneId) ?? Number.MAX_SAFE_INTEGER);
    return [...this.#t.beats.values()]
      .filter(row => row.sessionId === sessionId && row.lifecycle === "active")
      .sort((a, b) => rank(a) - rank(b) || a.position - b.position || a.seq - b.seq)
      .map(row => toBeat(row, this.#refsFor(row.id)));
  }

  #scenesOf(sessionId: string): Scene[] {
    return this.#activeScenes(sessionId).map(row => toScene(row, row.placeId ? this.#ref(row.placeId, "present") : null));
  }

  /** A Section on a composition's spatial state, by id. */
  #section(compositionId: string, sectionId: string): { title: string; cardIds: readonly string[] } | null {
    const collections = this.#t.compositions.get(compositionId)?.collections;
    if (!Array.isArray(collections)) return null;
    const found = collections.find(item => item !== null && typeof item === "object" && (item as { id?: unknown }).id === sectionId) as
      | { title?: unknown; cardIds?: unknown }
      | undefined;
    if (!found) return null;
    return {
      title: typeof found.title === "string" ? found.title : "Section",
      cardIds: Array.isArray(found.cardIds) ? found.cardIds.filter((id): id is string => typeof id === "string") : []
    };
  }

  #contextEntry(row: ContextRow): ContextEntry | null {
    if (row.objectId) {
      const object = this.#ref(row.objectId, "present");
      return object ? toContextEntry(row, { kind: "object", object }) : null;
    }
    if (!row.compositionId || !row.sectionId) return null;
    const section = this.#section(row.compositionId, row.sectionId);
    if (!section) return null;
    const members = section.cardIds.flatMap(cardId => {
      const item = this.#t.items.get(cardId);
      const ref = item && item.lifecycle === "active" ? this.#ref(item.objectId, "present") : null;
      return ref ? [ref] : [];
    });
    return toContextEntry(row, {
      kind: "section",
      compositionId: asCompositionId(row.compositionId),
      sectionId: row.sectionId,
      title: section.title,
      members
    });
  }

  #contextOf(sessionId: string): ContextEntry[] {
    return [...this.#t.context.values()]
      .filter(row => row.sessionId === sessionId)
      .sort((a, b) => a.position - b.position || a.seq - b.seq)
      .flatMap(row => {
        const entry = this.#contextEntry(row);
        return entry ? [entry] : [];
      });
  }

  #checklistOf(sessionId: string): ChecklistItem[] {
    return [...this.#t.checklist.values()]
      .filter(row => row.sessionId === sessionId)
      .sort((a, b) => a.position - b.position || a.seq - b.seq)
      .map(toChecklistItem);
  }

  #prepOf(row: SessionRow): Prep {
    const scenes = this.#scenesOf(row.id);
    const beats = this.#beatsOf(row.id);
    return {
      session: toSession(row),
      scenes,
      beats,
      context: this.#contextOf(row.id),
      checklist: this.#checklistOf(row.id),
      stage: this.#stageOf(row, scenes, beats)
    };
  }

  // Stage reads ---------------------------------------------------------------

  /** `#stageOf`: the position read through the plan, so a retired scene or beat is no position. */
  #stageOf(row: SessionRow, scenes: readonly Scene[], beats: readonly Beat[]): StageState {
    const encounter = [...this.#t.encounters.values()].find(item => item.sessionId === row.id && item.status === "active");
    return {
      sceneId: scenes.find(scene => scene.id === row.currentSceneId)?.id ?? null,
      beatId: beats.find(beat => beat.id === row.currentBeatId)?.id ?? null,
      encounter: encounter ? this.#encounterOf(encounter) : null,
      instances: [...this.#t.instances.values()].filter(item => item.sessionId === row.id).sort(bySeq).map(item => this.#instance(item)),
      captures: [...this.#t.captures.values()]
        .filter(item => item.sessionId === row.id)
        .sort((a, b) => b.seq - a.seq)
        .map(item => toCapture(item, item.objectId ? this.#ref(item.objectId, "present") : null)),
      consentAt: row.recordingConsentAt,
      recording: (() => {
        const active = this.#activeRecording(row.id);
        return active ? toRecording(active) : null;
      })()
    };
  }

  #instance(row: InstanceRow): SessionInstance {
    return toInstance(row, row.templateId ? this.#ref(row.templateId, "present") : null);
  }

  #activeRecording(sessionId: string): RecordingRow | null {
    return [...this.#t.recordings.values()].find(item => item.sessionId === sessionId && item.endedAt === null) ?? null;
  }

  /** In flow order; a participant whose object was deleted drops out of the read. */
  #encounterOf(row: EncounterRow): Encounter {
    const participants = [...this.#t.participants.values()]
      .filter(item => item.encounterId === row.id)
      .sort((a, b) => a.position - b.position || a.seq - b.seq)
      .flatMap((item): Participant[] => {
        const object = item.objectId ? this.#ref(item.objectId, "present") : null;
        const instanceRow = item.instanceId ? this.#t.instances.get(item.instanceId) : undefined;
        const subject: Participant["subject"] | null = object
          ? { kind: "object", object }
          : instanceRow ? { kind: "instance", instance: this.#instance(instanceRow) } : null;
        if (!subject) return [];
        return [{
          id: asParticipantId(item.id),
          subject,
          initiative: item.initiative,
          hp: item.hpCurrent === null || item.hpMax === null ? null : { current: item.hpCurrent, max: item.hpMax },
          position: item.position
        }];
      });
    return {
      id: asEncounterId(row.id),
      sessionId: asSessionId(row.sessionId),
      sceneId: row.sceneId ? asSceneId(row.sceneId) : null,
      flow: "ranked",
      tracking: row.tracking,
      round: row.round,
      current: row.currentParticipantId ? asParticipantId(row.currentParticipantId) : null,
      participants: flowOrder(participants),
      version: row.version
    };
  }

  /** A running encounter, or null. */
  #runningEncounter(encounterId: string): EncounterRow | null {
    uuid(encounterId);
    const row = this.#t.encounters.get(encounterId);
    return row && row.status === "active" ? row : null;
  }

  /** An active scene of this session. */
  #hasScene(sessionId: string, sceneId: string): boolean {
    uuid(sceneId);
    const scene = this.#t.scenes.get(sceneId);
    return !!scene && scene.sessionId === sessionId && scene.lifecycle === "active";
  }

  /** Every id is an object of `worldId` that has not been deleted. */
  #objectsInWorld(worldId: string, ids: readonly string[]): boolean {
    ids.forEach(uuid);
    return ids.every(id => {
      const row = this.#t.objects.get(id);
      return !!row && row.lifecycle !== "deleted" && row.worldId === worldId;
    });
  }

  async createSession(input: CreateSessionInput): Promise<WriteResult<Prep>> {
    uuid(input.worldId);
    return this.#tx(() => {
      if (!this.#t.worlds.has(input.worldId)) return missing<Prep>();
      this.#insertComposition({ id: input.compositionId, worldId: input.worldId, kind: "prep", name: input.title, createdAt: now() });
      uuid(input.sessionId);
      if (this.#t.sessions.has(input.sessionId)) duplicate("sessions_pkey");
      let last = 0;
      for (const other of this.#t.sessions.values()) {
        if (other.compositionId === input.compositionId) duplicate("sessions_composition_id_key");
        if (other.worldId === input.worldId && other.number > last) last = other.number;
      }
      const row: SessionRow = {
        id: input.sessionId,
        worldId: input.worldId,
        compositionId: input.compositionId,
        number: last + 1,
        title: input.title,
        intent: null,
        state: "planned",
        readyAt: null,
        startedAt: null,
        endedAt: null,
        settlementConfirmedAt: null,
        version: 1,
        createdAt: now(),
        seq: this.#next(),
        currentSceneId: null,
        currentBeatId: null,
        recordingConsentAt: null
      };
      this.#t.sessions.set(row.id, row);
      return ok({ session: toSession(row), scenes: [], beats: [], context: [], checklist: [], stage: EMPTY_STAGE });
    });
  }

  async openPrep(compositionId: CompositionId): Promise<Prep | null> {
    uuid(compositionId);
    return this.#tx(() => {
      const row = [...this.#t.sessions.values()].find(session => session.compositionId === compositionId);
      return row ? this.#prepOf(row) : null;
    });
  }

  async editSession(input: EditSessionInput): Promise<WriteResult<Session>> {
    uuid(input.sessionId);
    return this.#tx(() => {
      const row = this.#t.sessions.get(input.sessionId);
      if (!row) return missing<Session>();
      if (row.version !== input.observedVersion) return refused<Session>("this session was changed somewhere else");
      const after: SessionRow = { ...row, title: input.title, intent: input.intent, version: row.version + 1 };
      this.#t.sessions.set(row.id, after);
      const composition = this.#t.compositions.get(row.compositionId);
      if (composition) this.#t.compositions.set(composition.id, { ...composition, name: input.title, version: composition.version + 1 });
      return ok(toSession(after));
    });
  }

  async moveSession(input: MoveSessionInput): Promise<WriteResult<Session>> {
    uuid(input.sessionId);
    return this.#tx(() => {
      const row = this.#t.sessions.get(input.sessionId);
      if (!row) return missing<Session>();
      if (row.version !== input.observedVersion) return refused<Session>("this session was changed somewhere else");
      const refusal = moveRefusal(row, input.move, Date.now());
      if (refusal) return refused<Session>(refusal);
      const state = moveTarget(input.move);
      if (state === "in_play" && [...this.#t.sessions.values()].some(other => other.worldId === row.worldId && other.id !== row.id && other.state === "in_play")) {
        return refused<Session>("another session is already live");
      }
      // Play opens on the first prepared scene. The GM can move anywhere from there.
      const byPosition = (a: { position: number }, b: { position: number }) => a.position - b.position;
      const first = input.move === "start" && !row.currentSceneId && !row.currentBeatId
        ? [...this.#t.scenes.values()].filter(scene => scene.sessionId === row.id && scene.lifecycle === "active").sort(byPosition)[0] : undefined;
      const opening = first ? { currentSceneId: first.id, currentBeatId: [...this.#t.beats.values()].filter(beat => beat.sceneId === first.id && beat.lifecycle === "active").sort(byPosition)[0]?.id ?? null } : {};
      const after: SessionRow = { ...row, ...moveStamps(row, input.move, now()), ...opening, ...(input.move === "unstart" ? { currentSceneId: null, currentBeatId: null } : {}), state, version: row.version + 1 };
      this.#t.sessions.set(row.id, after);
      if (input.move === "start") this.#reach(after.currentBeatId);
      if (input.move === "unstart") for (const beat of [...this.#t.beats.values()]) if (beat.sessionId === row.id && beat.reachedAt) this.#t.beats.set(beat.id, { ...beat, reachedAt: undefined });
      // Leaving play finalizes recording (STG-015). Undo does not start it again.
      if (input.move === "end" || input.move === "unstart") {
        const recording = this.#activeRecording(row.id);
        if (recording) this.#t.recordings.set(recording.id, { ...recording, endedAt: after.endedAt ?? now() });
      }
      return ok(toSession(after));
    });
  }

  // Stage (SYS-11) ------------------------------------------------------------

  /** When the table first got to a beat. */
  #reach(beatId: string | null) {
    const beat = beatId ? this.#t.beats.get(beatId) : undefined;
    if (beat && !beat.reachedAt) this.#t.beats.set(beat.id, { ...beat, reachedAt: now() });
  }

  async setStagePosition(input: SetStagePositionInput): Promise<WriteResult<StagePosition>> {
    uuid(input.sessionId);
    return this.#tx(() => {
      const session = this.#t.sessions.get(input.sessionId);
      if (!session) return missing<StagePosition>();
      if (input.sceneId && !this.#hasScene(input.sessionId, input.sceneId)) return missing<StagePosition>();
      if (input.beatId) {
        uuid(input.beatId);
        const beat = this.#t.beats.get(input.beatId);
        if (!beat || beat.sessionId !== input.sessionId || beat.lifecycle !== "active") return missing<StagePosition>();
        if (input.sceneId && beat.sceneId !== input.sceneId) return missing<StagePosition>();
      }
      this.#t.sessions.set(session.id, { ...session, currentSceneId: input.sceneId, currentBeatId: input.beatId });
      this.#reach(input.beatId);
      return ok<StagePosition>({ sceneId: input.sceneId, beatId: input.beatId });
    });
  }

  async createInstance(input: CreateInstanceInput): Promise<WriteResult<SessionInstance>> {
    uuid(input.sessionId);
    return this.#tx(() => {
      const session = this.#t.sessions.get(input.sessionId);
      if (!session) return missing<SessionInstance>();
      if (input.templateId && !this.#objectsInWorld(session.worldId, [input.templateId])) return missing<SessionInstance>();
      const name = input.name.trim();
      if (name === "") return refused<SessionInstance>("an instance needs a name");
      uuid(input.instanceId);
      if (this.#t.instances.has(input.instanceId)) duplicate("session_instances_pkey");
      const row: InstanceRow = {
        id: input.instanceId,
        sessionId: input.sessionId,
        name,
        kind: oneOf(input.kind, INSTANCE_KINDS, "session_instances_kind_check", "session_instances"),
        templateId: input.templateId,
        notes: input.notes?.trim() || null,
        createdAt: now(),
        seq: this.#next()
      };
      this.#t.instances.set(row.id, row);
      return ok(this.#instance(row));
    });
  }

  async startEncounter(input: StartEncounterInput): Promise<WriteResult<Encounter>> {
    uuid(input.sessionId);
    return this.#tx(() => {
      const session = this.#t.sessions.get(input.sessionId);
      if (!session) return missing<Encounter>();
      if ([...this.#t.encounters.values()].some(item => item.sessionId === input.sessionId && item.status === "active")) {
        return refused<Encounter>("an encounter is already running");
      }
      if (input.sceneId && !this.#hasScene(input.sessionId, input.sceneId)) return missing<Encounter>();
      const objectIds = [...new Set(input.participants.flatMap(p => (p.subject.kind === "object" ? [p.subject.objectId as string] : [])))];
      if (!this.#objectsInWorld(session.worldId, objectIds)) return missing<Encounter>();
      for (const p of input.participants) {
        if (p.subject.kind !== "instance") continue;
        uuid(p.subject.instanceId);
        if (this.#t.instances.get(p.subject.instanceId)?.sessionId !== input.sessionId) return missing<Encounter>();
      }

      const joined = input.participants.map((p, position) => ({ id: p.participantId, initiative: p.initiative, position }));
      uuid(input.encounterId);
      if (this.#t.encounters.has(input.encounterId)) duplicate("session_encounters_pkey");
      const row: EncounterRow = {
        id: input.encounterId,
        sessionId: input.sessionId,
        sceneId: input.sceneId,
        tracking: oneOf(input.tracking, TRACKING, "session_encounters_tracking_check", "session_encounters"),
        round: 1,
        currentParticipantId: flowOrder(joined)[0]?.id ?? null,
        status: "active",
        version: 1,
        createdAt: now(),
        seq: this.#next()
      };
      this.#t.encounters.set(row.id, row);
      for (const [position, p] of input.participants.entries()) {
        uuid(p.participantId);
        if (this.#t.participants.has(p.participantId)) duplicate("encounter_participants_pkey");
        const hp = p.hp ? clampHp(p.hp.current, p.hp.max) : null;
        this.#t.participants.set(p.participantId, {
          id: p.participantId,
          encounterId: row.id,
          objectId: p.subject.kind === "object" ? p.subject.objectId : null,
          instanceId: p.subject.kind === "instance" ? p.subject.instanceId : null,
          initiative: integer(p.initiative, "initiative"),
          position,
          hpCurrent: hp?.current ?? null,
          hpMax: hp?.max ?? null,
          seq: this.#next()
        });
      }
      return ok(this.#encounterOf(row));
    });
  }

  async advanceEncounter(input: AdvanceEncounterInput): Promise<WriteResult<Encounter>> {
    return this.#tx(() => {
      const row = this.#runningEncounter(input.encounterId);
      if (!row) return missing<Encounter>();
      if (row.version !== input.observedVersion) return refused<Encounter>("this encounter was changed somewhere else");
      const turn = nextTurn(this.#encounterOf(row));
      const after: EncounterRow = { ...row, round: turn.round, currentParticipantId: turn.current, version: row.version + 1 };
      this.#t.encounters.set(row.id, after);
      return ok(this.#encounterOf(after));
    });
  }

  async setParticipant(input: SetParticipantInput): Promise<WriteResult<Encounter>> {
    uuid(input.participantId);
    return this.#tx(() => {
      const before = this.#t.participants.get(input.participantId);
      if (!before) return missing<Encounter>();
      const encounter = this.#runningEncounter(before.encounterId);
      if (!encounter) return missing<Encounter>();
      const hp = input.hp === undefined
        ? (before.hpCurrent === null || before.hpMax === null ? null : { current: before.hpCurrent, max: before.hpMax })
        : input.hp === null ? null : clampHp(input.hp.current, input.hp.max);
      this.#t.participants.set(before.id, {
        ...before,
        hpCurrent: hp?.current ?? null,
        hpMax: hp?.max ?? null,
        initiative: input.initiative === undefined ? before.initiative : integer(input.initiative, "initiative")
      });
      const after: EncounterRow = { ...encounter, version: encounter.version + 1 };
      this.#t.encounters.set(after.id, after);
      return ok(this.#encounterOf(after));
    });
  }

  async setEncounterTracking(input: SetEncounterTrackingInput): Promise<WriteResult<Encounter>> {
    return this.#tx(() => {
      const row = this.#runningEncounter(input.encounterId);
      if (!row) return missing<Encounter>();
      const tracking = oneOf(input.tracking, TRACKING, "session_encounters_tracking_check", "session_encounters");
      const after: EncounterRow = { ...row, tracking, version: row.version + 1 };
      this.#t.encounters.set(row.id, after);
      return ok(this.#encounterOf(after));
    });
  }

  async endEncounter(input: EndEncounterInput): Promise<WriteResult<EncounterId>> {
    return this.#tx(() => {
      const row = this.#runningEncounter(input.encounterId);
      if (!row) return missing<EncounterId>();
      this.#t.encounters.set(row.id, { ...row, status: "ended", version: row.version + 1 });
      return ok(asEncounterId(row.id));
    });
  }

  async capture(input: CaptureInput): Promise<WriteResult<Capture>> {
    const moment = now();
    uuid(input.sessionId);
    return this.#tx(() => {
      const session = this.#t.sessions.get(input.sessionId);
      if (!session) return missing<Capture>();
      if (session.state !== "in_play") return refused<Capture>("the session is not live");
      const body = input.body.trim();
      if (body === "") return refused<Capture>("a capture needs something written");
      if (input.sceneId && !this.#hasScene(input.sessionId, input.sceneId)) return missing<Capture>();
      const kind = oneOf(input.kind, CAPTURE_KINDS, "session_captures_kind_check", "session_captures");

      let objectId: string | null = null;
      let recording: RecordingRow | null = null;
      if (kind === "fragment") {
        if (!input.objectId) return refused<Capture>("a captured fragment needs an id");
        objectId = input.objectId;
        this.#insertObject({
          id: objectId,
          worldId: session.worldId,
          lifecycle: "active",
          createdAt: moment,
          creationKind: capturedBy(input.author ?? "gm"),
          creationAuthor: input.author ?? "gm"
        });
        this.#insertFragment({ id: randomId(), objectId, body, updatedAt: moment, editedBy: null, editedAt: null });
      } else if (kind === "mark") {
        recording = this.#activeRecording(input.sessionId);
        if (!recording) return refused<Capture>("Mark needs an active recording");
      }

      uuid(input.captureId);
      if (this.#t.captures.has(input.captureId)) duplicate("session_captures_pkey");
      const row: CaptureRow = {
        id: input.captureId,
        sessionId: input.sessionId,
        kind,
        body,
        objectId,
        sceneId: input.sceneId,
        elapsedMs: since(session.startedAt, moment),
        recordingId: recording?.id ?? null,
        recordingOffsetMs: recording ? since(recording.startedAt, moment) : null,
        capturedAt: moment,
        seq: this.#next()
      };
      this.#t.captures.set(row.id, row);
      return ok(toCapture(row, objectId ? this.#ref(objectId, "present") : null));
    });
  }

  async startRecording(input: StartRecordingInput): Promise<WriteResult<Recording>> {
    const moment = now();
    uuid(input.sessionId);
    return this.#tx(() => {
      const session = this.#t.sessions.get(input.sessionId);
      if (!session) return missing<Recording>();
      if (session.state !== "in_play") return refused<Recording>("the session is not live");
      if (this.#activeRecording(input.sessionId)) return refused<Recording>("already recording");
      if (session.recordingConsentAt === null) {
        if (input.consent !== true) return refused<Recording>("confirm the table consents to recording first");
        this.#t.sessions.set(session.id, { ...session, recordingConsentAt: moment });
      }
      uuid(input.recordingId);
      if (this.#t.recordings.has(input.recordingId)) duplicate("session_recordings_pkey");
      const row: RecordingRow = { id: input.recordingId, sessionId: input.sessionId, startedAt: moment, endedAt: null, seq: this.#next() };
      this.#t.recordings.set(row.id, row);
      return ok(toRecording(row));
    });
  }

  async stopRecording(input: StopRecordingInput): Promise<WriteResult<Recording>> {
    uuid(input.sessionId);
    return this.#tx(() => {
      if (!this.#t.sessions.has(input.sessionId)) return missing<Recording>();
      const active = this.#activeRecording(input.sessionId);
      if (!active) return missing<Recording>();
      const after: RecordingRow = { ...active, endedAt: now() };
      this.#t.recordings.set(after.id, after);
      return ok(toRecording(after));
    });
  }

  async setBeat(input: SetBeatInput): Promise<WriteResult<Beat>> {
    uuid(input.sessionId);
    return this.#tx(() => {
      const session = this.#t.sessions.get(input.sessionId);
      if (!session) return missing<Beat>();
      if (session.state === "played") return refused<Beat>("The session has ended. Review outcomes in Settlement.");

      const refs = [...new Set(input.refs as readonly string[])];
      if (!this.#objectsInWorld(session.worldId, refs)) return missing<Beat>();
      if (input.sceneId) {
        const scene = this.#t.scenes.get(input.sceneId);
        if (!scene || scene.sessionId !== input.sessionId || scene.lifecycle !== "active") return missing<Beat>();
      }

      uuid(input.beatId);
      const existing = this.#t.beats.get(input.beatId);
      const live = existing && existing.sessionId === input.sessionId && existing.lifecycle === "active" ? existing : undefined;
      const sceneId = input.sceneId === undefined ? live?.sceneId ?? null : input.sceneId;
      let tail = 0;
      for (const beat of this.#t.beats.values()) {
        if (beat.sessionId === input.sessionId && beat.lifecycle === "active" && beat.sceneId === sceneId && beat.position > tail) tail = beat.position;
      }
      const position = live && live.sceneId === sceneId ? live.position : tail + 1;

      const author = oneOf(input.author, AUTHORS, "session_beats_author_check", "session_beats");
      let row: BeatRow;
      if (existing) {
        // The conflict target matched but the guard did not: another session's
        // beat, or one that has been retired. Neither is ours to move.
        if (!live) return missing<Beat>();
        row = { ...live, sceneId, position, body: input.body, author, version: live.version + 1 };
      } else {
        row = {
          id: input.beatId,
          sessionId: input.sessionId,
          sceneId,
          body: input.body,
          position,
          author,
          lifecycle: "active",
          version: 1,
          createdAt: now(),
          seq: this.#next(),
          ...(input.storyBeat ? { storyBeat: input.storyBeat } : {})
        };
      }
      this.#t.beats.set(row.id, row);
      this.#t.beatRefs.set(row.id, refs);
      return ok(toBeat(row, this.#refsFor(row.id)));
    });
  }

  async removeBeat(input: RemoveBeatInput): Promise<WriteResult<BeatId>> {
    uuid(input.beatId);
    return this.#tx(() => {
      const row = this.#t.beats.get(input.beatId);
      if (!row || row.lifecycle !== "active") return missing<BeatId>();
      if (this.#t.sessions.get(row.sessionId)?.state === "played") return refused<BeatId>("The session has ended. Review outcomes in Settlement.");
      this.#t.beats.set(row.id, { ...row, lifecycle: "archived", version: row.version + 1 });
      return ok(asBeatId(row.id));
    });
  }

  async reorderBeats(input: ReorderBeatsInput): Promise<WriteResult<readonly Beat[]>> {
    uuid(input.sessionId);
    return this.#tx(() => {
      if (!this.#t.sessions.has(input.sessionId)) return missing<readonly Beat[]>();
      if (this.#t.sessions.get(input.sessionId)?.state === "played") return refused<readonly Beat[]>("The session has ended. Review outcomes in Settlement.");
      const sceneId = input.sceneId ?? null;
      const here = [...this.#t.beats.values()]
        .filter(row => row.sessionId === input.sessionId && row.lifecycle === "active" && row.sceneId === sceneId)
        .map(row => row.id);
      input.beatIds.forEach(uuid);
      if (!sameSet(here, input.beatIds)) return refused<readonly Beat[]>("that is not this session's running order");
      [...new Set(input.beatIds as readonly string[])].forEach((beatId, index) => {
        const row = this.#t.beats.get(beatId)!;
        this.#t.beats.set(beatId, { ...row, position: index + 1, version: row.version + 1 });
      });
      return ok<readonly Beat[]>(this.#beatsOf(input.sessionId));
    });
  }

  async setScene(input: SetSceneInput): Promise<WriteResult<Scene>> {
    uuid(input.sessionId);
    return this.#tx(() => {
      const session = this.#t.sessions.get(input.sessionId);
      if (!session) return missing<Scene>();
      if (session.state === "played") return refused<Scene>("The session has ended. Review outcomes in Settlement.");
      if (input.placeId && !this.#objectsInWorld(session.worldId, [input.placeId])) return missing<Scene>();
      uuid(input.sceneId);
      const existing = this.#t.scenes.get(input.sceneId);
      let row: SceneRow;
      if (existing) {
        if (existing.sessionId !== input.sessionId || existing.lifecycle !== "active") return missing<Scene>();
        row = { ...existing, title: input.title, purpose: input.purpose, placeId: input.placeId, version: existing.version + 1 };
      } else {
        const tail = this.#activeScenes(input.sessionId).reduce((top, scene) => Math.max(top, scene.position), 0);
        row = {
          id: input.sceneId,
          sessionId: input.sessionId,
          title: input.title,
          purpose: input.purpose,
          placeId: input.placeId,
          position: tail + 1,
          lifecycle: "active",
          version: 1,
          createdAt: now(),
          seq: this.#next()
        };
      }
      this.#t.scenes.set(row.id, row);
      return ok(toScene(row, row.placeId ? this.#ref(row.placeId, "present") : null));
    });
  }

  /** Retires a scene and its beats together: they were that scene's plan. */
  async removeScene(input: RemoveSceneInput): Promise<WriteResult<SceneId>> {
    uuid(input.sceneId);
    return this.#tx(() => {
      const row = this.#t.scenes.get(input.sceneId);
      if (!row || row.lifecycle !== "active") return missing<SceneId>();
      if (this.#t.sessions.get(row.sessionId)?.state === "played") return refused<SceneId>("The session has ended. Review outcomes in Settlement.");
      this.#t.scenes.set(row.id, { ...row, lifecycle: "archived", version: row.version + 1 });
      for (const beat of this.#t.beats.values()) {
        if (beat.sceneId === row.id && beat.lifecycle === "active") {
          this.#t.beats.set(beat.id, { ...beat, lifecycle: "archived", version: beat.version + 1 });
        }
      }
      return ok(asSceneId(row.id));
    });
  }

  async reorderScenes(input: ReorderScenesInput): Promise<WriteResult<readonly Scene[]>> {
    uuid(input.sessionId);
    return this.#tx(() => {
      if (!this.#t.sessions.has(input.sessionId)) return missing<readonly Scene[]>();
      if (this.#t.sessions.get(input.sessionId)?.state === "played") return refused<readonly Scene[]>("The session has ended. Review outcomes in Settlement.");
      input.sceneIds.forEach(uuid);
      if (!sameSet(this.#activeScenes(input.sessionId).map(row => row.id), input.sceneIds)) {
        return refused<readonly Scene[]>("that is not this session's scenes");
      }
      [...new Set(input.sceneIds as readonly string[])].forEach((sceneId, index) => {
        const row = this.#t.scenes.get(sceneId)!;
        this.#t.scenes.set(sceneId, { ...row, position: index + 1, version: row.version + 1 });
      });
      return ok<readonly Scene[]>(this.#scenesOf(input.sessionId));
    });
  }

  async setContextEntry(input: SetContextEntryInput): Promise<WriteResult<ContextEntry>> {
    uuid(input.sessionId);
    return this.#tx(() => {
      const session = this.#t.sessions.get(input.sessionId);
      if (!session) return missing<ContextEntry>();
      const target = input.target;
      if (target.kind === "object") {
        if (!this.#objectsInWorld(session.worldId, [target.objectId])) return missing<ContextEntry>();
      } else {
        uuid(target.compositionId);
        const composition = this.#t.compositions.get(target.compositionId);
        if (!composition || composition.worldId !== session.worldId) return missing<ContextEntry>();
        if (!this.#section(target.compositionId, target.sectionId)) return missing<ContextEntry>();
      }
      const objectId = target.kind === "object" ? target.objectId : null;
      const compositionId = target.kind === "section" ? target.compositionId : null;
      const sectionId = target.kind === "section" ? target.sectionId : null;

      uuid(input.entryId);
      const twin = [...this.#t.context.values()].find(row =>
        row.sessionId === input.sessionId && row.objectId === objectId && row.compositionId === compositionId && row.sectionId === sectionId
      );
      const mine = this.#t.context.get(input.entryId);
      let row: ContextRow;
      if (twin) {
        row = { ...twin, relevance: input.relevance };
      } else if (mine) {
        if (mine.sessionId !== input.sessionId) return missing<ContextEntry>();
        row = { ...mine, objectId, compositionId, sectionId, relevance: input.relevance };
      } else {
        const tail = [...this.#t.context.values()].filter(item => item.sessionId === input.sessionId).reduce((top, item) => Math.max(top, item.position), 0);
        row = { id: input.entryId, sessionId: input.sessionId, objectId, compositionId, sectionId, relevance: input.relevance, position: tail + 1, seq: this.#next() };
      }
      this.#t.context.set(row.id, row);
      const entry = this.#contextEntry(row);
      if (!entry) throw new Error("setContextEntry: entry vanished inside its own transaction");
      return ok(entry);
    });
  }

  async removeContextEntry(input: RemoveContextEntryInput): Promise<WriteResult<ContextEntryId>> {
    uuid(input.entryId);
    return this.#tx(() => {
      if (!this.#t.context.delete(input.entryId)) return missing<ContextEntryId>();
      return ok(asContextEntryId(input.entryId));
    });
  }

  async setChecklistItem(input: SetChecklistItemInput): Promise<WriteResult<ChecklistItem>> {
    uuid(input.sessionId);
    return this.#tx(() => {
      if (!this.#t.sessions.has(input.sessionId)) return missing<ChecklistItem>();
      uuid(input.itemId);
      const existing = this.#t.checklist.get(input.itemId);
      let row: ChecklistRow;
      if (existing) {
        if (existing.sessionId !== input.sessionId) return missing<ChecklistItem>();
        row = { ...existing, body: input.body, done: input.done, inStage: input.inStage, version: existing.version + 1 };
      } else {
        const tail = [...this.#t.checklist.values()].filter(item => item.sessionId === input.sessionId).reduce((top, item) => Math.max(top, item.position), 0);
        row = { id: input.itemId, sessionId: input.sessionId, body: input.body, done: input.done, inStage: input.inStage, position: tail + 1, version: 1, seq: this.#next() };
      }
      this.#t.checklist.set(row.id, row);
      return ok(toChecklistItem(row));
    });
  }

  async removeChecklistItem(input: RemoveChecklistItemInput): Promise<WriteResult<ChecklistItemId>> {
    uuid(input.itemId);
    return this.#tx(() => {
      if (!this.#t.checklist.delete(input.itemId)) return missing<ChecklistItemId>();
      return ok(asChecklistItemId(input.itemId));
    });
  }

  // Cards ---------------------------------------------------------------------

  async referenceObjects(input: ReferenceObjectsInput): Promise<WriteResult<readonly DeskCard[]>> {
    if (input.placements.length === 0) return ok([]);
    uuid(input.compositionId);
    return this.#tx(() => {
      const composition = this.#t.compositions.get(input.compositionId);
      if (!composition) return missing<readonly DeskCard[]>();
      input.placements.forEach(placement => uuid(placement.objectId));
      for (const placement of input.placements) {
        const object = this.#t.objects.get(placement.objectId);
        if (!object || object.worldId !== composition.worldId) return missing<readonly DeskCard[]>();
      }

      let z = this.#maxZ(input.compositionId);
      const placed: DeskCard[] = [];
      for (const placement of input.placements) {
        const object = this.#t.objects.get(placement.objectId)!;
        if (object.lifecycle === "deleted") continue;

        const existing = [...this.#t.items.values()]
          .filter(item => item.compositionId === input.compositionId && item.objectId === placement.objectId)
          .map(item => this.#join(item))
          .find((join): join is CardJoin => join !== null);
        if (existing) {
          placed.push(this.#hydrateOne(existing));
          continue;
        }

        this.#insertItem({
          id: placement.cardId,
          compositionId: input.compositionId,
          objectId: placement.objectId,
          x: placement.layout.x,
          y: placement.layout.y,
          width: placement.layout.width,
          height: placement.layout.height,
          z: ++z
        });
        if (object.lifecycle === "archived") this.#updateObject(object.id, { lifecycle: "active", version: object.version + 1 });

        const row = this.#cardById(input.compositionId, placement.cardId);
        if (!row) throw new Error("referenceObjects: card vanished inside its own transaction");
        placed.push(this.#hydrateOne(row));
      }
      return ok<readonly DeskCard[]>(placed);
    });
  }

  async captureCard(input: CaptureCardInput): Promise<WriteResult<DeskCard>> {
    const moment = now();
    uuid(input.compositionId);
    return this.#tx(() => {
      const composition = this.#t.compositions.get(input.compositionId);
      if (!composition) return missing<DeskCard>();
      const author = oneOf(input.author, AUTHORS, "world_objects_creation_author_check", "world_objects");
      this.#insertObject({
        id: input.objectId,
        worldId: composition.worldId,
        lifecycle: "active",
        createdAt: moment,
        creationKind: capturedBy(author),
        creationAuthor: author
      });
      const scribe = author === "gm" ? null : author;
      this.#insertFragment({
        id: randomId(),
        objectId: input.objectId,
        body: input.body,
        updatedAt: moment,
        editedBy: scribe,
        editedAt: scribe === null ? null : moment
      });
      if (input.initialRepresentation) {
        this.#insertRepresentation({
          id: input.initialRepresentation.representationId,
          objectId: input.objectId,
          kind: input.initialRepresentation.kind,
          label: input.initialRepresentation.label,
          createdAt: moment
        });
      }
      this.#insertItem({
        id: input.cardId,
        compositionId: input.compositionId,
        objectId: input.objectId,
        x: input.layout.x,
        y: input.layout.y,
        width: input.layout.width,
        height: input.layout.height,
        z: this.#maxZ(input.compositionId) + 1
      });
      const row = this.#cardById(input.compositionId, input.cardId);
      if (!row) throw new Error("captureCard: card vanished inside its own transaction");
      return ok(this.#hydrateOne(row));
    });
  }

  async editCardBody(input: EditBodyInput): Promise<WriteResult<DeskCard>> {
    uuid(input.compositionId);
    uuid(input.cardId);
    return this.#tx(() => {
      const row = this.#cardById(input.compositionId, input.cardId);
      if (!row) return missing<DeskCard>();
      if (row.fragment.version !== input.observedBodyVersion) return conflict<DeskCard>(this.#cardsOf(input.compositionId));

      const objectId = row.object.id;
      const stored = this.#t.documents.get(objectId);
      const parsed = validEntityDocument(stored?.document) ? (stored!.document as EntityDocument) : null;
      let nextDocument: EntityDocument | null = null;
      if (parsed) {
        const narrative = richText(input.body.replace(IMAGE_PREFIX, ""));
        let replaced = false;
        const blocks = parsed.blocks.map((block): EntityBlock => {
          if (!replaced && block.kind === "text" && block.role === "narrative") {
            replaced = true;
            return { ...block, content: narrative };
          }
          return block;
        });
        nextDocument = json({
          ...parsed,
          version: parsed.version + 1,
          blocks: replaced ? blocks : [{ id: `${objectId}:narrative`, kind: "text", role: "narrative", title: "Narrative", content: narrative }, ...blocks]
        });
      }

      const scribe = input.author === "gm" ? null : oneOf(input.author, AUTHORS, "fragments_edited_by_check", "fragments");
      const moment = now();
      const nextBody = nextDocument
        ? `${IMAGE_PREFIX.exec(row.fragment.body)?.[0] ?? ""}${narrativeBody(nextDocument)}`
        : input.body;
      this.#updateFragment(objectId, nextBody, scribe, moment, row.fragment.body);
      if (nextDocument && stored) {
        this.#t.documents.set(objectId, {
          ...stored,
          document: nextDocument,
          version: nextDocument.version,
          updatedAt: moment,
          updatedBy: input.author === "gm" ? "gm" : input.author
        });
      }

      const after = this.#cardById(input.compositionId, input.cardId);
      if (!after) throw new Error("editCardBody: card vanished inside its own transaction");
      return ok(this.#hydrateOne(after));
    });
  }

  async moveCards(input: MoveCardsInput): Promise<WriteResult<readonly DeskCard[]>> {
    if (input.moves.length === 0) return ok([]);
    return this.#tx(() => this.#moveCards(input));
  }

  #moveCards(input: MoveCardsInput): WriteResult<readonly DeskCard[]> {
    if (new Set(input.moves.map(move => move.cardId)).size !== input.moves.length) {
      return refused<readonly DeskCard[]>("A placement may appear only once in a move.");
    }
    input.moves.forEach(move => uuid(move.cardId));
    uuid(input.compositionId);

    const rows = new Map<string, CardJoin>();
    for (const move of input.moves) {
      const row = this.#cardById(input.compositionId, move.cardId);
      if (row) rows.set(move.cardId, row);
    }

    let stale = false;
    for (const move of input.moves) {
      const row = rows.get(move.cardId);
      if (!row) return missing<readonly DeskCard[]>();
      if (row.item.version !== move.observedCardVersion) stale = true;
    }
    if (stale) return conflict<readonly DeskCard[]>(this.#cardsOf(input.compositionId));

    let z = input.bringToFront ? this.#maxZ(input.compositionId) : 0;
    for (const move of input.moves) {
      const before = rows.get(move.cardId)!.item;
      const current = this.#t.items.get(move.cardId)!;
      this.#updateItem(move.cardId, {
        x: move.x,
        y: move.y,
        width: move.width ?? before.width,
        height: move.height ?? before.height,
        z: input.bringToFront ? ++z : move.z ?? before.z,
        presentation: { ...current.presentation, ...(move.tint === undefined ? {} : { tint: move.tint }), ...(move.reading ? { reading: move.reading } : {}) },
        version: current.version + 1
      });
    }

    const moved: DeskCard[] = [];
    for (const move of input.moves) {
      const row = this.#cardById(input.compositionId, move.cardId);
      if (row) moved.push(this.#hydrateOne(row));
    }
    return ok<readonly DeskCard[]>(moved);
  }

  async setRelationshipVisibility(input: { compositionId: CompositionId; cardId: CardId; relationshipId: RelationshipId; visible: boolean; observedCardVersion: number }): Promise<WriteResult<DeskCard>> {
    uuid(input.compositionId);
    return this.#tx(() => {
      if (!this.#t.compositions.has(input.compositionId)) return missing<DeskCard>();
      uuid(input.cardId);
      const item = this.#t.items.get(input.cardId);
      if (!item || item.compositionId !== input.compositionId || item.lifecycle !== "active") return missing<DeskCard>();
      if (item.version !== input.observedCardVersion) return conflict<DeskCard>([]);
      uuid(input.relationshipId);
      const related = [...this.#t.claims.values()].some(claim =>
        claim.relationshipId === input.relationshipId &&
        claim.lifecycle === "active" &&
        (claim.subjectId === item.objectId || claim.objectValue === item.objectId)
      );
      if (input.visible && !related) return refused<DeskCard>("This relationship is unavailable from this object.");
      const existing = Array.isArray(item.presentation.semanticEdges) ? item.presentation.semanticEdges as unknown[] : [];
      const kept = [...new Set(existing.filter(value => value !== input.relationshipId))];
      const edges = input.visible ? [...kept, input.relationshipId] : kept;
      this.#updateItem(item.id, { presentation: { ...item.presentation, semanticEdges: edges }, version: item.version + 1 });
      const after = this.#cardById(input.compositionId, input.cardId);
      return after ? ok(this.#hydrateOne(after)) : missing<DeskCard>();
    });
  }

  async removeCards(input: RemoveCardsInput): Promise<WriteResult<readonly CardId[]>> {
    if (input.cardIds.length === 0) return ok([]);
    const ids = [...new Set(input.cardIds)].sort();
    uuid(input.compositionId);
    return this.#tx(() => {
      if (!this.#t.compositions.has(input.compositionId)) return missing<readonly CardId[]>();
      const removed: CardId[] = [];
      for (const cardId of ids) {
        uuid(cardId);
        const row = this.#cardById(input.compositionId, cardId);
        if (!row) continue;
        this.#updateItem(cardId, { lifecycle: "deleted", version: row.item.version + 1 });
        removed.push(asCardId(cardId));
        const remaining = [...this.#t.items.values()].some(item => item.objectId === row.object.id && item.lifecycle === "active");
        if (!remaining) {
          const object = this.#t.objects.get(row.object.id)!;
          this.#updateObject(object.id, { lifecycle: "archived", version: object.version + 1 });
        }
      }
      const spatial = this.#spatialOf(input.compositionId);
      const removedSet = new Set<string>(removed);
      const collections = spatial.collections
        .map(collection => ({ ...collection, cardIds: collection.cardIds.filter(id => !removedSet.has(id)) }))
        .filter(collection => collection.cardIds.length > 0);
      if (JSON.stringify(collections) !== JSON.stringify(spatial.collections)) {
        this.#setSpatial(input.compositionId, collections, spatial.version + 1);
      }
      return ok<readonly CardId[]>(removed);
    });
  }

  // Representations and claims ------------------------------------------------

  async representObject(input: RepresentObjectInput): Promise<WriteResult<Representation>> {
    uuid(input.objectId);
    return this.#tx(() => {
      const object = this.#t.objects.get(input.objectId);
      if (!object || object.lifecycle !== "active") return missing<Representation>();
      const existing = [...this.#t.representations.values()].find(row =>
        row.objectId === input.objectId && row.kind === input.kind && row.lifecycle === "active"
      );
      if (existing) return ok(toRepresentation(existing));
      // Its first type takes over whatever name and picture the fragment already had.
      const sheet = this.#firstRepresentation(input.objectId) ? undefined : this.#t.fragments.get(input.objectId)?.sheet;
      const row = this.#insertRepresentation({
        id: input.representationId,
        objectId: input.objectId,
        kind: input.kind,
        label: input.label?.trim() ? input.label : sheet?.label ?? input.label,
        createdAt: now()
      });
      const seeded = sheet ? { ...row, fields: sheet.fields } : row;
      this.#t.representations.set(row.id, seeded);
      return ok(toRepresentation(seeded));
    });
  }

  async editRepresentation(input: EditRepresentationInput): Promise<WriteResult<Representation>> {
    uuid(input.representationId);
    return this.#tx(() => {
      const row = this.#t.representations.get(input.representationId);
      if (!row || row.lifecycle !== "active") return missing<Representation>();
      if (row.version !== input.observedVersion) return conflict<Representation>([]);
      const after: RepresentationRow = { ...row, label: checkLabel(input.label), fields: checkFields(input.fields), version: row.version + 1 };
      this.#t.representations.set(row.id, after);
      return ok(toRepresentation(after));
    });
  }

  async setClaim(input: SetClaimInput): Promise<WriteResult<Claim>> {
    return this.#tx(() => {
      const target = input.objectValue ?? null;
      const type = target ? relationshipTypeFor(input.claimKind) : undefined;
      const claimKind = type?.key ?? input.claimKind;
      const equivalentKinds = type ? [type.key, type.label] : [claimKind];
      const sameKind = (row: ClaimRow) => equivalentKinds.includes(type ? row.claimKind.toLowerCase() : row.claimKind);
      const projection = input.boardProjection;

      if (projection) {
        if (!target) return refused<Claim>("Only a semantic relationship can be shown on a Board.");
        uuid(projection.compositionId);
        if (!this.#t.compositions.has(projection.compositionId)) return missing<Claim>();
        uuid(projection.cardId);
        const placement = this.#t.items.get(projection.cardId);
        const active = placement && placement.compositionId === projection.compositionId && placement.lifecycle === "active" ? placement : null;
        if (!active || active.objectId !== input.subjectId) return refused<Claim>("The source placement does not belong to this object.");
        if (active.version !== projection.observedCardVersion) return conflict<Claim>([]);
        uuid(target);
        const other = [...this.#t.items.values()].some(item =>
          item.compositionId === projection.compositionId && item.objectId === target && item.lifecycle === "active"
        );
        if (!other) return refused<Claim>("Both objects must be placed on this Board before drawing a semantic edge.");
      }

      const ids = [...new Set(target === null ? [input.subjectId as string] : [input.subjectId as string, target as string])];
      ids.forEach(uuid);
      const objects = ids.map(id => this.#t.objects.get(id)).filter(row => row && row.lifecycle === "active");
      if (objects.length !== ids.length) return missing<Claim>();
      if (new Set(objects.map(row => row!.worldId)).size > 1) return missing<Claim>();

      let relationshipId: string | null = target === null ? null : (input.claimId as string);
      if (input.expectedClaim) {
        uuid(input.expectedClaim.claimId);
        const previous = this.#t.claims.get(input.expectedClaim.claimId);
        if (!previous || previous.lifecycle !== "active") return missing<Claim>();
        if (previous.subjectId !== input.subjectId) return refused<Claim>("That assertion belongs to a different subject.");
        if (previous.version !== input.expectedClaim.version) return conflict<Claim>([]);
        if (input.expectedClaim.relationshipId && previous.relationshipId !== input.expectedClaim.relationshipId) return conflict<Claim>([]);
        if (previous.objectValue !== null && (previous.truthState === "ink" || previous.storyOrder !== null)) {
          return refused<Claim>(previous.truthState === "ink"
            ? "This relationship is established. Review it before changing it."
            : "This historical relationship is anchored in story time and cannot be changed here.");
        }
        relationshipId = target === null ? null : previous.relationshipId ?? (input.claimId as string);
      }

      const story = input.story;
      const shouldReplace = story?.order == null && (target === null || relationshipCardinality(claimKind) === "one");
      if (shouldReplace) {
        const standing = [...this.#t.claims.values()].filter(row =>
          row.subjectId === input.subjectId && sameKind(row) && row.lifecycle === "active" && row.storyOrder === null
        );
        const protectedOther = standing.some(row =>
          row.objectValue !== null && row.truthState === "ink" && row.id !== input.expectedClaim?.claimId
        );
        if (protectedOther) return refused<Claim>("This relationship is established. Review it before replacing it.");
        for (const row of standing) this.#updateClaim(row.id, { lifecycle: "archived", version: row.version + 1 });
      }

      if (input.expectedClaim) {
        const row = this.#t.claims.get(input.expectedClaim.claimId);
        if (row && row.lifecycle === "active") this.#updateClaim(row.id, { lifecycle: "archived", version: row.version + 1 });
      }

      uuid(input.claimId);
      if (relationshipId !== null) uuid(relationshipId);
      if (this.#t.claims.has(input.claimId)) duplicate("claims_pkey");
      const lengthOf = (value: string) => btrimLength(value);
      if (lengthOf(claimKind) < 1 || lengthOf(claimKind) > 120) violation("claims_claim_kind_check", "claims");
      if (lengthOf(input.value) < 1 || lengthOf(input.value) > 4000) violation("claims_value_check", "claims");
      if (target !== null && target === input.subjectId) violation("claims_object_value_not_self", "claims");
      const author = oneOf(input.author, AUTHORS, "claims_authored_by_check", "claims");
      const precision = oneOf(story?.precision ?? "unknown", PRECISIONS, "claims_story_precision_check", "claims");
      const label = story?.label ?? null;
      if (label !== null && (lengthOf(label) < 1 || lengthOf(label) > 200)) violation("claims_story_label_check", "claims");
      const order = story?.order ?? null;
      if (order !== null && !Number.isInteger(order)) throw new Error(`invalid input syntax for type bigint: "${order}"`);

      const row: ClaimRow = {
        id: input.claimId,
        relationshipId,
        subjectId: input.subjectId,
        claimKind,
        value: input.value,
        objectValue: target,
        truthState: "pencil",
        truthBy: null,
        truthAt: null,
        authoredBy: author,
        provenance: assertedBy(author),
        recordedAt: now(),
        storyOrder: order,
        storyPrecision: precision,
        storyLabel: label,
        version: 1,
        lifecycle: "active",
        seq: this.#next()
      };
      this.#t.claims.set(row.id, row);

      if (projection && relationshipId) {
        const item = this.#t.items.get(projection.cardId)!;
        const edges = Array.isArray(item.presentation.semanticEdges) ? item.presentation.semanticEdges : [];
        this.#updateItem(item.id, { presentation: { ...item.presentation, semanticEdges: [...edges, relationshipId] }, version: item.version + 1 });
      }
      return ok(toClaim(row));
    });
  }

  async removeClaim(input: RemoveClaimInput): Promise<WriteResult<ClaimId>> {
    uuid(input.claimId);
    return this.#tx(() => {
      const claim = this.#t.claims.get(input.claimId);
      if (!claim || claim.lifecycle !== "active") return missing<ClaimId>();
      if (claim.objectValue !== null && (claim.truthState === "ink" || claim.storyOrder !== null)) {
        return refused<ClaimId>(claim.truthState === "ink"
          ? "This relationship is established. Review it before removing it."
          : "This historical relationship is anchored in story time and cannot be removed here.");
      }
      if (input.observedVersion != null && claim.version !== input.observedVersion) return missing<ClaimId>();
      this.#updateClaim(claim.id, { lifecycle: "archived", version: claim.version + 1 });
      return ok(asClaimId(claim.id));
    });
  }

  async endRelationship(input: EndRelationshipInput): Promise<WriteResult<ClaimId>> {
    uuid(input.claimId);
    const label = input.ended?.label?.trim() || null;
    if (label && label.length > 200) return refused<ClaimId>("Say when it ended in 200 characters or fewer.");
    return this.#tx(() => {
      const claim = this.#t.claims.get(input.claimId);
      if (!claim || (claim.lifecycle !== "active" && claim.lifecycle !== "ended")) return missing<ClaimId>();
      if (claim.objectValue === null) return refused<ClaimId>("Only a relationship can end.");
      if (input.observedVersion != null && claim.version !== input.observedVersion) return conflict<ClaimId>([]);
      if (!input.ended && claim.lifecycle === "ended" && claim.storyOrder === null && relationshipCardinality(claim.claimKind) === "one") {
        const type = relationshipTypeFor(claim.claimKind);
        const kinds = type ? [type.key.toLowerCase(), type.label.toLowerCase()] : [claim.claimKind.toLowerCase()];
        if (this.#claimsAbout(claim.subjectId).some(row => row.storyOrder === null && kinds.includes(row.claimKind.toLowerCase()))) return refused<ClaimId>("Another relationship took its place. End that one first.");
      }
      this.#updateClaim(claim.id, { lifecycle: input.ended ? "ended" : "active", endedAt: input.ended ? now() : null, endedLabel: label, version: claim.version + 1 });
      return ok(asClaimId(claim.id));
    });
  }

  // Truth ---------------------------------------------------------------------

  async settleTruth(input: SettleTruthInput): Promise<WriteResult<Settled>> {
    const wantsInk = input.maturity === "ink" || input.claims.some(claim => claim.truth === "ink");
    if (wantsInk && input.author !== "gm") {
      return refused<Settled>("Only the GM may establish. Ink is a deliberate act.");
    }
    const at = now();
    uuid(input.objectId);
    return this.#tx(() => {
      const object = this.#t.objects.get(input.objectId);
      if (!object || object.lifecycle !== "active") return missing<Settled>();

      let maturity = object.maturity;
      let settled = toSettlement(object.settledBy, object.settledAt);

      const claimRows = new Map<string, ClaimRow>();
      for (const wanted of input.claims) {
        uuid(wanted.claimId);
        const row = this.#t.claims.get(wanted.claimId);
        if (row && row.lifecycle === "active") claimRows.set(row.id, row);
      }
      for (const wanted of input.claims) {
        const row = claimRows.get(wanted.claimId);
        if (!row) return missing<Settled>();
        if (row.subjectId !== input.objectId) return refused<Settled>("That assertion is about something else.");
        if (row.version !== wanted.observedVersion) return conflict<Settled>([]);
      }

      if (input.maturity !== null && input.maturity !== maturity) {
        this.#updateObject(input.objectId, {
          maturity: input.maturity,
          settledBy: input.author,
          settledAt: at,
          version: object.version + 1
        });
        maturity = input.maturity;
        settled = { by: input.author, at };
      }

      const touched: Claim[] = [];
      for (const wanted of input.claims) {
        const before = claimRows.get(wanted.claimId)!;
        if (before.truthState === wanted.truth) {
          touched.push(toClaim(before));
          continue;
        }
        const current = this.#t.claims.get(wanted.claimId)!;
        const row = this.#updateClaim(wanted.claimId, {
          truthState: wanted.truth,
          truthBy: input.author,
          truthAt: at,
          version: current.version + 1
        });
        if (!row) throw new Error("settleTruth: claim vanished inside its own transaction");
        touched.push(toClaim(row));
      }

      return ok<Settled>({ objectId: input.objectId, maturity, settled, claims: touched });
    });
  }

  // The index -----------------------------------------------------------------

  async searchWorld(input: SearchWorldInput): Promise<readonly WorldEntry[]> {
    uuid(input.worldId);
    if (input.excludeId) uuid(input.excludeId);
    if (input.compositionId) uuid(input.compositionId);
    const limit = Math.min(Math.max(Math.trunc(input.limit ?? 12), 1), 100);
    const offset = Math.min(Math.max(Math.trunc(input.offset ?? 0), 0), 10_000);
    const query = input.query.trim();
    const needle = query.toLowerCase();
    const contains = (value: string | null | undefined) => (value ?? "").toLowerCase().includes(needle);

    const kinds = input.kinds ?? [];
    const named = kinds.filter((kind): kind is RepresentationKind => kind !== "unclassified");
    const loose = kinds.includes("unclassified");

    return this.#tx(() => {
      const rows = [...this.#t.objects.values()].flatMap(object => {
        if (object.worldId !== input.worldId) return [];
        const lifecycleOk = input.include === "archived"
          ? object.lifecycle === "archived"
          : input.include === "all"
            ? object.lifecycle !== "deleted"
            : object.lifecycle === "active";
        if (!lifecycleOk) return [];
        if (input.excludeId && object.id === input.excludeId) return [];
        if (input.maturity && object.maturity !== input.maturity) return [];
        if (input.among && !input.among.some(id => id === object.id)) return [];
        if (input.placedOn && ![...this.#t.items.values()].some(item =>
          item.compositionId === input.placedOn && item.objectId === object.id && item.lifecycle === "active")) return [];

        const representations = this.#activeRepresentations(object.id);
        const objectKinds = representations.map(row => row.kind);
        if (kinds.length > 0) {
          const overlaps = objectKinds.some(kind => named.includes(kind));
          const none = objectKinds.length === 0;
          if (loose && named.length > 0 ? !(none || overlaps) : loose ? !none : !overlaps) return [];
        }

        const first = representations[0] ?? null;
        const fragment = this.#t.fragments.get(object.id) ?? null;
        const sheet = first ?? fragment?.sheet, label = sheet?.label ?? null;
        const anyLabel = representations.some(row => contains(row.label));
        if (query !== "" && !(contains(label) || contains(fragment?.body) || anyLabel)) return [];

        const rank = query === ""
          ? 4
          : (label ?? "").toLowerCase() === needle ? 0
            : (label ?? "").toLowerCase().startsWith(needle) ? 1
              : contains(label) ? 2
                : anyLabel ? 3
                  : 4;

        const cardHere = input.compositionId
          ? [...this.#t.items.values()].find(item =>
              item.compositionId === input.compositionId && item.objectId === object.id && item.lifecycle === "active"
            )?.id ?? null
          : null;

        return [{
          object,
          rank,
          label,
          updatedAt: fragment?.updatedAt ?? object.createdAt,
          entry: {
            ref: objectRef(object.id, first?.kind ?? null, label, fragment?.body ?? null, sheet?.fields?.image),
            maturity: object.maturity,
            lifecycle: object.lifecycle,
            kinds: objectKinds,
            snippet: toSnippet(fragment?.body ?? null),
            updatedAt: fragment?.updatedAt ?? object.createdAt,
            cardHere: cardHere ? asCardId(cardHere) : null
          } satisfies WorldEntry
        }];
      });

      rows.sort((a, b) => {
        if (a.rank !== b.rank) return a.rank - b.rank;
        if ((input.sort ?? (query === "" ? "name" : "recent")) === "name") {
          if (a.label !== b.label) {
            if (a.label === null) return 1;
            if (b.label === null) return -1;
            const byLabel = text(a.label, b.label);
            if (byLabel !== 0) return byLabel;
          }
        } else if (a.updatedAt !== b.updatedAt) {
          return a.updatedAt < b.updatedAt ? 1 : -1;
        }
        if (a.object.createdAt !== b.object.createdAt) return a.object.createdAt < b.object.createdAt ? 1 : -1;
        return a.object.id < b.object.id ? -1 : a.object.id > b.object.id ? 1 : 0;
      });

      return rows.slice(offset, offset + limit).map(row => row.entry);
    });
  }

  async objectCards(worldId: WorldId, objectIds: readonly WorldObjectId[]): Promise<readonly DeskCard[]> {
    uuid(worldId);
    return this.#tx(() => this.#hydrate([...new Set(objectIds)].slice(0, 100).flatMap((id): CardJoin[] => {
      const object = this.#t.objects.get(uuid(id));
      const fragment = this.#t.fragments.get(id);
      if (!object || !fragment || object.worldId !== worldId || object.lifecycle === "deleted") return [];
      const item: ItemRow = { id, compositionId: id, objectId: id, x: 0, y: 0, width: 0, height: 0, z: 0, version: 1, lifecycle: "active", seq: 0, presentation: {} };
      return [{ item, object, fragment }];
    })));
  }

  /** Without planned scenes: this store keeps no Story canvas. */
  async threadTies(worldId: WorldId): Promise<readonly ThreadTie[]> {
    uuid(worldId);
    return this.#tx(() => {
      const kindOf = (id: string) => this.#activeRepresentations(id).map(row => row.kind);
      const next = (id: string) => [...this.#claimsAbout(id).flatMap(row => row.objectValue ?? []), ...this.#claimsPointingAt(id).map(row => row.subjectId)]
        .filter(other => { const object = this.#t.objects.get(other); return object?.worldId === worldId && object.lifecycle !== "deleted"; });
      return [...this.#t.objects.values()].filter(object => object.worldId === worldId && object.lifecycle !== "deleted" && kindOf(object.id).includes("thread")).flatMap(thread => {
        const direct = next(thread.id);
        const reached = direct.filter(id => kindOf(id).includes("event")).flatMap(next).filter(id => !kindOf(id).includes("thread"));
        return [...new Set([...direct, ...reached])].filter(id => id !== thread.id).map(id => ({ threadId: asWorldObjectId(thread.id), objectId: asWorldObjectId(id) }));
      });
    });
  }

  async countWorld(worldId: WorldId, include: SearchWorldInput["include"] = "active"): Promise<WorldCounts> {
    uuid(worldId);
    return this.#tx(() => {
      const objects = [...this.#t.objects.values()].filter(object => object.worldId === worldId &&
        (include === "all" ? object.lifecycle !== "deleted" : object.lifecycle === include));
      const kinds: Partial<Record<KindFilter, number>> = {};
      for (const object of objects) {
        const held = new Set<KindFilter>(this.#activeRepresentations(object.id).map(row => row.kind));
        for (const kind of held.size ? held : (["unclassified"] as const)) kinds[kind] = (kinds[kind] ?? 0) + 1;
      }
      return { all: objects.length, kinds };
    });
  }

  // The Librarian -------------------------------------------------------------

  async librarianHistory(worldId: WorldId, limit = 40, within?: { chat: string; after?: number }): Promise<readonly LibrarianMessage[]> {
    uuid(worldId);
    const window = Math.min(Math.max(Math.trunc(limit), 1), 1000);
    return this.#tx(() =>
      this.#t.messages
        .filter(row => row.worldId === worldId && (!within || (row.chat === within.chat && row.seq > (within.after ?? 0))))
        .sort(bySeq)
        .slice(-window)
        .map(toLibrarianMessage)
    );
  }

  async librarianSpend(worldId: WorldId): Promise<SpendTally> {
    uuid(worldId);
    return this.#tx(() => {
      const groups = new Map<string, { provider: string; model: string; turns: number; input: number; cacheWrite: number; cacheRead: number; output: number }>();
      for (const row of this.#t.messages) {
        if (row.worldId !== worldId || !row.spend) continue;
        const key = JSON.stringify([row.spend.provider, row.spend.model]);
        const group = groups.get(key) ?? { provider: row.spend.provider, model: row.spend.model, turns: 0, input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
        groups.set(key, {
          ...group,
          turns: group.turns + 1,
          input: group.input + row.spend.input,
          cacheWrite: group.cacheWrite + row.spend.cacheWrite,
          cacheRead: group.cacheRead + row.spend.cacheRead,
          output: group.output + row.spend.output
        });
      }
      const rows = [...groups.values()].sort((a, b) => text(a.provider, b.provider) || text(a.model, b.model));
      return {
        turns: rows.reduce((n, row) => n + row.turns, 0),
        byModel: rows.map(({ provider, model, input, cacheWrite, cacheRead, output }) => ({ provider, model, input, cacheWrite, cacheRead, output }))
      };
    });
  }

  async recordExchange(input: RecordExchangeInput): Promise<readonly LibrarianMessage[]> {
    uuid(input.worldId);
    if (input.compositionId !== null) uuid(input.compositionId);
    return this.#tx(() => {
      if (!this.#t.worlds.has(input.worldId)) foreignKey("librarian_messages_world_id_fkey", "librarian_messages");
      if (input.compositionId !== null && !this.#t.compositions.has(input.compositionId)) {
        foreignKey("librarian_messages_composition_id_fkey", "librarian_messages");
      }
      const saidAt = now();
      const said = (role: "gm" | "librarian", body: string, sources: unknown, spend: Spend | null): MessageRow => {
        if (spend) {
          const parts = [spend.provider, spend.model, spend.input, spend.cacheWrite, spend.cacheRead, spend.output];
          const present = parts.filter(part => part !== null && part !== undefined).length;
          if (present !== 0 && present !== 6) violation("librarian_messages_spend_whole", "librarian_messages");
          if ([spend.input, spend.cacheWrite, spend.cacheRead, spend.output].some(n => (n ?? 0) < 0)) {
            violation("librarian_messages_spend_is_not_negative", "librarian_messages");
          }
        }
        const row: MessageRow = {
          id: randomId(),
          worldId: input.worldId,
          compositionId: input.compositionId,
          role,
          body,
          sources: json(sources) ?? [],
          spend: spend ? { ...spend } : null,
          saidAt,
          seq: this.#next(),
          chat: input.chat?.id ?? null
        };
        this.#t.messages.push(row);
        return row;
      };
      const ask = said("gm", input.ask, [], null);
      const answer = said("librarian", input.answer, input.sources, input.spend ?? null);
      return [ask, answer].map(toLibrarianMessage);
    });
  }
}

