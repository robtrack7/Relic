import type { Claim, DeskCard, Link, ObjectRef } from "./model";
import { cardFacePreference, objectFamily, objectField, objectInitials, objectMedia, objectProse, type ObjectFamily, type CardFacePreference } from "./object-presentation";
import { relationshipTypeFor } from "./relationship-types";

/**
 * The World Card (Figma 45:584, OBJ-001): what one card shows, worked out
 * from the world rather than written for the card. Every family shares the
 * type cue and identity lockup; each leads with its own answer.
 *
 * Reads only what is settled (`claims`/`links` are the projection's settled
 * view) plus authored fields. Nothing here is stored.
 */
export type CardMedia = Readonly<{ src: string; alt: string; position: string }>;
export type CardFace = Readonly<{ objectId: string; name: string; initials: string; image?: string }>;
export type CardFaces = Readonly<{ label: string; faces: readonly CardFace[]; more: number }>;
export type CardFact = Readonly<{ label: string; value: string }>;
export type ThreadPressure = "dormant" | "active" | "escalating" | "resolved";

type Identity = Readonly<{ title: string; label: string | null; pencil: boolean; composition: CardFacePreference }>;

export type WorldCardView = Identity & (
  | Readonly<{ family: "character"; portrait: CardMedia | null; initials: string; pc: boolean; byline: string | null; facts: readonly CardFact[]; faces: CardFaces | null }>
  | Readonly<{ family: "place"; image: CardMedia | null; description: string | null }>
  | Readonly<{ family: "faction"; emblem: string; quote: string | null; faces: CardFaces | null }>
  | Readonly<{ family: "artifact"; image: CardMedia | null; initials: string; quote: string | null; holder: string | null }>
  | Readonly<{ family: "source"; scan: CardMedia | null; pages: string | null; description: string | null; confidence: string | null; citedBy: number }>
  | Readonly<{ family: "event"; date: string | null; description: string | null; where: string | null }>
  | Readonly<{ family: "thread"; pressure: ThreadPressure | null; question: string | null; progress: Readonly<{ established: number; total: number }> | null; movedIn: number | null }>
  | Readonly<{ family: "fragment" | "note"; image: CardMedia | null; text: string; context: string | null }>
);

/** How many faces a footer shows before "+N". */
export const FACE_LIMIT = 3;

/** Relationships that make a character part of a faction, read from the character's side. */
const AFFILIATION = new Set(["allegiance", "member-of", "envoy of", "captains", "leads", "serves"]);
/** Relationships that make an object held: "held by" from the object, "owns" towards it. */
const HELD_BY = "held by";

