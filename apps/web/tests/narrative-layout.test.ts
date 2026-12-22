import { describe, expect, it } from "vitest";

import { IRONSHORE } from "@/lib/narrative/fixtures/ironshore";
import { laneOrder } from "@/lib/narrative/lanes";
import { liveBeats } from "@/lib/narrative/model";
import { projectWorldSaga } from "@/lib/narrative/project-world";
import { layoutWeave } from "@/lib/narrative/weave-layout";
import { OBJECT_DESK, OBJECT_WORKSPACE } from "@/components/world-objects/object-fixtures";

const BOX = { left: 104, right: 1360, top: 226, bottom: 700 };

describe("Thread lanes, as the Settlement preview draws them", () => {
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
