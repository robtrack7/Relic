import type { Saga, StoryBeat } from "../model";
import type { ChangeSet } from "../settlement";
import { IRONSHORE } from "./ironshore";

/**
 * Ironshore just before Session 11 settled, and Session 11's change set: the
 * reference for the Settlement screen (Figma 210:2530, page 02).
 *
 * The "before" saga is the reference saga with Session 11 unwound: the quay was
 * still a plan, the bell's fate was an open fork, and the Midsummer and oath
 * beats were still planned. Settling every item reproduces IRONSHORE.
 */
const beat = (id: string) => IRONSHORE.beats.find(candidate => candidate.id === id)!;
const unwound: Record<string, (beat: StoryBeat) => StoryBeat | null> = {
  b19: beat => ({ ...beat, state: "planned" }),
  b23: () => null,
  b24: () => null,
  b20: beat => ({ ...beat, state: "planned" }),
  b21: beat => ({ ...beat, state: "possible" }),
  b22: beat => ({ ...beat, state: "possible" }),
  b25: beat => ({ ...beat, state: "planned" }),
  b26: beat => ({ ...beat, state: "planned" }),
  b27: beat => ({ ...beat, state: "planned", title: beat.was!, was: undefined }),
  b33: beat => ({ ...beat, state: "planned", title: beat.was!, was: undefined })
};

export const IRONSHORE_BEFORE_SESSION_11: Saga = {
  ...IRONSHORE,
  now: { order: 18, label: "after Session 10" },
  sessionsPlayed: 10,
  threads: IRONSHORE.threads.map(thread => thread.id === "T2" || thread.id === "T3" ? { ...thread, pressure: "active" } : thread),
  beats: IRONSHORE.beats.flatMap(candidate => {
    const change = unwound[candidate.id];
    if (!change) return [candidate];
    const result = change(candidate);
    return result ? [result] : [];
  }),
  forks: IRONSHORE.forks.map(fork => fork.id === "F1" ? { id: fork.id, question: fork.question, state: "open" as const } : fork)
};

const { session: _played, ...quay } = beat("b19");

export const SESSION_11_CHANGES: ChangeSet = {
  session: { number: 11, title: "Night at the Quay", ended: "ended 2h ago" },
  story: [
    "The Fleet came ashore for Mara’s debt. On the quay, with the Tide Bell under his coat, Kael did not take it home to the chapel. He gave it to Captain Marr, and the debt was called paid.",
    "Brother Aldren’s chapel stays empty. Mara saw it happen."
  ],
  evidence: ["3 captures · 2 marks", "Recording 2:04:11 · transcript", "GM notes, 1 page"],
  now: { order: 21, label: "after Session 11" },
  events: [
    { kind: "event", id: "e-quay", review: "reviewed", beat: quay, matches: "b19",
      title: "The Fleet comes ashore at the quay.", detail: "Matches the beat “Night at the Quay” · The Sable Fleet" },
    { kind: "event", id: "e-bell", review: "reviewed", beat: beat("b23"),
      title: "Kael gives the Tide Bell to Captain Marr.", detail: "Unplanned · new Event on The Ironshore Incident, crossing three Threads" },
    { kind: "event", id: "e-debt", review: "reviewed", beat: beat("b24"),
      title: "Mara’s debt to the Fleet is cleared.", detail: "Unplanned · follows from the handover" }
  ],
  world: [
    { kind: "relationship", id: "w-bell", review: "reviewed", ends: "held by Brother Aldren", begins: "held by Captain Ysolde Marr",
      consequence: "The Tide Bell changes hands. Its history keeps both.",
      title: "The Tide Bell is held by Captain Ysolde Marr.", detail: "Relationship · “held by Brother Aldren” ends, “held by Captain Ysolde Marr” begins" },
    { kind: "thread-state", id: "w-threads", review: "reviewed",
      threads: [{ threadId: "T2", from: "active", to: "resolved" }, { threadId: "T3", from: "active", to: "escalating" }],
      title: "Mara’s Debt: Active → Resolved.   The Sable Fleet: Active → Escalating.", detail: "Thread state · both remain in the world’s history" },
    { kind: "proposal", id: "w-oathbreaker", review: "pending", author: "librarian", actions: ["Accept", "Not now"],
      title: "Kael Durin is known in Greyhaven as an oathbreaker.", detail: "Proposed by the Librarian from the transcript · not yet in the world" }
  ],
  weave: [
    { kind: "set-aside", id: "r-fork", review: "reviewed", beatIds: ["b20", "b21", "b22"], resolvesFork: { forkId: "F1", by: "b23" },
      title: "Three possible beats for “Who ends up holding the bell?” are set aside.", detail: "The bell went a fourth way. The beats stay in the Weave as ghosts." },
    { kind: "set-aside", id: "r-midsummer", review: "pending", beatIds: ["b25", "b26"], actions: ["Set aside both", "Keep"],
      title: "“Aldren rings the bell at Midsummer” and “Kael’s oath is fulfilled” can no longer happen as written.", detail: "Aldren no longer holds the bell; Kael did not return it." },
    { kind: "revise", id: "r-revise", review: "pending", actions: ["Revise…", "Leave"],
      revisions: [{ beatId: "b33", title: "The lower door opens for the Fleet" }, { beatId: "b27", title: "Mara owes Kael a debt she cannot pay" }],
      title: "“The lower door opens for the bell-bearer” and “Mara must choose: Crown or Fleet” rest on things that changed.", detail: "The bell-bearer is now Marr. The debt is cleared." }
  ]
};
