import type { Saga, StoryBeat, ThreadPressure } from "./model";

/**
 * Session Settlement (REV-002) as a change set over the narrative read model.
 *
 * Settlement shows what Relic thinks happened in a Session and what that
 * changes, grouped the way the GM reads it: Events (they become history in the
 * Chronicle), world changes (relationships, Thread states, proposed facts) and
 * the Weave's plans that no longer fit (set aside or revise).
 *
 * Nothing here writes. `applySettlement` returns the Saga as it would read
 * after settling, so the preview (D31: the Weave, not the Braided Current) and
 * the real settle share one rule.
 *
 * Review states: a `reviewed` item is already agreed. A `pending` item waits on
 * the GM's choice. Unreviewed items stay Pending; they never become history on
 * their own, so a settle applies only reviewed and accepted items. The preview
 * shows the proposal as it stands: every item the GM has not declined, except
 * revisions, which need the GM's own wording first.
 */

export type ReviewState = "reviewed" | "pending";
/** The GM's answer to a pending item: its primary action, or its quiet one. */
export type ChangeDecision = "accepted" | "declined";
export type ChangeIcon = "event" | "connect" | "thread" | "character" | "set-aside" | "history";

type ChangeBase = Readonly<{
  id: string;
  /** The sentence the GM reads (Reading/Focus Prose). */
  title: string;
  /** Provenance or consequence, one line (Instrument/Meta). */
  detail: string;
  review: ReviewState;
  /** Pending only: the primary and quiet answers, e.g. ["Accept", "Not now"]. */
  actions?: readonly [string, string];
}>;

/** A Story Beat the Session established. `beat.id` names a planned beat it realises, or a new one. */
export type EventChange = ChangeBase & Readonly<{ kind: "event"; beat: StoryBeat; matches?: string }>;

export type WorldChange = ChangeBase & (
  | Readonly<{ kind: "relationship"; ends: string; begins: string; consequence: string }>
  | Readonly<{ kind: "thread-state"; threads: readonly { threadId: string; from: ThreadPressure; to: ThreadPressure }[] }>
  | Readonly<{ kind: "proposal"; author: "librarian" }>
);

export type ReconcileChange = ChangeBase & (
  | Readonly<{ kind: "set-aside"; beatIds: readonly string[]; resolvesFork?: Readonly<{ forkId: string; by: string }> }>
  | Readonly<{ kind: "revise"; revisions: readonly { beatId: string; title: string }[] }>
);

export type ChangeSet = Readonly<{
  session: Readonly<{ number: number; title: string; ended: string }>;
  /** The session, as told: short paragraphs. */
  story: readonly string[];
  evidence: readonly string[];
  /** Where Now stands once this settles. */
  now: Readonly<{ order: number; label: string }>;
  events: readonly EventChange[];
  world: readonly WorldChange[];
  weave: readonly ReconcileChange[];
}>;

export type SettlementItem = EventChange | WorldChange | ReconcileChange;
export type Decisions = Readonly<Record<string, ChangeDecision>>;

/** How many changes one row stands for (a row may carry several). */
export function changeCount(item: SettlementItem): number {
  if (item.kind === "thread-state") return item.threads.length;
  if (item.kind === "set-aside") return item.beatIds.length;
  if (item.kind === "revise") return item.revisions.length;
  return 1;
}

export const allItems = (set: ChangeSet): SettlementItem[] => [...set.events, ...set.world, ...set.weave];

/** Reviewed when agreed beforehand or answered by the GM either way. */
export const isResolved = (item: SettlementItem, decisions: Decisions) => item.review === "reviewed" || Boolean(decisions[item.id]);

export function reviewProgress(set: ChangeSet, decisions: Decisions) {
  const items = allItems(set);
  const total = items.reduce((sum, item) => sum + changeCount(item), 0);
  const reviewed = items.filter(item => isResolved(item, decisions)).reduce((sum, item) => sum + changeCount(item), 0);
  const sum = (list: readonly SettlementItem[]) => list.reduce((count, item) => count + changeCount(item), 0);
  return { total, reviewed, events: sum(set.events), world: sum(set.world), weave: sum(set.weave) };
}

export type SettleMode = "preview" | "settle";

function applies(item: SettlementItem, decisions: Decisions, mode: SettleMode): boolean {
  const decision = decisions[item.id];
  if (decision === "declined") return false;
  if (item.kind === "revise") return decision === "accepted";
  if (item.review === "reviewed" || decision === "accepted") return true;
  return mode === "preview";
}

