import { describe, expect, it } from "vitest";

import { layoutChronicle, markSize } from "@/lib/narrative/chronicle-layout";
import { IRONSHORE } from "@/lib/narrative/fixtures/ironshore";
import { laneOrder } from "@/lib/narrative/lanes";
import { carryPossibility, liveBeats } from "@/lib/narrative/model";
import { projectWorldSaga } from "@/lib/narrative/project-world";
import { layoutRipples, wakeOf } from "@/lib/narrative/ripples-layout";
import { layoutWeave } from "@/lib/narrative/weave-layout";
import { OBJECT_DESK, OBJECT_WORKSPACE } from "@/components/world-objects/object-fixtures";

const BOX = { left: 104, right: 1360, top: 226, bottom: 700 };
type Rect = { x: number; y: number; width: number; height: number };
const overlap = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe("Chronicle (page 04 §F–I)", () => {
  const layout = layoutChronicle(IRONSHORE, BOX);

  it("sizes marks by consequence and leaves set-aside beats out of the record", () => {
    expect(markSize({ weight: 1 } as never)).toBe(8);
    expect(markSize({ weight: 3 } as never)).toBe(16);
    const drawn = new Set(layout.marks.map(mark => mark.beatId));
    expect(IRONSHORE.beats.filter(beat => beat.state === "set-aside").some(beat => drawn.has(beat.id))).toBe(false);
  });

  it("draws one straight vertical tie per shared Event and gaps the rows it passes", () => {
    for (const tie of layout.ties) {
      const members = layout.marks.filter(mark => mark.beatId === tie.beatId);
      expect(members.length).toBeGreaterThan(1);
      for (const gap of tie.gaps) expect(members.some(mark => mark.y === gap)).toBe(false);
    }
    expect(layout.ties.some(tie => tie.gaps.length > 0)).toBe(true);
  });

  it("puts x in story order and compresses unplayed history behind the break", () => {
    const xs = layout.slots.map(slot => slot.x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
    expect(layout.breakX).not.toBeNull();
    expect(layout.marks.find(mark => mark.beatId === "b01")!.x).toBeLessThan(layout.breakX!);
  });

  it("never lets two labels touch, and never hangs one into the header", () => {
    for (const [i, a] of layout.labels.entries()) {
      expect(a.y - 11).toBeGreaterThan(Math.min(...layout.rows.map(row => row.y)));
      for (const b of layout.labels.slice(i + 1)) expect(overlap({ x: a.x - a.width / 2, y: a.y - 11, width: a.width, height: 22 }, { x: b.x - b.width / 2, y: b.y - 11, width: b.width, height: 22 })).toBe(false);
    }
    expect(layout.labels.length).toBeGreaterThanOrEqual(5);
  });

  it("as played: Sessions are the rows, and a beat told late is marked", () => {
    const played = layoutChronicle(IRONSHORE, BOX, { clock: "played" });
    expect(played.rows[0]!.name).toBe("Session 1");
    expect(played.toldLate.length).toBeGreaterThan(0);
  });

  it("standing at a past position moves the cursor and names it", () => {
    const asOf = layoutChronicle(IRONSHORE, BOX, { asOf: 11 });
    expect(asOf.now.x).toBeLessThan(layout.now.x);
    expect(asOf.now.label).toMatch(/^As of Session \d+/);
  });
});

describe("Weave (page 04 §A–E)", () => {
  const layout = layoutWeave(IRONSHORE, BOX);

  it("keeps every Thread x-monotone", () => {
    for (const thread of layout.threads) {
      const coords = [...thread.path.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map(match => Number(match[1]));
      for (let i = 0; i + 3 < coords.length; i += 3) expect(coords[i + 3]!).toBeGreaterThanOrEqual(coords[i]! - 0.001);
    }
  });

  it("brings every member of an Event to the Event, and keeps the paths on the plot", () => {
    for (const node of layout.nodes.filter(candidate => candidate.kind === "event")) {
      for (const id of node.threadIds) {
        const thread = layout.threads.find(candidate => candidate.id === id)!;
        expect(thread.samples.some(point => Math.abs(point.x - node.x) < 7 && Math.abs(point.y - node.y) < 2)).toBe(true);
      }
    }
    for (const thread of layout.threads) for (const point of thread.samples) expect(point.x).toBeLessThanOrEqual(layout.plotRight + 0.5);
  });

  it("collapses a fork's alternatives into one open question", () => {
    expect(layout.nodes.filter(node => node.kind === "fork")).toHaveLength(1);
    expect(layout.nodes.find(node => node.kind === "fork")!.title).toBe("Who reaches the Spire first?");
  });

  it("orders lanes so Events stay local", () => {
    const order = laneOrder(IRONSHORE).map(thread => thread.id);
    const span = (ids: readonly string[]) => liveBeats(IRONSHORE).filter(beat => beat.threadIds.length > 1)
      .reduce((sum, beat) => { const lanes = beat.threadIds.map(id => ids.indexOf(id)); return sum + Math.max(...lanes) - Math.min(...lanes); }, 0);
    expect(span(order)).toBeLessThan(span(IRONSHORE.threads.map(thread => thread.id)));
  });
});

describe("Ripples (page 04 §J–L)", () => {
  const field = { left: 120, top: 236, width: 1200, height: 460 };

  it("shows two orders at Now and folds the rest", () => {
    const layout = layoutRipples(IRONSHORE, field);
    expect(new Set(layout.nodes.map(node => node.order))).toEqual(new Set([1, 2]));
    expect(layout.nodes.find(node => node.id === "q4")).toMatchObject({ reachedTwoWays: true });
    expect(layout.nodes.find(node => node.id === "q4")!.folded).toBeGreaterThan(0);
    expect(layout.exclusions).toHaveLength(1);
    expect(layout.edges.find(edge => edge.from === "p3" && edge.to === "q4")?.assumption).toBe("if the writ reaches the harbour");
  });

  it("numbers orders globally and leaves a wake to Now on refocus", () => {
    const layout = layoutRipples(IRONSHORE, field, { focus: "q4" });
    expect(layout.origin.order).toBe(2);
    expect(layout.nodes.every(node => node.order >= 3)).toBe(true);
    expect(layout.wake[0]).toMatchObject({ id: "now", now: true });
    expect(wakeOf(IRONSHORE, "q4")).toEqual(["p2", "q4"]);
  });

  it("starts every child clear of its parent's pill", () => {
    const layout = layoutRipples(IRONSHORE, field);
    for (const edge of layout.edges) {
      const to = layout.nodes.find(node => node.id === edge.to)!;
      const from = edge.from === "now" ? layout.origin : layout.nodes.find(node => node.id === edge.from)!;
      expect(to.x).toBeGreaterThan(from.x);
    }
  });

  it("carries a possibility into the Weave as a planned Beat on its pressure's Threads", () => {
    const carried = carryPossibility(IRONSHORE, "p3");
    const beat = carried.beats.find(candidate => candidate.id === "carried-p3")!;
    expect(beat).toMatchObject({ state: "planned", threadIds: ["T7"] });
    expect(beat.order).toBeGreaterThan(IRONSHORE.now.order);
    expect(carried.possibilities.find(possibility => possibility.id === "p3")?.carried).toBe(true);
    expect(carryPossibility(carried, "p3")).toBe(carried);
  });
});

describe("a world's own Saga", () => {
  it("reads Threads and placed Events from world material, and declines when there are none", () => {
    expect(projectWorldSaga(OBJECT_WORKSPACE, OBJECT_DESK.cards)).toBeNull();
    const thread = OBJECT_DESK.cards.find(card => card.representation?.kind === "thread")!;
    const event = { ...OBJECT_DESK.cards[0]!, objectId: "evt" as never, cardId: "evt-card" as never, maturity: "ink" as const,
      representation: { ...thread.representation!, kind: "event" as const },
      claims: [{ ...(OBJECT_DESK.cards[0]!.claims[0]!), story: { order: 4, precision: "relative" as const, label: null } }],
      links: [{ ...thread.links[0]!, other: { objectId: thread.objectId, label: "The Bell", kind: "thread" as const } }] };
    const saga = projectWorldSaga(OBJECT_WORKSPACE, [...OBJECT_DESK.cards, event])!;
    expect(saga.source).toBe("world");
    expect(saga.beats).toHaveLength(1);
    expect(saga.beats[0]).toMatchObject({ order: 4, threadIds: [thread.objectId], state: "established" });
  });
});
