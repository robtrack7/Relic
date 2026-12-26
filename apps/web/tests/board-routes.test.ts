import { beforeEach, describe, expect, it, vi } from "vitest";
import { boardHref, pathTo, readPath } from "@/lib/desk/board-path";
import { isShown, pictureBox, spotOnCard, spotOnPicture } from "@/lib/desk/picture-spot";
import { keepView, keptView, recentBoards, visitBoard } from "@/lib/desk/saved-view";

describe("the way back out of a board", () => {
  const known = new Set(["desk", "astalia", "norandell", "keep"]);
  it("is the route taken, whichever board it began on", () => {
    expect(pathTo("norandell", ["desk"], "astalia")).toEqual(["desk", "astalia"]);
    expect(pathTo("norandell", [], "keep")).toEqual(["keep"]);
    expect(readPath("desk.astalia", "norandell", known)).toEqual(["desk", "astalia"]);
  });
  it("goes back rather than round when the board was already passed", () => {
    expect(pathTo("astalia", ["desk", "astalia"], "norandell")).toEqual(["desk"]);
    expect(boardHref("desk", pathTo("desk", ["desk", "astalia"], "norandell"))).toBe("/c/desk");
  });
  it("leaves out what is unknown, repeated, or this board", () => {
    expect(readPath("desk.nonsense.desk.norandell", "norandell", known)).toEqual(["desk"]);
    expect(readPath(null, "desk", known)).toEqual([]);
  });
});

describe("a spot on a picture", () => {
  it("stays on the same part of the picture when the card changes shape", () => {
    const picture = { width: 1000, height: 500 }, spot = { x: .5, y: .25 };
    for (const card of [{ width: 200, height: 100 }, { width: 800, height: 400 }, { width: 300, height: 300 }]) {
      const box = pictureBox(card, picture, "50% 35%"), back = spotOnPicture(box, spotOnCard(box, spot));
      expect(back.x).toBeCloseTo(spot.x); expect(back.y).toBeCloseTo(spot.y);
      expect(box.width / box.height).toBeCloseTo(2);
    }
  });
  it("is hidden when the card crops that part away", () => {
    const card = { width: 300, height: 300 }, box = pictureBox(card, { width: 1000, height: 500 });
    expect(isShown(card, spotOnCard(box, { x: .05, y: .5 }))).toBe(false);
    expect(isShown(card, spotOnCard(box, { x: .5, y: .5 }))).toBe(true);
  });
});

describe("where a board was left", () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) });
  });
  it("opens on the same middle in a window of another size, and each board has its own", () => {
    keepView("a", { x: 100, y: 50, scale: 2 }, { width: 1000, height: 800 });
    const again = keptView("a", { width: 600, height: 400 })!;
    expect((300 - again.x) / again.scale).toBe((500 - 100) / 2);
    expect(again.scale).toBe(2);
    expect(keptView("b", { width: 600, height: 400 })).toBeNull();
  });
  it("starts afresh when what was kept makes no sense", () => {
    localStorage.setItem("relic.board.view.a", "{oops");
    expect(keptView("a", { width: 600, height: 400 })).toBeNull();
  });
  it("remembers boards latest first, once each", () => {
    for (const id of ["a", "b", "a"]) visitBoard("w", id);
    expect(recentBoards("w")).toEqual(["a", "b"]);
  });
});
