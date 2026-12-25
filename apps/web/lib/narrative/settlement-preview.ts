import { laneOrder } from "./lanes";
import { isAhead, type Saga } from "./model";
import { pressureVerb, type SettlementDiff } from "./settlement";
import { layoutWeave, type WeaveNode, type WeaveTone } from "./weave-layout";

/**
 * The Settlement preview (D31; Figma 381:3973): the Weave after settling,
 * cropped to the Threads the Session touched.
 *
 * The full Weave's rules hold (one lane per Thread, S-bends that share a run,
 * Threads meeting only at an Event, status changing at Now). On top, the
 * preview marks what settling changes in Workflow amber: a ring on each beat
 * that inks in, a ring around plans set aside (drawn as ghosts past Now), a
 * pill where a Thread changes state, and the Now frontier moving from the old
 * position to the new one. Nothing here is stored; it is recomputed from the
 * two Sagas every time.
 */

export type PreviewPill = Readonly<{ id: string; text: string; x: number; y: number; width: number }>;
export type PreviewRing = Readonly<{ id: string; x: number; y: number; width: number; height: number; round: boolean }>;
export type PreviewGhost = Readonly<{ id: string; title: string; x: number; y: number }>;
export type PreviewThread = Readonly<{ id: string; name: string; laneY: number; nameY: number; path: string; endX: number; future: WeaveTone | null; spine: boolean }>;

export type SettlementPreviewLayout = Readonly<{
  width: number;
  height: number;
  threads: readonly PreviewThread[];
  nodes: readonly WeaveNode[];
  ghosts: readonly PreviewGhost[];
  rings: readonly PreviewRing[];
  pills: readonly PreviewPill[];
  /** The largest Event that inks in, named on the left of its node. */
  eventLabel: PreviewPill | null;
  was: Readonly<{ x: number; label: string; pill: PreviewPill }>;
  now: Readonly<{ x: number; label: string; pill: PreviewPill }>;
  frontier: Readonly<{ top: number; bottom: number; arrowY: number }>;
}>;

const PILL_HEIGHT = 24;
/** Instrument/Meta 11 in a pill with 8px sides (Figma: "escalates" is 64 wide). */
export const previewPillWidth = (text: string) => Math.ceil(text.length * 5.4) + 16;
/** Thread names: Cormorant italic 17. */
const nameWidth = (name: string) => Math.ceil(name.length * 7.4);

type Rect = { x: number; y: number; width: number; height: number };
const clash = (a: Rect, b: Rect, gap = 4) => a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap;
const pillRect = (pill: PreviewPill): Rect => ({ x: pill.x - pill.width / 2, y: pill.y - PILL_HEIGHT / 2, width: pill.width, height: PILL_HEIGHT });

