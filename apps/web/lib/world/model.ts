/**
 * The Relic world model, kept as small as WORLD-MODEL.md asks for.
 *
 * Two things are deliberately separate here and must stay separate:
 *
 *   - A **World Object** is an identity. It is the thing that persists.
 *   - A **Card** is a *composition item*: a reference to a World Object plus
 *     where it sits in one composition. Cards never carry world truth.
 *
 * Moving, restacking, or deleting a Card changes a composition. It does not
 * touch the object it points at.
 */

import type { Sheet } from "@/lib/prep/sheet";
import type { Where } from "@/lib/prep/where";
import type { MechanicsProfile } from "./entity-document";

declare const brand: unique symbol;
type Branded<T extends string> = string & { readonly [brand]: T };

export type WorldId = Branded<"world">;
export type WorldObjectId = Branded<"world-object">;
export type FragmentId = Branded<"fragment">;
export type CompositionId = Branded<"composition">;
export type CardId = Branded<"card">;
export type RepresentationId = Branded<"representation">;
export type ClaimId = Branded<"claim">;
export type RelationshipId = Branded<"relationship">;
export type TemplateId = Branded<"template">;
export type SessionId = Branded<"session">;
export type BeatId = Branded<"beat">;
export type SceneId = Branded<"scene">;
export type ContextEntryId = Branded<"context-entry">;
export type ChecklistItemId = Branded<"checklist-item">;
export type InstanceId = Branded<"session-instance">;
export type EncounterId = Branded<"encounter">;
export type ParticipantId = Branded<"participant">;
export type CaptureId = Branded<"capture">;
export type RecordingId = Branded<"recording">;

/** Only at a trust boundary — a store row, a server action input, or a test. */
export const asWorldId = (v: string) => v as WorldId;
export const asWorldObjectId = (v: string) => v as WorldObjectId;
export const asFragmentId = (v: string) => v as FragmentId;
export const asCompositionId = (v: string) => v as CompositionId;
export const asCardId = (v: string) => v as CardId;
export const asRepresentationId = (v: string) => v as RepresentationId;
export const asClaimId = (v: string) => v as ClaimId;
export const asRelationshipId = (v: string) => v as RelationshipId;
export const asTemplateId = (v: string) => v as TemplateId;
export const asSessionId = (v: string) => v as SessionId;
export const asBeatId = (v: string) => v as BeatId;
export const asSceneId = (v: string) => v as SceneId;
export const asContextEntryId = (v: string) => v as ContextEntryId;
export const asChecklistItemId = (v: string) => v as ChecklistItemId;
export const asInstanceId = (v: string) => v as InstanceId;
export const asEncounterId = (v: string) => v as EncounterId;
export const asParticipantId = (v: string) => v as ParticipantId;
export const asCaptureId = (v: string) => v as CaptureId;
export const asRecordingId = (v: string) => v as RecordingId;

export type Lifecycle = "active" | "archived" | "deleted";

/**
 * Whether Relic believes an assertion.
 *
 * Ink is deliberately established. Pencil is provisional, inferred, or simply
 * not yet resolved. Disputed is explicitly contested. Captured thought starts
 * as Pencil — capture is not an act of establishment, and only `settleTruth`
 * may promote it.
 *
 * This belongs to a **claim**, never to an object.
 */
export type TruthState = "ink" | "pencil" | "disputed";

/**
 * How settled a World Object is. **Not** truth, and the difference is load
 * bearing: a Pencil Character may hold an established claim about their
 * occupation, and an Ink Character may hold a disputed one about what they did
 * at the cathedral. Neither state implies the other and neither may be rendered
 * as the other.
 */
export type Maturity = "pencil" | "ink";

export type AuthorKind = "gm" | "player" | "librarian" | "system";

export type ProvenanceKind =
  | "gm_capture"
  | "gm_assertion"
  | "import"
  | "librarian"
  | "session";

