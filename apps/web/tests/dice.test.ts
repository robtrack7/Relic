import { describe, expect, it } from "vitest";

import { DiceError, roll } from "@/lib/mechanics/dice";

/** A fixed sequence of die faces for an n-sided die: face f maps to (f - 0.5) / n. */
const faces = (sides: number, ...values: number[]) => {
  let index = 0;
  return () => (values[index++ % values.length]! - 0.5) / sides;
};

describe("dice engine (STG-008)", () => {
  it("sums dice and a modifier", () => {
    expect(roll("4d6 + 5", faces(6, 1, 2, 3, 4))).toMatchObject({ total: 15, text: "4d6 + 5 = 15" });
  });

  it("rolls several terms", () => {
    const result = roll("2d8+1d6+3", faces(8, 8, 8, 4));
    expect(result.expression).toBe("2d8 + d6 + 3");
    expect(result.terms).toHaveLength(3);
  });

  it("keeps the highest or lowest", () => {
    expect(roll("4d6kh3", faces(6, 1, 6, 5, 2)).total).toBe(13);
    expect(roll("2d20kl1", faces(20, 15, 4)).total).toBe(4);
  });

  it("reads advantage and disadvantage on a d20", () => {
    const advantage = roll("d20 + 7 adv", faces(20, 3, 17));
    expect(advantage.expression).toBe("2d20kh1 + 7");
    expect(advantage.total).toBe(24);
    expect(roll("d20 dis", faces(20, 3, 17)).total).toBe(3);
  });

  it("counts successes against a threshold", () => {
    expect(roll("8d10 >= 7", faces(10, 7, 1, 10, 6, 9, 2, 3, 4))).toMatchObject({ total: 3, text: "8d10 ≥ 7: 3 successes" });
  });

  it("subtracts", () => {
    expect(roll("d20 - 2", faces(20, 10)).text).toBe("d20 − 2 = 8");
  });

  it("refuses what is not a roll", () => {
    expect(() => roll("")).toThrow(DiceError);
    expect(() => roll("7")).toThrow(DiceError);
    expect(() => roll("banana")).toThrow(DiceError);
    expect(() => roll("1000d6")).toThrow(DiceError);
    expect(() => roll("3d6kh4")).toThrow(DiceError);
  });
});
