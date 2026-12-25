"use server";

import type { CompositionId, PicturePin } from "@/lib/world/model";
import type { LibraryEntry } from "@/lib/world/library";
import { revalidatePath } from "next/cache";

import {
  asBeatId,
  asSceneId,
  asCardId,
  asClaimId,
  asCompositionId,
  asRepresentationId,
  cardReading,
  asRelationshipId,
  asSessionId,
  asContextEntryId,
  asChecklistItemId,
  type ChecklistItem,
  type ChecklistItemId,
  type ContextEntry,
  type ContextEntryId,
  type Scene,
  type SceneId,
  asCaptureId,
  asEncounterId,
  asInstanceId,
  asParticipantId,
  asRecordingId,
  type Capture,
  type CaptureKind,
  type Encounter,
  type EncounterId,
  type InstanceKind,
  type Recording,
  type SessionInstance,
  type TrackingLevel,
  asWorldId,
  asWorldObjectId,
  type Beat,
  type BeatId,
  type CardId,
  type CardTint,
  type Claim,
  type ClaimId,
  type CompositionSummary,
  type DeskCard,
  type DeskView,
  BOARD_FACES,
  type BoardFace,
  type FieldValues,
  type KindFilter,
  type Maturity,
  type Prep,
  type Representation,
  type RepresentationKind,
  type Session,
  type StoryPosition,
  type TruthState,
  type WorldCounts,
  type WorldEntry,
  type WorldObjectId
} from "@/lib/world/model";
import type { Settled, StagePosition, WriteResult } from "@/lib/world/repository";
import { deskRepository } from "@/lib/world/store";
import type { SessionMove } from "@/lib/world/session";
import { REPRESENTATION_KINDS } from "@/lib/world/templates";
import type { CollectionCommand } from "@/lib/desk/collections";
import type { SpatialState } from "@/lib/world/model";
import { readColours, type WorldColours } from "@/lib/world/world-colours";

/**
 * The server-action boundary.
 *
 * The browser sends opaque identifiers, coordinates, and text. It never sends
 * authority: no versions it invented, no lifecycle, no truth state. Everything
 * that decides whether a write is allowed is re-resolved here or below.
 */

const MAX_BODY = 20_000;
const MAX_BATCH = 500;
const COORDINATE_LIMIT = 1e7;

class InvalidInput extends Error {}

function id(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length < 8 || value.length > 64) {
    throw new InvalidInput(`${field} is not a valid identifier`);
  }
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new InvalidInput(`${field} is not a valid identifier`);
  }
  return value;
}

function coordinate(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new InvalidInput(`${field} must be a finite number`);
  }
  return Math.max(-COORDINATE_LIMIT, Math.min(COORDINATE_LIMIT, value));
}

function extent(value: unknown, field: string): number {
  const n = coordinate(value, field);
  if (n <= 0) throw new InvalidInput(`${field} must be positive`);
  return Math.min(n, 20_000);
}

function cardTint(value: unknown, field = "tint"): CardTint | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string" || !["paper", "sand", "sage", "slate", "rose"].includes(value)) {
    throw new InvalidInput(`${field} is not a supported paper tint`);
  }
  return value as CardTint;
}

function version(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new InvalidInput(`${field} must be a positive integer`);
  }
  return value;
}

function body(value: unknown): string {
  if (typeof value !== "string") throw new InvalidInput("body must be text");
  return value.slice(0, MAX_BODY);
}

function label(value: unknown, fallback: string): string {
  if (typeof value !== "string") throw new InvalidInput("name must be text");
  const trimmed = value.trim().replace(/\s+/g, " ").slice(0, 120);
  return trimmed === "" ? fallback : trimmed;
}

/** A name that has not been given yet is null, not an empty string. */
function optionalLabel(value: unknown): string | null {
  if (typeof value !== "string") throw new InvalidInput("name must be text");
  const trimmed = value.trim().replace(/\s+/g, " ").slice(0, 200);
  return trimmed === "" ? null : trimmed;
}

function initialRepresentation(value: unknown): {
  representationId: ReturnType<typeof asRepresentationId>;
  kind: RepresentationKind;
  label: string | null;
} | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new InvalidInput("initial representation must be an object");
  }
  const candidate = value as Record<string, unknown>;
  return {
    representationId: asRepresentationId(id(candidate.representationId, "representationId")),
    kind: representationKind(candidate.kind),
    label: optionalLabel(candidate.label ?? "")
  };
}

function representationKind(value: unknown): RepresentationKind {
  if (typeof value !== "string" || !REPRESENTATION_KINDS.includes(value as RepresentationKind)) {
    throw new InvalidInput("that is not a kind of thing Relic knows about");
  }
  return value as RepresentationKind;
}

function claimKind(value: unknown): string {
  if (typeof value !== "string") throw new InvalidInput("claim kind must be text");
  const trimmed = value.trim().slice(0, 120);
  if (trimmed === "") throw new InvalidInput("a claim needs something to be about");
  return trimmed;
}

function claimValue(value: unknown): string {
  if (typeof value !== "string") throw new InvalidInput("a claim must be text");
  const trimmed = value.trim().slice(0, 4000);
  if (trimmed === "") throw new InvalidInput("a claim needs a value");
  return trimmed;
}

function storyPosition(value: unknown): StoryPosition | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new InvalidInput("story position must be an object");
  const position = value as Record<string, unknown>;
  const precisions = ["exact", "day", "month", "year", "relative", "unknown"] as const;
  if (position.order !== null && (typeof position.order !== "number" || !Number.isFinite(position.order))) throw new InvalidInput("story order must be a finite number or unknown");
  if (!precisions.includes(position.precision as StoryPosition["precision"])) throw new InvalidInput("story precision is not recognized");
  if (position.label !== null && typeof position.label !== "string") throw new InvalidInput("story label must be text or unknown");
  return { order: position.order as number | null, precision: position.precision as StoryPosition["precision"], label: typeof position.label === "string" ? position.label.trim().slice(0, 200) || null : null };
}

/**
 * The mechanical sheet, sanitised.
 *
 * Only strings and finite numbers, only sane key shapes, and a hard cap on
 * size — the browser is handing over a free-form object, and it reaches a jsonb
 * column.
 */
function fieldValues(value: unknown): FieldValues {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new InvalidInput("fields must be an object");
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > 120) throw new InvalidInput("too many fields");

  const out: Record<string, string | number> = {};
  for (const [key, raw] of entries) {
    if (!/^[A-Za-z0-9_-]{1,60}$/.test(key)) {
      throw new InvalidInput(`${key} is not a valid field`);
    }
    if (typeof raw === "number") {
      if (!Number.isFinite(raw)) throw new InvalidInput(`${key} must be a finite number`);
      out[key] = raw;
    } else if (typeof raw === "string") {
      const trimmed = raw.slice(0, 2_000);
      // An empty field is unset, not the empty string. Keeps the sheet honest
      // about the difference between "zero" and "nobody has said".
      if (trimmed.trim() !== "") out[key] = trimmed;
    } else if (raw !== null && raw !== undefined) {
      throw new InvalidInput(`${key} must be text or a number`);
    }
  }
  return out;
}

