import { cardTitle, cardSheet, type Claim, type DeskCard, type Link, type ObjectRef } from "./model";
import { cardFacePreference, objectFamily, objectField, objectInitials, objectMedia, objectProse, type ObjectFamily, type CardFacePreference } from "./object-presentation";
import type { StoryDevelopment } from "./object-projection";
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

/** The parts of a record a face reads: a placed card has them, and so does an opened entity. */
export type CardRecord = Pick<DeskCard, "body" | "maturity" | "representation" | "sheet" | "claims" | "links" | "threadPlan">;

type Identity = Readonly<{ title: string; label: string | null; pencil: boolean; composition: CardFacePreference }>;

export type WorldCardView = Identity & (
  | Readonly<{ family: "character"; portrait: CardMedia | null; initials: string; pc: boolean; byline: string | null; facts: readonly CardFact[]; faces: CardFaces | null }>
  | Readonly<{ family: "place"; image: CardMedia | null; description: string | null }>
  | Readonly<{ family: "faction"; emblem: string; quote: string | null; faces: CardFaces | null }>
  | Readonly<{ family: "artifact"; image: CardMedia | null; initials: string; quote: string | null; holder: string | null }>
  | Readonly<{ family: "source"; scan: CardMedia | null; pages: string | null; description: string | null; extent: string | null; citedBy: number }>
  | Readonly<{ family: "event"; date: string | null; description: string | null; where: string | null }>
  | Readonly<{ family: "thread"; pressure: ThreadPressure | null; question: string | null; progress: Readonly<{ established: number; total: number }> | null; movedIn: number | null }>
  | Readonly<{ family: "fragment" | "note"; image: CardMedia | null; name: string | null; text: string; context: string | null }>
);

/** How many faces a footer shows before "+N". */
export const FACE_LIMIT = 3;

/** Relationships that make a character part of a faction, read from the character's side. */
const AFFILIATION = new Set(["allegiance", "member-of", "envoy of", "captains", "leads", "serves"]);
/** Relationships that make an object held: "held by" from the object, "owns" towards it. */
const HELD_BY = "held by";

export function worldCardView(card: CardRecord, claims: readonly Claim[], links: readonly Link[]): WorldCardView {
  const family = objectFamily(card);
  const title = cardSheet(card).label?.trim() || firstLine(objectProse(card)) || cardTitle(card) || "Untitled";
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
        : claim("allegiance") ? { label: "Faction", value: claim("allegiance")! }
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
      const threads = new Set(links.filter(link => link.other.kind === "thread").map(link => link.other.objectId));
      return {
        ...identity, family, scan: media, description,
        pages: field(card, "page") ?? (pages ? `1 / ${pages}` : null),
        extent: pages ? `${pages} ${pages === 1 ? "page" : "pages"}` : null,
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
      return { ...identity, family: family === "note" ? "note" : "fragment", image: media, name: family === "note" ? null : cardSheet(card).label?.trim() || (objectProse(card).trim() ? null : cardTitle(card) || null), text: objectProse(card).trim() || (family === "note" ? card.representation?.label?.trim() ?? "" : ""), context: heard };
    }
  }
}

/** What an Expanded Card adds under the same identity (Figma 49:69 §1): one paragraph, three facts, ties. */
export type ExpandedCardView = Readonly<{
  /** The role line, falling back to what the character does. */
  label: string | null;
  prose: string | null;
  /** Everything written, for a card given the room to show it. */
  full: string | null;
  quote: string | null;
  notes: readonly Readonly<{ label: string; items: readonly string[] }>[];
  facts: readonly CardFact[];
  ties: Readonly<{ label: string; links: readonly Link[]; more: number }> | null;
  /** The count at the strip's far end: "2 threads", "3 sources". */
  tail: string | null;
}>;

const LIMIT = 3;
/** Which facts each family answers with, best first; a card shows three. */
const FACTS: Record<ObjectFamily, readonly (readonly [string, string])[]> = {
  character: [["origin", "Origin"], ["status", "Status"], ["location", "Location"], ["disposition", "Disposition"], ["occupation", "Occupation"], ["ancestry", "Ancestry"]],
  place: [["region", "Region"], ["status", "Status"], ["danger", "Danger"], ["climate", "Weather"], ["ruler", "Ruler"], ["terrain", "Terrain"], ["population", "Population"]],
  faction: [["leader", "Leader"], ["goal", "Wants"], ["status", "Status"], ["seat", "Seat"], ["size", "Scale"]],
  artifact: [["location", "Location"], ["origin", "Origin"], ["rarity", "Rarity"], ["attunement", "Attunement"]],
  event: [["participants", "Who"], ["consequence", "What followed"]],
  source: [["origin", "Origin"], ["sourceType", "Kind"], ["citation", "Reference"]],
  thread: [["status", "Status"], ["stakes", "Stakes"], ["next", "Next"]],
  fragment: [], note: []
};

