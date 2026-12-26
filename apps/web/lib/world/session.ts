import type { Beat, ObjectRef, Prep, Scene, Session, SessionState } from "./model";

/**
 * The Session lifecycle (SES-001, STG-015): planned → ready → in play → played.
 *
 * Both stores ask this module whether a move is allowed, so the rule lives in
 * one place and the database only has to keep its consequences consistent.
 */

/** How long after End an Undo still puts the Session back in play (STG-015). */
export const UNDO_WINDOW_MS = 60_000;

export type SessionMove = "ready" | "unready" | "start" | "end" | "undo_end" | "confirm_end" | "unstart";

const MOVES: Record<SessionMove, Readonly<{ from: readonly SessionState[]; to: SessionState }>> = {
  // Ready is not a lock: preparing can carry on, and the GM can take it back.
  ready: { from: ["planned"], to: "ready" },
  unready: { from: ["ready"], to: "planned" },
  // Entering Stage never needs Ready: Relic supports improvised play.
  start: { from: ["planned", "ready"], to: "in_play" },
  // Started too soon, or only to try it. What was written down stays; how far play got does not.
  unstart: { from: ["in_play"], to: "ready" },
  end: { from: ["in_play"], to: "played" },
  undo_end: { from: ["played"], to: "in_play" },
  confirm_end: { from: ["played"], to: "played" }
};

export const moveTarget = (move: SessionMove): SessionState => MOVES[move].to;

/** Milliseconds of the undo window left, or 0 once it has passed (or never opened). */
export function undoRemaining(session: Pick<Session, "state" | "endedAt"> & Pick<Session, "settlementConfirmedAt">, now: number): number {
  if (session.state !== "played" || !session.endedAt) return 0;
  if (session.settlementConfirmedAt) return 0;
  return Math.max(0, Date.parse(session.endedAt) + UNDO_WINDOW_MS - now);
}

/** Why a move is refused, or null when it is allowed. */
export function moveRefusal(session: Pick<Session, "state" | "endedAt"> & Pick<Session, "settlementConfirmedAt">, move: SessionMove, now: number): string | null {
  const rule = MOVES[move];
  if (!rule.from.includes(session.state)) return `a ${label(session.state)} session cannot ${verb(move)}`;
  if ((move === "undo_end" || move === "confirm_end") && undoRemaining(session, now) === 0) return "the moment to change ending this session has passed";
  return null;
}

/** The timestamps a move writes. `undo_end` clears the end it is taking back. */
export function moveStamps(session: Pick<Session, "readyAt" | "startedAt" | "endedAt"> & Pick<Session, "settlementConfirmedAt">, move: SessionMove, at: string) {
  switch (move) {
    case "ready": return { readyAt: at, startedAt: session.startedAt, endedAt: session.endedAt, settlementConfirmedAt: session.settlementConfirmedAt ?? null };
    case "unready": return { readyAt: null, startedAt: session.startedAt, endedAt: session.endedAt, settlementConfirmedAt: session.settlementConfirmedAt ?? null };
    case "start": return { readyAt: session.readyAt, startedAt: at, endedAt: null, settlementConfirmedAt: null };
    case "unstart": return { readyAt: session.readyAt ?? at, startedAt: null, endedAt: null, settlementConfirmedAt: null };
    case "end": return { readyAt: session.readyAt, startedAt: session.startedAt, endedAt: at, settlementConfirmedAt: null };
    case "undo_end": return { readyAt: session.readyAt, startedAt: session.startedAt, endedAt: null, settlementConfirmedAt: null };
    case "confirm_end": return { readyAt: session.readyAt, startedAt: session.startedAt, endedAt: session.endedAt, settlementConfirmedAt: at };
  }
}

const label = (state: SessionState) => ({ planned: "planned", ready: "ready", in_play: "live", played: "played" })[state];
const verb = (move: SessionMove) => ({ ready: "be marked ready", unready: "go back to planning", start: "enter Stage", end: "end", undo_end: "undo its end", confirm_end: "be confirmed ended", unstart: "go back to Prepare" })[move];

/** Everything in the Session's context, as distinct objects: objects and Section members alike. */
export function contextObjects(prep: Pick<Prep, "context">): readonly ObjectRef[] {
  const seen = new Map<string, ObjectRef>();
  for (const entry of prep.context) {
    const refs = entry.target.kind === "object" ? [entry.target.object] : entry.target.members;
    for (const ref of refs) if (!seen.has(ref.objectId)) seen.set(ref.objectId, ref);
  }
  return [...seen.values()];
}

export type Readiness = Readonly<{
  state: SessionState;
  readyAt: string | null;
  /** Checklist items still open. */
  openItems: number;
  /** Soft warnings only: nothing here ever stops the GM entering Stage (PREP-010). */
  warnings: readonly string[];
}>;

/**
 * How ready tonight is (PREP-010). The only hard requirement is a title, which
 * a Session always has; everything else is a warning the GM may ignore.
 */
export function readiness(prep: Prep): Readiness {
  const objects = contextObjects(prep);
  const warnings: string[] = [];
  if (!prep.session.intent) warnings.push("No brief yet");
  if (prep.scenes.length === 0 && prep.beats.length === 0) warnings.push("No scenes or beats");
  if (objects.length === 0) warnings.push("Nothing in context");
  else if (!objects.some(ref => ref.kind === "thread")) warnings.push("No active thread in context");
  return {
    state: prep.session.state,
    readyAt: prep.session.readyAt,
    openItems: prep.checklist.filter(item => !item.done).length,
    warnings
  };
}

/**
 * "2 open items": the readiness line Prepare shows. With no open items it names
 * the first soft warning instead. Neither ever stops a session from starting.
 */
export function readinessLine(value: Readiness): string {
  return value.openItems > 0 ? `${value.openItems} open ${value.openItems === 1 ? "item" : "items"}`
    : value.warnings[0] ?? "Ready";
}

/** The running order: scene by scene, then the beats in no scene. What both stores return. */
export function orderBeats(scenes: readonly Pick<Scene, "id">[], beats: readonly Beat[]): Beat[] {
  const rank = new Map(scenes.map((scene, index) => [scene.id as string, index]));
  const of = (beat: Beat) => (beat.sceneId === null ? Number.MAX_SAFE_INTEGER : rank.get(beat.sceneId) ?? Number.MAX_SAFE_INTEGER);
  return [...beats].sort((a, b) => of(a) - of(b) || a.position - b.position);
}

/** "Session 12 · The Bell at Low Tide · Planned": the carriage's subtitle. */
export function sessionLine(session: Pick<Session, "number" | "title" | "state">): string {
  const name = `Session ${session.number}`;
  // A Session still called "Session 1" is not named twice.
  const title = session.title.trim();
  const heading = title === name || title.startsWith(`${name} · `) ? title : `${name} · ${title}`;
  return `${heading} · ${STATE_WORD[session.state]}`;
}

export const STATE_WORD: Record<SessionState, string> = { planned: "Planned", ready: "Ready", in_play: "Live", played: "Played" };
