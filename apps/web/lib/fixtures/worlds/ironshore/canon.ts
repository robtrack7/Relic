import type { FixtureEntity, FixtureFragment } from "../types";

/**
 * The Ironshore entities the Figma frames show, written exactly as drawn
 * (page 02: 27:2 Desk, 64:69 Prepare, 65:509 Stage). Every other entity is in
 * the kind files beside this one and must agree with these.
 */
export const CANON_ENTITIES: readonly FixtureEntity[] = [
  {
    key: "kael-durin", kind: "character", name: "Kael Durin", maturity: "ink", pc: { player: "Sam" },
    body: "A ranger of the Norfell coast who came to Greyhaven under oath to find whoever rang the Tide Bell. He broke with the Rangers in the fourth session and has answered to nobody since.\n\nOn the quay in Session 11 he gave the bell to Captain Marr instead of taking it home to the chapel. He has not said why.",
    fields: {
      role: "Coastal ranger", image: "/world/kael-durin.png", imageAlt: "Kael Durin, hooded, in a weathered green cloak", ruleset: "5e",
      ancestry: "Human", pronouns: "he/him",
      level: 4, ac: 15, hp: 31, speed: "30 ft", initiative: "+4",
      str: 12, dex: 18, con: 14, int: 10, wis: 15, cha: 9,
      saves: "Str +3, Dex +6", skills: "Athletics +3, Perception +4, Stealth +6, Survival +4", senses: "passive Perception 14", languages: "Common, Norfell cant",
      attacks: "**Longbow** +6, 150/600 ft, 1d8 + 4 piercing\n**Shortsword** ×2 +6, 1d6 + 4 piercing",
      traits: "**Favoured Foe** (1/turn) +1d4 damage on a marked creature\n**Tidewise** advantage on checks to read currents and weather",
      resources: "Hit dice 4d10 · Spell slots 3 (1st)",
      portrayal: "Speaks little and late. Watches the water before he watches you.",
      goals: "Keep the oath without going home to the Rangers.",
      gmNotes: "Lied to Mara about the ledger in Session 12. Sam knows; Mara does not."
    },
    claims: [
      { kind: "occupation", value: "Coastal ranger", truth: "ink" },
      { kind: "status", value: "Wounded", truth: "ink", story: "Session 11" },
      { kind: "origin", value: "Greyhaven", truth: "ink" }
    ]
  },
  {
    key: "mara-veyra", kind: "character", name: "Mara Veyra", maturity: "ink",
    body: "Crown envoy of House Seradine, sent to Greyhaven with letters she was told not to read. She read them.\n\nHer debt to the Sable Fleet was named in Valemark and cleared on the quay when Kael handed over the bell. She saw it happen, and she knows who wants the Spire's bell silenced.",
    fields: {
      role: "Crown envoy", quote: "of House Seradine", image: "/world/mara-veyra.png", imageAlt: "Mara Veyra in a dark high-collared coat", ruleset: "5e",
      ancestry: "Human", pronouns: "she/her",
      level: 4, ac: 13, hp: 27, speed: "30 ft", initiative: "+2",
      str: 9, dex: 14, con: 12, int: 15, wis: 13, cha: 17,
      saves: "Dex +4, Cha +5", skills: "Deception +7, Insight +3, Persuasion +7, History +4", senses: "passive Perception 11", languages: "Common, Court Valish, Old Norfell",
      attacks: "**Rapier** +4, 1d8 + 2 piercing\n**Hand crossbow** +4, 30/120 ft, 1d6 + 2 piercing",
      traits: "**Crown Seal** once per session, a Crown official answers one question truthfully\n**Read the Room** bonus action: learn which creature in sight is most afraid",
      portrayal: "Courteous until cornered, then precise. Never raises her voice.",
      goals: "Bring the letters home unburned. Learn what the Crown owes the sea."
    },
    claims: [
      { kind: "occupation", value: "Crown envoy", truth: "ink" },
      { kind: "status", value: "Alive", truth: "ink" },
      { kind: "disposition", value: "Owes Kael a debt she cannot pay", truth: "pencil", story: "Session 11" }
    ]
  },
  {
    key: "house-seradine", kind: "faction", name: "House Seradine", maturity: "ink",
    body: "A Crown house of Valemark that keeps its power in correspondence: every favour written down, every letter answered. Lady Veyra holds the seal.\n\nThe House sent Mara to Greyhaven. Its letters were burned at Valemark in Session 8, and someone has been rewriting them since.",
    fields: { role: "Crown house · Valemark", quote: "“We keep the letters, so the letters keep us.”", size: "A great house, some forty sworn", goals: "Recover the burned correspondence before the Crown audits it." },
    claims: [
      { kind: "goal", value: "Recover the burned letters", truth: "ink" },
      { kind: "status", value: "Diminished", truth: "pencil", story: "Session 8" }
    ]
  },
  {
    key: "watchers-spire", kind: "place", name: "Watcher’s Spire", maturity: "ink",
    body: "A sentinel above the tides, where beacons burn against salt and storm. Its lower door was found sealed from the inside in Session 3.\n\nThe Tide Bell hung in its cage until the night of the Ironshore Incident. Something below the stair still answers when it is rung.",
    fields: { role: "Norfell Coast · Watchtower", image: "/world/watchers-spire.png", imageAlt: "A stone watchtower on a cliff above storm surf", terrain: "Sea cliff", population: 0 },
    claims: [
      { kind: "status", value: "Sealed below the stair", truth: "ink", story: "Session 3" },
      { kind: "climate", value: "Salt wind, winter storms", truth: "ink" }
    ]
  },
  {
    key: "tide-bell", kind: "artifact", name: "The Tide Bell", maturity: "ink",
    body: "A green-bronze hand bell, cracked at the lip, that rang once for every ship the sea kept. It rang at low tide in 1542 and no ship was lost.\n\nBrother Aldren hid it in the Harbour Chapel; it was taken in Session 10 and Kael gave it to Captain Marr on the quay.",
    fields: { quote: "“Rang once for every ship the sea kept.”", image: "/world/tide-bell.png", imageAlt: "A small verdigris bell on a cloth", rarity: "Very rare", attunement: "None", category: "Wondrous item" },
    claims: [
      { kind: "origin", value: "Cast for the Spire, maker unknown", truth: "pencil" }
    ]
  },
  {
    key: "archivists-ledger", kind: "source", name: "Archivist’s Ledger", maturity: "ink",
    source: { pages: 3, confidence: "high" },
    body: "Port entries and coastal notices, 1538–1544. The entry for the night the bell rang is a blank line, ruled and dated and left empty.",
    fields: { role: "Greyhaven Archives · Ledger", image: "/world/archivists-ledger.png", imageAlt: "Pages of a handwritten port ledger", citation: "Greyhaven Archives, port ledger vol. VII", page: "1 / 3" }
  },
  {
    key: "bell-rang-at-low-tide", kind: "event", name: "The Bell Rang at Low Tide", maturity: "ink",
    body: "Witnesses disagree on the hour; the harbour log is silent. Told at the table in Session 9, it happened before the campaign began.",
    fields: { date: "Midsummer, 1542 AE" },
    claims: [
      { kind: "participants", value: "Unknown ringer; the dockhand who saw it", truth: "disputed" },
      { kind: "consequence", value: "The harbour was closed", truth: "ink" }
    ]
  },
  {
    key: "ironshore-incident", kind: "thread", name: "The Ironshore Incident", maturity: "ink",
    thread: { pressure: "escalating", established: 5, total: 8, movedIn: 11 },
    body: "The spine of the campaign: the bell, the Spire, and whoever rang it. Every arc has turned on it.",
    claims: [
      { kind: "status", value: "Escalating", truth: "ink" },
      { kind: "open_question", value: "What happened the night the bell rang beneath the Watcher’s Spire?", truth: "ink" },
      { kind: "stakes", value: "Greyhaven's harbour, and what lives under the Spire", truth: "pencil" }
    ]
  },
  {
    key: "drowned-bellringer", kind: "character", name: "Drowned Bellringer", maturity: "ink",
    body: "Something that was a bell-keeper once, swollen with seawater and still carrying two hand bells. It rises on the Spire stair when the Tide Bell is rung.",
    fields: {
      role: "Undead · Spire stair", ruleset: "5e", category: "Adversary",
      cr: 3, ac: 13, hp: 45, speed: "30 ft, swim 30 ft", initiative: "+0",
      str: 16, dex: 10, con: 15, int: 6, wis: 11, cha: 8,
      senses: "darkvision 60 ft", languages: "understands Old Norfell, cannot speak",
      resistances: "Resist necrotic · immune poisoned · darkvision 60",
      actions: "**Tolling Dread** (bonus) DC 12 Wis or frightened\n**Hand Bell** ×2 +5, 1d6 + 3 bludg. + 1d6 thunder",
      reactions: "**Undertow** (reaction) attack when a creature leaves reach; speed 0 on hit"
    },
    claims: [{ kind: "location", value: "The Spire stair", truth: "ink" }]
  }
];

export const CANON_FRAGMENTS: readonly FixtureFragment[] = [
  { key: "bell-after-low-tide", body: "The bell rang after low tide.", maturity: "ink", attribution: "Dockhand · Session 9", about: ["tide-bell", "bell-rang-at-low-tide"] }
];
