import { describe, expect, it } from "vitest";
import { aggregateTies, spreadTokens, threadWeight } from "@/lib/desk/overview";
import type { ProjectedTie } from "@/lib/desk/tie-projection";

const tie = (from: string, to: string, tier: ProjectedTie["tier"] = "background", links = 1) =>
  ({ key: `${from}~${to}`, from, to, tier, label: null, links: Array(links).fill({}), labelText: null, title: "", far: null, farName: "" }) as unknown as ProjectedTie;

describe("the Desk from far out", () => {
  const owner = new Map([["a1", "A"], ["a2", "A"], ["b1", "B"], ["b2", "B"]]), name = (id: string) => id;
  it("gives each pair one thread that counts its relationships, whichever way they run", () => {
    const ties = aggregateTies([tie("a1", "b1"), tie("b2", "a2", "background", 2), tie("a1", "a2"), tie("a1", "loose")], owner, name);
    expect(ties.map(t => [t.from, t.to, t.count, t.title])).toEqual([["A", "B", 3, "A and B · 3 relationships"], ["A", "loose", 1, "A and loose · 1 relationship"]]);
  });
  it("never folds an unreviewed proposal into a count", () => {
    const ties = aggregateTies([tie("a1", "b1"), tie("a2", "b2", "proposal")], owner, name);
    expect(ties.map(t => [t.tier, t.count])).toEqual([["aggregated", 1], ["proposal", 1]]);
  });
  it("steps crowded tokens apart and leaves clear ones alone", () => {
    const box = (x: number, y = 0) => ({ x, y, width: 100, height: 80 });
    const out = spreadTokens(new Map([["a", box(0)], ["b", box(30)], ["far", box(900)]]), [box(200)], 10), all = [...out.values(), box(200)];
    expect(out.get("far")).toEqual(box(900));
    all.forEach((p, i) => all.slice(i + 1).forEach(q => expect(Math.abs(p.x - q.x) >= 100 || Math.abs(p.y - q.y) >= 80).toBe(true)));
  });
  it("makes heavier threads thicker only up to a point", () => { expect(threadWeight(1)).toBeLessThan(threadWeight(3)); expect(threadWeight(40)).toBe(2); });
});