export type ActionResult<T> =
  | { state: "ok"; data: T }
  | { state: "missing" }
  | { state: "conflict"; current: readonly DeskCard[] }
  /** Well formed, everything exists, and Relic declined. A rule, not an error. */
  | { state: "refused"; reason: string }
  | { state: "invalid"; message: string }
  | { state: "failed"; message: string };

async function run<T>(work: () => Promise<WriteResult<T>>): Promise<ActionResult<T>> {
  try {
    const result = await work();
    switch (result.state) {
      case "ok":
        return { state: "ok", data: result.data };
      case "conflict":
        return { state: "conflict", current: result.current };
      case "refused":
        return { state: "refused", reason: result.reason };
      case "missing":
        return { state: "missing" };
    }
  } catch (error) {
    if (error instanceof InvalidInput) {
      return { state: "invalid", message: error.message };
    }
    console.error("[relic] desk write failed", error);
    return { state: "failed", message: "Couldn’t save. Try again." };
  }
}

export async function changeCollectionAction(raw: { compositionId: string; observedVersion: number; command: CollectionCommand }): Promise<ActionResult<SpatialState>> {
  return run(async () => {
    const compositionId = asCompositionId(id(raw.compositionId, "compositionId"));
    const observedVersion = version(raw.observedVersion, "collection version");
    const candidate = raw.command;
    if (!candidate || typeof candidate !== "object" || !["create", "transfer", "collapse", "rename", "reorder", "dissolve"].includes(candidate.kind)) throw new InvalidInput("Unknown group operation");
    const collectionId = candidate.kind === "transfer" && candidate.id === null ? null : id(candidate.id, "collectionId");
    const cardIds = "cardIds" in candidate ? candidate.cardIds : undefined;
    if (cardIds && (!Array.isArray(cardIds) || cardIds.length > MAX_BATCH)) throw new InvalidInput("Too many cards in a group");
    const members = cardIds?.map(value => asCardId(id(value, "cardId")));
    let command: CollectionCommand;
    switch (candidate.kind) {
      case "create":
        if (typeof candidate.collapsed !== "boolean" || !members) throw new InvalidInput("A group needs its cards and view");
        command = { kind: "create", id: collectionId!, title: label(candidate.title, "Untitled group"), cardIds: members, collapsed: candidate.collapsed }; break;
      case "transfer":
        if (!members) throw new InvalidInput("Choose cards for the group");
        command = { kind: "transfer", id: collectionId, cardIds: members }; break;
      case "reorder":
        if (!members) throw new InvalidInput("Choose an order");
        command = { kind: "reorder", id: collectionId!, cardIds: members }; break;
      case "collapse":
        if (typeof candidate.collapsed !== "boolean") throw new InvalidInput("Choose a view");
        command = { kind: "collapse", id: collectionId!, collapsed: candidate.collapsed }; break;
      case "rename": command = { kind: "rename", id: collectionId!, title: label(candidate.title, "Untitled group") }; break;
      case "dissolve": command = { kind: "dissolve", id: collectionId! }; break;
    }
    return deskRepository().changeCollection({ compositionId, observedVersion, command });
  });
}

/** What a Board's cards look like unless a card has chosen a face of its own. */
export async function setCardFaceAction(raw: { compositionId: string; face: string }): Promise<ActionResult<BoardFace>> {
  return run(async () => {
    const face = BOARD_FACES.find(item => item === raw.face);
    if (!face) throw new InvalidInput("Unknown card face");
    return { state: "ok" as const, data: await deskRepository().setCardFace({ compositionId: asCompositionId(id(raw.compositionId, "compositionId")), face }) };
  });
}

/** This world's card papers, for every Board and every device. */
export async function setColoursAction(raw: { worldId: string; colours: unknown }): Promise<ActionResult<WorldColours>> {
  return run(async () => {
    const colours = readColours(raw.colours);
    if (!colours) throw new InvalidInput("Choose a colour for every paper");
    return { state: "ok" as const, data: await deskRepository().setColours({ worldId: asWorldId(id(raw.worldId, "worldId")), colours }) };
  });
}

export async function replaceSpatialAction(raw: { compositionId: string; observedVersion: number; spatial: SpatialState }): Promise<ActionResult<SpatialState>> {
  return run(() => {
    if (!raw.spatial || typeof raw.spatial !== "object" || !Array.isArray(raw.spatial.collections) || raw.spatial.collections.length > 100) throw new InvalidInput("Invalid Board arrangement");
    const collections = raw.spatial.collections.map(collection => {
      if (!collection || typeof collection.id !== "string" || typeof collection.title !== "string" || !Array.isArray(collection.cardIds) || typeof collection.collapsed !== "boolean") throw new InvalidInput("Invalid group arrangement");
      if (collection.anchor && (!Number.isFinite(collection.anchor.x) || !Number.isFinite(collection.anchor.y))) throw new InvalidInput("Invalid group position");
      return { id: id(collection.id, "collectionId"), title: label(collection.title, "Untitled group"), cardIds: collection.cardIds.map((cardId: unknown) => asCardId(id(cardId, "cardId"))), collapsed: collection.collapsed, ...(collection.anchor ? { anchor: { x: coordinate(collection.anchor.x, "anchor x"), y: coordinate(collection.anchor.y, "anchor y") } } : {}) };
    });
    return deskRepository().replaceSpatial({ compositionId: asCompositionId(id(raw.compositionId, "compositionId")), observedVersion: version(raw.observedVersion, "collection version"), spatial: { version: version(raw.spatial.version, "collection version"), collections } });
  });
}