export type Provenance = Readonly<{
  kind: ProvenanceKind;
  authoredBy: AuthorKind;
  recordedAt: string;
}>;

/**
 * The last deliberate ruling on a state: who, and when.
 *
 * Covers establishing, disputing, and withdrawing alike — all three are acts,
 * and a GM returning to a world asks about the third as often as the first.
 * Read it alongside the state it belongs to: the same record means "established
 * by you in August" on an Ink claim and "disputed by you in August" on a
 * contested one.
 *
 * Separate from `Provenance`, which says how the material arrived. "The
 * Librarian inferred this from Session 4; the GM established it in August" is
 * two facts, and only both together answer why Relic believes something.
 *
 * Null while nobody has ruled, which is the ordinary state of captured thought.
 */
export type Settlement = Readonly<{
  by: AuthorKind;
  at: string;
}>;

/**
 * Who last wrote a Fragment's prose, and what they replaced.
 *
 * Null while the GM is the only one who has touched it — the ordinary state, and
 * every row that existed before the Librarian had hands. It appears the moment
 * something other than the GM revises prose, because a GM who cannot tell their
 * own writing from a model's has lost the thing the Desk exists to hold.
 *
 * `superseded` carries exactly one step back. Relic has no undo, and rewriting
 * prose is the only thing the Librarian can do that destroys rather than adds or
 * archives — so that one act carries its own reversal instead of waiting for a
 * general one. A full revision history is Chronicle's shape, not this.
 */
export type Authorship = Readonly<{
  by: AuthorKind;
  at: string;
  superseded: string | null;
}>;

/**
 * How a write by this author is recorded as having arrived.
 *
 * Capture and assertion are different arrivals by the same hand, which is why
 * the GM has two kinds and the Librarian one: what it contributes is the same
 * sort of thing however it got there, and `librarian` is already the honest
 * answer to "where did this come from".
 *
 * Players and system processes have no write path yet. Their kinds are mapped to
 * the nearest honest value rather than left to a cast, and will be decided
 * properly by whichever slice first gives them one.
 */
export const capturedBy = (author: AuthorKind): ProvenanceKind =>
  author === "gm" ? "gm_capture" : author === "librarian" ? "librarian" : "session";

export const assertedBy = (author: AuthorKind): ProvenanceKind =>
  author === "gm" ? "gm_assertion" : author === "librarian" ? "librarian" : "session";

/**
 * The lightest state of a World Object: captured thought before classification.
 * A Fragment can later be joined by richer representations without the object
 * changing identity.
 *
 * The Fragment carries no truth of its own. Its prose is unclassified creative
 * material, and how settled that is belongs to the object's maturity.
 */
export type Fragment = Readonly<{
  id: FragmentId;
  objectId: WorldObjectId;
  body: string;
  version: number;
  updatedAt: string;
}>;

export type WorldObject = Readonly<{
  id: WorldObjectId;
  worldId: WorldId;
  lifecycle: Lifecycle;
  maturity: Maturity;
  /** Why Relic believes this thing is settled. Null while it is not. */
  settled: Settlement | null;
  version: number;
  createdAt: string;
  creation: Provenance;
  fragment: Fragment | null;
}>;

/**
 * A way of understanding a World Object — never a separate record.
 *
 * Deepening a Fragment into a Character adds one of these to the object that
 * was already there. The identity does not change and the Fragment survives
 * underneath.
 */
export type RepresentationKind =
  | "character"
  | "place"
  | "faction"
  | "artifact"
  | "event"
  | "thread"
  | "source"
  | "note";

export type FieldKind = "text" | "longtext" | "number";

/** One row of a mechanical sheet: rules data, not an assertion about the world. */
export type FieldDef = Readonly<{
  key: string;
  label: string;
  kind: FieldKind;
  group?: string;
}>;

/**
 * One narrative attribute a template suggests asserting.
 *
 * `relational` marks the ones whose answer is usually another thing in the
 * world rather than a word — a location, an allegiance, a holder. It is a
 * suggestion, never a requirement: typing a name nobody has captured yet is
 * still a perfectly good claim, and a template must not stop a thought.
 */