/** The Saga as it reads once the change set settles (or would, for the preview). */
export function applySettlement(before: Saga, set: ChangeSet, decisions: Decisions = {}, mode: SettleMode = "preview"): Saga {
  let beats = [...before.beats];
  let threads = [...before.threads];
  let forks = [...before.forks];
  const replace = (id: string, change: (beat: StoryBeat) => StoryBeat) => { beats = beats.map(beat => beat.id === id ? change(beat) : beat); };

  for (const event of set.events) {
    if (!applies(event, decisions, mode)) continue;
    const settled: StoryBeat = { ...event.beat, state: "established", session: set.session.number };
    const target = event.matches ?? event.beat.id;
    if (beats.some(beat => beat.id === target)) replace(target, beat => ({ ...beat, ...settled, id: beat.id }));
    else beats.push(settled);
  }
  for (const change of set.world) {
    if (change.kind !== "thread-state" || !applies(change, decisions, mode)) continue;
    threads = threads.map(thread => {
      const shift = change.threads.find(candidate => candidate.threadId === thread.id);
      return shift ? { ...thread, pressure: shift.to } : thread;
    });
  }
  for (const change of set.weave) {
    if (!applies(change, decisions, mode)) continue;
    if (change.kind === "set-aside") {
      for (const id of change.beatIds) replace(id, beat => ({ ...beat, state: "set-aside" }));
      if (change.resolvesFork) {
        const { forkId, by } = change.resolvesFork;
        forks = forks.map(fork => fork.id === forkId ? { ...fork, state: "resolved-unexpectedly", resolvedBy: by, session: set.session.number } : fork);
      }
    } else {
      for (const { beatId, title } of change.revisions) replace(beatId, beat => ({ ...beat, state: "revised", was: beat.title, title }));
    }
  }

  return { ...before, beats, threads, forks, now: set.now, sessionsPlayed: Math.max(before.sessionsPlayed, set.session.number) };
}

/** What settling changes in the story, as the "After settling" panel reads it. */
export type SettlementDiff = Readonly<{
  now: Readonly<{ from: string; to: string }>;
  /** Beats that become established. */
  inked: readonly StoryBeat[];
  unplanned: number;
  threads: readonly { threadId: string; name: string; from: ThreadPressure; to: ThreadPressure }[];
  setAside: readonly StoryBeat[];
  /** Plans flagged to revise but not yet reworded. */
  toRevise: number;
  relationships: readonly Extract<WorldChange, { kind: "relationship" }>[];
}>;

export function settlementDiff(before: Saga, after: Saga, set: ChangeSet, decisions: Decisions = {}, mode: SettleMode = "preview"): SettlementDiff {
  const was = new Map(before.beats.map(beat => [beat.id, beat]));
  const inked = after.beats.filter(beat => beat.state === "established" && was.get(beat.id)?.state !== "established");
  const setAside = after.beats.filter(beat => beat.state === "set-aside" && was.get(beat.id)?.state !== "set-aside");
  const threads = after.threads.flatMap(thread => {
    const from = before.threads.find(candidate => candidate.id === thread.id)?.pressure;
    return from && from !== thread.pressure ? [{ threadId: thread.id, name: thread.name, from, to: thread.pressure }] : [];
  });
  const toRevise = set.weave.filter(change => change.kind === "revise" && decisions[change.id] !== "declined" && decisions[change.id] !== "accepted")
    .reduce((sum, change) => sum + changeCount(change), 0);
  const relationships = set.world.filter((change): change is Extract<WorldChange, { kind: "relationship" }> => change.kind === "relationship" && applies(change, decisions, mode));
  return { now: { from: before.now.label, to: after.now.label }, inked, unplanned: inked.filter(beat => beat.unplanned).length, threads, setAside, toRevise, relationships };
}

const PRESSURE_VERB: Record<ThreadPressure, string> = { escalating: "escalates", resolved: "resolves", dormant: "falls dormant", active: "is active again" };
export const pressureVerb = (pressure: ThreadPressure) => PRESSURE_VERB[pressure];

const NUMBER_WORDS = ["None", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const word = (count: number) => NUMBER_WORDS[count] ?? String(count);
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** The panel's consequence lines, in reading order. Empty groups are left out. */
export function describeSettlement(diff: SettlementDiff): { heading: string; body: string }[] {
  const lines: { heading: string; body: string }[] = [];
  lines.push({ heading: "Now moves", body: `to ${diff.now.to}. Everything before it is settled in the Chronicle.` });
  if (diff.inked.length) lines.push({
    heading: plural(diff.inked.length, "Event"),
    body: `enter${diff.inked.length === 1 ? "s" : ""} the Chronicle.${diff.unplanned ? ` ${word(diff.unplanned)} ${diff.unplanned === 1 ? "was" : "were"} never planned in the Weave.` : ""}`
  });
  if (diff.relationships.length) {
    const count = diff.relationships.length;
    lines.push({ heading: `${count} Relationship${count === 1 ? " ends" : "s end"}, ${count} begin${count === 1 ? "s" : ""}`, body: diff.relationships.map(change => change.consequence).join(" ") });
  }
  if (diff.threads.length) lines.push({
    heading: `${plural(diff.threads.length, "Thread")} change state`,
    body: diff.threads.map(thread => `${thread.name} ${pressureVerb(thread.to)}${thread.to === "resolved" ? " and its lane ends" : ""}.`).join(" ")
  });
  if (diff.setAside.length || diff.toRevise) lines.push({
    heading: [diff.setAside.length ? `${plural(diff.setAside.length, "beat")} set aside` : null, diff.toRevise ? `${diff.toRevise} to revise` : null].filter(Boolean).join(", "),
    body: `Plans in the Weave, not history.${diff.setAside.length ? " Set-aside beats stay as ghosts you can restore." : ""}`
  });
  return lines;
}
