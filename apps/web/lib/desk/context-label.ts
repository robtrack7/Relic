import type { CompositionSummary, SessionState, SessionSummary } from "@/lib/world/model";
import type { WorkspaceDestination } from "@/components/workspace/workspace-navigation";

/**
 * Where the GM stands, as the shell names it.
 *
 * One answer feeds both the rail's `Current` (D28) and the top bar's context
 * label (D29), so the two can never disagree about the surface.
 */
export type WorkspaceSurface =
  | { kind: "desk" }
  | { kind: "board"; name: string }
  | { kind: "session"; title: string; phase: SessionPhase }
  | { kind: "library" }
  | { kind: "narrative"; worldName: string | null };

export type SessionPhase = "prepare" | "stage" | "settlement";

/** A session is prepared while planned or ready, staged while in play, settled once played. */
export const sessionPhase = (state: SessionState): SessionPhase =>
  state === "planned" || state === "ready" ? "prepare" : state === "in_play" ? "stage" : "settlement";

const PHASE_LABEL: Record<SessionPhase, string> = { prepare: "Prepare", stage: "Stage", settlement: "Settlement" };

export function surfaceOf({ composition, sessions, libraryOpen }: {
  composition: CompositionSummary | null;
  sessions: readonly SessionSummary[];
  libraryOpen: boolean;
}): WorkspaceSurface {
  if (libraryOpen) return { kind: "library" };
  if (!composition || composition.kind === "desk") return { kind: "desk" };
  const session = sessions.find(candidate => candidate.compositionId === composition.compositionId);
  if (session) return { kind: "session", title: `Session ${session.number}`, phase: sessionPhase(session.state) };
  return { kind: "board", name: composition.name };
}

/** D29: `Desk`, `Session 12 · Prepare`, `Library`, `Ironshore · Narrative`. */
export function contextLabel(surface: WorkspaceSurface): string {
  switch (surface.kind) {
    case "desk": return "Desk";
    case "board": return surface.name;
    case "session": return `${surface.title} · ${PHASE_LABEL[surface.phase]}`;
    case "library": return "Library";
    case "narrative": return `${surface.worldName ?? "World"} · Narrative`;
  }
}

/** D28: the rail's `Current` for a surface. */
export function currentDestination(surface: WorkspaceSurface): WorkspaceDestination {
  switch (surface.kind) {
    case "desk": return "desk";
    case "board": return "boards";
    case "session": return "sessions";
    case "library": return "library";
    case "narrative": return "narrative";
  }
}