/** Restores Board geometry and grouping as one version-checked transaction. */
export async function restoreCompositionAction(raw: {
  compositionId: string; observedSpatialVersion: number; spatial: SpatialState;
  moves: readonly { cardId: string; x: number; y: number; width?: number; height?: number; tint?: string | null; reading?: unknown; z?: number; observedCardVersion: number }[];
}): Promise<ActionResult<{ cards: readonly DeskCard[]; spatial: SpatialState }>> {
  return run(() => {
    if (!Array.isArray(raw.moves) || raw.moves.length > MAX_BATCH || !raw.spatial || !Array.isArray(raw.spatial.collections) || raw.spatial.collections.length > 100) throw new InvalidInput("Invalid Board arrangement");
    const collections = raw.spatial.collections.map(group => {
      if (!group || typeof group.collapsed !== "boolean" || !Array.isArray(group.cardIds) || group.cardIds.length > MAX_BATCH) throw new InvalidInput("Invalid group arrangement");
      return { id: id(group.id, "collectionId"), title: label(group.title, "Untitled group"), collapsed: group.collapsed,
        cardIds: group.cardIds.map((value: unknown) => asCardId(id(value, "cardId"))),
        ...(group.anchor ? { anchor: { x: coordinate(group.anchor.x, "anchor x"), y: coordinate(group.anchor.y, "anchor y") } } : {}) };
    });
    const moves = raw.moves.map(move => ({ cardId: asCardId(id(move.cardId, "cardId")), x: coordinate(move.x, "x"), y: coordinate(move.y, "y"),
      ...(move.width !== undefined ? { width: extent(move.width, "width") } : {}), ...(move.height !== undefined ? { height: extent(move.height, "height") } : {}),
      ...(move.tint !== undefined ? { tint: cardTint(move.tint) } : {}), ...(cardReading(move.reading) ? { reading: cardReading(move.reading) } : {}),
      ...(move.z !== undefined ? { z: coordinate(move.z, "z") } : {}), observedCardVersion: version(move.observedCardVersion, "card version") }));
    return deskRepository().moveCollectionCards({ compositionId: asCompositionId(id(raw.compositionId, "compositionId")), moves, bringToFront: false,
      command: null, observedSpatialVersion: version(raw.observedSpatialVersion, "collection version"), spatial: { version: version(raw.spatial.version, "collection version"), collections } });
  });
}

export async function captureCardAction(raw: {
  compositionId: string;
  cardId: string;
  objectId: string;
  body: string;
  x: number;
  y: number;
  width: number;
  height: number;
  initialRepresentation?: {
    representationId: string;
    kind: string;
    label?: string;
  };
}): Promise<ActionResult<DeskCard>> {
  return run(() =>
    deskRepository().captureCard({
      compositionId: asCompositionId(id(raw.compositionId, "compositionId")),
      cardId: asCardId(id(raw.cardId, "cardId")),
      objectId: asWorldObjectId(id(raw.objectId, "objectId")),
      body: body(raw.body),
      layout: {
        x: coordinate(raw.x, "x"),
        y: coordinate(raw.y, "y"),
        width: extent(raw.width, "width"),
        height: extent(raw.height, "height")
      },
      initialRepresentation: initialRepresentation(raw.initialRepresentation),
      // Every action on this file is the GM acting through Relic's own
      // controls. The Librarian reaches the same store from `lib/librarian/`
      // and names itself there.
      author: "gm"
    })
  );
}

export async function editCardBodyAction(raw: {
  compositionId: string;
  cardId: string;
  body: string;
  observedBodyVersion: number;
}): Promise<ActionResult<DeskCard>> {
  return run(() =>
    deskRepository().editCardBody({
      compositionId: asCompositionId(id(raw.compositionId, "compositionId")),
      cardId: asCardId(id(raw.cardId, "cardId")),
      body: body(raw.body),
      observedBodyVersion: version(raw.observedBodyVersion, "observedBodyVersion"),
      author: "gm"
    })
  );
}

export async function moveCardsAction(raw: {
  compositionId: string;
  moves: readonly { cardId: string; x: number; y: number; width?: number; height?: number; tint?: string | null; reading?: unknown; observedCardVersion: number }[];
  bringToFront: boolean;
}): Promise<ActionResult<readonly DeskCard[]>> {
  return run(() => {
    if (!Array.isArray(raw.moves) || raw.moves.length > MAX_BATCH) {
      throw new InvalidInput("too many cards in one move");
    }
    if (new Set(raw.moves.map(move => move.cardId)).size !== raw.moves.length) throw new InvalidInput("A placement may appear only once in a move");
    return deskRepository().moveCards({
      compositionId: asCompositionId(id(raw.compositionId, "compositionId")),
      bringToFront: raw.bringToFront === true,
      moves: raw.moves.map((move) => ({
        cardId: asCardId(id(move.cardId, "cardId")),
        x: coordinate(move.x, "x"),
        y: coordinate(move.y, "y"),
        ...(move.width === undefined ? {} : { width: extent(move.width, "width") }),
        ...(move.height === undefined ? {} : { height: extent(move.height, "height") }),
        ...(move.tint === undefined ? {} : { tint: cardTint(move.tint) }), ...(cardReading(move.reading) ? { reading: cardReading(move.reading) } : {}),
        observedCardVersion: version(move.observedCardVersion, "observedCardVersion")
      }))
    });
  });
}

export async function moveCollectionCardsAction(raw: {
  compositionId: string; observedSpatialVersion: number; preserveMembership: boolean; destinationId: string | null;
  moves: readonly { cardId: string; x: number; y: number; width?: number; height?: number; tint?: string | null; reading?: unknown; observedCardVersion: number }[];
}): Promise<ActionResult<{ cards: readonly DeskCard[]; spatial: SpatialState }>> {
  return run(() => {
    if (!Array.isArray(raw.moves) || !raw.moves.length || raw.moves.length > MAX_BATCH) throw new InvalidInput("Choose cards to move");
    const moves = raw.moves.map(move => ({ cardId: asCardId(id(move.cardId, "cardId")), x: coordinate(move.x, "x"), y: coordinate(move.y, "y"), ...(move.width === undefined ? {} : { width: extent(move.width, "width") }), ...(move.height === undefined ? {} : { height: extent(move.height, "height") }), ...(move.tint === undefined ? {} : { tint: cardTint(move.tint) }), ...(cardReading(move.reading) ? { reading: cardReading(move.reading) } : {}), observedCardVersion: version(move.observedCardVersion, "card version") }));
    if (new Set(moves.map(move => move.cardId)).size !== moves.length) throw new InvalidInput("A placement may appear only once in a move");
    const destinationId = raw.destinationId === null ? null : id(raw.destinationId, "collectionId");
    return deskRepository().moveCollectionCards({ compositionId: asCompositionId(id(raw.compositionId, "compositionId")), observedSpatialVersion: version(raw.observedSpatialVersion, "collection version"), moves, bringToFront: true, command: raw.preserveMembership === true ? null : { kind: "transfer", id: destinationId, cardIds: moves.map(move => move.cardId) } });
  });
}

export async function removeCollectionCardsAction(raw: { compositionId: string; cardIds: readonly string[] }): Promise<ActionResult<{ removed: readonly CardId[]; spatial: SpatialState }>> {
  return run(async () => {
    if (!Array.isArray(raw.cardIds) || raw.cardIds.length > MAX_BATCH) throw new InvalidInput("Choose cards to remove");
    const repository = deskRepository();
    const compositionId = asCompositionId(id(raw.compositionId, "compositionId"));
    const result = await repository.removeCards({ compositionId, cardIds: raw.cardIds.map(value => asCardId(id(value, "cardId"))) });
    if (result.state !== "ok") return result;
    const current = await repository.openComposition(compositionId);
    if (!current) return { state: "missing" };
    return { state: "ok", data: { removed: result.data, spatial: current.spatial ?? { version: 1, collections: [] } } };
  });
}

