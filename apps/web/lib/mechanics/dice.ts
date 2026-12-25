/**
 * The dice engine Stage rolls with (STG-008, a first cut of MEC-021).
 *
 * Supports `4d6 + 5`, several terms (`2d8 + 1d6 + 3`), keep highest/lowest
 * (`4d6kh3`, `2d20kl1`), the `adv`/`dis` aliases for a d20, and counting
 * successes (`8d10 >= 7`). Results are reported, never applied: a roll does
 * not deal damage or change anyone's state.
 */

export type DieRoll = Readonly<{ id: string; sides: number; value: number; kept: boolean }>;

export type DiceTerm =
  | Readonly<{ kind: "dice"; sign: 1 | -1; count: number; sides: number; keep: Readonly<{ which: "high" | "low"; count: number }> | null; rolls: readonly DieRoll[]; value: number }>
  | Readonly<{ kind: "flat"; source: string; sign: 1 | -1; value: number }>;

export type DiceResult = Readonly<{
  /** The expression as normalised: "d20 + 7". */
  expression: string;
  terms: readonly DiceTerm[];
  /** The sum, or the number of successes when a threshold is set. */
  total: number;
  /** Count dice at or above this instead of summing. */
  threshold: number | null;
  /** One line for the Captured list: "d20 + 7 = 19", "8d10 ≥ 7: 3 successes". */
  text: string;
}>;

/** Preserve the breakdown in the same searchable Stage capture as its total. */
export function rollReceipt(result: DiceResult) {
  // One plain die already says everything.
  if (result.terms.length===1 && result.terms[0]!.kind!=="flat" && result.terms[0]!.rolls.length===1) return result.text;
  const details=result.terms.map(term=>term.kind==="flat"
    ? term.source+" "+(term.sign>0?"+":"−")+term.value
    : term.rolls.map(d=>d.id+"="+d.value+(d.kept?"":" (discarded)")).join(", "));
  return result.text+" · "+details.join(" · ");
}

/** A kept roll, read back: what it came to, and how. Older receipts are written the same way. */
export function readReceipt(body: string): { result: string; how: string | null } {
  const [head = "", ...details] = body.split(" · "), at = Math.max(head.lastIndexOf(" = "), head.lastIndexOf(": "));
  if (at < 0) return { result: body, how: null };
  const result = head.slice(at + (head[at] === ":" ? 2 : 3)), asked = head.slice(0, at);
  const shown = new Map([...details.join(", ").matchAll(/\b(d\d+)=(\d+)( \(discarded\))?/g)].map(m => [m[1]!, { value: m[2]!, kept: !m[3] }] as const));
  let next = 0;
  const how = asked.replace(/(\d*)d(\d+)(?:k[hl]\d+)?/g, (term, count: string, sides: string) => {
    const dice = Array.from({ length: Number(count || 1) }, () => shown.get(`d${++next}`));
    if (dice.some(d => !d)) return term;
    const kept = dice.filter(d => d!.kept).map(d => d!.value), lost = dice.filter(d => !d!.kept).map(d => d!.value);
    return `${count}d${sides} (${kept.join(", ")}${lost.length ? `, not ${lost.join(", ")}` : ""})`;
  });
  return { result, how };
}

export class DiceError extends Error {}

const MAX_DICE = 100;
const MAX_SIDES = 1000;
const TERM = /^(\d*)d(\d+|%)(?:(kh|kl)(\d+))?$/;

