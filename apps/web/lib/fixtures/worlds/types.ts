import type { RepresentationKind, TruthState } from "@/lib/world/model";

/**
 * A reference world written as the GM would have built it: things, what is
 * said about them, how they connect, how the Desk is arranged, and the
 * sessions played and planned. Nothing here is a database row. Loaders turn it
 * into port writes (`seedWorld`) or into read models for Storybook.
 *
 * Keys are slugs, stable within one world. Identifiers are derived from
 * `world.key` + entity key, so a reseed produces the same ids every time.
 */
export type WorldFixture = Readonly<{
  key: "blank" | "ironshore";
  name: string;
  /** Subtitle shown under the world name, e.g. "A Saga of the Norfell Coast". */
  subtitle: string | null;
  entities: readonly FixtureEntity[];
  fragments: readonly FixtureFragment[];
  relationships: readonly FixtureRelationship[];
  desk: FixtureDesk;
  sessions: readonly FixtureSession[];
}>;

/** Field values on a representation: presentation lines and the mechanical sheet. */
export type FixtureFields = Readonly<Record<string, string | number>>;

/**
 * One World Object deepened into a kind.
 *
 * `fields` holds what the card and sheet read. Presentation keys:
 *   role        the label line under the name ("Coastal ranger", "Norfell Coast · Watchtower")
 *   quote       an in-world line, shown italic
 *   image       a path under /world/ (only for the Figma portraits; leave unset otherwise)
 *   ancestry, pronouns, aliases, ruleset ("5e"), portrayal (how to play them),
 *   goals, gmNotes, category, population, terrain, size, rarity, attunement,
 *   citation, page, date (events: "Midsummer, 1542 AE")
 * Mechanics keys (characters and creatures, numbers where numeric):
 *   level | cr, ac, hp, speed, initiative, str, dex, con, int, wis, cha,
 *   saves, skills, senses, languages, resistances,
 *   traits, actions, attacks, reactions, spells (multi-line text, one per line:
 *   "**Name** (tag) text")
 */
export type FixtureEntity = Readonly<{
  key: string;
  kind: RepresentationKind;
  name: string;
  /** The narrative, in Markdown. What a GM wrote about this thing. 2–5 sentences. */
  body: string;
  maturity: "ink" | "pencil";
  fields?: FixtureFields;
  /** Narrative attributes from the kind's template (occupation, status, open_question …). */
  claims?: readonly FixtureClaim[];
  /** Player character: who plays them. */
  pc?: Readonly<{ player: string }>;
  /** Threads only: pressure and how the beats on it stand. */
  thread?: Readonly<{ pressure: "dormant" | "active" | "escalating" | "resolved"; established: number; total: number; movedIn: number | null }>;
  /** Sources only. */
  source?: Readonly<{ pages: number; confidence: "high" | "medium" | "low" }>;
}>;

export type FixtureClaim = Readonly<{
  kind: string;
  value: string;
  truth?: TruthState;
  /** "Session 4", "before the campaign" — where in story time it was true. */
  story?: string;
}>;

/** Loose captured thought: no kind yet. */
export type FixtureFragment = Readonly<{
  key: string;
  body: string;
  maturity: "ink" | "pencil";
  /** Who or what it came from, as the GM noted it: "Dockhand · Session 9". */
  attribution?: string;
  /** Entities this thought is about. */
  about?: readonly string[];
}>;

/**
 * A relationship claim: `from` predicate `to`. Predicates use the shared
 * vocabulary where one fits (`lib/world/relationship-types.ts`), otherwise the
 * GM's own words ("sworn to", "records", "envoy of", "held by", "captains").
 */
export type FixtureRelationship = Readonly<{
  from: string;
  predicate: string;
  to: string;
  /** Ink unless said otherwise: a world this deep has established most of its connections. */
  truth?: TruthState;
  story?: string;
}>;

export type FixtureDesk = Readonly<{
  /** Cards on the Desk, in world coordinates (Figma 27:2 at 100%). */
  cards: readonly Readonly<{ entity: string; x: number; y: number; width: number; height: number }>[];
  /** Board Sections: spatial groupings with no world meaning. */
  sections: readonly Readonly<{ key: string; title: string; members: readonly string[]; collapsed: boolean }>[];
  /** Relationships drawn as labelled ties on the Desk. */
  ties: readonly Readonly<{ from: string; predicate: string; to: string }>[];
}>;

export type FixtureSessionState = "planned" | "ready" | "in_play" | "played";

export type FixtureSession = Readonly<{
  number: number;
  title: string;
  state: FixtureSessionState;
  /** The Session brief: what tonight is for. */
  brief: string | null;
  scenes: readonly FixtureScene[];
  /** Entity keys and section keys in the Session's context. */
  context: readonly Readonly<{ entity?: string; section?: string }>[];
  checklist: readonly Readonly<{ label: string; done: boolean }>[];
  /** Played sessions: a line of what happened. */
  recap?: string;
  /** The encounter Stage opens on, if any. */
  encounter?: FixtureEncounter;
}>;

export type FixtureScene = Readonly<{
  title: string;
  beats: readonly Readonly<{ body: string; about?: readonly string[] }>[];
}>;

export type FixtureEncounter = Readonly<{
  scene: string;
  round: number;
  participants: readonly Readonly<{
    entity: string;
    /** "b" for a second instance of the same creature. */
    instance?: string;
    initiative: number;
    hp?: Readonly<{ current: number; max: number }>;
  }>[];
}>;