/** Something's own board: found, or made the first time with what it is linked to laid out. */
export async function openBoardForAction(raw: { worldId: string; objectId: string }): Promise<ActionResult<{ compositionId: CompositionId; created: boolean }>> {
  return run(async () => {
    const result = await deskRepository().openBoardFor({ worldId: asWorldId(id(raw.worldId, "worldId")), objectId: asWorldObjectId(id(raw.objectId, "objectId")) });
    if (result.state === "ok" && result.data.created) revalidatePath("/", "layout");
    return result;
  });
}

export async function setPinAction(raw: { worldId: string; pinId: string; pictureId: string; targetId: string; x: number; y: number }): Promise<ActionResult<PicturePin>> {
  return run(async () => {
    const part = (value: number) => { if (!Number.isFinite(value)) throw new InvalidInput("Choose a spot on the picture"); return Math.min(1, Math.max(0, value)); };
    return deskRepository().setPin({ worldId: asWorldId(id(raw.worldId, "worldId")), pinId: id(raw.pinId, "pinId"), pictureId: asWorldObjectId(id(raw.pictureId, "pictureId")), targetId: asWorldObjectId(id(raw.targetId, "targetId")), x: part(raw.x), y: part(raw.y) });
  });
}

export async function removePinAction(raw: { worldId: string; pinId: string }): Promise<ActionResult<string>> {
  return run(async () => deskRepository().removePin({ worldId: asWorldId(id(raw.worldId, "worldId")), pinId: id(raw.pinId, "pinId") }));
}

export async function createBoardAction(raw: {
  worldId: string;
  compositionId: string;
  name: string;
}): Promise<ActionResult<CompositionSummary>> {
  return run(async () => {
    const board = await deskRepository().createBoard({
      worldId: asWorldId(id(raw.worldId, "worldId")),
      compositionId: asCompositionId(id(raw.compositionId, "compositionId")),
      name: label(raw.name, "Untitled board")
    });
    // The switcher is rendered on the server, so a new Board has to reach it.
    revalidatePath("/", "layout");
    return { state: "ok", data: board };
  });
}

export async function referenceObjectsAction(raw: {
  compositionId: string;
  placements: readonly {
    cardId: string;
    objectId: string;
    x: number;
    y: number;
    width: number;
    height: number;
  }[];
}): Promise<ActionResult<readonly DeskCard[]>> {
  return run(async () => {
    if (!Array.isArray(raw.placements) || raw.placements.length > MAX_BATCH) {
      throw new InvalidInput("too many cards in one placement");
    }
    const result = await deskRepository().referenceObjects({
      compositionId: asCompositionId(id(raw.compositionId, "compositionId")),
      placements: raw.placements.map((placement) => ({
        cardId: asCardId(id(placement.cardId, "cardId")),
        objectId: asWorldObjectId(id(placement.objectId, "objectId")),
        layout: {
          x: coordinate(placement.x, "x"),
          y: coordinate(placement.y, "y"),
          width: extent(placement.width, "width"),
          height: extent(placement.height, "height")
        }
      }))
    });
    revalidatePath("/", "layout");
    return result;
  });
}

export async function removeCardsAction(raw: {
  compositionId: string;
  cardIds: readonly string[];
}): Promise<ActionResult<readonly CardId[]>> {
  return run(() => {
    if (!Array.isArray(raw.cardIds) || raw.cardIds.length > MAX_BATCH) {
      throw new InvalidInput("too many cards in one removal");
    }
    return deskRepository().removeCards({
      compositionId: asCompositionId(id(raw.compositionId, "compositionId")),
      cardIds: raw.cardIds.map((value) => asCardId(id(value, "cardId")))
    });
  });
}

// Sessions and Prep ----------------------------------------------------------

/**
 * Starts a session and the composition it is prepared on.
 *
 * The browser proposes two ids and a title. It does not propose state — a
 * session begins `planned` because it has not been played, and which evening is
 * under way is not a form field.
 */
export async function createSessionAction(raw: {
  worldId: string;
  sessionId: string;
  compositionId: string;
  title: string;
}): Promise<ActionResult<Prep>> {
  return run(async () => {
    const result = await deskRepository().createSession({
      worldId: asWorldId(id(raw.worldId, "worldId")),
      sessionId: asSessionId(id(raw.sessionId, "sessionId")),
      compositionId: asCompositionId(id(raw.compositionId, "compositionId")),
      title: label(raw.title, "Untitled session")
    });
    // The switcher and the sessions list are rendered on the server.
    revalidatePath("/", "layout");
    return result;
  });
}

export async function editSessionAction(raw: {
  sessionId: string;
  title: string;
  intent: string;
  observedVersion: number;
}): Promise<ActionResult<Session>> {
  return run(async () => {
    const result = await deskRepository().editSession({
      sessionId: asSessionId(id(raw.sessionId, "sessionId")),
      title: label(raw.title, "Untitled session"),
      // What tonight is for is prose, not a name: it keeps its punctuation and
      // its shape, and saying nothing is a real answer.
      intent: intent(raw.intent),
      observedVersion: version(raw.observedVersion, "observedVersion")
    });
    revalidatePath("/", "layout");
    return result;
  });
}

/** One line of intention, or nothing. Never the empty string. */
function intent(value: unknown): string | null {
  if (typeof value !== "string") throw new InvalidInput("an intent must be text");
  const trimmed = value.trim().slice(0, 500);
  return trimmed === "" ? null : trimmed;
}

function beatBody(value: unknown): string {
  if (typeof value !== "string") throw new InvalidInput("a beat must be text");
  const trimmed = value.trim().slice(0, 2_000);
  if (trimmed === "") throw new InvalidInput("a beat needs something to say");
  return trimmed;
}

// A plan may carry up to 100 participants and 100 threads, plus local references.
const MAX_BEAT_REFS = 224;

function beatRefs(value: unknown): readonly WorldObjectId[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > MAX_BEAT_REFS) {
    throw new InvalidInput("too many things attached to one beat");
  }
  return value.map((objectId) => asWorldObjectId(id(objectId, "objectId")));
}

export async function setBeatAction(raw: {
  storySource?:string;storyRevision?:number;observedVersion?:number;
  sessionId: string;
  beatId: string;
  /** Omitted keeps the beat where it is; null takes it out of any scene. */
  sceneId?: string | null;
  body: string;
  refs?: readonly string[];
}): Promise<ActionResult<Beat>> {
  return run(() =>
    deskRepository().setBeat({
      storySource:raw.storySource,storyRevision:raw.storyRevision,observedVersion:raw.observedVersion,
      sessionId: asSessionId(id(raw.sessionId, "sessionId")),
      beatId: asBeatId(id(raw.beatId, "beatId")),
      ...(raw.sceneId === undefined ? {} : { sceneId: raw.sceneId === null ? null : asSceneId(id(raw.sceneId, "sceneId")) }),
      body: beatBody(raw.body),
      refs: beatRefs(raw.refs),
      author: "gm"
    })
  );
}

