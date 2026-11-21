import { describe, expect, it } from "vitest";

import { curveCrosses, handleLength, layoutTies, portPitch, tieExit, tieSides } from "@/lib/desk/tie-layout";

const card = (x: number, y: number, width = 260, height = 160) => ({ x, y, width, height });

describe("tie sides (D40)", () => {
  it("leaves horizontally between side-by-side cards", () => {
    expect(tieSides(card(0, 0), card(400, 40))).toEqual({ from: "right", to: "left" });
    expect(tieSides(card(400, 0), card(0, 40))).toEqual({ from: "left", to: "right" });
  });
  it("uses top and bottom only past half horizontal overlap", () => {
    expect(tieSides(card(0, 0), card(40, 300))).toEqual({ from: "bottom", to: "top" });
    expect(tieSides(card(0, 300), card(40, 0))).toEqual({ from: "top", to: "bottom" });
  });
  it("swings out and back as a C-curve when the facing side points away", () => {
    expect(tieSides(card(0, 0), card(200, 300))).toEqual({ from: "right", to: "right" });
  });
});

describe("tie layout", () => {
  it("draws one cubic with horizontal tangents from side ports", () => {
    const [tie] = layoutTies({ rects: new Map([["a", card(0, 0)], ["b", card(500, 0)]]), ties: [{ key: "ab", from: "a", to: "b", tier: "selected" }], scale: 1 });
    expect(tie!.from).toMatchObject({ side: "right", x: 260 });
    expect(tie!.to).toMatchObject({ side: "left", x: 500 });
    const [p0, p1, p2, p3] = tie!.points;
    expect(p1.y).toBe(p0.y);
    expect(p2.y).toBe(p3.y);
    expect(p1.x - p0.x).toBeCloseTo(handleLength(240));
  });

  it("orders a column by the far ends so ties never cross at the card", () => {
    const rects = new Map([["hub", card(0, 200, 260, 300)], ["high", card(600, 0)], ["low", card(600, 600)]]);
    const ties = layoutTies({ rects, scale: 1, ties: [
      { key: "low", from: "hub", to: "low", tier: "selected" },
      { key: "high", from: "hub", to: "high", tier: "selected" }
    ] });
    const high = ties.find(t => t.key === "high")!, low = ties.find(t => t.key === "low")!;
    expect(high.from.y).toBeLessThan(low.from.y);
    expect(low.from.y - high.from.y).toBeGreaterThanOrEqual(portPitch(1) - 0.001);
  });

  it("spaces ports by the zoom's pitch: 22px at 100%, 14px at 50%", () => {
    expect(portPitch(1)).toBe(22);
    expect(portPitch(0.5)).toBe(14);
    expect(portPitch(0.1)).toBe(12);
  });

  it("gives up to a bead rather than covering a card or stacking pills", () => {
    const rects = new Map([["a", card(0, 0)], ["b", card(700, 0)]]);
    const request = { from: "a", to: "b", tier: "selected" as const, label: { width: 60, height: 22 } };
    const [free] = layoutTies({ rects, scale: 1, ties: [{ key: "one", ...request }] });
    expect(free!.label).not.toBeNull();
    const [blocked] = layoutTies({ rects, scale: 1, obstacles: [card(280, -60, 400, 300)], ties: [{ key: "two", ...request }] });
    expect(blocked!.label).toBeNull();
    expect(blocked!.bead.x).toBeGreaterThan(260);
  });

  it("finds where a selected tie leaves the viewport", () => {
    const [tie] = layoutTies({ rects: new Map([["a", card(0, 0)], ["b", card(2000, 0)]]), ties: [{ key: "ab", from: "a", to: "b", tier: "selected" }], scale: 1 });
    const exit = tieExit(tie!.points, { x: 0, y: 0, width: 1000, height: 600 });
    expect(exit?.x).toBe(1000);
    expect(curveCrosses(tie!.points, { x: 900, y: 0, width: 50, height: 200 })).toBe(true);
  });
});
