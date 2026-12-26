import { describe, expect, it } from "vitest";

import { DiceError, readReceipt, roll, rollReceipt } from "@/lib/mechanics/dice";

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

  it("records a stable breakdown and rejects incomplete or unsafe expressions",()=>{
    const result=roll("d20 + 4 adv",faces(20,6,15),"Sheet");
    expect(rollReceipt(result)).toBe("2d20kh1 + 4 = 19 · d1=6 (discarded), d2=15 · Sheet +4");
    expect(rollReceipt(roll("d20", () => 0.6))).toBe("d20 = 13");
    for(const expression of ["d20+","d20--1","d6++4","1 1d6","d6+100000000000","d6+2>=4"])
      expect(()=>roll(expression)).toThrow(DiceError);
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

describe("a kept roll, read back", () => {
  it("gives the result, and how it came about in plain sums", () => {
    expect(readReceipt("d10 + d12 + 4 = 20 · d1=8 · d2=8 · Tray +4")).toEqual({ result: "20", how: "d10 (8) + d12 (8) + 4" });
    expect(readReceipt(rollReceipt(roll("d20 + 4 adv", faces(20, 6, 15), "Sheet")))).toEqual({ result: "19", how: "2d20 (15, not 6) + 4" });
    expect(readReceipt(rollReceipt(roll("3d10 >= 7", faces(10, 7, 1, 10))))).toEqual({ result: "2 successes", how: "3d10 (7, 1, 10) ≥ 7" });
  });
  it("leaves alone what it can’t read", () => {
    expect(readReceipt("d20 = 13")).toEqual({ result: "13", how: "d20" });
    expect(readReceipt("A natural twenty")).toEqual({ result: "A natural twenty", how: null });
  });
});
