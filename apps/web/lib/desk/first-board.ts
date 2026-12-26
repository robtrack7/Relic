/** How a place, faction or thread's own board is laid out the first time it is opened. */
import type { Layout, Link, ObjectRef, RepresentationKind } from "@/lib/world/model";

/** More than this and it stops being a glance. The rest are offered, and wait in the Library. */
export const FIRST_BOARD_LIMIT = 24;

const GROUPS: readonly (readonly [title: string, kinds: readonly (RepresentationKind | null)[]])[] = [
  ["People", ["character"]], ["Places", ["place"]], ["Factions", ["faction"]], ["Things", ["artifact"]],
  ["Events", ["event"]], ["Threads", ["thread"]], ["Notes and sources", ["note", "source", null]]
];
const CARD = { width: 260, height: 160 }, CENTRE = { width: 380, height: 300 };
/** A card grows to about this once its picture arrives. */
const TALL = 250, GAP = 32, AISLE = 150, BETWEEN = 130;

export type FirstBoard = Readonly<{
  centre: Layout;
  groups: readonly Readonly<{ title: string; members: readonly Readonly<{ ref: ObjectRef; layout: Layout }>[] }>[];
}>;

/** Everything something is linked to, once each, in the order the links were made. */
export function linkedTo(objectId: string, links: readonly Link[]): ObjectRef[] {
  const seen = new Set([objectId]);
  return links.flatMap(({ other }) => seen.has(other.objectId) ? [] : (seen.add(other.objectId), [other]));
}

/** The thing itself in the middle, and what it is linked to down either side, gathered by kind. */
export function firstBoard(linked: readonly ObjectRef[], limit = FIRST_BOARD_LIMIT): FirstBoard {
  const byKind = GROUPS.map(([title, kinds]) => ({ title, all: linked.filter(ref => kinds.includes(ref.kind)) })).filter(group => group.all.length);
  // A turn each, so forty people never crowd out the one faction.
  const room = byKind.map(() => 0);
  for (let left = Math.min(limit, linked.length); left > 0;) byKind.forEach((group, i) => { if (left > 0 && room[i]! < group.all.length) { room[i]!++; left--; } });

  const sides = [{ height: 0, groups: [] as { title: string; refs: ObjectRef[]; columns: number; y: number }[] }, { height: 0, groups: [] as { title: string; refs: ObjectRef[]; columns: number; y: number }[] }];
  byKind.forEach((group, i) => {
    const refs = group.all.slice(0, room[i]), columns = refs.length > 6 ? 3 : Math.min(2, refs.length), rows = Math.ceil(refs.length / columns);
    const side = sides[0]!.height <= sides[1]!.height ? sides[0]! : sides[1]!;
    const y = side.height ? side.height + BETWEEN : 0;
    side.groups.push({ title: group.title, refs, columns, y });
    side.height = y + rows * (TALL + GAP) - GAP;
  });
  return {
    centre: { x: -CENTRE.width / 2, y: -CENTRE.height / 2, ...CENTRE },
    groups: sides.flatMap((side, s) => side.groups.map(({ title, refs, columns, y }) => {
      const width = columns * (CARD.width + GAP) - GAP, left = s ? CENTRE.width / 2 + AISLE : -CENTRE.width / 2 - AISLE - width;
      return { title, members: refs.map((ref, i) => ({ ref, layout: { x: left + (i % columns) * (CARD.width + GAP), y: Math.round(y - side.height / 2) + Math.floor(i / columns) * (TALL + GAP), ...CARD } })) };
    }))
  };
}
