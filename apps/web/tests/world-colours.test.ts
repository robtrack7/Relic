import { describe, expect, it } from "vitest";
import { contrast, isReadable, NATURAL, readable, readColours, themeOf, THEMES, TINT_KEYS } from "@/lib/world/world-colours";

describe("a world's colours", () => {
  it("can be read in every theme", () => {
    for (const theme of THEMES) for (const key of TINT_KEYS) expect(isReadable(theme.colours[key]), `${theme.name} ${key}`).toBe(true);
  });
  it("lightens a colour too dark to read, and leaves a good one alone", () => {
    expect(readable("#F4ECDC")).toBe("#f4ecdc");
    expect(contrast(readable("#7a1f1f"), "#57514a")).toBeGreaterThanOrEqual(4.5);
  });
  it("refuses a half-finished set", () => {
    expect(readColours({ ...NATURAL, rose: "red" })).toBeNull();
    expect(readColours({ paper: "#ffffff" })).toBeNull();
    expect(themeOf(readColours(NATURAL)!)).toBe("Natural");
  });
});
