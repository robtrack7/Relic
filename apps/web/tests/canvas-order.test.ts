import { describe, expect, it } from "vitest";
import { snapCorner, snapTo } from "@/lib/canvas/snap";
import { align, changed, distribute, tidy, type Item } from "@/lib/canvas/tidy";
import { rectsIntersect } from "@/lib/desk/viewport";

const at = (x: number, y: number, width = 100, height = 60) => ({ x, y, width, height });
const items = (...rects: ReturnType<typeof at>[]): Item[] => rects.map((rect, i) => ({ id: String.fromCharCode(97 + i), rect }));

describe("lining up while something is held", () => {
  it("catches a neighbour's edge or centre, and shows the shared line", () => {
    const snap = snapTo(at(4, 200), [at(0, 0)], 7);
    expect([snap.dx, snap.dy]).toEqual([-4, 0]);
    expect(snap.guides).toEqual([{ kind: "line", axis: "x", at: 0, from: 0, to: 260 }]);
    expect(snapTo(at(22, 200, 50), [at(0, 0)], 7).dx).toBe(3); // centre to centre
  });
  it("leaves things alone when nothing is near", () => expect(snapTo(at(40, 200), [at(0, 0)], 7)).toEqual({ dx: 0, dy: 0, guides: [] }));
  it("finds the same gap a row already has, and the middle between two", () => {
    const along = snapTo(at(263, 200, 100, 60), [at(0, 180, 100, 90), at(130, 180, 100, 90)], 7);
    expect(along.dx).toBe(-3);
    expect(along.guides.filter(g => g.kind === "gap")).toHaveLength(2);
    expect(snapTo(at(154, 10, 100, 30), [at(0, 0), at(300, 0)], 7).dx).toBe(-4);
  });
  it("keeps to a column even when the spacing is nearer", () => {
    const own = at(265, 200), row = [at(0, 180, 100, 90), at(130, 180, 100, 90)]; // 5 too far for the spacing, 6 short of the column above
    expect(snapTo(own, [...row, at(271, 0)], 7).dx).toBe(6);
  });
  it("falls back to the dots only when asked, and only where nothing lines up", () => {
    expect(snapTo(at(41, 200), [at(0, 0)], 7, 24)).toMatchObject({ dx: 7, dy: -8 });
    expect(snapTo(at(4, 200), [at(0, 0)], 7, 24)).toMatchObject({ dx: -4, dy: -8 });
  });
  it("catches only the edges that move while resizing", () => {
    expect(snapCorner(at(0, 0, 204, 60), [at(100, 300)], 7)).toMatchObject({ dx: -4, dy: 0 });
    expect(snapCorner(at(103, 0, 300, 60), [at(100, 300)], 7).dx).toBe(0);
  });
});

describe("putting things in order", () => {
  it("aligns and spreads a selection", () => {
    expect([...align(items(at(0, 0), at(30, 80, 60)), "right").values()].map(p => p.x)).toEqual([0, 40]);
    expect([...distribute(items(at(0, 0), at(130, 9), at(400, 0)), "across").values()].map(p => p.x)).toEqual([0, 200, 400]);
    expect(distribute(items(at(0, 0), at(130, 9)), "across").size).toBe(0);
  });
  it("straightens near-columns and near-rows without rearranging them", () => {
    const messy = items(at(0, 0), at(133, 6), at(262, -5), at(7, 95), at(128, 103)), places = tidy(messy, 20);
    const p = (id: string) => places.get(id)!;
    expect(p("a").x).toBe(p("d").x); expect(p("b").x).toBe(p("e").x);
    expect(new Set(["a", "b", "c"].map(id => p(id).y)).size).toBe(1); expect(p("d").y).toBe(p("e").y);
    expect(p("b").x - p("a").x).toBe(p("c").x - p("b").x);
  });
  it("separates whatever overlaps", () => {
    const pile = items(at(0, 0), at(10, 12), at(20, 24), at(0, 50, 100, 200), at(60, 60)), places = tidy(pile, 20);
    const put = pile.map(i => ({ ...i.rect, ...places.get(i.id)! }));
    for (const [i, a] of put.entries()) for (const b of put.slice(i + 1)) expect(rectsIntersect(a, b)).toBe(false);
  });
  it("leaves a deliberate distance and does nothing the second time", () => {
    const far = items(at(0, 0), at(130, 4), at(900, 0)), once = tidy(far, 20), again = far.map(i => ({ ...i, rect: { ...i.rect, ...once.get(i.id)! } }));
    expect(once.get("c")!.x).toBe(900);
    expect(changed(again, tidy(again, 20)).size).toBe(0);
  });
  it("never puts both sides of a line in one column", () => {
    const both: Item[] = [{ id: "past", rect: at(0, 0), zone: 0 }, { id: "ahead", rect: at(20, 90), zone: 1 }], places = tidy(both, 20);
    expect(places.get("ahead")!.x).toBeGreaterThan(places.get("past")!.x);
  });
});
