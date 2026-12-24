import { cardTitle, type DeskCard, type RepresentationKind } from "@/lib/world/model";
import { objectMedia, objectProse } from "@/lib/world/object-presentation";

const MANY: Record<RepresentationKind, string> = { character: "Characters", place: "Places", faction: "Factions", artifact: "Artifacts", source: "Sources", event: "Events", thread: "Threads", note: "Notes" };

/** What a new group is called: what its cards share, or nothing pretending to be a name. */
export function groupName(cards: readonly DeskCard[], taken: readonly string[] = []): string {
  const name = shared(cards) ?? "Unnamed group";
  let next = name;
  for (let n = 2; taken.includes(next); n++) next = `${name} ${n}`;
  return next;
}

function shared(cards: readonly DeskCard[]): string | null {
  const [first] = cards;
  if (!first) return null;
  if (cards.length > 1) {
    // Everything here is tied to one thing: a place and its people, a faction and its members.
    const ties = cards.map(card => new Map([[card.objectId as string, cardTitle(card)], ...card.links.map(link => [link.other.objectId as string, link.other.label] as [string, string])]));
    const common = [...ties[0]!].find(([id, label]) => label && label !== "Unnamed" && ties.every(tie => tie.has(id)));
    if (common) return common[1].slice(0, 120);
  }
  if (cards.every(card => !card.representation && objectMedia(card) && !objectProse(card).trim())) return "Pictures";
  const kind = first.representation?.kind;
  return kind && cards.every(card => card.representation?.kind === kind) ? MANY[kind] : null;
}
