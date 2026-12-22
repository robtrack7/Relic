/** Straightening the Story canvas. Time runs left to right, so nothing crosses Now or the end of a planned session. */
import { changed, tidy, type Item, type Places } from "@/lib/canvas/tidy";
import { GAP_Y, type Heights } from "./actions";
import { standing, stretches } from "./arcs";
import type { StoryDoc, StorySession } from "./model";
import { nowLine } from "./view";

/** Scenes as things to put in order. A stack is one thing, and moves its scenes with it. */
function itemsOf(doc: StoryDoc, sessions: readonly StorySession[], heights: Heights, some?: ReadonlySet<string>): (Item & { members: readonly string[] })[] {
  const places = standing(doc, heights), now = nowLine(doc.story.scenes.filter(s => places.has(s.id)), places, sessions), lines = [...(now ? [now.x] : []), ...stretches(doc, sessions, places).map(s => s.to)];
  const zone = (x: number) => lines.filter(line => x > line).length, folded = new Set(doc.layout.folds.flatMap(f => f.members));
  const single = [...places].filter(([id]) => !folded.has(id)).map(([id, rect]) => ({ id, rect, members: [id], zone: zone(rect.x + rect.width / 2) }));
  const stacks = doc.layout.folds.flatMap(f => { const members = f.members.filter(id => places.has(id)).sort((a, b) => places.get(a)!.x - places.get(b)!.x), rect = members[0] && places.get(members[0]); return rect ? [{ id: f.id, rect, members, zone: zone(rect.x + rect.width / 2) }] : []; });
  return [...single, ...stacks].filter(i => !some || i.members.every(id => some.has(id)));
}

/** Rearranges with one of the shared rules, and lets each planned session's line keep its place between the same scenes. */
export function reorder(doc: StoryDoc, sessions: readonly StorySession[], how: (items: readonly Item[]) => Places, heights: Heights = {}, some?: ReadonlySet<string>): StoryDoc {
  const items = itemsOf(doc, sessions, heights, some), places = changed(items, how(items));
  if (!places.size) return doc;
  const at = { ...doc.layout.at };
  for (const item of items) { const to = places.get(item.id); if (to) for (const id of item.members) at[id] = { x: Math.round(at[id]!.x + to.x - item.rect.x), y: Math.round(at[id]!.y + to.y - item.rect.y) }; }
  const next = { ...doc, layout: { ...doc.layout, at } }, before = standing(doc, heights), after = standing(next, heights);
  if (!doc.layout.arcs) return next;
  const arcs = doc.layout.arcs.map(arc => {
    const sides = [...before].map(([id, r]) => ({ left: r.x + r.width / 2 <= arc.x, r: after.get(id)! })), low = Math.max(-Infinity, ...sides.filter(s => s.left).map(s => s.r.x + s.r.width)), high = Math.min(Infinity, ...sides.filter(s => !s.left).map(s => s.r.x));
    return low < arc.x && arc.x < high ? arc : { ...arc, x: Math.round(high === Infinity ? low + 46 : low === -Infinity ? high - 46 : (low + high) / 2) };
  });
  return { ...next, layout: { ...next.layout, arcs } };
}
export const tidyStory = (doc: StoryDoc, sessions: readonly StorySession[], heights: Heights = {}, some?: ReadonlySet<string>) => reorder(doc, sessions, items => tidy(items, GAP_Y), heights, some);
