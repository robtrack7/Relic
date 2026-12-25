import { relationshipPhrase } from "@/lib/world/relationship-types";
import type { Link } from "@/lib/world/model";
import type { TieRequest, TieTier } from "./tie-layout";

/**
 * Which ties a Board shows, and at what tier (D41, D43; Figma §5 5C).
 *
 * - The focal card's own ties are Selected: ink, ring ports, pills reading
 *   outward from it.
 * - Ties among its company (the cards it is tied to) are Neighbour: quiet and
 *   unlabelled.
 * - Every other tie the Board has chosen to show is Background.
 * - An unreviewed Librarian proposal is always Proposal, whatever its place.
 * - While the focal card is open in Focus, a tie this Board does not draw at
 *   rest is Revealed: dashed, and its pill offers to show it here.
 * - A relationship that ended is drawn only while its history is being read.
 *
 * Ties run card to card only. A relationship to something not on this Board
 * draws nothing here; Focus is where it is read.
 */

export type TieCard = Readonly<{
  cardId: string;
  objectId: string;
  links: readonly Link[];
  /** Relationships that ended. */
  former?: readonly Link[];
  /** Relationships this Board shows at rest. */
  shown?: readonly string[];
}>;

export type ProjectedTie = TieRequest & Readonly<{
  /** Every relationship the thread stands for, each relative to `from`. */
  links: readonly Link[];
  /** The pill text, or null. Read outward from the focal card when it is an end. */
  labelText: string | null;
  /** The relationship in words, without what the pill adds. */
  predicate: string;
  /** Hover tooltip and accessible name. */
  title: string;
  /** The end that is not the focal card, when one end is. */
  far: string | null;
  /** The name of the far end (the `to` end when neither is focal). */
  farName: string;
}>;

export const DENSE_TIES = 24;

const flip = (direction: Link["direction"]): Link["direction"] => direction === "out" ? "in" : "out";
const identity = (link: Link) => (link.relationshipId ?? link.claimId) as string;
const isProposal = (link: Link) => link.truthState === "pencil" && link.provenance?.kind === "librarian";

/** The predicate as read from `perspective`, which owns `links` when `owned`. */
function phrase(links: readonly Link[], owned: boolean) {
  if (links.length > 1) return `${links.length} relationships`;
  const link = links[0]!;
  return relationshipPhrase(link.claimKind, owned ? link.direction : flip(link.direction));
}

/** "ended Session 9", or just "ended" when nobody said when. */
export const endedPhrase = (link: Link) => `ended${link.ended?.label ? ` ${link.ended.label}` : ""}`;

