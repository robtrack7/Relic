import type { Rect } from "./viewport";
import type { ProjectedTie } from "./tie-projection";

/**
 * The Desk below 15% (Figma page 03 §5 5A; D41).
 *
 * With nothing selected a Section is the object: a small stack of constant
 * screen size, exchanging one thread per pair however many relationships its
 * cards hold. Everything here is a projection; authored positions never change.
 */

/** Screen px. */
export const TOKEN_WIDTH = 148, TOKEN_CARD = 118, TOKEN_HEADER = 28, TOKEN_FOOT = 14, TOKEN_CARD_MAX = 124;

export function tokenHeight(top: { width: number; height: number }) {
  return TOKEN_HEADER + Math.min(TOKEN_CARD_MAX, top.height * TOKEN_CARD / Math.max(1, top.width)) + TOKEN_FOOT;
}

/** Tokens keep their size as the Desk shrinks, so close Sections step apart just enough not to cover each other. */
export function spreadTokens(tokens: ReadonlyMap<string, Rect>, fixed: readonly Rect[], gap: number): Map<string, Rect> {
  const placed = [...tokens].map(([id, rect]) => ({ id, ...rect })), still = fixed.map(rect => ({ ...rect }));
  for (let pass = 0; pass < 60; pass++) {
    let moved = false;
    placed.forEach((a, i) => {
      for (const b of [...placed.slice(i + 1), ...still]) {
        const dx = b.x + b.width / 2 - a.x - a.width / 2, dy = b.y + b.height / 2 - a.y - a.height / 2;
        const across = (a.width + b.width) / 2 + gap - Math.abs(dx), down = (a.height + b.height) / 2 + gap - Math.abs(dy);
        if (across <= gap * .01 || down <= gap * .01) continue;
        moved = true;
        const share = "id" in b ? .5 : 1;
        if (across < down) { const by = across * (dx < 0 ? -1 : 1); a.x -= by * share; if (share < 1) b.x += by * share; }
        else { const by = down * (dy < 0 ? -1 : 1); a.y -= by * share; if (share < 1) b.y += by * share; }
      }
    });
    if (!moved) break;
  }
  return new Map(placed.map(({ id, ...rect }) => [id, rect]));
}

export type OverviewTie = ProjectedTie & Readonly<{ count: number }>;

/**
 * One thread per pair of objects, counting the relationships it stands for.
 * `owner` names the object each card is drawn inside; a card on its own is its
 * own object. Unreviewed proposals never join a count.
 */
export function aggregateTies(ties: readonly ProjectedTie[], owner: ReadonlyMap<string, string>, name: (id: string) => string): OverviewTie[] {
  const out = new Map<string, OverviewTie>();
  for (const tie of ties) {
    const a = owner.get(tie.from) ?? tie.from, b = owner.get(tie.to) ?? tie.to;
    if (a === b) continue;
    if (tie.tier === "proposal") { out.set(tie.key, { ...tie, from: a, to: b, count: tie.links.length }); continue; }
    const [from, to] = a < b ? [a, b] : [b, a], key = `${from}~${to}`, known = out.get(key);
    const links = [...known?.links ?? [], ...tie.links], count = links.length;
    out.set(key, {
      key, from, to, links, count, tier: "aggregated", label: { width: 26, height: 18 }, labelText: null, predicate: "", far: null, farName: name(to),
      title: `${name(from)} and ${name(to)} · ${count === 1 ? "1 relationship" : `${count} relationships`}`
    });
  }
  return [...out.values()];
}

/** Heavier threads hold more, up to a point: weight says "more", the count says how many. */
export const threadWeight = (count: number) => Math.min(2, .9 + .28 * (count - 1));
