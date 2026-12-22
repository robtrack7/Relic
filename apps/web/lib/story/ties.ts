import type { Entity, EntityKind } from "./model";

/** A connection Relic offers for someone the GM has just made. Read as a sentence: from, says, to. */
export type OfferedTie = Readonly<{ id: string; from: string; to: string; kind: string; says: string; /** Offered already ticked. */ likely: boolean }>;

const BETWEEN: Partial<Record<`${EntityKind}-${EntityKind}`, readonly [kind: string, says: string, turned?: true]>> = {
  "person-place": ["location", "is at"], "faction-place": ["location", "is based at"], "thing-place": ["location", "is kept at"], "clue-place": ["location", "is found at"],
  "place-person": ["location", "is at", true], "place-faction": ["location", "is based at", true], "place-thing": ["location", "is kept at", true], "place-clue": ["location", "is found at", true],
  "place-place": ["is adjacent to", "is next to"],
  "person-person": ["knows", "knows"], "person-faction": ["is a member of", "belongs to"], "faction-person": ["is a member of", "belongs to", true],
  "thing-person": ["owns", "owns", true], "person-thing": ["owns", "owns"], "thing-faction": ["owns", "owns", true], "faction-thing": ["owns", "owns"]
};

/** What a new person, place or thing is most likely to be tied to: where the scene happens first, then who else is in it. */
export function offerTies(made: Entity, others: readonly Entity[], most = 4): readonly OfferedTie[] {
  const near = others.filter(o => o.id !== made.id), where = made.kind === "place" ? undefined : near.find(o => o.kind === "place");
  return [...(where ? [where] : []), ...near.filter(o => o.id !== where?.id && !(where && o.kind === "place"))].slice(0, most).map(other => {
    const [kind, says, turned] = BETWEEN[`${made.kind}-${other.kind}`] ?? ["is involved with", "is involved with"];
    return { id: other.id, from: turned ? other.id : made.id, to: turned ? made.id : other.id, kind, says, likely: other.id === where?.id };
  });
}
