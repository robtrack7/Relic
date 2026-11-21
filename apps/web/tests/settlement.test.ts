import { describe, expect, it } from "vitest";

import { IRONSHORE } from "@/lib/narrative/fixtures/ironshore";
import { IRONSHORE_BEFORE_SESSION_11, SESSION_11_CHANGES } from "@/lib/narrative/fixtures/ironshore-session-11";
import { applySettlement, describeSettlement, reviewProgress, settlementDiff, type Decisions } from "@/lib/narrative/settlement";
import { layoutSettlementPreview, previewPillWidth } from "@/lib/narrative/settlement-preview";

const before = IRONSHORE_BEFORE_SESSION_11;
const set = SESSION_11_CHANGES;
const ALL: Decisions = { "w-oathbreaker": "accepted", "r-midsummer": "accepted", "r-revise": "accepted" };
const byId = (beats: typeof IRONSHORE.beats) => new Map(beats.map(beat => [beat.id, beat]));

describe("Settlement (REV-002) over the narrative read model", () => {
  it("counts rows by the changes they carry: 9 of 14 reviewed", () => {
    expect(reviewProgress(set, {})).toEqual({ total: 14, reviewed: 9, events: 3, world: 4, weave: 7 });
    expect(reviewProgress(set, { "r-revise": "declined" }).reviewed).toBe(11);
  });

  it("settling every item reproduces the reference saga", () => {
    const after = applySettlement(before, set, ALL, "settle");
    const expected = byId(IRONSHORE.beats);
    const actual = byId(after.beats);
    expect([...actual.keys()].sort()).toEqual([...expected.keys()].sort());
    for (const [id, beat] of expected) expect(actual.get(id)).toMatchObject({ state: beat.state, title: beat.title, ...(beat.session ? { session: beat.session } : {}) });
    expect(after.now).toEqual(IRONSHORE.now);
    expect(after.threads).toEqual(IRONSHORE.threads);
    expect(after.forks.find(fork => fork.id === "F1")).toMatchObject({ state: "resolved-unexpectedly", resolvedBy: "b23" });
  });

  it("never lets a pending item become history on its own", () => {
    const settled = applySettlement(before, set, {}, "settle");
    expect(byId(settled.beats).get("b25")!.state).toBe("planned");
    // The preview shows the proposal as it stands, but leaves revisions to the GM's wording.
    const preview = applySettlement(before, set, {}, "preview");
    expect(byId(preview.beats).get("b25")!.state).toBe("set-aside");
    expect(byId(preview.beats).get("b27")!.state).toBe("planned");
    // Keep is an answer: the plans stay.
    expect(byId(applySettlement(before, set, { "r-midsummer": "declined" }).beats).get("b26")!.state).toBe("planned");
  });

  it("reads the consequences the way the panel states them", () => {
    const after = applySettlement(before, set);
    const lines = describeSettlement(settlementDiff(before, after, set));
    expect(lines.map(line => line.heading)).toEqual(["Now moves", "3 Events", "1 Relationship ends, 1 begins", "2 Threads change state", "5 beats set aside, 2 to revise"]);
    expect(lines[1]!.body).toBe("enter the Chronicle. Two were never planned in the Weave.");
    expect(lines[3]!.body).toBe("Mara's Debt resolves and its lane ends. The Sable Fleet escalates.");
  });
});

describe("Settlement preview: the Weave after settling (D31)", () => {
  const after = applySettlement(before, set);
  const diff = settlementDiff(before, after, set);
  const layout = layoutSettlementPreview(after, diff);

  it("crops the Weave to the Threads the Session touched, in shared lane order", () => {
    expect(layout.threads.map(thread => thread.id).sort()).toEqual(["T1", "T2", "T3", "T5"]);
    expect(layout.threads.find(thread => thread.id === "T2")!.future).toBeNull();
    expect(layout.threads.find(thread => thread.id === "T1")!.future).toBe("planned");
  });

  it("puts every inked beat between the old Now and the new one, each with a ring", () => {
    expect(layout.nodes).toHaveLength(3);
    for (const node of layout.nodes) {
      expect(node.x).toBeGreaterThan(layout.was.x);
      expect(node.x).toBeLessThan(layout.now.x);
      expect(layout.rings.some(ring => ring.id === `ring-${node.id}`)).toBe(true);
    }
  });

  it("ghosts the set-aside plans past Now, but not the fork's alternatives", () => {
    expect(layout.ghosts.map(ghost => ghost.id)).toEqual(["b25", "b26"]);
    for (const ghost of layout.ghosts) expect(ghost.x).toBeGreaterThan(layout.now.x);
  });

  it("labels each change without collisions and inside the frame", () => {
    expect(layout.pills.map(pill => pill.text).sort()).toEqual(["3 Events ink in", "escalates", "resolves", "set aside"].sort());
    const all = [...layout.pills, ...(layout.eventLabel ? [layout.eventLabel] : [])];
    for (const [index, a] of all.entries()) {
      expect(a.x - a.width / 2).toBeGreaterThanOrEqual(10);
      expect(a.x + a.width / 2).toBeLessThanOrEqual(layout.width);
      for (const b of all.slice(index + 1)) expect(Math.abs(a.x - b.x) < (a.width + b.width) / 2 && Math.abs(a.y - b.y) < 24).toBe(false);
    }
    expect(layout.now.pill.x + layout.now.pill.width / 2).toBeLessThanOrEqual(layout.width);
    expect(layout.was.pill.x + layout.was.pill.width / 2).toBeLessThan(layout.now.pill.x - layout.now.pill.width / 2);
    expect(previewPillWidth("escalates")).toBeGreaterThan(40);
  });
});