export function layoutSettlementPreview(after: Saga, diff: SettlementDiff, { width = 312, measure = previewPillWidth }: { width?: number; measure?: (text: string) => number } = {}): SettlementPreviewLayout {
  const inkedIds = new Set(diff.inked.map(beat => beat.id));
  // Ghosts are the plans settling sets aside. A fork's alternatives are not
  // ghosted here: they were one open question, and the inked Event answers it.
  const ghostBeats = diff.setAside.filter(beat => !beat.forkId);
  const touched = new Set<string>([
    ...diff.inked.flatMap(beat => beat.threadIds),
    ...ghostBeats.flatMap(beat => beat.threadIds.slice(0, 1)),
    ...diff.threads.map(thread => thread.threadId)
  ]);
  const lanes = laneOrder(after).filter(thread => touched.has(thread.id));

  const pitch = 56;
  const top = 50;
  const firstLane = top + 30;
  const lastLane = firstLane + (lanes.length - 1) * pitch;
  const bottom = lastLane + 44;
  const wasX = Math.round(width * 0.32);
  const nowX = Math.round(width * 0.756);

  // The Weave engine lays out the inked beats in a pinned window between the two Nows.
  const window: Saga = {
    ...after,
    threads: lanes,
    beats: after.beats.filter(beat => inkedIds.has(beat.id)).map(beat => ({ ...beat, threadIds: beat.threadIds.filter(id => touched.has(id)) })),
    forks: [],
    arcs: after.arcs
  };
  const weave = layoutWeave(window, { left: 12, right: width - 2, top, bottom: top + 30 + lanes.length * pitch }, { gutter: 0, frame: { from: wasX, now: nowX } });

  const laneY = new Map(weave.threads.map(thread => [thread.id, thread.laneY]));
  const threads: PreviewThread[] = weave.threads.map(thread => {
    const source = after.threads.find(candidate => candidate.id === thread.id)!;
    const ahead = after.beats.filter(beat => beat.order > after.now.order && isAhead(beat) && beat.state !== "set-aside" && beat.threadIds.includes(thread.id));
    // A Thread with no beat in the window still runs its lane.
    const path = thread.path || `M12 ${thread.laneY}L${width - 2} ${thread.laneY}`;
    const endX = thread.path ? thread.endX : width - 2;
    const ended = endX < nowX;
    const future: WeaveTone | null = ended ? null : ahead.some(beat => beat.state === "planned" || beat.state === "revised") ? "planned" : "possible";
    return { id: thread.id, name: thread.name, laneY: thread.laneY, nameY: thread.laneY - 17, path, endX, future, spine: Boolean(source.spine) };
  });

  // Ghosts sit past Now on their first Thread's lane, in story order.
  const ghostOrder = [...ghostBeats].sort((a, b) => a.order - b.order);
  const ghosts: PreviewGhost[] = ghostOrder.map((beat, index) => ({ id: beat.id, title: beat.title, x: nowX + 22 + index * 32, y: laneY.get(beat.threadIds[0]!) ?? firstLane }));

  const rings: PreviewRing[] = weave.nodes.map(node => {
    const r = node.kind === "event" ? 19 : 12;
    return { id: `ring-${node.id}`, x: node.x - r, y: node.y - r, width: r * 2, height: r * 2, round: true };
  });
  // One ring per lane around its ghosts.
  const ghostRows = new Map<number, PreviewGhost[]>();
  for (const ghost of ghosts) ghostRows.set(ghost.y, [...(ghostRows.get(ghost.y) ?? []), ghost]);
  for (const [y, row] of ghostRows) {
    const minX = Math.min(...row.map(ghost => ghost.x)) - 12;
    const maxX = Math.max(...row.map(ghost => ghost.x)) + 12;
    rings.push({ id: `ghosts-${y}`, x: minX, y: y - 12, width: maxX - minX, height: 24, round: row.length === 1 });
  }

  // Pills: try above the lane, then below; a Thread whose lane ends wears its pill on the lane.
  // Thread names (italic, above each lane) and change rings are obstacles.
  const taken: Rect[] = [
    ...rings.map(ring => ({ x: ring.x, y: ring.y, width: ring.width, height: ring.height })),
    ...threads.map(thread => ({ x: 12, y: thread.nameY - 11, width: nameWidth(thread.name), height: 22 }))
  ];
  const pills: PreviewPill[] = [];
  const place = (id: string, text: string, x: number, ys: readonly number[], minX: number, maxX: number) => {
    const pillWidth = measure(text);
    const cx = Math.min(maxX - pillWidth / 2, Math.max(minX + pillWidth / 2, x));
    for (const y of ys) {
      const pill = { id, text, x: cx, y, width: pillWidth };
      if (taken.some(rect => clash(rect, pillRect(pill)))) continue;
      taken.push(pillRect(pill));
      pills.push(pill);
      return pill;
    }
    return null;
  };
  const right = { minX: nowX + 6, maxX: width - 4 };
  for (const shift of diff.threads) {
    const y = laneY.get(shift.threadId);
    const thread = threads.find(candidate => candidate.id === shift.threadId);
    if (y === undefined || !thread) continue;
    const text = pressureVerb(shift.to);
    const ys = thread.future === null ? [y, y + 28, y - 28] : [y - 28, y + 28];
    place(`thread-${shift.threadId}`, text, right.minX + measure(text) / 2, ys, right.minX, right.maxX);
  }
  // One pill names every ghost; it sits by the lowest row that has room.
  const ghostYs = [...ghostRows.keys()].sort((a, b) => b - a);
  if (ghostYs.length) {
    const cx = (Math.min(...ghosts.map(ghost => ghost.x)) + Math.max(...ghosts.map(ghost => ghost.x))) / 2;
    place("set-aside", "set aside", cx, ghostYs.flatMap(y => [y + 28, y - 28]), right.minX, right.maxX);
  }
  if (diff.inked.length) {
    const xs = weave.nodes.map(node => node.x);
    const cx = xs.reduce((sum, x) => sum + x, 0) / Math.max(1, xs.length);
    const text = `${diff.inked.length} ${diff.inked.length === 1 ? "Event inks" : "Events ink"} in`;
    place("inked", text, cx, [lastLane + 26, lastLane - 28], 12, nowX - 4);
  }

  // One inked Event is named: the most-shared one that has clear room
  // (left of its node on the lane, else under or over it).
  let eventLabel: PreviewPill | null = null;
  const events = [...weave.nodes].filter(node => node.kind === "event").sort((a, b) => b.threadIds.length - a.threadIds.length || a.x - b.x);
  for (const node of events) {
    const text = after.beats.find(beat => beat.id === node.id)?.title ?? node.title;
    const labelWidth = measure(text);
    const candidates = [
      { x: node.x - 26 - labelWidth / 2, y: node.y },
      { x: node.x, y: node.y + 30 },
      { x: node.x, y: node.y - 30 }
    ].map(spot => ({ id: `label-${node.id}`, text, x: Math.max(12 + labelWidth / 2, spot.x), y: spot.y, width: labelWidth }));
    eventLabel = candidates.find(candidate => candidate.x + labelWidth / 2 < nowX - 4 && candidate.y - PILL_HEIGHT / 2 > firstLane - 26 && !taken.some(rect => clash(rect, pillRect(candidate), 2))) ?? null;
    if (eventLabel) { taken.push(pillRect(eventLabel)); break; }
  }

  const wasText = diff.now.from;
  const nowText = `Present · ${diff.now.to}`;
  const wasPill = { id: "was", text: wasText, x: wasX, y: 19.5, width: measure(wasText) };
  const nowWidth = measure(nowText) + 14;
  const nowPill = { id: "now", text: nowText, x: Math.min(width - 2 - nowWidth / 2, nowX), y: 19.5, width: nowWidth };
  const wasClamped = { ...wasPill, x: Math.min(wasPill.x, nowPill.x - nowPill.width / 2 - 8 - wasPill.width / 2) };

  return {
    width, height: bottom,
    threads, nodes: weave.nodes, ghosts, rings, pills, eventLabel,
    was: { x: wasX, label: wasText, pill: wasClamped },
    now: { x: nowX, label: nowText, pill: nowPill },
    frontier: { top: 36, bottom: bottom - 6, arrowY: 44 }
  };
}
