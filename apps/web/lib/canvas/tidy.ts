import type { Point, Rect } from "@/lib/desk/viewport";

export type Item = Readonly<{ id: string; rect: Rect; /** Items in different zones never share a column, and never swap sides. */ zone?: number }>;
export type Places = ReadonlyMap<string, Point>;
export type Edge = "left" | "centre" | "right" | "top" | "middle" | "bottom";

const median = (all: readonly number[]) => { const s = [...all].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };

export function align(items: readonly Item[], edge: Edge): Places {
  const left = Math.min(...items.map(i => i.rect.x)), right = Math.max(...items.map(i => i.rect.x + i.rect.width)), top = Math.min(...items.map(i => i.rect.y)), bottom = Math.max(...items.map(i => i.rect.y + i.rect.height));
  return new Map(items.map(({ id, rect: r }) => [id, {
    x: Math.round(edge === "left" ? left : edge === "right" ? right - r.width : edge === "centre" ? (left + right - r.width) / 2 : r.x),
    y: Math.round(edge === "top" ? top : edge === "bottom" ? bottom - r.height : edge === "middle" ? (top + bottom - r.height) / 2 : r.y)
  }]));
}

/** The outer two stay where they are and the rest share the room between them evenly. */
export function distribute(items: readonly Item[], way: "across" | "down"): Places {
  const across = way === "across", start = (r: Rect) => across ? r.x : r.y, size = (r: Rect) => across ? r.width : r.height;
  const row = [...items].sort((a, b) => start(a.rect) + size(a.rect) / 2 - start(b.rect) - size(b.rect) / 2), first = row[0], last = row.at(-1);
  if (!first || !last || row.length < 3) return new Map();
  const gap = (start(last.rect) + size(last.rect) - start(first.rect) - row.reduce((sum, i) => sum + size(i.rect), 0)) / (row.length - 1);
  let at = start(first.rect);
  return new Map(row.map(({ id, rect: r }) => { const to = Math.round(at); at += size(r) + gap; return [id, across ? { x: to, y: Math.round(r.y) } : { x: Math.round(r.x), y: to }]; }));
}

type Track = { at: number; members: Item[] };
/** Things that nearly line up are taken to share one track. */
function tracks(items: readonly Item[], start: (i: Item) => number, near: number): Track[] {
  const found: { first: number; members: Item[] }[] = [];
  for (const item of [...items].sort((a, b) => (a.zone ?? 0) - (b.zone ?? 0) || start(a) - start(b))) {
    const last = found.at(-1);
    if (last && start(item) - last.first <= near && (last.members[0]!.zone ?? 0) === (item.zone ?? 0)) last.members.push(item);
    else found.push({ first: start(item), members: [item] });
  }
  return found.map(t => ({ at: Math.round(median(t.members.map(start))), members: t.members }));
}
/** Steps between tracks that are nearly the same become the same. Bigger gaps were left on purpose, so they stay. */
function even(all: Track[]): Track[] {
  if (all.length < 3) return all;
  const steps = all.slice(1).map((t, i) => t.at - all[i]!.at), usual = median(steps);
  let at = all[0]!.at;
  return all.map((t, i) => { if (i) { const step = steps[i - 1]!; at += Math.abs(step - usual) <= usual * 0.3 ? usual : step; } return { ...t, at: Math.round(at) }; });
}

/**
 * Straighten what is there without rearranging it: near-columns become columns, near-rows become rows,
 * nothing overlaps, and everything stays where the GM remembers it.
 */
export function tidy(items: readonly Item[], gap = 32): Places {
  if (items.length < 2) return new Map();
  const wide = median(items.map(i => i.rect.width)), tall = median(items.map(i => i.rect.height));
  const x = new Map(even(tracks(items, i => i.rect.x, wide * 0.4)).flatMap(t => t.members.map(m => [m.id, t.at] as const)));
  const placed: Rect[] = [], places = new Map<string, Point>();
  const free = (r: Rect) => placed.reduce((low, p) => r.x < p.x + p.width + gap / 2 && p.x < r.x + r.width + gap / 2 && r.y + low < p.y + p.height + gap && p.y < r.y + low + r.height + gap ? Math.max(low, p.y + p.height + gap - r.y) : low, 0);
  const lay = (row: readonly Item[], at: number): void => {
    // Two that would sit on top of each other can't share a row, so the lower one starts the next.
    const now: Item[] = [], next: Item[] = [];
    for (const item of [...row].sort((a, b) => a.rect.y - b.rect.y)) (now.some(n => x.get(n.id)! < x.get(item.id)! + item.rect.width + gap / 2 && x.get(item.id)! < x.get(n.id)! + n.rect.width + gap / 2) ? next : now).push(item);
    let y = at;
    for (let turn = 0; turn < 40; turn++) { const more = Math.max(...now.map(i => free({ ...i.rect, x: x.get(i.id)!, y }))); if (more <= 0) break; y += more; }
    for (const i of now) { const to = { x: x.get(i.id)!, y: Math.round(y) }; places.set(i.id, to); placed.push({ ...i.rect, ...to }); }
    if (next.length) lay(next, Math.max(y + 1, Math.min(...next.map(i => i.rect.y))));
  };
  for (const row of even(tracks(items.map(i => ({ ...i, zone: 0 })), i => i.rect.y, tall * 0.4))) lay(row.members, row.at);
  return places;
}

/** Only what really moved. */
export const changed = (items: readonly Item[], places: Places): Places => new Map([...places].filter(([id, p]) => { const r = items.find(i => i.id === id)?.rect; return r && (Math.abs(r.x - p.x) >= 1 || Math.abs(r.y - p.y) >= 1); }));