export async function removeBeatAction(raw: {
  beatId: string;
}): Promise<ActionResult<BeatId>> {
  return run(() =>
    deskRepository().removeBeat({
      beatId: asBeatId(id(raw.beatId, "beatId"))
    })
  );
}

export async function reorderBeatsAction(raw: {
  sessionId: string;
  sceneId?: string | null;
  beatIds: readonly string[];
}): Promise<ActionResult<readonly Beat[]>> {
  return run(() => {
    if (!Array.isArray(raw.beatIds) || raw.beatIds.length > MAX_BATCH) {
      throw new InvalidInput("too many beats in one reordering");
    }
    return deskRepository().reorderBeats({
      sessionId: asSessionId(id(raw.sessionId, "sessionId")),
      sceneId: raw.sceneId ? asSceneId(id(raw.sceneId, "sceneId")) : null,
      beatIds: raw.beatIds.map((beatId) => asBeatId(id(beatId, "beatId")))
    });
  });
}

/** A short line of the GM's: a scene title, a checklist item, a relevance cue. */
function line(value: unknown, what: string, required: boolean): string | null {
  if (value === null || value === undefined) {
    if (required) throw new InvalidInput(`${what} needs something to say`);
    return null;
  }
  if (typeof value !== "string") throw new InvalidInput(`${what} must be text`);
  const trimmed = value.trim().slice(0, 500);
  if (trimmed === "" && required) throw new InvalidInput(`${what} needs something to say`);
  return trimmed === "" ? null : trimmed;
}

/**
 * A Session write. Composition changes (scenes, context, checklist) are the
 * carriage's own state and need no refresh; a lifecycle move changes what the
 * rail, the world bar and the session route show, so it revalidates them.
 */
async function sessionWrite<T>(work: () => Promise<WriteResult<T>>, refresh = false): Promise<ActionResult<T>> {
  return run(async () => {
    const result = await work();
    if (refresh && result.state === "ok") revalidatePath("/", "layout");
    return result;
  });
}

export async function setSceneAction(raw: {
  sessionId: string;
  sceneId: string;
  title: string;
  purpose?: string | null;
  placeId?: string | null;
}): Promise<ActionResult<Scene>> {
  return sessionWrite(() => deskRepository().setScene({
    sessionId: asSessionId(id(raw.sessionId, "sessionId")),
    sceneId: asSceneId(id(raw.sceneId, "sceneId")),
    title: line(raw.title, "a scene", true)!,
    purpose: line(raw.purpose, "a scene's purpose", false),
    placeId: raw.placeId ? asWorldObjectId(id(raw.placeId, "placeId")) : null
  }));
}

export async function removeSceneAction(raw: { sceneId: string }): Promise<ActionResult<SceneId>> {
  return sessionWrite(() => deskRepository().removeScene({ sceneId: asSceneId(id(raw.sceneId, "sceneId")) }));
}

export async function reorderScenesAction(raw: { sessionId: string; sceneIds: readonly string[] }): Promise<ActionResult<readonly Scene[]>> {
  return sessionWrite(async () => {
    if (!Array.isArray(raw.sceneIds) || raw.sceneIds.length > MAX_BATCH) throw new InvalidInput("too many scenes in one reordering");
    return deskRepository().reorderScenes({
      sessionId: asSessionId(id(raw.sessionId, "sessionId")),
      sceneIds: raw.sceneIds.map(sceneId => asSceneId(id(sceneId, "sceneId")))
    });
  });
}

export async function setContextEntryAction(raw: {
  sessionId: string;
  entryId: string;
  target: { kind: "object"; objectId: string } | { kind: "section"; compositionId: string; sectionId: string };
  relevance?: string | null;
}): Promise<ActionResult<ContextEntry>> {
  return sessionWrite(async () => {
    const target = raw.target;
    if (!target || (target.kind !== "object" && target.kind !== "section")) throw new InvalidInput("nothing to bring into context");
    if (target.kind === "section" && (typeof target.sectionId !== "string" || target.sectionId.length === 0 || target.sectionId.length > 200)) throw new InvalidInput("not a Section");
    return deskRepository().setContextEntry({
      sessionId: asSessionId(id(raw.sessionId, "sessionId")),
      entryId: asContextEntryId(id(raw.entryId, "entryId")),
      target: target.kind === "object"
        ? { kind: "object", objectId: asWorldObjectId(id(target.objectId, "objectId")) }
        : { kind: "section", compositionId: asCompositionId(id(target.compositionId, "compositionId")), sectionId: target.sectionId },
      relevance: line(raw.relevance, "relevance", false)
    });
  });
}

export async function removeContextEntryAction(raw: { entryId: string }): Promise<ActionResult<ContextEntryId>> {
  return sessionWrite(() => deskRepository().removeContextEntry({ entryId: asContextEntryId(id(raw.entryId, "entryId")) }));
}

export async function setChecklistItemAction(raw: {
  sessionId: string;
  itemId: string;
  body: string;
  done: boolean;
  inStage?: boolean;
}): Promise<ActionResult<ChecklistItem>> {
  return sessionWrite(() => deskRepository().setChecklistItem({
    sessionId: asSessionId(id(raw.sessionId, "sessionId")),
    itemId: asChecklistItemId(id(raw.itemId, "itemId")),
    body: line(raw.body, "a checklist item", true)!,
    done: raw.done === true,
    inStage: raw.inStage === true
  }));
}

export async function removeChecklistItemAction(raw: { itemId: string }): Promise<ActionResult<ChecklistItemId>> {
  return sessionWrite(() => deskRepository().removeChecklistItem({ itemId: asChecklistItemId(id(raw.itemId, "itemId")) }));
}

const SESSION_MOVES: readonly SessionMove[] = ["ready", "unready", "start", "end", "undo_end", "confirm_end"];

/** Ready, back to planning, enter Stage, End, or Undo an End. The rules are the store's. */
export async function moveSessionAction(raw: { sessionId: string; move: string; observedVersion: number }): Promise<ActionResult<Session>> {
  return sessionWrite(async () => {
    if (!SESSION_MOVES.includes(raw.move as SessionMove)) throw new InvalidInput("not a way a session can move");
    return deskRepository().moveSession({
      sessionId: asSessionId(id(raw.sessionId, "sessionId")),
      move: raw.move as SessionMove,
      observedVersion: version(raw.observedVersion, "observedVersion")
    });
  }, true);
}

