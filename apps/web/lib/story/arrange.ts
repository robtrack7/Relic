/** A first place for scenes nobody has placed yet: story time runs left to right, and each thread keeps a row. */
import { CARD_HEIGHT, CARD_WIDTH, type Scene, type StoryDoc } from "./model";
import { clearBelow, GAP_X, GAP_Y, placeBeside } from "./actions";

const STEP_X = CARD_WIDTH + GAP_X;
const STEP_Y = CARD_HEIGHT + GAP_Y * 3;

/** About how tall a card will stand, for placing it before anything has drawn it. Rather too tall than too short. */
export const tallness = (s: Pick<Scene, "kind" | "title" | "text">) => s.kind !== "scene" ? CARD_HEIGHT
  : Math.max(CARD_HEIGHT, 56 + 20 * Math.ceil(s.title.length / 18) + (s.text ? 4 + 16 * Math.min(5, Math.ceil(s.text.length / 26)) : 0));

export function arrange(doc: StoryDoc, order: ReadonlyMap<string, number>): StoryDoc {
  const shelf = new Set(doc.layout.shelf), missing = doc.story.scenes.filter(s => !doc.layout.at[s.id] && !shelf.has(s.id));
  if (!missing.length) return doc;
  const rank = { happened: 0, planned: 1, possible: 2 };
  const queue = [...missing].sort((a, b) => rank[a.state] - rank[b.state] || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  const into = (id: string) => doc.story.links.filter(l => l.to === id).map(l => l.from);

  // Some are placed already, so the new ones go beside what they follow. Otherwise history joins the past and the rest goes after everything else.
  // History never stands past a plan: where one follows close behind, it goes beneath the last thing that happened.
  const past = new Set(doc.story.scenes.filter(s => s.state === "happened").map(s => s.id)), recorded = missing.filter(s => past.has(s.id)).length;
  const plans = doc.story.scenes.flatMap(s => s.state === "planned" && !s.sheet && doc.layout.at[s.id] ? [doc.layout.at[s.id]!.x] : []);
  const heights = Object.fromEntries(doc.story.scenes.map(s => [s.id, tallness(s)]));
  if (Object.keys(doc.layout.at).length) return queue.reduce((now, s) => {
    const own = heights[s.id];
    const from = into(s.id).find(id => now.layout.at[id]);
    const placed = Object.values(now.layout.at), top = Math.min(...placed.map(p => p.y));
    const last = past.has(s.id) ? Object.entries(now.layout.at).filter(([id]) => past.has(id)).map(([, p]) => p).sort((a, b) => b.x - a.x)[0] : undefined;
    const at = from ? placeBeside(now, from, "after", heights, own)
      : last ? clearBelow(now, { x: plans.some(x => x > last.x && x < last.x + STEP_X * 2) ? last.x : last.x + STEP_X, y: last.y }, heights, own)
      : past.has(s.id) ? { x: Math.min(...placed.map(p => p.x)) - recorded * STEP_X, y: top }
      : clearBelow(now, { x: Math.max(0, ...placed.map(p => p.x + STEP_X)), y: top }, heights, own);
    return { ...now, layout: { ...now.layout, at: { ...now.layout.at, [s.id]: at } } };
  }, doc);

  const column = new Map<string, number>(), rows = new Map<string, number>(), taken = new Set<string>();
  const waiting = new Set<string>();
  const place = (id: string): number => {
    const known = column.get(id);
    if (known !== undefined) return known;
    if (waiting.has(id)) return 0;
    waiting.add(id);
    const scene = byId.get(id)!, lane = scene.thread ?? "";
    if (!rows.has(lane)) rows.set(lane, rows.size);
    let at = Math.max(scene.state === "happened" ? 0 : behind, ...into(id).map(from => place(from) + 1));
    let row = rows.get(lane)!;
    // Scenes on one thread queue along its row. Alternatives that follow the same scene stack instead.
    if (taken.has(`${at}:${row}`) && into(id).length) { while (taken.has(`${at}:${row}`)) row++; } else while (taken.has(`${at}:${row}`)) at++;
    taken.add(`${at}:${row}`);
    column.set(id, at);
    spot[id] = { x: at * STEP_X, y: row * STEP_Y };
    return at;
  };
  const byId = new Map(doc.story.scenes.map(s => [s.id, s]));
  const spot: Record<string, { x: number; y: number }> = {};
  let behind = 0;
  for (const s of queue.filter(s => s.state === "happened")) behind = Math.max(behind, place(s.id) + 1);
  for (const s of queue) place(s.id);
  return { ...doc, layout: { ...doc.layout, at: spot } };
}