/** Parses and rolls. `random` returns [0, 1); inject one for deterministic tests. */
export function roll(input: string, random: () => number = Math.random, modifierSource = "Tray"): DiceResult {
  if(input.length>512) throw new DiceError("Roll expression too long.");
  let source = input.trim().toLowerCase().replace(/\s+/g, " ");
  if (!source) throw new DiceError("Nothing to roll.");

  // Aliases: "adv" and "dis" on a d20 ("d20 + 7 adv").
  const alias = / (adv|advantage|dis|disadvantage)$/.exec(source);
  if (alias) {
    source = source.slice(0, alias.index);
    const keep = alias[1]!.startsWith("adv") ? "kh1" : "kl1";
    if (!/(^|[+\- ])1?d20(?![\dk])/.test(source)) throw new DiceError("Advantage needs a d20.");
    source = source.replace(/(^|[+\- ])1?d20(?![\dk])/, (_, lead: string) => `${lead}2d20${keep}`);
  }

  let threshold: number | null = null;
  const success = /\s*>=\s*(\d+)$/.exec(source);
  if (success) {
    threshold = Number(success[1]);
    if(!Number.isSafeInteger(threshold)) throw new DiceError("Invalid threshold.");
    source = source.slice(0, success.index);
  }

  const tokens = source.replace(/\s+/g, "").match(/[+-]?[^+-]+/g);
  if (!tokens || tokens.join("") !== source.replace(/\s+/g,"") || /\d\s+\d/.test(source)) throw new DiceError(`“${input}” is not a roll.`);

  let dice = 0;
  const terms: DiceTerm[] = tokens.map(token => {
    const sign: 1 | -1 = token.startsWith("-") ? -1 : 1;
    const body = token.replace(/^[+-]/, "");
    if (/^\d+$/.test(body)) {
      if(Number(body)>1e9 || threshold!==null) throw new DiceError("Invalid modifier for this roll.");
      return { kind: "flat", source: modifierSource, sign, value: Number(body) };
    }
    const match = TERM.exec(body);
    if (!match) throw new DiceError(`“${body}” is not a die.`);
    const count = match[1] ? Number(match[1]) : 1;
    const sides = match[2] === "%" ? 100 : Number(match[2]);
    if (count < 1 || sides < 2 || sides > MAX_SIDES) throw new DiceError(`“${body}” is not a die Relic can roll.`);
    dice += count;
    if (dice > MAX_DICE) throw new DiceError(`At most ${MAX_DICE} dice at once.`);
    const keepCount = match[4] ? Number(match[4]) : null;
    if (keepCount !== null && (keepCount < 1 || keepCount > count)) throw new DiceError(`Cannot keep ${keepCount} of ${count}.`);
    const values = Array.from({ length: count }, () => 1 + Math.floor(random() * sides));
    const keptIndexes = keepCount === null ? new Set(values.map((_, index) => index))
      : new Set(values.map((value, index) => ({ value, index }))
        .sort((a, b) => (match[3] === "kh" ? b.value - a.value : a.value - b.value) || a.index - b.index)
        .slice(0, keepCount).map(item => item.index));
    const rolls = values.map((value, index) => ({ id: `d${dice-count+index+1}`, sides, value, kept: keptIndexes.has(index) }));
    return {
      kind: "dice", sign, count, sides,
      keep: keepCount === null ? null : { which: match[3] === "kh" ? "high" : "low", count: keepCount },
      rolls, value: rolls.filter(die => die.kept).reduce((sum, die) => sum + die.value, 0)
    };
  });

  if (!terms.some(term => term.kind === "dice")) throw new DiceError("A roll needs at least one die.");

  const expression = terms.map((term, index) => {
    const text = term.kind === "flat" ? String(term.value)
      : `${term.count === 1 ? "" : term.count}d${term.sides}${term.keep ? `${term.keep.which === "high" ? "kh" : "kl"}${term.keep.count}` : ""}`;
    return index === 0 ? (term.sign < 0 ? `-${text}` : text) : `${term.sign < 0 ? "−" : "+"} ${text}`;
  }).join(" ");

  if (threshold !== null) {
    const successes = terms.flatMap(term => (term.kind === "dice" ? term.rolls : [])).filter(die => die.kept && die.value >= threshold!).length;
    return { expression, terms, total: successes, threshold, text: `${expression} ≥ ${threshold}: ${successes} ${successes === 1 ? "success" : "successes"}` };
  }
  const total = terms.reduce((sum, term) => sum + term.sign * term.value, 0);
  return { expression, terms, total, threshold, text: `${expression} = ${total}` };
}
