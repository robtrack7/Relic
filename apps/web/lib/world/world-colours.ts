import type { CardTint } from "./model";

/** The five papers a world's cards can be tinted with, by name. */
export type WorldColours = Readonly<Record<CardTint, string>>;
export const TINT_NAMES: Readonly<Record<CardTint, string>> = { paper: "Paper", sand: "Sand", sage: "Sage", slate: "Slate", rose: "Rose" };
export const TINT_KEYS = Object.keys(TINT_NAMES) as readonly CardTint[];
export const THEMES: readonly Readonly<{ name: string; colours: WorldColours }>[] = [
  { name: "Natural", colours: { paper: "#fbf9f4", sand: "#f4ecdc", sage: "#edf0e7", slate: "#eaf0f2", rose: "#f4e9e5" } },
  { name: "Neon", colours: { paper: "#f3f7ff", sand: "#fff075", sage: "#80ffce", slate: "#86eaff", rose: "#ffacde" } },
  { name: "Ink wash", colours: { paper: "#faf6e8", sand: "#edd4aa", sage: "#bedace", slate: "#c3cad4", rose: "#f0c4b9" } }
];
export const NATURAL = THEMES[0]!.colours;
export const themeOf = (colours: WorldColours) => THEMES.find(theme => TINT_KEYS.every(key => theme.colours[key] === colours[key]))?.name ?? null;

const HEX = /^#[0-9a-f]{6}$/i;
const parts = (hex: string) => [1, 3, 5].map(at => Number.parseInt(hex.slice(at, at + 2), 16));
const light = (hex: string) => {
  const [r, g, b] = parts(hex).map(value => { const v = value / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  return .2126 * r! + .7152 * g! + .0722 * b!;
};
export function contrast(a: string, b: string): number {
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
  return (high! + .05) / (low! + .05);
}
/** The faintest writing a card carries, in daylight. By lamplight a tint is only a cast over the dark card, so it always holds. */
const FAINTEST = "#57514a";
export const isReadable = (hex: string) => contrast(hex, FAINTEST) >= 4.5;
/** The same colour, lightened only as far as it takes to read what is written on it. */
export function readable(hex: string): string {
  let now = hex.toLowerCase();
  for (let step = 1; step <= 50 && !isReadable(now); step += 1) now = `#${parts(hex).map(value => Math.round(value + (255 - value) * step / 50).toString(16).padStart(2, "0")).join("")}`;
  return now;
}

/** Whole and readable, or nothing. */
export function readColours(value: unknown): WorldColours | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (!TINT_KEYS.every(key => typeof raw[key] === "string" && HEX.test(raw[key]))) return null;
  return Object.fromEntries(TINT_KEYS.map(key => [key, readable(raw[key] as string)])) as WorldColours;
}