export type ClaimDef = Readonly<{
  key: string;
  label: string;
  relational?: boolean;
}>;

export type Template = Readonly<{
  kind: RepresentationKind;
  name: string;
  /** Asked when the representation is first added and has no name yet. */
  labelPrompt: string;
  fields: readonly FieldDef[];
  claims: readonly ClaimDef[];
}>;

/** Sheet values, keyed by `FieldDef.key`. Absent means unset, never zero. */
export type FieldValues = Readonly<Record<string, string | number>>;

/**
 * What the GM has put on a fragment before saying what it is: a name, a role,
 * a picture and a face. The same shape as a representation, so it can become one.
 */
export type FragmentSheet = Readonly<{ version: number; label: string | null; fields: FieldValues }>;
const BLANK_SHEET: FragmentSheet = { version: 1, label: null, fields: {} };

/** The name and fields a card goes by: its type's, or its own while it has none. */
export function cardSheet(card: Readonly<{ representation: Representation | null; sheet?: FragmentSheet }>): FragmentSheet {
  return card.representation ?? card.sheet ?? BLANK_SHEET;
}

/** A picture's name, unless it is only what a camera, a phone or a download called the file. */
export function pictureName(text: string): string {
  const name = text.trim(), packed = name.replace(/[\s_.()-]+/g, "");
  const machine = /^[\da-f]{16,}$/i.test(packed) || (/^\S{20,}$/.test(name) && /\d/.test(name) && !/[_-]/.test(name))
    || /^(?:img|dsc[nf]?|pxl|image|picture|photo|screenshot|untitled|download|unnamed|whatsappimage|gemini_?generated_?image|chatgptimage)?(?:\d|at|am|pm)*$/i.test(packed);
  return machine ? "" : name;
}

/** What the capture says first. A picture says what it is of, not its Markdown. */
export function captureLine(body: string | null): string {
  const text = (body ?? "").trim(), picture = /^!\[([^\]]*)\]\([^\s)]+\)\s*/.exec(text);
  return text.slice(picture?.[0].length ?? 0).split("\n")[0]?.trim() || pictureName(picture?.[1] ?? "") || (picture ? "Picture" : "");
}

export type Representation = Readonly<{
  id: RepresentationId;
  objectId: WorldObjectId;
  kind: RepresentationKind;
  label: string | null;
  templateId: TemplateId | null;
  fields: FieldValues;
  /** Optional typed mechanics projection; legacy fields remain authoritative for unknown keys. */
  mechanics?: MechanicsProfile;
  version: number;
}>;

/**
 * How precisely a claim is placed in story time.
 *
 * `unknown` is a real answer and the default. Relic preserves
 * "sometime that winter" rather than inventing a date for it.
 */
export type StoryPrecision =
  | "exact"
  | "day"
  | "month"
  | "year"
  | "relative"
  | "unknown";

export type StoryPosition = Readonly<{
  /** Stable chronological ordering. Null while nothing has placed it. */
  order: number | null;
  precision: StoryPrecision;
  /** What to show a human: "before Session 4", "the night of the fire". */
  label: string | null;
}>;

/**
 * A narrative assertion about a World Object.
 *
 * Truth lives here, not on the object: a Pencil Character may hold an
 * established claim, and an Ink Character may hold a disputed one.
 */
export type Claim = Readonly<{
  id: ClaimId;
  /** Stable semantic identity shared by all revisions of a relationship claim. */
  relationshipId?: RelationshipId | null;
  subjectId: WorldObjectId;
  /** The attribute asserted, or `assertion` for a free sentence. */
  claimKind: string;
  value: string;
  /**
   * The other end, when this claim asserts a relationship.
   *
   * A relationship is a claim whose value is another World Object — not a
   * separate kind of record. `value` still holds the reading in words, and is
   * what remains legible if the other end is ever archived.
   */
  objectValue: WorldObjectId | null;
  truthState: TruthState;
  /** How this assertion arrived. */
  provenance: Provenance;
  /**
   * Who last set its truth, and when. Null while nobody has — a claim asserted
   * by hand is Pencil, and being asserted is not being established.
   */
  settled: Settlement | null;
  story: StoryPosition;
  version: number;
}>;

