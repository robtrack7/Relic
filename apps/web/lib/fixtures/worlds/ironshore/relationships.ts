import type { FixtureRelationship } from "../types";

/**
 * The ties of the Ironshore saga. Predicates use the shared vocabulary where it
 * fits, and the saga's own words ("held by", "captains", "envoy of", "keeps")
 * where it does not. The two Desk ties (kael-durin sworn to house-seradine,
 * archivists-ledger records tide-bell) are in the world's own list.
 */
export const RELATIONSHIPS: readonly FixtureRelationship[] = [
  // The saga's own ties (docs/design/ironshore-saga.json)
  { from: "tide-bell", predicate: "held by", to: "ysolde-marr", truth: "ink", story: "Session 11" },
  { from: "bell-rang-at-low-tide", predicate: "location", to: "watchers-spire", truth: "ink" },
  { from: "ironshore-incident", predicate: "cites", to: "archivists-ledger", truth: "ink" },
  { from: "tide-bell", predicate: "held by", to: "brother-aldren", truth: "ink", story: "until Session 10" },
  { from: "mara-veyra", predicate: "envoy of", to: "house-seradine", truth: "ink" },
  { from: "ysolde-marr", predicate: "captains", to: "sable-fleet", truth: "ink" },
  { from: "kael-durin", predicate: "is allied with", to: "mara-veyra" },
  { from: "oske", predicate: "keeps", to: "greyhaven-harbour" },
  { from: "emory-dain", predicate: "keeps", to: "archivists-ledger" },

  // Kael, the Rangers and the oath
  { from: "kael-durin", predicate: "is opposed to", to: "tamsin-rook", truth: "ink", story: "Session 4" },
  { from: "ranger-oath-token", predicate: "held by", to: "kael-durin", truth: "ink" },
  { from: "tamsin-rook", predicate: "leads", to: "norfell-rangers", truth: "ink" },
  { from: "edda-holm", predicate: "is a member of", to: "norfell-rangers" },
  { from: "norfell-rangers", predicate: "is located at", to: "ranger-lodge" },
  { from: "kaels-oath", predicate: "is involved with", to: "kael-durin" },

  // Mara, Valemark and House Seradine
  { from: "mara-veyra", predicate: "owes a debt to", to: "sable-fleet", truth: "ink", story: "Session 5" },
  { from: "mara-veyra", predicate: "owes a debt to", to: "kael-durin", truth: "pencil", story: "Session 11" },
  { from: "maras-debt", predicate: "is involved with", to: "mara-veyra" },
  { from: "lady-veyra", predicate: "leads", to: "house-seradine", truth: "ink" },
  { from: "lady-veyra", predicate: "owns", to: "seradine-burned-letters" },
  { from: "lady-veyra", predicate: "is located at", to: "seradine-hall" },
  { from: "seradine-hall", predicate: "is located at", to: "valemark" },
  { from: "seradine-letters", predicate: "is involved with", to: "house-seradine" },
  { from: "seradine-letter-copy", predicate: "records", to: "house-seradine" },
  { from: "letters-burned-valemark", predicate: "is located at", to: "valemark" },

  // The Fleet, the bell and the Spire
  { from: "sable-fleet", predicate: "is located at", to: "sable-anchorage" },
  { from: "sable-fleet-thread", predicate: "is involved with", to: "sable-fleet" },
  { from: "pell", predicate: "is a member of", to: "sable-fleet" },
  { from: "master-gunner-brann", predicate: "is a member of", to: "sable-fleet" },
  { from: "fleet-marine", predicate: "is a member of", to: "sable-fleet" },
  { from: "marr-letter-of-marque", predicate: "held by", to: "ysolde-marr", truth: "ink" },
  { from: "fleet-blockade", predicate: "is involved with", to: "sable-fleet" },
  { from: "bell-given-to-marr", predicate: "is involved with", to: "ysolde-marr" },
  { from: "bell-given-to-marr", predicate: "is involved with", to: "kael-durin" },
  { from: "bell-taken-from-chapel", predicate: "is located at", to: "harbour-chapel" },
  { from: "bell-taken-from-chapel", predicate: "is involved with", to: "brother-aldren" },
  { from: "maras-debt-cleared", predicate: "is involved with", to: "mara-veyra" },
  { from: "watchers-spire", predicate: "is located at", to: "greyhaven-harbour" },
  { from: "spire-stair", predicate: "is located at", to: "watchers-spire" },
  { from: "spire-beacon-lens", predicate: "is located at", to: "spire-stair" },
  { from: "drowned-bellringer", predicate: "is located at", to: "spire-stair" },
  { from: "blank-line", predicate: "is involved with", to: "archivists-ledger" },
  { from: "tide-wraith", predicate: "is involved with", to: "ironshore-incident" },
  { from: "sea-door-key", predicate: "held by", to: "hob-ferris" },
  { from: "salt-wight", predicate: "is located at", to: "spire-stair" },
  { from: "silent-harbourmaster", predicate: "is involved with", to: "oske" },
  { from: "what-sings-below", predicate: "is involved with", to: "unnamed-singer" },
  { from: "unnamed-singer", predicate: "is located at", to: "watchers-spire" },

  // Greyhaven: the harbour, the watch, the Guild and the strand
  { from: "greyhaven-harbour", predicate: "is threatened by", to: "sable-fleet" },
  { from: "greyhaven-harbour-watch", predicate: "is located at", to: "greyhaven-harbour" },
  { from: "sergeant-joss-ferrow", predicate: "is a member of", to: "greyhaven-harbour-watch" },
  { from: "harbour-guild", predicate: "protects", to: "the-mole" },
  { from: "the-mole", predicate: "protects", to: "greyhaven-harbour" },
  { from: "sable-anchorage", predicate: "is adjacent to", to: "the-mole" },
  { from: "harbour-chapel", predicate: "is located at", to: "greyhaven-harbour" },
  { from: "brother-aldren", predicate: "leads", to: "chapel-of-the-tides" },
  { from: "brother-aldren", predicate: "is located at", to: "harbour-chapel" },
  { from: "sabeth-ruun", predicate: "is located at", to: "harbour-chapel" },
  { from: "chapel-tide-almanac", predicate: "records", to: "harbour-chapel" },
  { from: "chapel-tide-chart", predicate: "is located at", to: "harbour-chapel" },
  { from: "the-quay", predicate: "is located at", to: "greyhaven-harbour" },
  { from: "ansel-crane", predicate: "is involved with", to: "bell-rang-at-low-tide" },
  { from: "anit-saltry", predicate: "knows", to: "ansel-crane" },
  { from: "anit-saltry", predicate: "is located at", to: "north-strand" },
  { from: "ranger-patrol-log", predicate: "records", to: "fleet-blockade" },
  { from: "maud-tallow", predicate: "owns", to: "the-drowned-lantern" },
  { from: "the-weeping-cave", predicate: "is adjacent to", to: "north-strand" },
  { from: "the-salt-ring", predicate: "is located at", to: "the-weeping-cave" },
  { from: "nib-carrow", predicate: "leads", to: "the-salt-ring" },
  { from: "garrick-hale", predicate: "owes a debt to", to: "nib-carrow", truth: "pencil" },
  { from: "garrick-hale", predicate: "is opposed to", to: "hollis-wren" },
  { from: "greyhaven-customs-house", predicate: "is located at", to: "greyhaven-harbour" },
  { from: "doran-pike", predicate: "is located at", to: "greyhaven-customs-house" },
  { from: "doran-pike", predicate: "knows", to: "garrick-hale" },
  { from: "liesl-coombe", predicate: "knows", to: "emory-dain" },
  { from: "emory-dain", predicate: "is located at", to: "greyhaven-archives" },

  // Crown audit, the Rangers' scout and the wider cast
  { from: "hollis-wren", predicate: "is a member of", to: "crown-audit" },
  { from: "crown-audit", predicate: "is opposed to", to: "house-seradine" },
  { from: "greyhaven-harbour-watch", predicate: "is opposed to", to: "the-salt-ring" },
  { from: "drowned-sailor", predicate: "is located at", to: "the-weeping-cave" },
  { from: "gull-swarm", predicate: "is located at", to: "the-quay" },
  { from: "harbour-closed-after-bell", predicate: "is located at", to: "greyhaven-harbour" }
];