// Stage ------------------------------------------------------------------------

const optionalScene = (value: unknown) => (value ? asSceneId(id(value, "sceneId")) : null);
const INSTANCE_KINDS: readonly InstanceKind[] = ["npc", "creature", "summon", "hazard", "environment", "object", "custom"];
const CAPTURE_KINDS: readonly CaptureKind[] = ["fragment", "mark", "roll"];

function wholeNumber(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || Math.abs(value) > 100_000) throw new InvalidInput(`${field} must be a whole number`);
  return value;
}

function hitPoints(value: unknown): { current: number; max: number } | null {
  if (value === null || value === undefined) return null;
  const hp = value as { current?: unknown; max?: unknown };
  return { current: wholeNumber(hp.current, "hp.current"), max: wholeNumber(hp.max, "hp.max") };
}

/** Compare linked sources without resetting the GM's position or live controls. */
export async function stageSourcesAction(composition:string){
  const prep=await deskRepository().openPrep(asCompositionId(id(composition,"compositionId")));
  if(prep?.session.state!=="in_play")return null;
  return prep.beats.filter(b=>b.storySource).map(({id,storyRevision,sourceChange})=>({id,storyRevision,sourceChange}));
}

/** Where the table is: the current scene and beat (STG-004). */
export async function setStagePositionAction(raw: { sessionId: string; sceneId: string | null; beatId: string | null }): Promise<ActionResult<StagePosition>> {
  return sessionWrite(async () => deskRepository().setStagePosition({
    sessionId: asSessionId(id(raw.sessionId, "sessionId")),
    sceneId: optionalScene(raw.sceneId),
    beatId: raw.beatId ? asBeatId(id(raw.beatId, "beatId")) : null
  }));
}

export async function createInstanceAction(raw: { sessionId: string; instanceId: string; name: string; kind: string; templateId?: string | null; notes?: string | null }): Promise<ActionResult<SessionInstance>> {
  return sessionWrite(async () => {
    if (!INSTANCE_KINDS.includes(raw.kind as InstanceKind)) throw new InvalidInput("not a kind of Session Instance");
    return deskRepository().createInstance({
      sessionId: asSessionId(id(raw.sessionId, "sessionId")),
      instanceId: asInstanceId(id(raw.instanceId, "instanceId")),
      name: line(raw.name, "an instance", true)!,
      kind: raw.kind as InstanceKind,
      templateId: raw.templateId ? asWorldObjectId(id(raw.templateId, "templateId")) : null,
      notes: line(raw.notes, "notes", false)
    });
  });
}

export async function startEncounterAction(raw: {
  sessionId: string;
  encounterId: string;
  sceneId?: string | null;
  tracking?: string;
  participants: readonly { participantId: string; subject: { kind: "object"; objectId: string } | { kind: "instance"; instanceId: string }; initiative?: number | null; hp?: { current: number; max: number } | null }[];
}): Promise<ActionResult<Encounter>> {
  return sessionWrite(async () => {
    if (!Array.isArray(raw.participants) || raw.participants.length > 50) throw new InvalidInput("too many participants");
    return deskRepository().startEncounter({
      sessionId: asSessionId(id(raw.sessionId, "sessionId")),
      encounterId: asEncounterId(id(raw.encounterId, "encounterId")),
      sceneId: optionalScene(raw.sceneId),
      tracking: raw.tracking === "essentials" ? "essentials" : "flow",
      participants: raw.participants.map(item => ({
        participantId: asParticipantId(id(item.participantId, "participantId")),
        subject: item.subject?.kind === "instance"
          ? { kind: "instance", instanceId: asInstanceId(id(item.subject.instanceId, "instanceId")) }
          : { kind: "object", objectId: asWorldObjectId(id((item.subject as { objectId?: unknown })?.objectId, "objectId")) },
        initiative: item.initiative === null || item.initiative === undefined ? null : wholeNumber(item.initiative, "initiative"),
        hp: hitPoints(item.hp)
      }))
    });
  });
}

/** Next turn (STG-009). */
export async function advanceEncounterAction(raw: { encounterId: string; observedVersion: number }): Promise<ActionResult<Encounter>> {
  return sessionWrite(async () => deskRepository().advanceEncounter({
    encounterId: asEncounterId(id(raw.encounterId, "encounterId")),
    observedVersion: version(raw.observedVersion, "observedVersion")
  }));
}

/** Hit points or initiative, edited by hand (STG-013). */
export async function setParticipantAction(raw: { participantId: string; hp?: { current: number; max: number } | null; initiative?: number | null }): Promise<ActionResult<Encounter>> {
  return sessionWrite(async () => deskRepository().setParticipant({
    participantId: asParticipantId(id(raw.participantId, "participantId")),
    ...(raw.hp === undefined ? {} : { hp: hitPoints(raw.hp) }),
    ...(raw.initiative === undefined ? {} : { initiative: raw.initiative === null ? null : wholeNumber(raw.initiative, "initiative") })
  }));
}

export async function setEncounterTrackingAction(raw: { encounterId: string; tracking: string }): Promise<ActionResult<Encounter>> {
  return sessionWrite(async () => {
    const tracking: TrackingLevel | null = raw.tracking === "flow" || raw.tracking === "essentials" ? raw.tracking : null;
    if (!tracking) throw new InvalidInput("not a tracking level");
    return deskRepository().setEncounterTracking({ encounterId: asEncounterId(id(raw.encounterId, "encounterId")), tracking });
  });
}

export async function endEncounterAction(raw: { encounterId: string }): Promise<ActionResult<EncounterId>> {
  return sessionWrite(async () => deskRepository().endEncounter({ encounterId: asEncounterId(id(raw.encounterId, "encounterId")) }));
}

/** Capture, Mark or Roll during play (STG-006, STG-008). */
export async function captureAction(raw: { sessionId: string; captureId: string; kind: string; body: string; objectId?: string; sceneId?: string | null }): Promise<ActionResult<Capture>> {
  return sessionWrite(async () => {
    if (typeof raw.body !== "string" || !raw.body.trim() || raw.body.length > 12000) throw new InvalidInput("Capture needs 1 to 12,000 characters");
    if (!CAPTURE_KINDS.includes(raw.kind as CaptureKind)) throw new InvalidInput("not a kind of capture");
    return deskRepository().capture({
      sessionId: asSessionId(id(raw.sessionId, "sessionId")),
      captureId: asCaptureId(id(raw.captureId, "captureId")),
      kind: raw.kind as CaptureKind,
      body: raw.body.trim(),
      ...(raw.objectId ? { objectId: asWorldObjectId(id(raw.objectId, "objectId")) } : {}),
      sceneId: optionalScene(raw.sceneId)
    });
  });
}

