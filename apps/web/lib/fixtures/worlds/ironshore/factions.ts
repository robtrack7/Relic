import type { FixtureEntity } from "../types";

/** The powers in the Norfell coast: the Fleet, the Rangers, the Guild, the Crown and the Chapel. */
export const FACTIONS: readonly FixtureEntity[] = [
  {
    key: "sable-fleet", kind: "faction", name: "The Sable Fleet", maturity: "ink",
    body: "A Crown-licensed raiding fleet under Captain Ysolde Marr, nine ships and some six hundred hands, paid in prize money and in favours. It blockaded Greyhaven in Session 6 and took the Tide Bell from the chapel in Session 10.\n\nThe Fleet collects debts. It collected Mara’s in Session 11, on the quay, and went home with the bell.",
    fields: {
      role: "Crown-licensed raiders · Sable Anchorage", quote: "“The sea keeps what it is owed.”",
      size: "Nine ships, some six hundred hands", goals: "Collect the Crown’s debts and bring the Tide Bell to the Spire."
    },
    claims: [
      { kind: "goal", value: "Take the Tide Bell to the Spire", truth: "pencil", story: "Session 11" },
      { kind: "status", value: "Blockading Greyhaven", truth: "ink", story: "Session 6" },
      { kind: "status", value: "Holds the quay since the night of Session 11", truth: "ink", story: "Session 11" }
    ]
  },
  {
    key: "norfell-rangers", kind: "faction", name: "The Norfell Rangers", maturity: "ink",
    body: "The Crown-chartered wardens of the Norfell coast, four lodges along the shore and a standing oath to keep the coast to its law. Kael Durin swore to them, and broke with them in Session 4 over an oath they would not let him finish.\n\nThe Rangers are divided over Kael. Tamsin Rook wants him back; Edda Holm wants him safe.",
    fields: {
      role: "Crown-chartered wardens · the Norfell coast", quote: "“Faith kept on the coast, or none at all.”",
      size: "About ninety rangers in four lodges", goals: "Keep Kael to his oath, and the coast to its law."
    },
    claims: [
      { kind: "goal", value: "Bring Kael Durin back to the lodge", truth: "ink" },
      { kind: "status", value: "Estranged from Kael Durin", truth: "ink", story: "Session 4" }
    ]
  },
  {
    key: "harbour-guild", kind: "faction", name: "The Harbour Guild", maturity: "ink",
    body: "The merchants’ guild of Greyhaven, forty houses that live by the harbour being open and resent it being closed. The Guild has pressed the watch to lift the chain since Session 1, and has been quietly paying the Salt Ring’s tithe in lamp oil.\n\nIts lamps line the mole. Its ledger is the one the Crown audit most wants to read.",
    fields: {
      role: "Merchants’ guild · Greyhaven", quote: "“A harbour that closes is a harbour that pays.”",
      size: "Forty houses", goals: "Reopen the harbour by the first full tide of spring."
    },
    claims: [
      { kind: "goal", value: "Reopen the harbour by spring", truth: "ink" },
      { kind: "status", value: "Pressing the watch to lift the chain", truth: "ink" },
      { kind: "disposition", value: "Pays the Salt Ring in lamp oil", truth: "pencil" }
    ]
  },
  {
    key: "crown-audit", kind: "faction", name: "The Crown Audit", maturity: "ink",
    body: "The Crown’s audit office at Valemark, twelve clerks and one auditor with a writ and a long memory. It has been working through the Greyhaven customs accounts since Session 5 and has taken Garrick Hale’s dismissal as its first result.\n\nThe audit wants every unrecorded debt the Crown owes, and every house that has been paid off the books.",
    fields: {
      role: "Crown office · Valemark", quote: "“Every debt is written down somewhere.”",
      size: "Twelve clerks and one auditor", goals: "Find every unrecorded Crown debt before the spring accounts close."
    },
    claims: [
      { kind: "goal", value: "Find the unrecorded Crown debts", truth: "ink" },
      { kind: "status", value: "Watching House Seradine", truth: "pencil", story: "Session 8" }
    ]
  },
  {
    key: "chapel-of-the-tides", kind: "faction", name: "The Chapel of the Tides", maturity: "ink",
    body: "The church of the tide on the Norfell coast, with a chapel in every harbour and a doctrine that the sea returns what it is given. The Harbour Chapel was its house in Greyhaven, and Brother Aldren its keeper.\n\nThe Chapel lost its bell to the Fleet in Session 10. Its priests are divided on whether the bell should be rung again, and for whom.",
    fields: {
      role: "Church · the Harbour Chapel", quote: "“The tide returns what it is given.”",
      size: "Eleven priests and lay brothers", goals: "Keep the bell quiet, and the dead at rest."
    },
    claims: [
      { kind: "goal", value: "Keep the dead at rest", truth: "ink" },
      { kind: "status", value: "Lost the Tide Bell to the Fleet", truth: "ink", story: "Session 10" }
    ]
  },
  {
    key: "greyhaven-harbour-watch", kind: "faction", name: "The Greyhaven Harbour Watch", maturity: "ink",
    body: "The town watch of Greyhaven, which keeps the chain, the lamps and the harbour’s peace. Sergeant Ferrow shut the chain in Session 1 on the harbourmaster’s word, and the watch has been split over it ever since.\n\nHalf the watch would open the chain for money. The other half would open it for the Crown. Neither half has said which half it is.",
    fields: {
      role: "Town watch · Greyhaven", quote: "“Chain up, lamps lit, questions in the morning.”",
      size: "Thirty watchmen", goals: "Hold the harbour against the Fleet, and against its own doubts."
    },
    claims: [
      { kind: "goal", value: "Hold the harbour", truth: "ink" },
      { kind: "status", value: "Divided over the blockade", truth: "ink", story: "Session 6" }
    ]
  },
  {
    key: "the-salt-ring", kind: "faction", name: "The Salt Ring", maturity: "pencil",
    body: "A smuggling ring that runs lamps, brandy and worse into the caves north of the mole. Nib Carrow is its face on the strand, and nobody knows its full crew.\n\nThe Ring pays a tithe to the Harbour Guild in lamp oil and keeps the customs men paid. Its boats were in the caves the night the bell rang, and no one has yet asked them why.",
    fields: {
      role: "Smuggling ring · the strand and the caves", quote: "“Nothing lands twice.”",
      size: "Fifteen boats, crew unknown", goals: "Keep the cave lamps lit and the customs men paid."
    },
    claims: [
      { kind: "goal", value: "Keep the lamps lit in the caves", truth: "ink" },
      { kind: "status", value: "Under pressure from the Crown audit", truth: "pencil", story: "Session 5" }
    ]
  }
];
