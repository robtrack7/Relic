/**
 * The narrative read model: one world's story as settled reviews, plans and
 * world objects describe it. Settlement and the Story canvas read it; nothing
 * here owns story truth. Story position is the ordinal of CHR-001 (`order`),
 * never calendar time.
 *
 * - Arc: an act (I–IV).
 * - Thread: one storyline.
 * - Story Beat: one thing that happens on one or more Threads.
 * - Event: a Beat shared by several Threads; the Threads meet only there.
 */

export type ArcState = "past" | "current" | "ahead";
export type Arc = Readonly<{ id: string; numeral: string; name: string; span: string; state: ArcState; before?: boolean }>;

export type ThreadPressure = "escalating" | "active" | "dormant" | "resolved";
export type NarrativeThread = Readonly<{ id: string; name: string; spine?: boolean; pressure: ThreadPressure }>;

/**
 * Truth of a beat in story time.
 * established: it happened (settled). planned: the GM means it to. possible:
 * it might. revised: planned, but changed from what it was. set-aside: no
 * longer on the table (kept for the record, never drawn as live).
 */
export type BeatState = "established" | "planned" | "possible" | "revised" | "set-aside";
/** Consequence: minor, turning, pivotal. */
export type BeatWeight = 1 | 2 | 3;

export type StoryBeat = Readonly<{
  id: string;
  /** Story position (CHR-001 ordinal). Several beats may share one. */
  order: number;
  arcId: string;
  state: BeatState;
  /** The session it was told in, when it has been told. */
  session?: number;
  weight: BeatWeight;
  threadIds: readonly string[];
  objectIds: readonly string[];
  title: string;
  forkId?: string;
  unplanned?: boolean;
  was?: string;
  note?: string;
}>;

export type Fork = Readonly<{ id: string; question: string; session?: number; state: "open" | "resolved" | "resolved-unexpectedly"; resolvedBy?: string }>;

export type SagaObject = Readonly<{ id: string; name: string; family: string }>;

/** A front or faction pushing the story. */
export type Pressure = Readonly<{ id: string; name: string; aim: string; progress: number; of: number; /** The Threads it pushes; a carried possibility lands on these. */ threadIds: readonly string[] }>;

/**
 * Something that might follow. `order` is global from Now (1 = a direct
 * response), so depth never resets on refocus.
 */
export type Possibility = Readonly<{
  id: string;
  title: string;
  order: number;
  /** What it follows from: "now" or other possibilities. Two parents = reached two ways. */
  from: readonly string[];
  /** The assumption an edge carries ("if the writ reaches the harbour"), keyed by parent. */
  assumptions?: Readonly<Record<string, string>>;
  /** Pressures that drive it. */
  pressureIds?: readonly string[];
  /** Possibilities that cannot both happen with this one. */
  excludes?: readonly string[];
  question?: boolean;
  /** Already part of the plan. */
  carried?: boolean;
}>;

export type Saga = Readonly<{
  /** Whose world this reads: a real world's projection, or a named sample. */
  source: "world" | "sample";
  worldName: string;
  subtitle?: string;
  /** Story position of Now: the last settled position. */
  now: Readonly<{ order: number; label: string }>;
  sessionsPlayed: number;
  arcs: readonly Arc[];
  threads: readonly NarrativeThread[];
  beats: readonly StoryBeat[];
  forks: readonly Fork[];
  objects: readonly SagaObject[];
  pressures: readonly Pressure[];
  possibilities: readonly Possibility[];
}>;

/** Live beats: what the record and the loom draw. Set-aside beats stay in history only. */
export const liveBeats = (saga: Saga) => saga.beats.filter(beat => beat.state !== "set-aside");

/** Beats on more than one Thread are Events. */
export const isEvent = (beat: StoryBeat) => beat.threadIds.length > 1;

/** Ahead of Now: planned, revised or possible. */
export const isAhead = (beat: StoryBeat) => beat.state !== "established";

/** The ordered list of story positions in use; each is one slot. */
export function storySlots(beats: readonly StoryBeat[]): number[] {
  return [...new Set(beats.map(beat => beat.order))].sort((a, b) => a - b);
}