/** The assertion wording a local editor actually observed before revising it. */
export type ClaimObservation = Readonly<{ claimId: ClaimId; version: number; relationshipId?: RelationshipId | null }>;

export const FREE_ASSERTION = "assertion";

/** Claims of this object that are explicitly contested. */
export function disputedClaims(card: DeskCard): readonly Claim[] {
  return card.claims.filter((claim) => claim.truthState === "disputed");
}

/** Just enough of a World Object to name it and point at it. */
export type ObjectRef = Readonly<{
  objectId: WorldObjectId;
  /** Its name, or the first line of what was captured. Never empty. */
  label: string;
  kind: RepresentationKind | null;
  /** Its picture, when it has one: what a relationship face shows instead of initials. */
  image?: string;
}>;

/**
 * What the Library can filter by.
 *
 * `unclassified` is a real answer, not the absence of one: a world's loose
 * Fragments are the material a GM most often goes looking for, and a filter that
 * could only name Characters and Places would make captured thought the one
 * thing the index cannot reach.
 */
export type KindFilter = RepresentationKind | "unclassified";

/** What an index holds, by kind. An object understood two ways counts under both. */
export type WorldCounts = Readonly<{ all: number; kinds: Readonly<Partial<Record<KindFilter, number>>> }>;

/**
 * One World Object as an index sees it: enough to recognise the thing and
 * decide to pull it in, and no more.
 *
 * Not a `DeskCard`. A card is a placement on one composition; this is the
 * identity itself, seen from outside any composition — which is the whole point
 * of a Library. `cardHere` is the one composition-shaped fact on it, and it
 * answers the only question the Desk needs asked: is this already in front of
 * me, or am I about to bring it here?
 */
export type WorldEntry = Readonly<{
  ref: ObjectRef;
  maturity: Maturity;
  /** Archived material is still in the world, and the Library is how it is found. */
  lifecycle: Lifecycle;
  /** Every way this object is understood, not only the one a card shows. */
  kinds: readonly RepresentationKind[];
  /** Enough prose to recognise it by. Never the whole body. */
  snippet: string;
  updatedAt: string;
  /** The card placing it on the composition asked about, if any. */
  cardHere: CardId | null;
}>;

/**
 * One relationship claim, seen from one end of it.
 *
 * Both directions matter and they are not the same statement. Mara asserting an
 * allegiance to the Harbour Guild is something Mara says about herself; from the
 * Guild's side it is something the world says about the Guild. Pulling the
 * thread has to work either way, so a Link records which way it was asserted.
 */
export type Link = Readonly<{
  claimId: ClaimId;
  relationshipId?: RelationshipId | null;
  claimKind: string;
  direction: "out" | "in";
  other: ObjectRef;
  truthState: TruthState;
  provenance?: Provenance;
  story?: StoryPosition;
  settled?: Settlement | null;
  /** Set once it stopped being true. `label` is when in the story, in the GM's words. */
  ended?: Readonly<{ at: string; label: string | null }>;
}>;

export type CompositionKind = "desk" | "board" | "prep" | "session";

/** Screen-independent placement, in world coordinates. */
export type Layout = Readonly<{
  x: number;
  y: number;
  width: number;
  height: number;
}>;