export function worldCardView(card: DeskCard, claims: readonly Claim[], links: readonly Link[]): WorldCardView {
  const family = objectFamily(card);
  const title = card.representation?.label?.trim() || firstLine(objectProse(card)) || "Untitled";
  const identity: Identity = { title, label: field(card, "role"), pencil: card.maturity === "pencil", composition: cardFacePreference(card) };
  const claim = (kind: string) => current(claims.filter(item => item.claimKind === kind))?.value ?? null;
  const description = firstSentence(objectProse(card));
  const media = objectMedia(card) ?? null;
  const named = involved(links);

  switch (family) {
    case "character": {
      const player = field(card, "player");
      const level = field(card, "level");
      const affiliation = current(links.filter(link => link.direction === "out" && link.other.kind === "faction" && AFFILIATION.has(predicate(link))));
      const facts: CardFact[] = [];
      const lead = affiliation ? { label: "Faction", value: affiliation.other.label }
        : claim("origin") ? { label: "Origin", value: claim("origin")! }
        : claim("location") ? { label: "Location", value: claim("location")! } : null;
      if (lead) facts.push(lead);
      if (claim("status")) facts.push({ label: "Status", value: claim("status")! });
      return {
        ...identity, family, portrait: media, initials: objectInitials(title), pc: Boolean(player),
        byline: player ? `played by ${player}${level ? ` · level ${level}` : ""}` : field(card, "quote"),
        facts, faces: faces("Relationships", named.filter(link => link.other.kind === "character" || link.other.kind === "faction").map(link => link.other))
      };
    }
    case "place":
      return { ...identity, family, image: media, description };
    case "faction": {
      const members = named.filter(link => link.direction === "in" && link.other.kind === "character").map(link => link.other);
      return { ...identity, family, emblem: objectInitials(title), quote: field(card, "quote"), faces: faces("Members", members) };
    }
    case "artifact": {
      const holder = current(links.filter(link => link.direction === "out" && predicate(link) === HELD_BY))?.other.label
        ?? current(links.filter(link => link.direction === "in" && predicate(link) === "owns"))?.other.label
        ?? claim("holder");
      return { ...identity, family, image: media, initials: objectInitials(title), quote: field(card, "quote"), holder };
    }
    case "source": {
      const pages = Number(field(card, "pages")) || null;
      const confidence = field(card, "confidence");
      const threads = new Set(links.filter(link => link.other.kind === "thread").map(link => link.other.objectId));
      return {
        ...identity, family, scan: media, description,
        pages: field(card, "page") ?? (pages ? `1 / ${pages}` : null),
        confidence: confidence ? `${confidence.charAt(0).toUpperCase()}${confidence.slice(1)} confidence` : null,
        citedBy: threads.size
      };
    }
    case "event": {
      const place = current(links.filter(link => link.direction === "out" && link.other.kind === "place" && ["location", "located-at"].includes(predicate(link))));
      return { ...identity, family, date: field(card, "date"), description, where: place?.other.label ?? claim("location") };
    }
    case "thread": {
      const established = card.threadPlan?.established ?? Number(field(card, "established")), total = card.threadPlan?.threshold ?? Number(field(card, "beats"));
      const pressure = card.threadPlan?.pressure ?? field(card, "pressure");
      return {
        ...identity, family,
        pressure: isPressure(pressure) ? pressure : null,
        question: card.threadPlan?.question?.trim() || claim("open_question") || (description!==title && description?.endsWith("?")?description:null),
        progress: total > 0 ? { established: Math.min(established || 0, total), total } : null,
        movedIn: Number(field(card, "movedIn")) || null
      };
    }
    default: {
      // Who it came from is noted by the GM, settled or not: it is attribution, not an assertion.
      const heard = card.claims.find(item => item.claimKind === "heard_from")?.value ?? null;
      return { ...identity, family: family === "note" ? "note" : "fragment", image: media, text: objectProse(card).trim(), context: heard };
    }
  }
}

/** One bead per beat on the Thread; filled for each established in play. */
export function threadBeads(progress: Readonly<{ established: number; total: number }>): readonly boolean[] {
  return Array.from({ length: progress.total }, (_, index) => index < progress.established);
}

/** Pressure as four ticks: how many are inked. */
export const PRESSURE_TICKS: Readonly<Record<ThreadPressure, number>> = { dormant: 1, active: 2, escalating: 3, resolved: 4 };

function faces(label: string, refs: readonly ObjectRef[]): CardFaces | null {
  const unique = refs.filter((ref, index) => refs.findIndex(other => other.objectId === ref.objectId) === index);
  if (!unique.length) return null;
  return {
    label,
    faces: unique.slice(0, FACE_LIMIT).map(ref => ({ objectId: ref.objectId, name: ref.label, initials: objectInitials(ref.label), ...(ref.image ? { image: ref.image } : {}) })),
    more: Math.max(0, unique.length - FACE_LIMIT)
  };
}

/** Links naming other things; development links are story time, not involvement. */
function involved(links: readonly Link[]): readonly Link[] {
  return links.filter(link => !link.claimKind.startsWith("development"));
}

function predicate(link: Link): string {
  return relationshipTypeFor(link.claimKind)?.key ?? link.claimKind.trim().toLowerCase();
}

/** The standing that holds now: the one placed latest in story time, else the first. */
function current<T extends { story?: Claim["story"] }>(items: readonly T[]): T | undefined {
  return items.reduce<T | undefined>((best, item) => !best || (item.story?.order ?? -Infinity) > (best.story?.order ?? -Infinity) ? item : best, undefined);
}

function field(card: DeskCard, key: string): string | null {
  return objectField(card, key).trim() || null;
}

function isPressure(value: string | null): value is ThreadPressure {
  return value === "dormant" || value === "active" || value === "escalating" || value === "resolved";
}

function firstLine(text: string): string {
  return text.trim().split("\n")[0]?.trim() ?? "";
}

function firstSentence(text: string): string | null {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return null;
  return clean.match(/^(.{1,240}?[.!?])(?:\s|$)/)?.[1] ?? clean;
}

export type { ObjectFamily };
