/**
 * The Story canvas's own model: plain data, with no React, browser or database code.
 *
 * `story` is what is true of the story; `layout` is only where the GM put it
 * (Product Laws 1 and 2). Moving, folding or shelving must never change `story`.
 */
import type { Point } from "@/lib/desk/viewport";

/** Happened is Ink, and only the GM establishes it. Everything made here starts in pencil. */
export type SceneState = "happened" | "planned" | "possible";

/**
 * scene: something that happens. anchor: a start, an ending, a turning point.
 * choice: where the players decide. gap: something belongs here, not known yet.
 * idea: a loose note that has not found its place.
 */
export type PieceKind = "scene" | "anchor" | "choice" | "gap" | "idea";

export type EntityKind = "person" | "place" | "faction" | "thing" | "clue";
/** A person, place or thing from the world. A reference, never a copy. */
export type Entity = Readonly<{ id: string; name: string; kind: EntityKind; image?: string }>;
export type EntityLink = Readonly<{ entityId: string; /** Why it is here. */ part?: string }>;

export type Beat = Readonly<{
  id: string; title: string; text?: string;
  /** Set when the beat branches from another rather than following in order. */
  from?: string;
  entities?: readonly EntityLink[];
}>;
/** One way a choice can go. Each has its own line out. */
export type Way = Readonly<{ id: string; title: string }>;

export type Scene = Readonly<{
  id: string;
  kind: PieceKind;
  title: string;
  text: string;
  state: SceneState;
  thread?: string;
  beats: readonly Beat[];
  entities: readonly EntityLink[];
  ways?: readonly Way[];
  image?: string;
  /** The session it happened in. */
  session?: number;
  /** What had been planned, kept when play went differently. */
  was?: Readonly<{ title: string; text: string }>;
  /** Drawn by the Librarian, and not yet touched by the GM. */
  maker?: "librarian";
  /** Part of the What if sheet, not of the story. */
  sheet?: boolean;
  /** Settled in a session review or recorded on the Desk. Its words are corrected there, with their consequences shown. */
  record?: "review" | "object";
  /** Where a record stands in story time, for correcting it. */
  order?: number;
}>;

/** An event the world holds without saying when it happened. The GM can put it on the canvas, or leave it on the shelf. */
export const isLoose = (s: Scene) => s.record === "object" && s.order === undefined;

/** `to` follows `from`. Two scenes share at most one line, so its ends are its identity. */
export type Link = Readonly<{ id: string; from: string; to: string; /** The way of a choice it leaves by. */ way?: string; condition?: string }>;
export const linkId = (from: string, to: string) => `${from}>${to}`;

/** Scenes that follow from one another. Unnamed until the GM names it. */
export type Thread = Readonly<{ id: string; name: string; colour: string }>;
/** Builds if nobody acts. */
/** What a card shows beneath its name. A long account's name is cut from its own first words, so the rest carries on from there. */
export const textAfter = ({ title, text }: Pick<Scene, "title" | "text">) => { const start = title.endsWith("…") ? title.slice(0, -1) : ""; return start && text.startsWith(start) ? `…${text.slice(start.length).trimStart()}` : text; };

export type Pressure = Readonly<{ id: string; name: string; next: string; filled: number; steps: number }>;

export type Story = Readonly<{ name: string; scenes: readonly Scene[]; links: readonly Link[]; threads: readonly Thread[]; pressures: readonly Pressure[] }>;

/** Scenes gathered into one stack. The scenes themselves do not change. */
export type Fold = Readonly<{ id: string; name: string; members: readonly string[]; session?: number }>;
/** A stack holds several scenes. A session keeps its stack even when it only had one. */
export const holds = (f: Fold) => f.members.length > (f.session === undefined ? 1 : 0);
/** Threads that belong together, under one name. Gathering them changes nothing about the story. */
export type Saga = Readonly<{ id: string; name: string; threads: readonly string[] }>;
export type CardFace = "mixed" | "prose" | "picture";
/** A deliberate card size on the Story canvas. Position and size are presentation state. */
export type CardSize = Readonly<{ width: number; height: number }>;
/** A session being planned: `x` is where it ends on the canvas. */
export type Arc = Readonly<{ session: number; x: number; name?: string; /** What the GM wants from it. */ aim?: string }>;
export type Layout = Readonly<{ at: Readonly<Record<string, Point>>; shelf: readonly string[]; folds: readonly Fold[]; cards: CardFace; sizes?: Readonly<Record<string, CardSize>>;
  /** World records set aside from a board. They share the shelf with ideas, but they are not scenes. */
  kept?: readonly string[];
  sagas?: readonly Saga[];
  arcs?: readonly Arc[];
  /** What the What if sheet is asking. */
  whatIf?: string;
  /** The last session the GM has already said how it went. */
  asked?: number }>;

export type StoryDoc = Readonly<{ story: Story; layout: Layout }>;

/** A session as the canvas needs it: which scenes were prepared for it, and whether it has been played. */
export type StorySession = Readonly<{ id: string; number: number; title: string; state: "planned" | "ready" | "in_play" | "played"; scenes: readonly string[]; /** Settlement has it, so nothing else asks how it went. */ reviewed?: boolean }>;

export const CARD_WIDTH = 178;
/** Used until a card has been measured on screen. */
export const CARD_HEIGHT = 108;

export const THREAD_COLOURS = ["blue", "teal", "green", "ochre", "red", "purple", "slate", "ink"] as const;
export const COLOUR_NAMES: Record<(typeof THREAD_COLOURS)[number], string> = { blue: "Blue", teal: "Teal", green: "Green", ochre: "Ochre", red: "Red", purple: "Purple", slate: "Slate", ink: "Ink" };
export const isColour = (value: unknown): value is string => typeof value === "string" && ((THREAD_COLOURS as readonly string[]).includes(value) || /^#[0-9a-f]{6}$/i.test(value));
/** Custom colours lift in Lamplit the way the seven do. */
export const paint = (colour: string | undefined) => !colour ? "var(--thread-ink)" : colour.startsWith("#") ? `color-mix(in oklab, ${colour} var(--thread-keep, 100%), white)` : `var(--thread-${colour})`;

export const emptyDoc = (name = "Untitled story"): StoryDoc => ({
  story: { name, scenes: [], links: [], threads: [], pressures: [] },
  layout: { at: {}, shelf: [], folds: [], cards: "mixed" }
});

/** What an anchor is follows from where it stands in the story. */
export function anchorRole(links: readonly Link[], id: string): string {
  const before = links.some(l => l.to === id), after = links.some(l => l.from === id);
  return before && after ? "Turning point" : before ? "Ending" : after ? "Beginning" : "Anchor";
}

export const GAP_WORDS = "Something belongs here";

/** A line is only as certain as the less certain of the scenes it joins. */
export function linkState(from: SceneState, to: SceneState): SceneState {
  if (from === "possible" || to === "possible") return "possible";
  return from === "happened" && to === "happened" ? "happened" : "planned";
}
/** What each kind is called in the world. */
export const WORLD_KIND = { person: "character", place: "place", faction: "faction", thing: "artifact", clue: "note" } as const satisfies Record<EntityKind, string>;