export type CardTint = "paper" | "sand" | "sage" | "slate" | "rose";
/** Reading a card open on its Board (DSK-021): whether it is, and the size it was given there, apart from the small card's. */
export type CardReading = Readonly<{ open: boolean; width?: number; height?: number }>;
export const READING_WIDTH = 460;
const READING = { width: [260, 1200], height: [160, 1200] } as const;
/** Anything readable. Unknown or damaged values are left out rather than guessed at. */
export function cardReading(value: unknown): CardReading | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as { open?: unknown; width?: unknown; height?: unknown };
  const side = (key: "width" | "height") => typeof raw[key] === "number" && Number.isFinite(raw[key]) ? { [key]: Math.round(Math.min(READING[key][1], Math.max(READING[key][0], raw[key]))) } : {};
  return { open: raw.open === true, ...side("width"), ...side("height") };
}
export type CardPresentation = Readonly<{ tint: CardTint | null; reading?: CardReading; semanticEdges?: readonly RelationshipId[] }>;

export type Card = Readonly<{
  id: CardId;
  compositionId: CompositionId;
  objectId: WorldObjectId;
  layout: Layout;
  /** Board-only visual treatment; never world truth. */
  presentation?: CardPresentation;
  /** Stacking within the composition. Higher draws later. */
  z: number;
  version: number;
}>;

export type Composition = Readonly<{
  id: CompositionId;
  worldId: WorldId;
  kind: CompositionKind;
  name: string | null;
  version: number;
}>;

/**
 * What the Desk actually renders: one composition's cards, each resolved
 * against the object it references. The join happens on read; nothing here is
 * stored twice.
 */
export type DeskCard = Readonly<{
  /** Projection of the active Narrative plan, independent of card placement. */
  threadPlan?: Readonly<{question?:string;pressure:import("../narrative/model").ThreadPressure;established:number;threshold:number}>;
  cardId: CardId;
  objectId: WorldObjectId;
  layout: Layout;
  /** Board-only visual treatment; never world truth. */
  presentation?: CardPresentation;
  z: number;
  body: string;
  /**
   * How settled the object is — not whether anything about it is true. What is
   * true is on the claims, each carrying its own truth.
   */
  maturity: Maturity;
  /** Who settled it, and when. Null while it is still Pencil. */
  settled: Settlement | null;
  /**
   * Who last wrote the prose, if it was not the GM, and what they replaced.
   * Null in the ordinary case — the GM's own writing needs no attribution.
   */
  written: Authorship | null;
  /** Version of the composition item — bumped by move/resize. */
  cardVersion: number;
  /** Version of the fragment — bumped by edits to the body. */
  bodyVersion: number;
  /**
   * How this object is currently understood, if it has been deepened at all.
   * Null is the ordinary state of a captured thought and not a lesser one.
   */
  representation: Representation | null;
  /** Its own name and picture while it has no type. Absent until something is written there. */
  sheet?: FragmentSheet;
  /** Narrative assertions about the object, at the current story position. */
  claims: readonly Claim[];
  /**
   * What this object is connected to, in both directions and world-wide — not
   * only to what happens to be on this composition. A neighbourhood is a
   * property of the world, and a Board showing half of one would be lying.
   */
  links: readonly Link[];
  /** Relationships that ended (REL-007): history, never part of `links`. Absent when there are none. */
  former?: readonly Link[];
}>;

/** What a card shows as its name, falling back through what it actually has. */
export function cardTitle(card: Pick<DeskCard, "representation" | "sheet" | "body">): string {
  const label = cardSheet(card).label?.trim();
  if (label) return label;
  const image = /^!\[([^\]]*)\]\([^\s)]+\)\s*/.exec(card.body.trim());
  const firstLine = card.body.trim().replace(/^!\[[^\]]*\]\([^\s)]+\)\s*/, "").split("\n")[0]?.trim() ?? "";
  return firstLine || pictureName(image?.[1] ?? "");
}

/**
 * How this card's object appears at the other end of a relationship.
 *
 * The same fallback the store applies to objects with no card here, so a link
 * and the card it points at can never end up calling the thing two names.
 */
