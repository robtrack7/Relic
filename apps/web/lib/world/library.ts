import type { DeskCard, KindFilter, Maturity, WorldEntry } from "./model";
import type { ObjectFamily } from "./object-presentation";
import { worldCardView, type CardMedia, type WorldCardView } from "./world-card";

/**
 * One row of the Library (LIB-003, Figma 67:756): a World Card's own answers,
 * set on a line. Read through `worldCardView`, so the index can never describe
 * something differently from the card that stands for it on a Desk.
 */
export type LibraryEntry = WorldEntry & Readonly<{
  card: DeskCard | null;
  /** How many threads touch it, by the same reckoning that narrows to one. */
  threads: number;
}>;

/** One question to the Library. The narrowings are identities, never text. */
export type LibraryQuery = Readonly<{
  query: string;
  kinds?: readonly KindFilter[];
  maturity?: Maturity | null;
  include?: "active" | "archived" | "all";
  threadId?: string;
  /** A Session is asked for by its composition, which is where its plan lives. */
  sessionPrepId?: string;
  boardId?: string;
  sort?: "name" | "recent";
  limit?: number;
  offset?: number;
}>;

export type LibraryLine = Readonly<{
  family: ObjectFamily;
  media: CardMedia | null;
  /** The mark it wears when it has no picture; null leaves the family tint plain. */
  mark: string | null;
  /** "Character · Crown envoy". */
  kind: string;
  /** The one thing worth knowing about it at a glance, or nothing. */
  fact: string | null;
}>;

const FAMILY: Record<ObjectFamily, string> = {
  character: "Character", place: "Place", faction: "Faction", artifact: "Artifact", source: "Source",
  event: "Event", thread: "Thread", fragment: "Fragment", note: "Note"
};

const settled = (card: DeskCard) => ({
  claims: card.claims.filter(claim => claim.truthState === "ink"),
  links: card.links.filter(link => link.truthState === "ink")
});

export function libraryView(card: DeskCard): WorldCardView {
  const { claims, links } = settled(card);
  return worldCardView(card, claims, links);
}

export function libraryLine(entry: LibraryEntry): LibraryLine {
  if (!entry.card) {
    const family = entry.ref.kind ?? "fragment";
    return { family, media: null, mark: null, kind: FAMILY[family], fact: null };
  }
  const view = libraryView(entry.card);
  return { family: view.family, media: picture(view), mark: mark(view), kind: [FAMILY[view.family], detail(view)].filter(Boolean).join(" · "), fact: fact(view) };
}

function picture(view: WorldCardView): CardMedia | null {
  switch (view.family) {
    case "character": return view.portrait;
    case "place": case "artifact": case "fragment": case "note": return view.image;
    case "source": return view.scan;
    default: return null;
  }
}

function mark(view: WorldCardView): string | null {
  return view.family === "character" || view.family === "artifact" ? view.initials : view.family === "faction" ? view.emblem : null;
}

function detail(view: WorldCardView): string | null {
  if (view.family === "character" && view.pc) return ["PC", view.byline].filter(Boolean).join(" · ");
  if (view.family === "event") return view.date ?? view.label;
  return view.label;
}

function fact(view: WorldCardView): string | null {
  switch (view.family) {
    case "character": return view.facts.map(item => item.value).join(" · ") || null;
    case "place": return view.description;
    case "faction": return view.quote ?? (view.faces ? `${view.faces.faces.length + view.faces.more} ${view.faces.faces.length + view.faces.more === 1 ? "member" : "members"}` : null);
    case "artifact": return view.holder ? `Held by ${view.holder}` : view.quote;
    case "source": return view.confidence ?? view.description;
    case "event": return view.where ?? view.description;
    case "thread": return view.question ?? (view.progress ? `${view.progress.established} of ${view.progress.total} beats established` : null);
    default: return view.context;
  }
}

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;

/** "now", "3h", "2d", "3w", "5mo", "2y": how long since it last changed. */
export function sinceShort(then: string, now: number): string {
  const age = Math.max(0, now - Date.parse(then));
  if (!Number.isFinite(age)) return "";
  if (age < HOUR) return age < MINUTE ? "now" : `${Math.floor(age / MINUTE)}m`;
  if (age < DAY) return `${Math.floor(age / HOUR)}h`;
  const days = Math.floor(age / DAY);
  return days < 7 ? `${days}d` : days < 35 ? `${Math.floor(days / 7)}w` : days < 365 ? `${Math.floor(days / 30)}mo` : `${Math.floor(days / 365)}y`;
}
