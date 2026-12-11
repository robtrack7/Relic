import type { FixtureEntity } from "../types";

/** Objects the party has seen, carried, lost or been promised. */
export const ARTIFACTS: readonly FixtureEntity[] = [
  {
    key: "seradine-burned-letters", kind: "artifact", name: "Seradine’s Burned Letters", maturity: "ink",
    body: "The House Seradine correspondence, most of it burned in the chancery at Valemark in Session 8. What is left is a drawer of charred leaves, three of them still legible, and a second copy someone has been rewriting since.\n\nLady Veyra keeps the drawer. She has never said whether the rewritten letters are hers.",
    fields: {
      quote: "“Dearest Lady, do not let the seal be seen.”", rarity: "Uncommon", attunement: "None", category: "Correspondence"
    },
    claims: [
      { kind: "holder", value: "Lady Veyra", truth: "ink" },
      { kind: "origin", value: "House Seradine chancery, Valemark", truth: "ink" },
      { kind: "status", value: "Mostly ash; three letters legible", truth: "pencil", story: "Session 8" }
    ]
  },
  {
    key: "spire-beacon-lens", kind: "artifact", name: "The Spire Beacon Lens", maturity: "ink",
    body: "A thick lens of green glass in a brass cage at the top of the Watcher’s Spire, once the heart of the beacon that warned ships off the rocks. It is warm to the touch in frost, and it throws its light where the sea would rather not look.\n\nNo one has lit the beacon since the bell was last rung.",
    fields: {
      quote: "“It throws the light where the sea would rather not look.”", rarity: "Rare", attunement: "A keeper of the beacon", category: "Wondrous item"
    },
    claims: [
      { kind: "location", value: "The beacon cage above the Spire stair", truth: "ink", story: "Session 3" },
      { kind: "origin", value: "Cut for the Spire’s first keepers, maker unknown", truth: "pencil" }
    ]
  },
  {
    key: "marr-letter-of-marque", kind: "artifact", name: "Captain Marr’s Letter of Marque", maturity: "ink",
    body: "The Crown’s licence to Captain Marr to take prizes at sea in the name of the King, sealed in Valemark and carried in an oilskin wallet. It is the reason the Sable Fleet can call its raids lawful.\n\nThe Crown audit disputes whether the licence was ever countersigned. Marr carries the letter everywhere and has never shown anyone the signature line.",
    fields: {
      quote: "“Let the sea be reckoned to the Crown.”", rarity: "Uncommon", attunement: "None", category: "Document"
    },
    claims: [
      { kind: "holder", value: "Captain Ysolde Marr", truth: "ink" },
      { kind: "origin", value: "Issued by the Crown at Valemark", truth: "disputed" }
    ]
  },
  {
    key: "chapel-tide-chart", kind: "artifact", name: "The Chapel Tide-Chart", maturity: "pencil",
    body: "A painted oak board of the harbour’s tides and their hours, nailed to the vestry door of the Harbour Chapel. It was made by an earlier brother and shows the high water of every month, with one month left blank.\n\nThe blank month is the month the bell rang. Brother Aldren has never explained why he left it empty.",
    fields: {
      quote: "“High water, the hour before dark.”", rarity: "Common", attunement: "None", category: "Chart"
    },
    claims: [
      { kind: "location", value: "Nailed to the vestry door of the Harbour Chapel", truth: "ink" },
      { kind: "origin", value: "Painted by an earlier brother of the chapel", truth: "pencil" }
    ]
  },
  {
    key: "ranger-oath-token", kind: "artifact", name: "Ranger Oath-Token", maturity: "ink",
    body: "A small pewter token on a braided cord, stamped with the Norfell Rangers’ tide-and-anchor and given to each ranger on the day of the oath. Kael Durin still carries his, though the oath it stands for was broken in Session 4.\n\nTamsin Rook has asked for it back. Kael has not handed it over.",
    fields: {
      quote: "“Bring them home, or bring them to the cord.”", rarity: "Uncommon", attunement: "Bound to the oath", category: "Token"
    },
    claims: [
      { kind: "holder", value: "Kael Durin", truth: "ink" },
      { kind: "status", value: "Still worn, though the oath is broken", truth: "pencil", story: "Session 4" }
    ]
  },
  {
    key: "sea-door-key", kind: "artifact", name: "The Sea-Door Key", maturity: "pencil",
    body: "An iron key as long as a hand, with a wave cut into its bow. It opens the sea door at the foot of the Watcher’s Spire, which has been shut from the inside since Session 3.\n\nHob Ferris is said to carry it in a bag of tar. Nobody has yet seen him take it out.",
    fields: {
      quote: "“Turn it once for the living, twice for the other.”", rarity: "Rare", attunement: "None", category: "Key"
    },
    claims: [
      { kind: "holder", value: "Hob Ferris", truth: "pencil" },
      { kind: "location", value: "The sea door at the foot of the Spire, in a bag of tar", truth: "pencil" },
      { kind: "origin", value: "Forged for the Spire’s lighthouse keepers", truth: "pencil" }
    ]
  }
];