export function projectTies({ cards, focal, labelSize, inFocus = false, history = false, stacked = new Map() }: {
  cards: readonly TieCard[];
  /** The selected (or focused) card, if exactly one. */
  focal: string | null;
  labelSize: (text: string) => { width: number; height: number };
  /** The focal card is open in Focus, so what this Board leaves out is worth offering. */
  inFocus?: boolean;
  /** Its history is being read, so what ended is drawn too. */
  history?: boolean;
  /**
   * Cards inside collapsed stacks: which stack, and whether it is the top
   * card (the one that stands for the stack).
   */
  stacked?: ReadonlyMap<string, { stack: string; top: boolean }>;
}): { ties: ProjectedTie[]; company: ReadonlySet<string>; pulled: ReadonlySet<string> } {
  const byObject = new Map<string, TieCard>();
  for (const card of cards) if (!byObject.has(card.objectId)) byObject.set(card.objectId, card);
  const byCard = new Map(cards.map(card => [card.cardId, card]));
  // Names travel on links (identity is stable, names are resolved on read).
  const names = new Map<string, string>();
  for (const card of cards) for (const link of card.links) names.set(link.other.objectId, link.other.label);

  type Pair = { from: TieCard; to: TieCard; links: Link[]; seen: Set<string> };
  const pairs = new Map<string, Pair>();
  const add = (owner: TieCard, link: Link) => {
    const other = byObject.get(link.other.objectId);
    if (!other || other.cardId === owner.cardId) return;
    const [from, to] = owner.cardId < other.cardId ? [owner, other] : [other, owner];
    const key = `${from.cardId}~${to.cardId}`;
    const pair = pairs.get(key) ?? { from, to, links: [], seen: new Set<string>() };
    if (pair.seen.has(identity(link))) return;
    pair.seen.add(identity(link));
    pair.links.push(owner === from ? link : { ...link, direction: flip(link.direction) });
    pairs.set(key, pair);
  };

  for (const card of cards) for (const link of card.links) if (link.relationshipId && card.shown?.includes(link.relationshipId)) add(card, link);
  const focalCard = focal ? byCard.get(focal) ?? null : null;
  const company = new Set<string>();
  if (focalCard) {
    for (const link of focalCard.links) {
      const other = byObject.get(link.other.objectId);
      if (other && other.cardId !== focalCard.cardId) { company.add(other.cardId); add(focalCard, link); }
    }
    for (const memberId of company) {
      const member = byCard.get(memberId)!;
      for (const link of member.links) {
        const other = byObject.get(link.other.objectId);
        if (other && company.has(other.cardId)) add(member, link);
      }
    }
  }

  // D41/D42: never tie to a stack as a whole while a card is selected. The
  // selection's ties to a buried member pull that card forward; every other
  // tie into a collapsed stack waits until the selection clears.
  const pulled = new Set<string>();
  if (focalCard) {
    for (const [key, pair] of [...pairs.entries()]) {
      const touchesFocal = pair.from === focalCard || pair.to === focalCard;
      const ends = [pair.from, pair.to].filter(end => end !== focalCard);
      const buried = ends.filter(end => stacked.has(end.cardId) && stacked.get(end.cardId)!.stack !== stacked.get(focalCard.cardId)?.stack);
      if (!buried.length) continue;
      if (touchesFocal) { for (const end of buried) if (!stacked.get(end.cardId)!.top) pulled.add(end.cardId); }
      else pairs.delete(key);
    }
  }

  const dense = pairs.size > DENSE_TIES;
  const ties = [...pairs.entries()].map(([key, pair]): ProjectedTie => {
    const touchesFocal = focalCard !== null && (pair.from === focalCard || pair.to === focalCard);
    const proposal = pair.links.every(isProposal);
    const atRest = pair.links.some(link => link.relationshipId && (pair.from.shown?.includes(link.relationshipId) || pair.to.shown?.includes(link.relationshipId)));
    const tier: TieTier = proposal ? "proposal"
      : touchesFocal ? inFocus && !atRest && pair.links.every(link => link.relationshipId) ? "revealed" : "selected"
      : focalCard && company.has(pair.from.cardId) && company.has(pair.to.cardId) && !dense ? "neighbour"
      : "background";
    // Read outward from the focal card; otherwise from the canonical end.
    const owned = !touchesFocal || pair.from === focalCard;
    const predicate = phrase(pair.links, owned);
    const far = touchesFocal && pair.to === focalCard ? pair.from : pair.to;
    const farName = names.get(far.objectId) ?? "";
    const labelText = tier === "selected" ? predicate : tier === "revealed" ? `${predicate} · Show on board` : null;
    return {
      key, from: pair.from.cardId, to: pair.to.cardId, tier,
      label: labelText ? labelSize(labelText) : null,
      links: pair.links, labelText, predicate, title: tier === "revealed" ? `${predicate} · ${farName}. Show on board` : `${predicate} · ${farName}`,
      far: touchesFocal ? far.cardId : null, farName
    };
  });
  if (focalCard && history) for (const link of focalCard.former ?? []) {
    const other = byObject.get(link.other.objectId);
    if (!other || other === focalCard || stacked.get(other.cardId)?.top === false) continue;
    const predicate = relationshipPhrase(link.claimKind, link.direction), labelText = endedPhrase(link);
    ties.push({
      key: `${focalCard.cardId}~${other.cardId}~${link.claimId}`, from: focalCard.cardId, to: other.cardId, tier: "ended",
      label: labelSize(labelText), links: [link], labelText, predicate, title: `${predicate} · ${link.other.label} · ${labelText}`, far: other.cardId, farName: link.other.label
    });
  }
  return { ties, company, pulled };
}