/** Rec (STG-007): the first segment needs the GM to confirm the table consents. */
export async function startRecordingAction(raw: { sessionId: string; recordingId: string; consent: boolean }): Promise<ActionResult<Recording>> {
  return sessionWrite(async () => deskRepository().startRecording({
    sessionId: asSessionId(id(raw.sessionId, "sessionId")),
    recordingId: asRecordingId(id(raw.recordingId, "recordingId")),
    consent: raw.consent === true
  }));
}

export async function stopRecordingAction(raw: { sessionId: string }): Promise<ActionResult<Recording>> {
  return sessionWrite(async () => deskRepository().stopRecording({ sessionId: asSessionId(id(raw.sessionId, "sessionId")) }));
}

// Representations and claims -------------------------------------------------

/**
 * The browser proposes a kind and a name. It does not propose truth, version,
 * or provenance — those are decided below this line, as everything that grants
 * authority must be.
 */
export async function representObjectAction(raw: {
  objectId: string;
  representationId: string;
  kind: string;
  label: string;
}): Promise<ActionResult<Representation>> {
  return run(() =>
    deskRepository().representObject({
      objectId: asWorldObjectId(id(raw.objectId, "objectId")),
      representationId: asRepresentationId(id(raw.representationId, "representationId")),
      kind: representationKind(raw.kind),
      label: optionalLabel(raw.label)
    })
  );
}

export async function editRepresentationAction(raw: {
  representationId: string;
  label: string;
  fields: Record<string, unknown>;
  observedVersion: number;
}): Promise<ActionResult<Representation>> {
  return run(() =>
    deskRepository().editRepresentation({
      representationId: asRepresentationId(id(raw.representationId, "representationId")),
      label: optionalLabel(raw.label),
      fields: fieldValues(raw.fields),
      observedVersion: version(raw.observedVersion, "observedVersion")
    })
  );
}

export async function setClaimAction(raw: {
  subjectId: string;
  claimId: string;
  claimKind: string;
  value: string;
  /** Present makes this a relationship: the value is another World Object. */
  objectValue?: string | null;
  story?: StoryPosition;
  expectedClaim?: { claimId: string; version: number; relationshipId?: string | null };
  boardProjection?: { compositionId: string; cardId: string; observedCardVersion: number };
}): Promise<ActionResult<Claim>> {
  return run(() => {
    const subjectId = asWorldObjectId(id(raw.subjectId, "subjectId"));
    const objectValue =
      raw.objectValue === undefined || raw.objectValue === null
        ? null
        : asWorldObjectId(id(raw.objectValue, "objectValue"));

    // Nothing is its own allegiance. The database refuses this too; refusing it
    // here means the GM is told rather than shown a failed write.
    if (objectValue !== null && objectValue === subjectId) {
      throw new InvalidInput("a thing cannot be related to itself");
    }

    const expected = raw.expectedClaim;
    if (expected !== undefined && (!expected || typeof expected !== "object" || Array.isArray(expected))) throw new InvalidInput("observed assertion must be an object");
    return deskRepository().setClaim({
      subjectId,
      claimId: asClaimId(id(raw.claimId, "claimId")),
      claimKind: claimKind(raw.claimKind),
      value: claimValue(raw.value),
      objectValue,
      story: storyPosition(raw.story),
      ...(expected ? { expectedClaim: { claimId: asClaimId(id(expected.claimId, "observed claimId")), version: version(expected.version, "observed claim version"), relationshipId: expected.relationshipId ? asRelationshipId(id(expected.relationshipId, "observed relationshipId")) : null } } : {}),
      ...(raw.boardProjection ? { boardProjection: { compositionId: asCompositionId(id(raw.boardProjection.compositionId, "compositionId")), cardId: asCardId(id(raw.boardProjection.cardId, "cardId")), observedCardVersion: version(raw.boardProjection.observedCardVersion, "observedCardVersion") } } : {}),
      author: "gm"
    });
  });
}

export async function setRelationshipVisibilityAction(raw: { compositionId: string; cardId: string; relationshipId: string; visible: boolean; observedCardVersion: number }): Promise<ActionResult<DeskCard>> {
  return run(() => {
    if (typeof raw.visible !== "boolean") throw new InvalidInput("Visibility must be a deliberate choice.");
    return deskRepository().setRelationshipVisibility({ compositionId: asCompositionId(id(raw.compositionId, "compositionId")), cardId: asCardId(id(raw.cardId, "cardId")), relationshipId: asRelationshipId(id(raw.relationshipId, "relationshipId")), visible: raw.visible, observedCardVersion: version(raw.observedCardVersion, "observedCardVersion") });
  });
}

function kindFilters(value: unknown): readonly KindFilter[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value) || value.length > 16) {
    throw new InvalidInput("that is not a set of kinds");
  }
  return value.map((kind) => {
    if (kind === "unclassified") return kind;
    return representationKind(kind);
  });
}

function include(value: unknown): "active" | "archived" | "all" | undefined {
  if (value === undefined || value === null) return undefined;
  if (value !== "active" && value !== "archived" && value !== "all") {
    throw new InvalidInput("that is not a scope Relic knows about");
  }
  return value;
}

/**
 * The world's index — for the Library, for global search, and for the
 * relationship picker, which are the same question with different filters.
 *
 * A read rather than a write, so it does not go through `run` — but the world
 * is still re-resolved from an opaque id here, and the query is treated as
 * text, never as a fragment of anything.
 */
export async function inspectObjectAction(raw: { worldId: string; objectId: string }): Promise<ActionResult<DeskView>> {
  try {
    const view = await deskRepository().inspectObject(
      asWorldId(id(raw.worldId, "worldId")), asWorldObjectId(id(raw.objectId, "objectId")));
    return view ? { state: "ok", data: view } : { state: "failed", message: "That card is gone or archived." };
  } catch {
    return { state: "failed", message: "Couldn’t open that. Try again." };
  }
}

export async function readCompositionObjectsAction(raw: { worldId: string; compositionId: string }): Promise<ActionResult<readonly DeskCard[]>> {
  try {
    const worldId = asWorldId(id(raw.worldId, "worldId"));
    const view = await deskRepository().openComposition(asCompositionId(id(raw.compositionId, "compositionId")));
    return view?.worldId === worldId ? { state: "ok", data: view.cards } : { state: "failed", message: "Couldn’t refresh." };
  } catch { return { state: "failed", message: "Couldn’t refresh. Try again." }; }
}

/** What the Library can be narrowed to, beyond what search already filters. */
type LibraryNarrowing = { threadId?: string; sessionPrepId?: string; boardId?: string; sort?: string };

/**
 * One page of the Library: the shared index, narrowed, each with the card that
 * describes it. "On this thread" and "in this session" are worked out here from
 * what the world already records, so neither becomes a filter to keep in sync.
 */
