import type { Saga } from "../model";

/**
 * Ironshore: the design dataset every Narrative screen in Figma page 04 was
 * drawn from (docs/design/ironshore-saga.json), plus the Ripples possibility
 * field of J1. A sample, never a real world's record.
 */
export const IRONSHORE: Saga = {
 "source": "sample",
 "worldName": "Ironshore",
 "subtitle": "A Saga of the Norfell Coast",
 "now": {
  "order": 21,
  "label": "after Session 11"
 },
 "sessionsPlayed": 11,
 "arcs": [
  {
   "id": "A0",
   "numeral": "",
   "name": "Before",
   "span": "Unplayed history",
   "state": "past",
   "before": true
  },
  {
   "id": "A1",
   "numeral": "I",
   "name": "The Bell at Low Tide",
   "span": "Sessions 1–4",
   "state": "past"
  },
  {
   "id": "A2",
   "numeral": "II",
   "name": "The Ledger's Debt",
   "span": "Sessions 5–9",
   "state": "past"
  },
  {
   "id": "A3",
   "numeral": "III",
   "name": "What the Sea Kept",
   "span": "Sessions 10–",
   "state": "current"
  },
  {
   "id": "A4",
   "numeral": "IV",
   "name": "The Spire Below",
   "span": "sketched",
   "state": "ahead"
  }
 ],
 "threads": [
  {
   "id": "T1",
   "name": "The Ironshore Incident",
   "pressure": "escalating",
   "spine": true
  },
  {
   "id": "T2",
   "name": "Mara's Debt",
   "pressure": "resolved"
  },
  {
   "id": "T3",
   "name": "The Sable Fleet",
   "pressure": "escalating"
  },
  {
   "id": "T4",
   "name": "The Silent Harbourmaster",
   "pressure": "dormant"
  },
  {
   "id": "T5",
   "name": "Kael's Oath",
   "pressure": "active"
  },
  {
   "id": "T6",
   "name": "The Blank Line",
   "pressure": "active"
  },
  {
   "id": "T7",
   "name": "Seradine's Letters",
   "pressure": "active"
  },
  {
   "id": "T8",
   "name": "What Sings Below",
   "pressure": "dormant"
  }
 ],
 "beats": [
  {
   "id": "b01",
   "order": 1,
   "arcId": "A0",
   "state": "established",
   "weight": 3,
   "threadIds": [
    "T1"
   ],
   "objectIds": [
    "TB",
    "WS"
   ],
   "title": "The bell rang at low tide, and no ship was lost",
   "session": 9,
   "note": "told in Session 9; story time before the campaign"
  },
  {
   "id": "b02",
   "order": 2,
   "arcId": "A1",
   "state": "established",
   "weight": 2,
   "threadIds": [
    "T5"
   ],
   "objectIds": [
    "KD",
    "GH"
   ],
   "title": "Kael arrives in Greyhaven under oath",
   "session": 1
  },
  {
   "id": "b03",
   "order": 3,
   "arcId": "A1",
   "state": "established",
   "weight": 2,
   "threadIds": [
    "T1"
   ],
   "objectIds": [
    "HO",
    "GH",
    "TB"
   ],
   "title": "The harbour is closed after the bell",
   "session": 1
  },
  {
   "id": "b04",
   "order": 4,
   "arcId": "A1",
   "state": "established",
   "weight": 2,
   "threadIds": [
    "T5",
    "T1"
   ],
   "objectIds": [
    "KD",
    "BA"
   ],
   "title": "Kael swears to find who rang it",
   "session": 1
  },
  {
   "id": "b05",
   "order": 5,
   "arcId": "A1",
   "state": "established",
   "weight": 2,
   "threadIds": [
    "T4"
   ],
   "objectIds": [
    "HO",
    "GH"
   ],
   "title": "The harbourmaster stops speaking",
   "session": 2
  },
  {
   "id": "b06",
   "order": 6,
   "arcId": "A1",
   "state": "established",
   "weight": 2,
   "threadIds": [
    "T7",
    "T2"
   ],
   "objectIds": [
    "MV",
    "LV",
    "HS"
   ],
   "title": "Mara Veyra arrives with letters",
   "session": 2
  },
  {
   "id": "b07",
   "order": 7,
   "arcId": "A1",
   "state": "established",
   "weight": 2,
   "threadIds": [
    "T1"
   ],
   "objectIds": [
    "WS",
    "KD"
   ],
   "title": "The lower door is found sealed",
   "session": 3
  },
  {
   "id": "b08",
   "order": 8,
   "arcId": "A1",
   "state": "established",
   "weight": 2,
   "threadIds": [
    "T6",
    "T1"
   ],
   "objectIds": [
    "ED",
    "AL"
   ],
   "title": "The archive shows a blank line",
   "session": 3
  },
  {
   "id": "b09",
   "order": 9,
   "arcId": "A1",
   "state": "established",
   "weight": 1,
   "threadIds": [
    "T5"
   ],
   "objectIds": [
    "KD"
   ],
   "title": "Kael breaks with the Rangers",
   "session": 4
  },
  {
   "id": "b10",
   "order": 10,
   "arcId": "A2",
   "state": "established",
   "weight": 2,
   "threadIds": [
    "T6",
    "T2"
   ],
   "objectIds": [
    "AL",
    "VM",
    "MV"
   ],
   "title": "The Ledger surfaces in Valemark",
   "session": 5
  },
  {
   "id": "b11",
   "order": 11,
   "arcId": "A2",
   "state": "established",
   "weight": 3,
   "threadIds": [
    "T2"
   ],
   "objectIds": [
    "MV",
    "SF"
   ],
   "title": "Mara's debt is named",
   "session": 5
  },
  {
   "id": "b12",
   "order": 12,
   "arcId": "A2",
   "state": "established",
   "weight": 3,
   "threadIds": [
    "T3",
    "T1"
   ],
   "objectIds": [
    "SF",
    "GH",
    "YM"
   ],
   "title": "The Fleet blockades Greyhaven",
   "session": 6
  },
  {
   "id": "b13",
   "order": 13,
   "arcId": "A2",
   "state": "established",
   "weight": 2,
   "threadIds": [
    "T4"
   ],
   "objectIds": [
    "HO",
    "GH"
   ],
   "title": "Oske flees Greyhaven",
   "session": 7
  },
  {
   "id": "b14",
   "order": 14,
   "arcId": "A2",
   "state": "established",
   "weight": 2,
   "threadIds": [
    "T1"
   ],
   "objectIds": [
    "BA",
    "TB",
    "HC"
   ],
   "title": "Aldren hides the bell in the chapel",
   "session": 7
  },
  {
   "id": "b15",
   "order": 15,
   "arcId": "A2",
   "state": "established",
   "weight": 1,
   "threadIds": [
    "T7"
   ],
   "objectIds": [
    "LV",
    "HS",
    "VM"
   ],
   "title": "Letters burned at Valemark",
   "session": 8
  },
  {
   "id": "b16",
   "order": 16,
   "arcId": "A2",
   "state": "established",
   "weight": 2,
   "threadIds": [
    "T1",
    "T6"
   ],
   "objectIds": [
    "GH"
   ],
   "title": "What the dockhand saw",
   "session": 9
  },
  {
   "id": "b17",
   "order": 17,
   "arcId": "A2",
   "state": "established",
   "weight": 2,
   "threadIds": [
    "T2",
    "T3"
   ],
   "objectIds": [
    "YM",
    "MV"
   ],
   "title": "Marr's offer to Mara",
   "session": 9
  },
  {
   "id": "b18",
   "order": 18,
   "arcId": "A3",
   "state": "established",
   "weight": 3,
   "threadIds": [
    "T1",
    "T3"
   ],
   "objectIds": [
    "TB",
    "BA",
    "SF",
    "HC"
   ],
   "title": "The Tide Bell is taken from the chapel",
   "session": 10
  },
  {
   "id": "b19",
   "order": 19,
   "arcId": "A3",
   "state": "established",
   "weight": 3,
   "threadIds": [
    "T3",
    "T2"
   ],
   "objectIds": [
    "SF",
    "YM",
    "KD",
    "GH"
   ],
   "title": "Night at the Quay",
   "session": 11,
   "note": "planned beat, played and realised by an Event"
  },
  {
   "id": "b23",
   "order": 20,
   "arcId": "A3",
   "state": "established",
   "weight": 3,
   "threadIds": [
    "T1",
    "T3",
    "T5"
   ],
   "objectIds": [
    "KD",
    "TB",
    "YM"
   ],
   "title": "Kael gives the Tide Bell to Captain Marr",
   "session": 11,
   "unplanned": true,
   "note": "the Session 11 twist; never on the Storyboard before it happened"
  },
  {
   "id": "b20",
   "order": 20,
   "arcId": "A3",
   "state": "set-aside",
   "weight": 2,
   "threadIds": [
    "T1",
    "T5"
   ],
   "objectIds": [
    "KD",
    "TB",
    "BA"
   ],
   "title": "Kael returns the bell to Brother Aldren",
   "session": 11,
   "forkId": "F1",
   "was": "planned"
  },
  {
   "id": "b21",
   "order": 20,
   "arcId": "A3",
   "state": "set-aside",
   "weight": 2,
   "threadIds": [
    "T2",
    "T7"
   ],
   "objectIds": [
    "MV",
    "TB",
    "HS"
   ],
   "title": "Mara takes the bell for the Crown",
   "forkId": "F1"
  },
  {
   "id": "b22",
   "order": 20,
   "arcId": "A3",
   "state": "set-aside",
   "weight": 2,
   "threadIds": [
    "T3"
   ],
   "objectIds": [
    "SF",
    "TB"
   ],
   "title": "The Fleet seizes it at the quay",
   "forkId": "F1"
  },
  {
   "id": "b24",
   "order": 21,
   "arcId": "A3",
   "state": "established",
   "weight": 2,
   "threadIds": [
    "T2"
   ],
   "objectIds": [
    "MV",
    "SF"
   ],
   "title": "Mara's debt is cleared",
   "session": 11,
   "unplanned": true
  },
  {
   "id": "b25",
   "order": 22,
   "arcId": "A3",
   "state": "set-aside",
   "weight": 2,
   "threadIds": [
    "T1"
   ],
   "objectIds": [
    "BA",
    "TB"
   ],
   "title": "Aldren rings the bell at Midsummer"
  },
  {
   "id": "b26",
   "order": 23,
   "arcId": "A3",
   "state": "set-aside",
   "weight": 1,
   "threadIds": [
    "T5"
   ],
   "objectIds": [
    "KD"
   ],
   "title": "Kael's oath is fulfilled"
  },
  {
   "id": "b27",
   "order": 22,
   "arcId": "A3",
   "state": "revised",
   "weight": 2,
   "threadIds": [
    "T2",
    "T5"
   ],
   "objectIds": [
    "MV",
    "KD"
   ],
   "title": "Mara owes Kael a debt she cannot pay",
   "session": 12,
   "was": "Mara must choose: Crown or Fleet"
  },
  {
   "id": "b28",
   "order": 23,
   "arcId": "A3",
   "state": "planned",
   "weight": 3,
   "threadIds": [
    "T3",
    "T1"
   ],
   "objectIds": [
    "SF",
    "YM",
    "WS"
   ],
   "title": "The Fleet sails for the Spire",
   "session": 12
  },
  {
   "id": "b29",
   "order": 24,
   "arcId": "A3",
   "state": "possible",
   "weight": 2,
   "threadIds": [
    "T2",
    "T7"
   ],
   "objectIds": [
    "MV",
    "HS",
    "SF"
   ],
   "title": "Seradine calls in Mara's letters"
  },
  {
   "id": "b30",
   "order": 24,
   "arcId": "A3",
   "state": "possible",
   "weight": 2,
   "threadIds": [
    "T4"
   ],
   "objectIds": [
    "HO"
   ],
   "title": "Oske returns with a name",
   "note": "dormant thread re-emerges"
  },
  {
   "id": "b31",
   "order": 25,
   "arcId": "A3",
   "state": "possible",
   "weight": 1,
   "threadIds": [
    "T5"
   ],
   "objectIds": [
    "KD",
    "GH"
   ],
   "title": "Kael is named oathbreaker"
  },
  {
   "id": "b32",
   "order": 25,
   "arcId": "A3",
   "state": "possible",
   "weight": 1,
   "threadIds": [
    "T6"
   ],
   "objectIds": [
    "ED",
    "AL"
   ],
   "title": "The archivist finds a second ledger"
  },
  {
   "id": "b33",
   "order": 26,
   "arcId": "A4",
   "state": "revised",
   "weight": 3,
   "threadIds": [
    "T1",
    "T3"
   ],
   "objectIds": [
    "WS",
    "SF",
    "TB"
   ],
   "title": "The lower door opens for the Fleet",
   "was": "The lower door opens for the bell-bearer"
  },
  {
   "id": "b34",
   "order": 27,
   "arcId": "A4",
   "state": "possible",
   "weight": 3,
   "threadIds": [
    "T1",
    "T8"
   ],
   "objectIds": [
    "WS",
    "TB"
   ],
   "title": "What rang the bell"
  },
  {
   "id": "b35",
   "order": 28,
   "arcId": "A4",
   "state": "possible",
   "weight": 2,
   "threadIds": [
    "T8",
    "T1"
   ],
   "objectIds": [
    "WS"
   ],
   "title": "The sea asks for its due"
  },
  {
   "id": "b36",
   "order": 27,
   "arcId": "A4",
   "state": "possible",
   "weight": 1,
   "threadIds": [
    "T7"
   ],
   "objectIds": [
    "HS",
    "LV",
    "MV"
   ],
   "title": "Seradine recalls Mara"
  },
  {
   "id": "b37",
   "order": 27,
   "arcId": "A4",
   "state": "possible",
   "weight": 2,
   "threadIds": [
    "T4",
    "T1"
   ],
   "objectIds": [
    "HO"
   ],
   "title": "Oske names the bell-ringer"
  },
  {
   "id": "b38",
   "order": 29,
   "arcId": "A4",
   "state": "possible",
   "weight": 2,
   "threadIds": [
    "T3",
    "T1"
   ],
   "objectIds": [
    "SF",
    "TB",
    "WS"
   ],
   "title": "The Fleet reaches the Spire with the bell",
   "forkId": "F2"
  },
  {
   "id": "b39",
   "order": 29,
   "arcId": "A4",
   "state": "possible",
   "weight": 2,
   "threadIds": [
    "T5",
    "T1"
   ],
   "objectIds": [
    "KD",
    "WS"
   ],
   "title": "Kael reaches it alone",
   "forkId": "F2"
  },
  {
   "id": "b40",
   "order": 29,
   "arcId": "A4",
   "state": "possible",
   "weight": 1,
   "threadIds": [
    "T1"
   ],
   "objectIds": [
    "WS"
   ],
   "title": "Nobody: the door stays shut",
   "forkId": "F2"
  }
 ],
 "forks": [
  {
   "id": "F1",
   "question": "Who ends up holding the bell?",
   "session": 11,
   "state": "resolved-unexpectedly",
   "resolvedBy": "b23"
  },
  {
   "id": "F2",
   "question": "Who reaches the Spire first?",
   "state": "open"
  }
 ],
 "objects": [
  {
   "id": "KD",
   "name": "Kael Durin",
   "family": "character"
  },
  {
   "id": "MV",
   "name": "Mara Veyra",
   "family": "character"
  },
  {
   "id": "YM",
   "name": "Captain Ysolde Marr",
   "family": "character"
  },
  {
   "id": "BA",
   "name": "Brother Aldren",
   "family": "character"
  },
  {
   "id": "HO",
   "name": "Oske, Harbourmaster",
   "family": "character"
  },
  {
   "id": "ED",
   "name": "Archivist Emory Dain",
   "family": "character"
  },
  {
   "id": "LV",
   "name": "Lady Veyra",
   "family": "character"
  },
  {
   "id": "GH",
   "name": "Greyhaven Harbour",
   "family": "place"
  },
  {
   "id": "WS",
   "name": "Watcher's Spire",
   "family": "place"
  },
  {
   "id": "HC",
   "name": "The Harbour Chapel",
   "family": "place"
  },
  {
   "id": "VM",
   "name": "Valemark",
   "family": "place"
  },
  {
   "id": "TB",
   "name": "The Tide Bell",
   "family": "artifact"
  },
  {
   "id": "AL",
   "name": "Archivist's Ledger",
   "family": "source"
  },
  {
   "id": "SF",
   "name": "The Sable Fleet",
   "family": "faction"
  },
  {
   "id": "HS",
   "name": "House Seradine",
   "family": "faction"
  }
 ],
 "pressures": [
  {
   "id": "P-SING",
   "name": "What Sings Below",
   "aim": "waking under the Spire",
   "progress": 2,
   "of": 6,
   "threadIds": ["T8"]
  },
  {
   "id": "P-FLEET",
   "name": "The Sable Fleet",
   "aim": "wants the Spire",
   "progress": 5,
   "of": 7,
   "threadIds": ["T3"]
  },
  {
   "id": "P-CROWN",
   "name": "The Crown",
   "aim": "answers Seradine’s letters",
   "progress": 1,
   "of": 4,
   "threadIds": ["T7"]
  },
  {
   "id": "P-ALDREN",
   "name": "Brother Aldren",
   "aim": "wants the bell back",
   "progress": 2,
   "of": 4,
   "threadIds": ["T1"]
  }
 ],
 "possibilities": [
  {
   "id": "p1",
   "title": "The Fleet calls in Mara’s debt",
   "order": 1,
   "from": [
    "now"
   ],
   "pressureIds": [
    "P-FLEET"
   ]
  },
  {
   "id": "p2",
   "title": "Marr rings the Tide Bell",
   "order": 1,
   "from": [
    "now"
   ],
   "pressureIds": [
    "P-SING"
   ]
  },
  {
   "id": "p3",
   "title": "The Crown answers Seradine",
   "order": 1,
   "from": [
    "now"
   ],
   "pressureIds": [
    "P-CROWN"
   ]
  },
  {
   "id": "p4",
   "title": "Aldren demands the bell back",
   "order": 1,
   "from": [
    "now"
   ],
   "pressureIds": [
    "P-ALDREN"
   ]
  },
  {
   "id": "p5",
   "title": "Who reaches the Spire first?",
   "order": 1,
   "from": [
    "now"
   ],
   "pressureIds": [
    "P-FLEET"
   ],
   "question": true
  },
  {
   "id": "q1",
   "title": "Mara gives Kael up",
   "order": 2,
   "from": [
    "p1"
   ]
  },
  {
   "id": "q2",
   "title": "Mara asks Kael to steal the bell",
   "order": 2,
   "from": [
    "p1"
   ]
  },
  {
   "id": "q3",
   "title": "The Spire answers",
   "order": 2,
   "from": [
    "p2"
   ],
   "pressureIds": [
    "P-SING"
   ]
  },
  {
   "id": "q4",
   "title": "The Fleet sails for the Spire",
   "order": 2,
   "from": [
    "p2",
    "p3"
   ],
   "assumptions": {
    "p3": "if the writ reaches the harbour"
   },
   "pressureIds": [
    "P-FLEET"
   ]
  },
  {
   "id": "q5",
   "title": "Greyhaven is placed under writ",
   "order": 2,
   "from": [
    "p3"
   ],
   "pressureIds": [
    "P-CROWN"
   ]
  },
  {
   "id": "q6",
   "title": "The Crown claims the bell",
   "order": 2,
   "from": [
    "p3"
   ],
   "excludes": [
    "q7"
   ],
   "pressureIds": [
    "P-CROWN"
   ]
  },
  {
   "id": "q7",
   "title": "The bell goes back to the chapel",
   "order": 2,
   "from": [
    "p4"
   ],
   "excludes": [
    "q6"
   ],
   "pressureIds": [
    "P-ALDREN"
   ]
  },
  {
   "id": "q8",
   "title": "The chapel turns on Marr",
   "order": 2,
   "from": [
    "p4"
   ]
  },
  {
   "id": "r1",
   "title": "Kael is taken at Greyhaven",
   "order": 3,
   "from": [
    "q1"
   ]
  },
  {
   "id": "r2",
   "title": "Kael slips the Fleet’s net",
   "order": 3,
   "from": [
    "q1"
   ]
  },
  {
   "id": "r3",
   "title": "Kael steals the bell from Marr",
   "order": 3,
   "from": [
    "q2"
   ]
  },
  {
   "id": "r4",
   "title": "Kael refuses Mara",
   "order": 3,
   "from": [
    "q2"
   ]
  },
  {
   "id": "r5",
   "title": "Marr catches them at the quay",
   "order": 3,
   "from": [
    "q2"
   ]
  },
  {
   "id": "r6",
   "title": "The lower door opens",
   "order": 3,
   "from": [
    "q3"
   ]
  },
  {
   "id": "r7",
   "title": "The sea takes a ship",
   "order": 3,
   "from": [
    "q3"
   ],
   "pressureIds": [
    "P-SING"
   ]
  },
  {
   "id": "r8",
   "title": "Kael races the Fleet to the Spire",
   "order": 3,
   "from": [
    "q4"
   ]
  },
  {
   "id": "r9",
   "title": "The lower door opens for the Fleet",
   "order": 3,
   "from": [
    "q4"
   ],
   "pressureIds": [
    "P-FLEET"
   ]
  },
  {
   "id": "r10",
   "title": "Marr turns back at the Spire",
   "order": 3,
   "from": [
    "q4"
   ]
  },
  {
   "id": "r11",
   "title": "The sea asks for its due",
   "order": 3,
   "from": [
    "q4"
   ],
   "pressureIds": [
    "P-SING"
   ]
  },
  {
   "id": "r12",
   "title": "Oske returns under writ",
   "order": 3,
   "from": [
    "q5"
   ]
  },
  {
   "id": "r13",
   "title": "Aldren names Marr a thief",
   "order": 3,
   "from": [
    "q8"
   ]
  },
  {
   "id": "r14",
   "title": "The chapel shelters Kael",
   "order": 3,
   "from": [
    "q8"
   ]
  },
  {
   "id": "s1",
   "title": "The Fleet holds the Spire",
   "order": 4,
   "from": [
    "r9"
   ]
  },
  {
   "id": "s2",
   "title": "What rang the bell answers",
   "order": 4,
   "from": [
    "r9",
    "r11"
   ]
  }
 ]
};