export function expandedCardView(card: CardRecord, claims: readonly Claim[], links: readonly Link[], developments: readonly StoryDevelopment[] = []): ExpandedCardView {
  const view = worldCardView(card, claims, links), named = involved(links);
  const known = (key: string) => current(claims.filter(item => item.claimKind === key))?.value?.trim() || field(card, key);
  const facts: CardFact[] = [];
  const add = (label: string, value: string | null | undefined) => { if (value && !facts.some(fact => fact.label === label)) facts.push({ label, value }); };
  if (view.family === "character") view.facts.filter(fact => fact.label !== "Status").forEach(fact => add(fact.label, fact.value));
  if (view.family === "artifact") add("Held by", view.holder);
  if (view.family === "event") add("Where", view.where);
  if (view.family === "source") { const confidence = field(card, "confidence"); add("Confidence", confidence ? confidence.charAt(0).toUpperCase() + confidence.slice(1) : confidence); }
  if (view.family === "thread") {
    if (view.progress) add("Progress", `${view.progress.established} of ${view.progress.total} beats`);
    if (view.movedIn) add("Last moved", `Session ${view.movedIn}`);
  }
  const role = view.label ?? (view.family === "character" ? known("occupation") : null);
  // A fact the lockup already states is not repeated beneath it.
  for (const [key, label] of FACTS[view.family]) { if (view.family === "thread" && key === "status" && view.pressure) continue; const value = known(key); if (value && value.toLowerCase() !== role?.toLowerCase()) add(label, value); }

  const threads = unique(named.filter(link => link.other.kind === "thread")), sources = unique(named.filter(link => link.other.kind === "source"));
  const people = unique(named.filter(link => link.other.kind !== "thread" && link.other.kind !== "source"));
  const led = view.family === "place" && threads.length ? threads : people.length ? people : threads;
  const count = led === threads ? sources : threads;
  const concerns = (field(card, "concerns") ?? "").split(/\n+/).map(line => line.replace(/^[-*•]\s*/, "").trim()).filter(Boolean).slice(0, LIMIT);
  const paragraph = objectProse(card).trim().split(/\n\s*\n/)[0]?.trim() || null;
  const written = objectProse(card).trim();
  const said = view.family === "fragment" || view.family === "note" || paragraph === view.title || (view.family === "thread" && paragraph === view.question);
  const quote = field(card, "quote");
  return {
    label: role,
    prose: said ? null : paragraph,
    full: said ? null : written || null,
    quote: view.family === "character" && view.byline !== quote ? quote : null,
    notes: view.family === "thread" ? [{ label: "Concerns", items: concerns }, { label: "Recent developments", items: developments.slice(-LIMIT).map(item => item.summary) }].filter(note => note.items.length) : [],
    facts: facts.slice(0, LIMIT),
    ties: led.length ? { label: led === threads ? (led.length > 1 ? "Threads" : "Thread") : "Ties", links: led.slice(0, LIMIT), more: Math.max(0, led.length - LIMIT) } : null,
    tail: count.length ? `${count.length} ${count === sources ? "source" : "thread"}${count.length === 1 ? "" : "s"}` : null
  };
}

function unique(links: readonly Link[]): readonly Link[] {
  return links.filter((link, index) => links.findIndex(other => other.other.objectId === link.other.objectId) === index);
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

function field(card: CardRecord, key: string): string | null {
  return objectField(card, key).trim() || null;
}

function isPressure(value: string | null): value is ThreadPressure {
  return value === "dormant" || value === "active" || value === "escalating" || value === "resolved";
}

/** What a small card leaves out, for one with room to spare: the rest of the writing, then more facts, then ties. */
export type RoomyCardView = Readonly<{ text: string | null; facts: readonly CardFact[]; ties: string | null }>;
export function roomyCardView(card: CardRecord, claims: readonly Claim[], links: readonly Link[]): RoomyCardView {
  const view = worldCardView(card, claims, links), more = expandedCardView(card, claims, links);
  const opening = "description" in view ? view.description : null, clean = more.full;
  // The opening sentence is already on the card. Carry on from there when it is the same words.
  const text = clean && opening && clean.startsWith(opening) ? clean.slice(opening.length).trim() : clean;
  const shown = new Set("facts" in view ? view.facts.map(fact => fact.label) : view.family === "artifact" && view.holder ? ["Held by"] : view.family === "event" && view.where ? ["Where"] : view.family === "source" ? ["Confidence"] : []);
  return {
    // A blank line between paragraphs is room a card does not have.
    text: text?.replace(/\n\s*\n/g, "\n") || null,
    facts: more.facts.filter(fact => !shown.has(fact.label)),
    ties: more.ties ? `${more.ties.links.map(link => link.other.label).join(" · ")}${more.ties.more ? ` +${more.ties.more}` : ""}` : null
  };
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
