import type { FixtureEntity } from "../types";

/** The established beats of the saga, as things that happened. */
export const EVENTS: readonly FixtureEntity[] = [
  {
    key: "harbour-closed-after-bell", kind: "event", name: "The Harbour Closed", maturity: "ink",
    body: "The morning after the bell was heard at low tide, the harbour watch lowered the chain across the mole and the harbourmaster stopped signing ships in. No vessel has been allowed past the mole since.\n\nSergeant Ferrow gave no reason but the bell.",
    fields: { date: "Late autumn, 1543 AE", role: "Session 1 · Opening" },
    claims: [
      { kind: "location", value: "Greyhaven Harbour, at the mole chain", truth: "ink" },
      { kind: "participants", value: "The harbour watch; Oske, Harbourmaster", truth: "ink" },
      { kind: "consequence", value: "No ship may leave or enter until the chain is lifted", truth: "ink" }
    ]
  },
  {
    key: "fleet-blockade", kind: "event", name: "The Fleet Blockades Greyhaven", maturity: "ink",
    body: "The Sable Fleet came up the coast in Session 6 and anchored off the mole, nine ships in a ring. The Guild’s lamps were lit every night and the Fleet’s guns were never fired.\n\nBread doubled in price within a week. The Lantern stayed open, and so did the caves.",
    fields: { date: "Early winter, 1543 AE", role: "Session 6" },
    claims: [
      { kind: "location", value: "Outside the mole, Greyhaven Harbour", truth: "ink" },
      { kind: "participants", value: "The Sable Fleet, under Captain Marr", truth: "ink" },
      { kind: "consequence", value: "The Guild pressed the watch to break the blockade", truth: "pencil" }
    ]
  },
  {
    key: "letters-burned-valemark", kind: "event", name: "The Letters Burned at Valemark", maturity: "ink",
    body: "The House Seradine chancery in Valemark burned in Session 8. The fire was contained to the stables and the chancery, and the garden was left untouched.\n\nLady Veyra says the fire was an accident. The Crown audit has asked for the ash.",
    fields: { date: "Midwinter, 1543 AE", role: "Session 8" },
    claims: [
      { kind: "location", value: "Seradine Hall, Valemark", truth: "ink" },
      { kind: "participants", value: "Lady Veyra; unknown hands", truth: "ink" },
      { kind: "consequence", value: "House Seradine’s correspondence lost; the Crown audit begins to ask", truth: "pencil" }
    ]
  },
  {
    key: "bell-taken-from-chapel", kind: "event", name: "The Bell Taken from the Chapel", maturity: "ink",
    body: "The Tide Bell was taken from the Harbour Chapel in Session 10, in the hour before dawn, from under the altar where Brother Aldren had hidden it. The Fleet’s boarders left the altar cloth folded.\n\nAldren heard the bell ring once from the vestry. He did not go out.",
    fields: { date: "Late winter, 1544 AE", role: "Session 10" },
    claims: [
      { kind: "location", value: "The Harbour Chapel", truth: "ink" },
      { kind: "participants", value: "Captain Marr’s boarders; Brother Aldren", truth: "ink" },
      { kind: "consequence", value: "The Tide Bell passes to the Sable Fleet", truth: "ink" }
    ]
  },
  {
    key: "bell-given-to-marr", kind: "event", name: "Kael Gives the Bell to Captain Marr", maturity: "ink",
    body: "On the quay in Session 11, with the Fleet ashore and Mara’s debt on the table, Kael Durin gave the Tide Bell to Captain Ysolde Marr. He did not take it home to the chapel and he did not say why.\n\nThe Session 11 twist was never on the Storyboard before it happened. Marr keeps the bell in her cabin now.",
    fields: { date: "Early spring, 1544 AE", role: "Session 11 · The Quay" },
    claims: [
      { kind: "location", value: "The Quay, Greyhaven", truth: "ink" },
      { kind: "participants", value: "Kael Durin; Captain Ysolde Marr; Mara Veyra", truth: "ink" },
      { kind: "consequence", value: "Marr holds the bell; Kael’s oath is left unfinished", truth: "ink" }
    ]
  },
  {
    key: "maras-debt-cleared", kind: "event", name: "Mara’s Debt Cleared", maturity: "ink",
    body: "On the same night at the quay, Mara Veyra’s debt to the Sable Fleet was called paid. Marr named the debt settled when Kael handed over the bell, and Mara watched it happen.\n\nMara owes Kael a debt now, and she cannot pay it.",
    fields: { date: "Early spring, 1544 AE", role: "Session 11" },
    claims: [
      { kind: "location", value: "The Quay, Greyhaven", truth: "ink" },
      { kind: "participants", value: "Mara Veyra; the Sable Fleet", truth: "ink" },
      { kind: "consequence", value: "Mara owes Kael a debt she cannot pay", truth: "pencil", story: "Session 12" }
    ]
  }
];
