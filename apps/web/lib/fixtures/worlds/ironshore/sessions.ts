import type { FixtureSession } from "../types";

const played = (number: number, title: string, recap: string): FixtureSession =>
  ({ number, title, state: "played", brief: null, scenes: [], context: [], checklist: [], recap });

/**
 * Sessions 1–11 played (titles and recaps follow the Saga's established beats,
 * docs/design/ironshore-saga.json) and Session 12 planned, as Prepare and Stage
 * show it (Figma 64:69, 65:509).
 */
export const IRONSHORE_SESSIONS: readonly FixtureSession[] = [
  played(1, "Under Oath", "Kael arrives in Greyhaven and swears to find who rang the bell. The harbour is closed."),
  played(2, "Letters from Valemark", "The harbourmaster stops speaking. Mara Veyra arrives with Seradine's letters."),
  played(3, "The Sealed Door", "The Spire's lower door is found sealed from inside. The archive shows a blank line."),
  played(4, "Breaking Faith", "Kael breaks with the Norfell Rangers."),
  played(5, "The Ledger Surfaces", "The Archivist's Ledger turns up in Valemark. Mara's debt to the Fleet is named."),
  played(6, "Blockade", "The Sable Fleet blockades Greyhaven."),
  played(7, "Into the Chapel", "Oske flees Greyhaven. Brother Aldren hides the bell in the Harbour Chapel."),
  played(8, "Ash at Valemark", "House Seradine's letters are burned at Valemark."),
  played(9, "What the Dockhand Saw", "The dockhand tells what he saw the night the bell rang. Marr makes Mara an offer."),
  played(10, "The Empty Chapel", "The Tide Bell is taken from the chapel."),
  played(11, "Night at the Quay", "The Fleet comes ashore for Mara's debt. Kael gives the bell to Captain Marr; the debt is called paid."),
  {
    number: 12,
    title: "The Bell at Low Tide",
    state: "planned",
    brief: "The harbour reopens and the party returns to Greyhaven. Someone wants the Spire’s bell silenced for good, and Mara knows who.",
    scenes: [
      { title: "Harbour reopens", beats: [
        { body: "The chain comes down at dawn; the Fleet's ships ride at anchor inside the mole", about: ["greyhaven-harbour", "sable-fleet"] },
        { body: "Ansel finds the party before the harbour watch does", about: ["ansel-crane"] },
        { body: "A Seradine courier is waiting at the customs house", about: ["house-seradine", "mara-veyra"] }
      ] },
      { title: "The Archivist’s door", beats: [
        { body: "Dain will not open until he hears the ledger's page number", about: ["emory-dain", "archivists-ledger"] },
        { body: "The blank line has been written in since Session 5", about: ["archivists-ledger"] }
      ] },
      { title: "Night at the Spire", beats: [
        { body: "The stair, worn to a trough", about: ["watchers-spire"] },
        { body: "The bell cage is warm", about: ["watchers-spire", "tide-bell"] },
        { body: "Something below answers", about: ["drowned-bellringer"] },
        { body: "Marr's boat is already moored at the sea door", about: ["ysolde-marr"] }
      ] }
    ],
    context: [
      { section: "ironshore-research" },
      { entity: "kael-durin" },
      { entity: "house-seradine" },
      { entity: "tide-bell" },
      { entity: "archivists-ledger" },
      { entity: "drowned-bellringer" }
    ],
    checklist: [
      { label: "Stat block: Drowned Bellringer", done: true },
      { label: "Map of the Spire stair", done: true },
      { label: "Decide who rang the bell", done: false },
      { label: "Handout: the ledger’s blank line", done: false }
    ],
    encounter: {
      scene: "Night at the Spire",
      round: 2,
      participants: [
        { entity: "kael-durin", initiative: 18 },
        { entity: "drowned-bellringer", initiative: 14, hp: { current: 32, max: 45 } },
        { entity: "mara-veyra", initiative: 11 },
        { entity: "drowned-bellringer", instance: "b", initiative: 9, hp: { current: 45, max: 45 } }
      ]
    }
  }
];