export function cardRef(card: DeskCard): ObjectRef {
  const title = cardTitle(card);
  return {
    objectId: card.objectId,
    label: title || (/^!\[/.test(card.body.trim()) ? "Picture" : "Unnamed"),
    kind: card.representation?.kind ?? null
  };
}

export type DeskView = Readonly<{
  worldId: WorldId;
  compositionId: CompositionId;
  kind: CompositionKind;
  name: string | null;
  cards: readonly DeskCard[];
  /** Board-only arrangement. Never a World Object or a semantic relationship. */
  spatial?: SpatialState;
  /** What this Board's cards look like unless a card has chosen for itself. */
  cardFace?: BoardFace;
  /** Every pin in this world. A pin belongs to its picture, so it shows wherever that picture does. */
  pins?: readonly PicturePin[];
}>;

/** Where something is on a picture, as a fraction of it. It says nothing about the world. */
export type PicturePin = Readonly<{ id: string; pictureId: WorldObjectId; target: ObjectRef; x: number; y: number }>;

export const BOARD_FACES = ["editorial", "written", "full-art", "compact"] as const;
export type BoardFace = (typeof BOARD_FACES)[number];

export type SpatialCollection = Readonly<{
  id: string;
  title: string;
  cardIds: readonly CardId[];
  collapsed: boolean;
  /** Stable Board anchor used while a stack is collapsed. */
  anchor?: Readonly<{ x: number; y: number }>;
}>;

export type SpatialState = Readonly<{
  version: number;
  collections: readonly SpatialCollection[];
}>;

/**
 * Enough of a composition to name it and switch to it, without loading what it
 * holds. The count is of references, not of world content — two compositions
 * counting the same object are both telling the truth.
 */
export type CompositionSummary = Readonly<{
  compositionId: CompositionId;
  kind: CompositionKind;
  name: string;
  cardCount: number;
  /** What this board is the inside of, when it is something's own board. */
  focus?: Readonly<{ objectId: WorldObjectId; kind: RepresentationKind | null }>;
}>;

/** Every composition of one world, for the switcher. */
export type Workspace = Readonly<{
  worldId: WorldId;
  name: string | null;
  compositions: readonly CompositionSummary[];
  /**
   * The world's sessions, newest first.
   *
   * Beside the compositions rather than among them: a session *has* a
   * composition, and listing the prep on its own would offer a way into tonight
   * that arrived without knowing what tonight was for.
   */
  sessions: readonly SessionSummary[];
  /** This world's card papers. Missing until the GM chooses. */
  colours?: import("./world-colours").WorldColours | null;
}>;

/**
 * A session: one evening of play, from planned to played.
 *
 * The temporal unit the world is arranged for, run through, and settled back
 * into. Prep, Stage, and Review are three views of this one record, which is
 * why it is a row and not a composition: a composition is a *place*, and none
 * of what makes a session a session — that it has not happened yet, that it is
 * happening, that it is over — is a fact about a place.
 */
export type SessionState = "planned" | "ready" | "in_play" | "played";

export type Session = Readonly<{
  id: SessionId;
  worldId: WorldId;
  /** Where it is prepared. A prep composition, and the session's alone. */
  compositionId: CompositionId;
  /** Its place in the Saga: 1 for the first evening, never reused in a world. */
  number: number;
  title: string;
  /** What tonight is for: the Session brief. Null until the GM has said. */
  intent: string | null;
  state: SessionState;
  /** When the GM marked it ready. Kept if they carry on preparing; Ready is not a lock. */
  readyAt: string | null;
  /** When Stage first went live. */
  startedAt: string | null;
  /** When play ended. Inside the undo window this can still be taken back. */
  endedAt: string | null;
  /** When the GM explicitly confirmed the end and entered Settlement. */
  settlementConfirmedAt?: string | null;
  version: number;
  createdAt: string;
}>;

/**
 * A Scene: Session-local composition, never a World Object (PREP-005).
 *
 * It groups the running order and may say where it happens. Prepare and Stage
 * read the same scenes; Stage keeps its own position in them.
 */
export type Scene = Readonly<{
  id: SceneId;
  sessionId: SessionId;
  title: string;
  /** The situation, in a line. */
  purpose: string | null;
  /** Where it happens, resolved to a name on read. */
  place: ObjectRef | null;
  /** Ordering within the session. Contiguous from 1 after every reorder. */
  position: number;
  version: number;
}>;

/**
 * One thing the GM means to hit tonight.
 *
 * An **intention**, and deliberately not an assertion: a beat carries no truth
 * state because nothing has happened yet, and a plan that never came off is not
 * a false statement about the world — it is a plan that never came off.
 * Promoting one into an Event is Review's act, taken after the session, on
 * purpose.
 *
 * `refs` is what it is about, resolved to names on read for the same reason a
 * `Link` is: identity is stable and names are not, so a beat mentioning the
 * Harbour Guild reads correctly after the Guild is renamed.
 */
export type Beat = Readonly<{
  storySource?:string;
  storyRevision?:number;
  sourceTitle?:string;
  /** Read-only comparison with the current plan. Never replaces the played snapshot. */
  sourceChange?:{revision:number;title:string}|null;
  /** The beat of the story's scene it was copied from. */
  storyBeat?: string;
  /** When the table first got to it. The session's own record, never a claim about the world. */
  reachedAt?: string;
  id: BeatId;
  sessionId: SessionId;
  /** The scene it belongs to; null for a beat not yet placed in one. */
  sceneId: SceneId | null;
  body: string;
  /** Ordering within its scene (or among the unplaced). Contiguous after every reorder. */
  position: number;
  refs: readonly ObjectRef[];
  /** Who put it in the running order. The Librarian may propose; it is marked. */
  author: AuthorKind;
  version: number;
}>;

/**
 * One thing brought forward for tonight (PREP-006): an object, or a whole Board
 * Section. A reference to persistent identity plus Session-local relevance —
 * never a copy of canon. Removing it from the Session never touches the object.
 */
export type ContextEntry = Readonly<{
  id: ContextEntryId;
  sessionId: SessionId;
  target: ContextTarget;
  /** Why it matters tonight: "Knows about the ledger". Never overwrites the object. */
  relevance: string | null;
  position: number;
}>;

export type ContextTarget =
  | Readonly<{ kind: "object"; object: ObjectRef }>
  /** A Section, resolved on read to whatever it holds now. */
  | Readonly<{ kind: "section"; compositionId: CompositionId; sectionId: string; title: string; members: readonly ObjectRef[] }>;

/** A practical preparation task (PREP-007). Session-local utility state, not a Thread. */
export type ChecklistItem = Readonly<{
  id: ChecklistItemId;
  sessionId: SessionId;
  body: string;
  done: boolean;
  /** Surface it as a reminder in Stage. */
  inStage: boolean;
  position: number;
  version: number;
}>;

/**
 * A session and everything prepared for it: the Session Packet's source.
 * `beats` is the whole running order — scene by scene, then the unplaced.
 */
export type Prep = Readonly<{
  /** The scenes of the story it can be made from, and where it could begin. */
  story?: import("@/lib/story/start").Ahead;
  /** What the GM marked out for this session on the Story canvas. */
  planned?: { name?: string; aim?: string; scenes: readonly string[] };
  /** Where the story stands before this session. Only while it is being prepared. */
  where?: Where;
  /** The page it is run from, once there is one. */
  sheet?: Sheet | null;
  session: Session;
  scenes: readonly Scene[];
  beats: readonly Beat[];
  context: readonly ContextEntry[];
  checklist: readonly ChecklistItem[];
  stage: StageState;
}>;

/**
 * A Session Instance (STG-010): something runnable the GM needs tonight but has
 * not made part of the world: a wandering monster, a second Bellringer, a
 * nameless guard. Session-scoped: it stays with the Session's history and never
 * appears in the Library as a World Object.
 */
export type InstanceKind = "npc" | "creature" | "summon" | "hazard" | "environment" | "object" | "custom";

export type SessionInstance = Readonly<{
  id: InstanceId;
  sessionId: SessionId;
  name: string;
  kind: InstanceKind;
  /** The persistent object whose mechanics it runs on ("Bellringer (b)" runs on the Drowned Bellringer). */
  template: ObjectRef | null;
  notes: string | null;
}>;

/** Optional live resources (STG-013): Flow only tracks nothing; Essentials shows hit points. */
export type TrackingLevel = "flow" | "essentials";

/**
 * Runtime membership in an Encounter (STG-012): a reference to a runnable
 * identity, never a new one. Removing it ends participation only.
 */
export type Participant = Readonly<{
  id: ParticipantId;
  subject:
    | Readonly<{ kind: "object"; object: ObjectRef }>
    | Readonly<{ kind: "instance"; instance: SessionInstance }>;
  initiative: number | null;
  /** Session mechanics state the GM is tracking. Edited by hand; nothing applies it automatically. */
  hp: Readonly<{ current: number; max: number }> | null;
  /** Ordering among equal initiatives: earlier first. */
  position: number;
}>;

/**
 * Encounter Flow (STG-009): who is involved and where attention moves next.
 * Ranked only for now. Not a combat engine: no attacks, damage or rules.
 */
export type Encounter = Readonly<{
  id: EncounterId;
  sessionId: SessionId;
  sceneId: SceneId | null;
  flow: "ranked";
  tracking: TrackingLevel;
  round: number;
  /** Whose turn it is; null before the first turn. */
  current: ParticipantId | null;
  /** In flow order: initiative high to low (null last), then position. */
  participants: readonly Participant[];
  version: number;
}>;

/** Live capture (STG-006): a captured Fragment, a Marked Moment, or a dice roll. */
export type CaptureKind = "fragment" | "mark" | "roll";

export type Capture = Readonly<{
  id: CaptureId;
  sessionId: SessionId;
  kind: CaptureKind;
  /** What the GM wrote, the mark's label, or the roll ("d20 + 7 = 19"). */
  body: string;
  /** The Fragment a capture created. */
  object: ObjectRef | null;
  sceneId: SceneId | null;
  /** Session time when it was captured. */
  elapsedMs: number;
  /** Where in the recording a Mark points. */
  recordingOffsetMs: number | null;
  capturedAt: string;
}>;

/** One recording segment (STG-007). Audio stays in browser storage. The server holds the segment metadata. */
export type Recording = Readonly<{
  id: RecordingId;
  sessionId: SessionId;
  startedAt: string;
  endedAt: string | null;
}>;

/**
 * What Stage adds to the Session at runtime (STG-004): where the table is in
 * the plan, the encounter, instances, captures and recording. Attention
 * state, never canon.
 */
export type StageState = Readonly<{
  sceneId: SceneId | null;
  beatId: BeatId | null;
  /** The active encounter, if one is running. */
  encounter: Encounter | null;
  instances: readonly SessionInstance[];
  /** Newest first. */
  captures: readonly Capture[];
  /** When the GM confirmed the table consents to recording; null until they have. */
  consentAt: string | null;
  /** The segment recording now, if any. */
  recording: Recording | null;
}>;

export const EMPTY_STAGE: StageState = { sceneId: null, beatId: null, encounter: null, instances: [], captures: [], consentAt: null, recording: null };

/** Enough of a session to name it and open it, without loading its beats. */
export type SessionSummary = Readonly<{
  sessionId: SessionId;
  compositionId: CompositionId;
  number: number;
  title: string;
  state: SessionState;
  beatCount: number;
}>;

export const DEFAULT_CARD_WIDTH = 260;
export const DEFAULT_CARD_HEIGHT = 160;

export const emptyLayoutAt = (x: number, y: number): Layout => ({
  x,
  y,
  width: DEFAULT_CARD_WIDTH,
  height: DEFAULT_CARD_HEIGHT
});
