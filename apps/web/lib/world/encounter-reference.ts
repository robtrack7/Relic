import { richMarkdown, richPlainText, type MechanicsProfile } from "./entity-document";
import { unanswered } from "@/lib/mechanics/templates";

/**
 * The Encounter Reference (STG-013 level 2, Figma 63:260): what a GM needs to
 * run a participant on its turn. Challenge, the three vitals, the live hit
 * points, what it does on its turn, and one line of defences.
 *
 * A projection of the mechanics definition plus Session mechanics state. Live
 * hit points come from the encounter, never from the sheet, and nothing here
 * writes back to the World Object.
 */
export type ReferenceLine = Readonly<{ name: string; rest: string }>;

export type EncounterReference = Readonly<{
  challenge: string | null;
  vitals: readonly Readonly<{ label: string; value: string }>[];
  hp: Readonly<{ current: number; max: number }> | null;
  /** Actions, bonus actions and reactions, in that order, or whatever else the sheet says they can do. */
  turn: readonly ReferenceLine[];
  /** Resistances, immunities, senses: one quiet line. */
  defences: string | null;
}>;

const key = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
const TURN = ["actions", "bonusactions", "bonus", "reactions"];

export function encounterReference(profile: MechanicsProfile, live: Readonly<{ current: number; max: number }> | null): EncounterReference {
  const field = (...names: string[]) => {
    const wanted = new Set(names.map(key));
    const found = profile.fields.find(item => wanted.has(key(item.id)) || wanted.has(key(item.label)));
    return found && String(found.value).trim() !== "" ? found.value : null;
  };
  const text = (value: string | number | null) => (value === null ? null : String(value).trim());

  const challenge = text(field("cr", "challenge", "challenge rating", "level"));
  const kind = field("cr", "challenge", "challenge rating") !== null ? "CR" : field("level") !== null ? "Level" : null;

  const vitals = [
    { label: "AC", value: text(field("ac", "armor class", "armour class")) },
    { label: "Guard", value: text(field("guard")) },
    { label: "Speed", value: text(field("speed"))?.replace(/\s*ft\.?/g, "").replace(/,\s*/g, " / ") ?? null },
    { label: "Init", value: initiative(field("initiative", "init")) }
  ].filter((vital): vital is { label: string; value: string } => vital.value !== null);

  const resource = profile.resources.find(item => ["hp", "hitpoints"].includes(key(item.id)) || ["hp", "hitpoints"].includes(key(item.label)));
  const sheetMax = resource?.max ?? numeric(field("hp", "hit points"));
  const hp = live ?? (sheetMax ? { current: resource?.current ?? sheetMax, max: sheetMax } : null);

  const turn = TURN.flatMap(name => profile.features.filter(feature => key(feature.id) === name || key(feature.name) === name))
    .flatMap(feature => richMarkdown(feature.description).split("\n"))
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      const bold = /^\*\*(.+?)\*\*\s*(.*)$/.exec(line);
      return bold ? { name: bold[1]!, rest: bold[2]! } : { name: "", rest: line };
    });

  // Sheets also keep these as lines: "Attacks", "Strikes and actions", "Reactions".
  turn.push(...profile.fields.filter(item => ["Actions", "Powers"].includes(item.group) && String(item.value).trim() !== "").map(item => ({ name: item.label, rest: String(item.value).trim() })));
  if (!turn.length) turn.push(...profile.features.filter(feature => !unanswered(feature) && richPlainText(feature.description).trim())
    .map(feature => ({ name: feature.name, rest: richPlainText(feature.description).trim() })));

  return {
    challenge: challenge && kind ? `${kind} ${challenge}` : null,
    vitals,
    hp,
    turn,
    defences: text(field("resistances", "defences", "defenses", "immunities")) ?? text(field("senses"))
  };
}

function initiative(value: string | number | null): string | null {
  if (value === null) return null;
  if (typeof value === "number") return value >= 0 ? `+${value}` : `−${Math.abs(value)}`;
  return value.trim().replace(/^-/, "−");
}

function numeric(value: string | number | null): number | null {
  const parsed = typeof value === "number" ? value : value === null ? NaN : Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/** Splits text around dice expressions ("1d6 + 3", "d20"), so each can be rolled (MEC-007). */
export function diceSpans(text: string): readonly Readonly<{ text: string; dice: boolean }>[] {
  const pattern = /\b\d*d\d+(?:\s*[+−-]\s*\d+(?!\s*d))?/g;
  const out: { text: string; dice: boolean }[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index! > last) out.push({ text: text.slice(last, match.index), dice: false });
    out.push({ text: match[0], dice: true });
    last = match.index! + match[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), dice: false });
  return out;
}