export async function browseLibraryAction(raw: Parameters<typeof searchWorldAction>[0] & LibraryNarrowing): Promise<ActionResult<readonly LibraryEntry[]>> {
  try {
    const repo = deskRepository();
    const worldId = asWorldId(id(raw.worldId, "worldId"));
    let among: readonly WorldObjectId[] | undefined;
    const keep = (ids: readonly WorldObjectId[]) => { among = among ? among.filter(one => ids.includes(one)) : ids; };
    const ties = await repo.threadTies(worldId);
    if (raw.threadId) {
      const threadId = id(raw.threadId, "threadId");
      keep(ties.filter(tie => tie.threadId === threadId).map(tie => tie.objectId));
    }
    if (raw.sessionPrepId) {
      const prep = await repo.openPrep(asCompositionId(id(raw.sessionPrepId, "sessionPrepId")));
      keep(prep ? [
        ...prep.context.flatMap(entry => entry.target.kind === "object" ? [entry.target.object] : entry.target.members),
        ...prep.scenes.flatMap(scene => scene.place ? [scene.place] : []),
        ...prep.beats.flatMap(beat => beat.refs)
      ].map(ref => ref.objectId) : []);
    }
    const entries = await repo.searchWorld({
      worldId,
      query: typeof raw.query === "string" ? raw.query.slice(0, 200) : "",
      kinds: kindFilters(raw.kinds),
      maturity: maturity(raw.maturity),
      include: include(raw.include),
      compositionId: raw.compositionId ? asCompositionId(id(raw.compositionId, "compositionId")) : undefined,
      among,
      placedOn: raw.boardId ? asCompositionId(id(raw.boardId, "boardId")) : undefined,
      sort: raw.sort === "name" ? "name" : "recent",
      limit: typeof raw.limit === "number" ? raw.limit : undefined,
      offset: typeof raw.offset === "number" ? raw.offset : undefined
    });
    const cards = new Map((await repo.objectCards(worldId, entries.map(entry => entry.ref.objectId))).map(card => [card.objectId, card]));
    return { state: "ok", data: entries.map(entry => ({ ...entry, card: cards.get(entry.ref.objectId) ?? null, threads: ties.filter(tie => tie.objectId === entry.ref.objectId).length })) };
  } catch (error) {
    if (error instanceof InvalidInput) return { state: "invalid", message: error.message };
    console.error("[relic] library failed", error);
    return { state: "failed", message: "Couldn’t load the Library. Try again." };
  }
}

export async function countWorldAction(raw: { worldId: string; include?: string }): Promise<ActionResult<WorldCounts>> {
  try {
    return { state: "ok", data: await deskRepository().countWorld(asWorldId(id(raw.worldId, "worldId")), include(raw.include)) };
  } catch { return { state: "failed", message: "Couldn’t count the Library." }; }
}

export async function searchWorldAction(raw: {
  worldId: string;
  query: string;
  kinds?: readonly string[];
  maturity?: string | null;
  include?: string;
  excludeId?: string;
  compositionId?: string;
  limit?: number;
  offset?: number;
}): Promise<ActionResult<readonly WorldEntry[]>> {
  try {
    const results = await deskRepository().searchWorld({
      worldId: asWorldId(id(raw.worldId, "worldId")),
      query: typeof raw.query === "string" ? raw.query.slice(0, 200) : "",
      kinds: kindFilters(raw.kinds),
      maturity: maturity(raw.maturity),
      include: include(raw.include),
      excludeId: raw.excludeId
        ? asWorldObjectId(id(raw.excludeId, "excludeId"))
        : undefined,
      compositionId: raw.compositionId
        ? asCompositionId(id(raw.compositionId, "compositionId"))
        : undefined,
      limit: typeof raw.limit === "number" ? raw.limit : undefined,
      offset: typeof raw.offset === "number" ? raw.offset : undefined
    });
    return { state: "ok", data: results };
  } catch (error) {
    if (error instanceof InvalidInput) {
      return { state: "invalid", message: error.message };
    }
    console.error("[relic] world search failed", error);
    return { state: "failed", message: "Couldn’t search. Try again." };
  }
}

export async function removeClaimAction(raw: {
  claimId: string;
  observedVersion?: number;
}): Promise<ActionResult<ClaimId>> {
  return run(() =>
    deskRepository().removeClaim({
      claimId: asClaimId(id(raw.claimId, "claimId")),
      ...(raw.observedVersion !== undefined ? { observedVersion: version(raw.observedVersion, "observed claim version") } : {})
    })
  );
}

/** The relationship was true and stopped being true. `ended: null` takes the ending back. */
export async function endRelationshipAction(raw: { claimId: string; observedVersion?: number; ended: { label: string | null } | null }): Promise<ActionResult<ClaimId>> {
  return run(() => deskRepository().endRelationship({
    claimId: asClaimId(id(raw.claimId, "claimId")),
    ...(raw.observedVersion !== undefined ? { observedVersion: version(raw.observedVersion, "observed claim version") } : {}),
    ended: raw.ended ? { label: typeof raw.ended.label === "string" ? raw.ended.label.slice(0, 200) : null } : null
  }));
}

// Truth ----------------------------------------------------------------------

function truthState(value: unknown): TruthState {
  if (value !== "ink" && value !== "pencil" && value !== "disputed") {
    throw new InvalidInput("that is not a truth state");
  }
  return value;
}

function maturity(value: unknown): Maturity | null {
  if (value === null || value === undefined) return null;
  if (value !== "ink" && value !== "pencil") {
    throw new InvalidInput("that is not a maturity");
  }
  return value;
}

/**
 * Settles truth. The one action that can establish Ink.
 *
 * The browser says *what* to settle and to what. It does not say **who** — the
 * author is supplied here, and today it is always the GM because the GM is the
 * only actor at a keyboard. That is the point of the parameter existing at all:
 * when the Librarian gains the ability to call into the world at step 13, it
 * will pass `librarian` from the server and be refused by the store. Letting
 * the browser name the author would make the whole invariant a form field.
 */
export async function settleTruthAction(raw: {
  objectId: string;
  maturity?: string | null;
  claims?: readonly { claimId: string; truth: string; observedVersion: number }[];
}): Promise<ActionResult<Settled>> {
  return run(() => {
    const claims = raw.claims ?? [];
    if (!Array.isArray(claims) || claims.length > MAX_BATCH) {
      throw new InvalidInput("too many assertions in one settlement");
    }

    return deskRepository().settleTruth({
      objectId: asWorldObjectId(id(raw.objectId, "objectId")),
      maturity: maturity(raw.maturity),
      claims: claims.map((claim) => ({
        claimId: asClaimId(id(claim.claimId, "claimId")),
        truth: truthState(claim.truth),
        observedVersion: version(claim.observedVersion, "observedVersion")
      })),
      author: "gm"
    });
  });
}
