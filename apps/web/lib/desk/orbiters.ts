/** Who and what stands around a card when its connections are opened. */
import type { Orbiter } from "@/lib/story/orbit";
import type { Link } from "@/lib/world/model";
import { objectInitials } from "@/lib/world/object-presentation";
import { relationshipPhrase } from "@/lib/world/relationship-types";

export const ORBIT_LIMIT = 6;
export const MORE = "more";
const KIND: Record<string, Orbiter["kind"]> = { character: "person", place: "place", faction: "faction", artifact: "thing" };
const GLYPH = new Set(["event", "thread", "source"]);

/** One seat each, however many ways two things are tied. Past six, the last seat counts the rest. */
export function orbitersOf(links: readonly Link[], limit = ORBIT_LIMIT): Orbiter[] {
  const all = new Map<string, { link: Link; parts: string[] }>();
  for (const link of links) {
    const phrase = relationshipPhrase(link.claimKind, link.direction), known = all.get(link.other.objectId);
    if (!known) all.set(link.other.objectId, { link, parts: [phrase] });
    else if (!known.parts.includes(phrase)) known.parts.push(phrase);
  }
  const seats = [...all.values()], shown = seats.slice(0, limit), rest = seats.slice(limit);
  const orbiters: Orbiter[] = shown.map(({ link: { other }, parts }) => ({
    id: other.objectId, name: other.label, kind: KIND[other.kind ?? ""] ?? "clue", part: parts.join(", "),
    ...(other.image ? { image: other.image } : other.kind === "character" || other.kind === "faction" ? { mark: objectInitials(other.label) } : GLYPH.has(other.kind ?? "") ? { glyph: other.kind as Orbiter["glyph"] } : {})
  }));
  return rest.length ? [...orbiters, { id: MORE, name: `${rest.length} more`, kind: "clue", mark: `+${rest.length}`, members: rest.map(({ link }) => link.other.objectId) }] : orbiters;
}
export const connectionCount = (links: readonly Link[]) => new Set(links.map(link => link.other.objectId)).size;
