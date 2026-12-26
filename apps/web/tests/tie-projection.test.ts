import { describe, expect, it } from "vitest";

import { relationshipPhrase } from "@/lib/world/relationship-types";
import { DENSE_TIES, projectTies, type TieCard } from "@/lib/desk/tie-projection";
import { asClaimId, asRelationshipId, asWorldObjectId, type Link } from "@/lib/world/model";

const ref = (id: string, label: string) => ({ objectId: asWorldObjectId(id), label, kind: "character" as const });
const link = (id: string, kind: string, direction: Link["direction"], other: ReturnType<typeof ref>, extra: Partial<Link> = {}): Link =>
  ({ claimId: asClaimId(id), relationshipId: asRelationshipId(id), claimKind: kind, direction, other, truthState: "ink", ...extra });
const size = () => ({ width: 60, height: 22 });

const bell = ref("bell", "The Tide Bell"), aldren = ref("aldren", "Brother Aldren"), spire = ref("spire", "Watcher’s Spire"), ledger = ref("ledger", "Ledger");
const cards: TieCard[] = [
  { cardId: "c-bell", objectId: "bell", links: [link("r1", "keeps", "in", aldren), link("r2", "rang at", "out", spire)] },
  { cardId: "c-aldren", objectId: "aldren", links: [link("r1", "keeps", "out", bell), link("r3", "serves", "out", spire)] },
  { cardId: "c-spire", objectId: "spire", links: [link("r2", "rang at", "in", bell), link("r3", "serves", "in", aldren)] },
  { cardId: "c-ledger", objectId: "ledger", links: [link("r4", "records", "out", spire)], shown: ["r4"] }
];

describe("tie projection (D43)", () => {
  it("draws only what the Board shows when nothing is selected", () => {
    const { ties } = projectTies({ cards, focal: null, labelSize: size });
    expect(ties).toHaveLength(1);
    expect(ties[0]).toMatchObject({ tier: "background", labelText: null });
  });

  it("makes the focal card's ties Selected, its company's ties Neighbour, the rest Background", () => {
    const { ties, company } = projectTies({ cards, focal: "c-bell", labelSize: size });
    expect([...company].sort()).toEqual(["c-aldren", "c-spire"]);
    const tier = (a: string, b: string) => ties.find(tie => [tie.from, tie.to].sort().join() === [a, b].sort().join())?.tier;
    expect(tier("c-bell", "c-aldren")).toBe("selected");
    expect(tier("c-bell", "c-spire")).toBe("selected");
    expect(tier("c-aldren", "c-spire")).toBe("neighbour");
    expect(tier("c-ledger", "c-spire")).toBe("background");
  });

  it("reads predicates outward from the focal card, whichever end it is", () => {
    const { ties } = projectTies({ cards, focal: "c-bell", labelSize: size });
    const kept = ties.find(tie => tie.far === "c-aldren")!;
    expect(kept.labelText).toBe(relationshipPhrase("keeps", "in"));
    // Focus Aldren instead: the same relationship reads the other way.
    const fromAldren = projectTies({ cards, focal: "c-aldren", labelSize: size }).ties.find(t => t.far === "c-bell")!;
    expect(fromAldren.labelText).toBe(relationshipPhrase("keeps", "out"));
    expect(kept.title).toContain("Brother Aldren");
    expect(kept.label).toEqual({ width: 60, height: 22 });
  });

  it("offers what the Board leaves out once the card is open in Focus", () => {
    const shown = cards.map(card => card.cardId === "c-spire" ? { ...card, shown: ["r2"] } : card);
    const { ties } = projectTies({ cards: shown, focal: "c-bell", labelSize: size, inFocus: true });
    expect(ties.find(tie => tie.far === "c-spire")?.tier).toBe("selected");
    const left = ties.find(tie => tie.far === "c-aldren")!;
    expect(left).toMatchObject({ tier: "revealed", predicate: relationshipPhrase("keeps", "in") });
    expect(left.labelText).toBe(`${left.predicate} · Show on board`);
  });

  it("draws an ended relationship only while its history is read", () => {
    const past = cards.map(card => card.cardId === "c-bell" ? { ...card, former: [link("r9", "feared", "in", aldren, { ended: { at: "2026-12-01", label: "Session 9" } })] } : card);
    expect(projectTies({ cards: past, focal: "c-bell", labelSize: size, inFocus: true }).ties.some(tie => tie.tier === "ended")).toBe(false);
    const ended = projectTies({ cards: past, focal: "c-bell", labelSize: size, inFocus: true, history: true }).ties.filter(tie => tie.tier === "ended");
    expect(ended).toHaveLength(1);
    expect(ended[0]).toMatchObject({ far: "c-aldren", labelText: "ended Session 9" });
  });

  it("never hides an unreviewed Librarian proposal", () => {
    const proposed = cards.map(card => card.cardId === "c-ledger" ? { ...card, links: [link("r4", "records", "out", spire, { truthState: "pencil", provenance: { kind: "librarian" } as Link["provenance"] })] } : card);
    const { ties } = projectTies({ cards: proposed, focal: "c-bell", labelSize: size });
    expect(ties.find(tie => tie.from === "c-ledger" || tie.to === "c-ledger")?.tier).toBe("proposal");
  });

  it("drops neighbour ties to background past the density threshold", () => {
    const many: TieCard[] = Array.from({ length: DENSE_TIES + 2 }, (_, i) => ({ cardId: `c${i}`, objectId: `o${i}`, links: [] }));
    const hub: TieCard = { cardId: "hub", objectId: "hub", links: many.map((card, i) => link(`h${i}`, "knows", "out", ref(card.objectId, `N${i}`))) };
    const ringed = many.map((card, i) => ({ ...card, links: [link(`n${i}`, "knows", "out", ref(many[(i + 1) % many.length]!.objectId, "x"))] }));
    const { ties } = projectTies({ cards: [hub, ...ringed], focal: "hub", labelSize: size });
    expect(ties.some(tie => tie.tier === "neighbour")).toBe(false);
    expect(ties.filter(tie => tie.tier === "selected")).toHaveLength(DENSE_TIES + 2);
  });

  it("pulls the selection's partner out of a collapsed stack and holds other ties into it (D41, D42)", () => {
    const stacked = new Map([["c-spire", { stack: "s", top: false }], ["c-ledger", { stack: "s", top: true }]]);
    const { ties, pulled } = projectTies({ cards, focal: "c-bell", labelSize: size, stacked });
    expect([...pulled]).toEqual(["c-spire"]);
    expect(ties.some(tie => tie.far === "c-spire" && tie.tier === "selected")).toBe(true);
    // Aldren–Spire is a company tie, but the Spire is buried: it waits.
    expect(ties.some(tie => [tie.from, tie.to].includes("c-aldren") && [tie.from, tie.to].includes("c-spire"))).toBe(false);
    expect(ties.some(tie => [tie.from, tie.to].includes("c-ledger"))).toBe(false);
  });
});
