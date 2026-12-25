import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APPROACH_EDGE, closeOn, crossingTo, endCrossing, ENTER_EDGE, heavier, howFar, startCrossing, wayOut } from "@/lib/desk/crossing";
import { wheelZoom } from "@/lib/desk/wheel-zoom";

describe("zooming between boards", () => {
  afterEach(() => { endCrossing(); vi.useRealTimers(); });

  it("measures the way in from the first edge to the second", () => {
    expect(howFar(1, APPROACH_EDGE, ENTER_EDGE)).toBe(0);
    expect(howFar(2.1, APPROACH_EDGE, ENTER_EDGE)).toBeGreaterThan(0);
    expect(howFar(4, APPROACH_EDGE, ENTER_EDGE)).toBe(1);
  });
  it("lets go of a board only once all of it is well in view", () => {
    for (const fit of [.2, .41, 1, 3]) {
      const { start, leave } = wayOut(fit);
      expect(leave).toBeLessThan(start);
      expect(start).toBeLessThan(Math.min(1, fit) + .001);
      expect(howFar(fit, start, leave)).toBe(0);
    }
  });
  it("takes at least four times the scrolling to go through, either way, and none extra to turn back", () => {
    const turns = (from: number, start: number, end: number, factor: number, heavy: boolean) => { let scale = from, n = 0; while ((end > start ? scale < end : scale > end) && n < 99) { scale = heavy ? heavier(scale, scale * factor, start, end) : scale * factor; n++; } return n; };
    const { start, leave } = wayOut(1), closer = Math.exp(.12), further = Math.exp(-.12);
    expect(turns(APPROACH_EDGE, APPROACH_EDGE, ENTER_EDGE, closer, true)).toBeGreaterThanOrEqual(4 * turns(APPROACH_EDGE, APPROACH_EDGE, ENTER_EDGE, closer, false));
    expect(turns(1, start, leave, further, true)).toBeGreaterThanOrEqual(4 * turns(1, start, leave, further, false));
    expect(heavier(1, 1.2, APPROACH_EDGE, ENTER_EDGE)).toBe(1.2);
    expect(heavier(2.2, 1.9, APPROACH_EDGE, ENTER_EDGE)).toBe(1.9);
  });
  it("hands the movement to the board it was meant for, and only for a moment", () => {
    vi.useFakeTimers();
    startCrossing({ to: "a", way: "in", from: null });
    expect(crossingTo("b")).toBeNull();
    expect(crossingTo("a")?.way).toBe("in");
    vi.advanceTimersByTime(16_000);
    expect(crossingTo("a")).toBeNull();
  });
  it("comes out with the card it went in by in the middle, filling the view", () => {
    const view = closeOn({ x: 100, y: 50, width: 300, height: 200 }, { width: 1200, height: 800 });
    expect(view.x + 250 * view.scale).toBeCloseTo(600);
    expect(view.y + 150 * view.scale).toBeCloseTo(400);
    expect(view.scale).toBeGreaterThanOrEqual(ENTER_EDGE);
  });
});

describe("the wheel", () => {
  const kept = new Map<string, string>();
  beforeEach(() => { kept.clear(); vi.stubGlobal("localStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) }); });
  afterEach(() => vi.unstubAllGlobals());
  const notch = (deltaY: number, deltaMode = 0) => wheelZoom({ deltaY, deltaMode }, 800);
  it("moves about an eighth for one notch, and the same back", () => {
    expect(notch(-100).factor).toBeCloseTo(1.127, 2);
    expect(notch(-100).factor * notch(100).factor).toBeCloseTo(1);
    expect(notch(-3, 1).factor).toBeCloseTo(notch(-99).factor);
  });
  it("eases a notch but follows a pinch directly", () => {
    expect(notch(-100).notch).toBe(true);
    expect(notch(-4).notch).toBe(false);
  });
  it("goes at the speed the GM set", () => {
    localStorage.setItem("relic.canvas.zoomSpeed", "2");
    expect(notch(-100).factor).toBeCloseTo(Math.exp(.24));
    localStorage.setItem("relic.canvas.zoomSpeed", "nonsense");
    expect(notch(-100).factor).toBeCloseTo(Math.exp(.12));
  });
});
