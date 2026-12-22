import type { FixtureEntity } from "../types";

/**
 * The saga's threads after Session 11, T2–T8 from docs/design/ironshore-saga.json.
 * T1 (The Ironshore Incident) is written in canon.ts. The counts are the beats
 * on each thread: established, and in total; movedIn is the last session that
 * moved it.
 */
export const THREADS: readonly FixtureEntity[] = [
  {
    key: "maras-debt", kind: "thread", name: "Mara's Debt", maturity: "ink",
    thread: { pressure: "resolved", established: 6, total: 9, movedIn: 11 },
    body: "Mara’s debt to the Sable Fleet was named in Valemark in Session 5 and called paid on the quay in Session 11. Its shadow stayed: Mara now owes Kael a debt she cannot pay, and Session 12 will test it.",
    fields: { role: "Thread · Resolved" },
    claims: [
      { kind: "status", value: "Resolved on paper, open in fact", truth: "ink" },
      { kind: "open_question", value: "What does Mara owe Kael now that the Fleet is paid?", truth: "pencil" },
      { kind: "stakes", value: "Mara’s place in the Crown, and her letters", truth: "ink" }
    ]
  },
  {
    key: "sable-fleet-thread", kind: "thread", name: "The Sable Fleet", maturity: "ink",
    thread: { pressure: "escalating", established: 5, total: 9, movedIn: 11 },
    body: "The Fleet blockaded Greyhaven in Session 6, took the bell from the chapel in Session 10 and came ashore for Mara’s debt in Session 11. Captain Marr now means to take the bell to the Spire.",
    fields: { role: "Thread · Escalating" },
    claims: [
      { kind: "status", value: "Escalating toward the Spire", truth: "ink" },
      { kind: "open_question", value: "Will the Fleet reach the Spire before anyone else?", truth: "ink" },
      { kind: "stakes", value: "Greyhaven’s harbour, and the Crown’s hold on the coast", truth: "pencil" }
    ]
  },
  {
    key: "silent-harbourmaster", kind: "thread", name: "The Silent Harbourmaster", maturity: "ink",
    thread: { pressure: "dormant", established: 2, total: 4, movedIn: 7 },
    body: "Oske stopped speaking in Session 2 and fled Greyhaven in Session 7. He has not been seen since, and the harbour book has no entry for the night of the bell. The thread is quiet, but it is not closed.",
    fields: { role: "Thread · Dormant" },
    claims: [
      { kind: "status", value: "Dormant; the harbourmaster is gone", truth: "ink" },
      { kind: "open_question", value: "Does Oske return with a name?", truth: "pencil" },
      { kind: "stakes", value: "The name of the bell-ringer", truth: "pencil" }
    ]
  },
  {
    key: "kaels-oath", kind: "thread", name: "Kael's Oath", maturity: "ink",
    thread: { pressure: "active", established: 4, total: 9, movedIn: 11 },
    body: "Kael swore in Session 1 to find who rang the bell, broke with the Rangers in Session 4 and gave the bell to Captain Marr in Session 11. He has not said why, and the oath is no longer one he can finish.",
    fields: { role: "Thread · Active" },
    claims: [
      { kind: "status", value: "Active; the oath is broken, not finished", truth: "ink" },
      { kind: "open_question", value: "Is Kael oathbreaker, or the only one who kept faith?", truth: "pencil" },
      { kind: "stakes", value: "Kael’s place among the Rangers and in Greyhaven", truth: "ink" }
    ]
  },
  {
    key: "blank-line", kind: "thread", name: "The Blank Line", maturity: "ink",
    thread: { pressure: "active", established: 3, total: 4, movedIn: 9 },
    body: "The archive’s line for the night of the bell has been empty since the ledger was kept. Session 3 showed it blank; Session 5 showed the Ledger surfacing in Valemark; Session 9 found the dockhand’s version of the same night. The line is still blank.",
    fields: { role: "Thread · Active" },
    claims: [
      { kind: "status", value: "Active; the line is still empty", truth: "ink" },
      { kind: "open_question", value: "Who wrote the date into the blank line?", truth: "ink" },
      { kind: "stakes", value: "Whether the port record can be trusted at all", truth: "pencil" }
    ]
  },
  {
    key: "seradine-letters", kind: "thread", name: "Seradine's Letters", maturity: "ink",
    thread: { pressure: "active", established: 2, total: 5, movedIn: 8 },
    body: "Lady Veyra’s letters were read in Session 2, burned in Session 8 and rewritten since. The Crown audit wants the ash, and Seradine may call in Mara’s letters before the spring accounts.",
    fields: { role: "Thread · Active" },
    claims: [
      { kind: "status", value: "Active; the House is diminished", truth: "pencil" },
      { kind: "open_question", value: "Who has been rewriting the Seradine letters?", truth: "ink" },
      { kind: "stakes", value: "House Seradine’s standing with the Crown", truth: "ink" }
    ]
  },
  {
    key: "what-sings-below", kind: "thread", name: "What Sings Below", maturity: "pencil",
    thread: { pressure: "dormant", established: 0, total: 2, movedIn: null },
    body: "Emerging; only possibilities so far. A note under the Spire stair that people hum without knowing it, and a wraith that comes up the tide line when the count is wrong. Nothing here is decided, and the thread stays quiet until the saga calls for it.",
    fields: { role: "Thread · Dormant" },
    claims: [
      { kind: "status", value: "Dormant; emerging", truth: "pencil" },
      { kind: "open_question", value: "What sings beneath the Spire, and why now?", truth: "pencil" },
      { kind: "stakes", value: "What lives under the Spire, and what the sea is owed", truth: "pencil" }
    ]
  }
];
