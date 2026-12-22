import type { FixtureEntity } from "../types";

/** Places of the Norfell coast: the harbour, the Crown town, the caves and the Spire. */
export const PLACES: readonly FixtureEntity[] = [
  {
    key: "greyhaven-harbour", kind: "place", name: "Greyhaven Harbour", maturity: "ink",
    body: "The working harbour of Greyhaven, a crescent of quays behind a rubble mole, with the Spire standing over the northern point. Its chain was lowered across the mouth in Session 1 and has stayed down through the blockade.\n\nNo ship has left or entered since. The harbour is the campaign’s first question: who closed it, and who is allowed to open it again.",
    fields: { role: "Norfell Coast · Port town", terrain: "Harbour, quays and mole", population: 2400 },
    claims: [
      { kind: "status", value: "Closed to shipping by the harbour watch", truth: "ink", story: "Session 1" },
      { kind: "status", value: "Blockaded by the Sable Fleet", truth: "ink", story: "Session 6" },
      { kind: "status", value: "Set to reopen at dawn", truth: "pencil", story: "Session 12" }
    ]
  },
  {
    key: "harbour-chapel", kind: "place", name: "The Harbour Chapel", maturity: "ink",
    body: "A squat stone chapel on the harbour wall, dedicated to the tide and its returns. Brother Aldren kept the Tide Bell in its vestry and hid it under the altar in Session 7.\n\nThe bell was taken from the chapel in Session 10. The altar cloth still has the shape of its cage pressed into the wool.",
    fields: { role: "Greyhaven · Chapel of the Tides", terrain: "Stone chapel on the harbour wall" },
    claims: [
      { kind: "status", value: "Bell removed by the Fleet", truth: "ink", story: "Session 10" },
      { kind: "location", value: "Built into the harbour wall", truth: "ink" }
    ]
  },
  {
    key: "valemark", kind: "place", name: "Valemark", maturity: "ink",
    body: "A Crown town up the coast, built on the downs above the cliffs and run as a set of counting-houses. House Seradine keeps its correspondence here, and the Crown audit is opened here.\n\nMara’s letters were read in Valemark in Session 5, and the House’s letters were burned here in Session 8.",
    fields: { role: "Norfell Coast · Crown town", terrain: "Chalk downs above sea cliffs", population: 6200 },
    claims: [
      { kind: "status", value: "Home of the Crown audit", truth: "ink" },
      { kind: "climate", value: "Wind off the downs, cold through winter", truth: "ink" }
    ]
  },
  {
    key: "greyhaven-archives", kind: "place", name: "Greyhaven Archives", maturity: "ink",
    body: "A vault of port records under the customs quarter, cool and dry and very quiet. The port ledgers are kept here, and the page for the night of the bell is a ruled, dated line with nothing written on it.\n\nEmory Dain will not open the vault door without the correct page number. The door was locked from the inside in Session 3.",
    fields: { role: "Greyhaven · Port records", terrain: "Stone vault under the customs quarter" },
    claims: [
      { kind: "status", value: "Holds the port ledgers", truth: "ink" },
      { kind: "status", value: "Blank line for the night of the bell", truth: "ink", story: "Session 3" }
    ]
  },
  {
    key: "the-quay", kind: "place", name: "The Quay", maturity: "ink",
    body: "The working quay of Greyhaven, cranes and bollards and a long stone apron under the Spire. It was here that Kael gave the Tide Bell to Captain Marr in Session 11, and here that Mara’s debt was called paid.\n\nGulls gather on the quay when someone is lying. The harbour watch has stopped trying to shoo them away.",
    fields: { role: "Greyhaven · Working quay", terrain: "Stone quay with cranes and bollards" },
    claims: [
      { kind: "status", value: "Scene of the handover of the bell", truth: "ink", story: "Session 11" },
      { kind: "status", value: "Held by the Sable Fleet", truth: "pencil", story: "Session 11" }
    ]
  },
  {
    key: "spire-stair", kind: "place", name: "The Spire Stair", maturity: "ink",
    body: "The cut stair that climbs the sea cliff from the north point of the harbour to the Watcher’s Spire. It is worn to a trough in the middle, where a thousand years of feet have gone up and come down.\n\nThe stair is wet all year, and salt wights stand on it. A salt cross on the third landing keeps some of them away. The Drowned Bellringer rises here when the bell is rung.",
    fields: { role: "Watcher’s Spire · Lower stair", terrain: "Cut stair in a sea cliff" },
    claims: [
      { kind: "status", value: "Worn to a trough in the middle", truth: "ink" },
      { kind: "status", value: "Something below the stair answers when rung", truth: "pencil", story: "Session 3" }
    ]
  },
  {
    key: "the-mole", kind: "place", name: "The Mole", maturity: "ink",
    body: "The rubble breakwater that shelters Greyhaven Harbour from the open sea. The chain is fixed to its seaward end, and the harbour guild’s lamps line its top.\n\nRumour says the mole was built on bell-metal. Nobody has yet been allowed to dig and check.",
    fields: { role: "Greyhaven · Breakwater", terrain: "Rubble breakwater" },
    claims: [
      { kind: "status", value: "Chain fixed to its seaward end", truth: "ink", story: "Session 1" },
      { kind: "status", value: "Built over bell-metal", truth: "pencil" }
    ]
  },
  {
    key: "greyhaven-customs-house", kind: "place", name: "The Customs House", maturity: "ink",
    body: "The Crown customs house at the landward end of the quay, a long warehouse with a clock that has been wrong since the audit. Garrick Hale worked here until Session 2, and Doran Pike still does.\n\nThe seal-book is kept in the strong room. Pike keeps a second copy in his coat.",
    fields: { role: "Greyhaven · Crown customs", terrain: "Stone warehouse on the quay" },
    claims: [
      { kind: "status", value: "The seal-book is kept in the strong room", truth: "ink" },
      { kind: "status", value: "Under Crown audit", truth: "ink", story: "Session 5" }
    ]
  },
  {
    key: "the-drowned-lantern", kind: "place", name: "The Drowned Lantern", maturity: "ink",
    body: "An inn on the Greyhaven strand, low-beamed and smoky, with a cellar that floods on a spring tide. Maud Tallow keeps its ledger and its rooms, and she trades both for songs.\n\nThe party has taken rooms here since Session 1. The Fleet is not welcome in the common room, though it has tried.",
    fields: { role: "Greyhaven · Inn on the strand", terrain: "Low inn above the strand" },
    claims: [
      { kind: "status", value: "Open through the blockade", truth: "ink", story: "Session 6" },
      { kind: "status", value: "The cellar floods on spring tides", truth: "ink" }
    ]
  },
  {
    key: "ranger-lodge", kind: "place", name: "The Ranger Lodge", maturity: "ink",
    body: "The Norfell Rangers’ lodge in Greyhaven, a timber house behind the harbour wall with a drying loft full of nets and oilskins. Tamsin Rook keeps the Rangers’ book here and the drawer where Kael’s oath-cord lies.\n\nKael broke with the lodge in Session 4, and the door has been barred to him since.",
    fields: { role: "Norfell Rangers · Lodge", terrain: "Timber lodge behind the harbour wall" },
    claims: [
      { kind: "status", value: "Barred to Kael Durin", truth: "ink", story: "Session 4" },
      { kind: "status", value: "Keeps the Rangers’ book", truth: "ink" }
    ]
  },
  {
    key: "sable-anchorage", kind: "place", name: "Sable Anchorage", maturity: "ink",
    body: "The deep, sheltered water inside the mole where the Sable Fleet rides at anchor. Nine ships lie here in a loose ring, with the flagship in the middle and its boat always moored at the sea door.\n\nThe anchorage is the Fleet’s home port in all but name. Nobody on the quay has yet been invited aboard.",
    fields: { role: "Fleet anchorage · inside the mole", terrain: "Sheltered deep water" },
    claims: [
      { kind: "status", value: "Home anchorage of the Sable Fleet", truth: "ink", story: "Session 6" },
      { kind: "status", value: "Flagship’s boat moored at the sea door", truth: "pencil", story: "Session 12" }
    ]
  },
  {
    key: "the-weeping-cave", kind: "place", name: "The Weeping Cave", maturity: "pencil",
    body: "A sea cave under the cliffs north of the mole, which drips without rain and floods at high water. The Salt Ring keeps its lamps here, behind a false wall of driftwood and tar.\n\nAt slack water the cave seems to sing, very low. The lamps do not flicker when it does.",
    fields: { role: "Sea cave · under the cliffs", terrain: "Sea cave that floods at high tide" },
    claims: [
      { kind: "status", value: "The Salt Ring’s store of lamps", truth: "pencil" },
      { kind: "status", value: "Sings at slack water", truth: "pencil" }
    ]
  },
  {
    key: "north-strand", kind: "place", name: "The North Strand", maturity: "ink",
    body: "A fishing shore north of Greyhaven, a hamlet of nets, sheds and a dozen cottages above the tide line. Anit Saltry mends nets here, and Ansel Crane’s boat was moored here the night the bell rang.\n\nThe strand is quiet in the mornings and loud at the cave mouths after dark.",
    fields: { role: "Fishing shore · north of Greyhaven", terrain: "Shingle shore and nets", population: 140 },
    claims: [
      { kind: "status", value: "Ansel Crane’s boat moored here the night of the bell", truth: "disputed", story: "Midsummer 1542 AE" },
      { kind: "status", value: "A hamlet of about one hundred and forty", truth: "ink" }
    ]
  },
  {
    key: "seradine-hall", kind: "place", name: "Seradine Hall", maturity: "ink",
    body: "The walled town house of House Seradine in Valemark, with a chancery in the old stables and a garden kept clipped and silent. Lady Veyra keeps the seal here, and the House’s letters were stored in the chancery until Session 8.\n\nThe chancery was burned in Session 8. The garden was not touched, which the Crown auditors have found suspicious.",
    fields: { role: "Valemark · Crown house", terrain: "Walled town house with chancery" },
    claims: [
      { kind: "status", value: "The chancery burned", truth: "ink", story: "Session 8" },
      { kind: "status", value: "Keeps the Seradine seal", truth: "ink" }
    ]
  }
];
