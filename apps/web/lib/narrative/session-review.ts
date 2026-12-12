import type { Capture, Workspace } from "@/lib/world/model";
import type { Saga, StoryBeat } from "./model";

export type ReviewEntry = {
  id: string;
  title: string;
  order: number;
  subjectId?: string;
  decision: "accepted" | "declined" | "pending";
};
export type Review = { sessionId: string; number: number; revision: number; recap?: string; entries: ReviewEntry[] };

export function reviewEntries(captures: readonly Capture[], previous: readonly ReviewEntry[], start: number): ReviewEntry[] {
  const saved = new Map(previous.map(entry => [entry.id, entry]));
  return [...captures].reverse().filter(item => item.kind === "fragment").map((item, index) =>
    saved.get(item.id) ?? { id: item.id, title: item.body, order: start + index + 1, decision: "pending" });
}

export function validateReview(input: unknown, ids: readonly string[]): ReviewEntry[] | null {
  if (!Array.isArray(input) || input.length !== ids.length) return null;
  const remaining = new Set(ids);
  const result: ReviewEntry[] = [];
  for (const item of input) {
    if (!item || !remaining.delete(item.id) || typeof item.title !== "string" ||
        !item.title.trim() || item.title.length > 12000 || !Number.isSafeInteger(item.order) ||
        Math.abs(item.order) > 1_000_000_000 || !["pending", "accepted", "declined"].includes(item.decision)) return null;
    if (item.subjectId !== undefined && (typeof item.subjectId !== "string" || !/^[a-f0-9-]{36}$/.test(item.subjectId))) return null;
    result.push({ ...(item.subjectId ? { subjectId: item.subjectId } : {}), id: item.id, title: item.title.trim(), order: item.order, decision: item.decision });
  }
  return result;
}

// A display lane for unassigned events. It creates no semantic relationships.
export function reviewedSaga(workspace: Workspace, existing: Saga | null, reviews: readonly Review[]): Saga | null {
  const events: StoryBeat[] = reviews.flatMap(review => review.entries.filter(entry => entry.decision === "accepted")
    .map(entry => ({
      id: entry.id, order: entry.order, title: entry.title, session: review.number, weight: 1 as const,
      arcId: "A1", threadIds: ["session-log"], objectIds: entry.subjectId ? [entry.subjectId] : [], state: "established" as const
    })));
  if (!events.length) return existing;
  const beats = [...(existing?.beats ?? []), ...events].sort((a, b) => a.order - b.order);
  const order = Math.max(...beats.filter(beat => beat.state === "established").map(beat => beat.order));
  return {
    source: "world", worldName: workspace.name ?? "This world",
    sessionsPlayed: Math.max(0, ...workspace.sessions.filter(s => s.state === "played").map(s => s.number)),
    arcs: existing?.arcs ?? [{ id: "A1", numeral: "", name: "The story so far", span: "Session events", state: "current" }],
    threads: [...(existing?.threads ?? []), { id: "session-log", name: "Session events", pressure: "active" }],
    forks: [], objects: [], pressures: [], possibilities: [], beats, now: { order, label: "Story position " + order }
  };
}
