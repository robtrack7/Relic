import type { Encounter, Participant, ParticipantId } from "./model";

/**
 * Ranked Encounter Flow (STG-009): the order attention moves in, and the next
 * turn. Pure, so both stores and the carriage agree. Not a combat engine: it
 * decides whose turn it is, nothing else.
 */

/** Flow order: initiative high to low, unrolled last, then the order they joined. */
export function flowOrder<T extends Pick<Participant, "initiative" | "position">>(participants: readonly T[]): T[] {
  return [...participants].sort((a, b) => {
    if (a.initiative === null && b.initiative !== null) return 1;
    if (b.initiative === null && a.initiative !== null) return -1;
    return (b.initiative ?? 0) - (a.initiative ?? 0) || a.position - b.position;
  });
}

/** Who acts next, and in which round. Past the last participant it wraps and the round advances. */
export function nextTurn(encounter: Pick<Encounter, "round" | "current" | "participants">): { round: number; current: ParticipantId | null } {
  const order = flowOrder(encounter.participants);
  if (order.length === 0) return { round: encounter.round, current: null };
  const at = encounter.current === null ? -1 : order.findIndex(item => item.id === encounter.current);
  if (at === -1) return { round: encounter.round, current: order[0]!.id };
  const next = at + 1;
  return next < order.length
    ? { round: encounter.round, current: order[next]!.id }
    : { round: encounter.round + 1, current: order[0]!.id };
}

/** Hit points stay inside 0…max; the GM edits them, nothing applies damage. */
export function clampHp(current: number, max: number): { current: number; max: number } {
  const top = Math.max(1, Math.round(max));
  return { current: Math.min(top, Math.max(0, Math.round(current))), max: top };
}
