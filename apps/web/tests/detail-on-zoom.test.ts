import { describe, expect, it } from "vitest";
import { closeUp } from "@/lib/desk/zoom";
import { MORE, orbitersOf } from "@/lib/desk/orbiters";
import type { Link } from "@/lib/world/model";

const card = (cardId: string, x: number, y = 0) => ({ cardId, layout: { x, y, width: 280, height: 228 } });
const size = { width: 1000, height: 600 };
/** The view with this point of the Board in the middle. */
const on = (x: number, y: number, scale: number) => ({ x: size.width / 2 - x * scale, y: size.height / 2 - y * scale, scale });

describe("detail on zoom", () => {
  const cards = [card("a", 0), card("b", 320), card("far", 5000)];
  it("asks only the cards in view to say more, and none until the GM is close", () => {
    expect(closeUp(cards, on(140, 114, 1), size, "mid").seen.size).toBe(0);
    expect(closeUp(cards, on(140, 114, 2), size, "near").seen.has("a")).toBe(true);
    expect(closeUp(cards, on(140, 114, 2), size, "near").seen.has("far")).toBe(false);
  });
  it("reads the card in the middle whole from 260%, and holds it a little on the way out", () => {
    expect(closeUp(cards, on(140, 114, 2.55), size, "near").full).toBeNull();
    expect(closeUp(cards, on(140, 114, 2.6), size, "near").full).toBe("a");
    expect(closeUp(cards, on(140, 114, 2.55), size, "near", true).full).toBe("a");
    expect(closeUp(cards, on(460, 114, 3), size, "near").full).toBe("b");
    expect(closeUp(cards, on(140, 2000, 3), size, "near").full).toBeNull();
  });
});

describe("the orbit on the Desk", () => {
  const tie = (id: string, claimKind = "ally_of") => ({ claimKind, direction: "out", truthState: "ink", other: { objectId: id, label: `Name ${id}`, kind: "character" } }) as unknown as Link;
  it("gives each thing one seat, and counts what is past six", () => {
    expect(orbitersOf([tie("1"), tie("1", "sworn_to"), tie("2")])).toHaveLength(2);
    const many = orbitersOf(Array.from({ length: 9 }, (_, i) => tie(String(i))));
    expect(many).toHaveLength(7);
    expect(many.at(-1)).toMatchObject({ id: MORE, mark: "+3", name: "3 more" });
  });
});
