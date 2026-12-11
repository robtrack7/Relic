import { describe, expect, it } from "vitest";

import { contextLabel, currentDestination, surfaceOf } from "@/lib/desk/context-label";
import { asCompositionId, asSessionId } from "@/lib/world/model";

const desk = { compositionId: asCompositionId("desk"), kind: "desk" as const, name: "Desk", cardCount: 3 };
const board = { compositionId: asCompositionId("board"), kind: "board" as const, name: "Ironshore research", cardCount: 4 };
const prep = { compositionId: asCompositionId("prep"), kind: "prep" as const, name: "Session 12", cardCount: 2 };
const session = (state: "planned" | "ready" | "in_play" | "played") => [{ sessionId: asSessionId("s12"), compositionId: prep.compositionId, number: 12, title: "The Bell at Low Tide", state, beatCount: 4 }];

describe("context label and rail Current (D28, D29)", () => {
  it("names the Desk, a Board and the Library", () => {
    expect(contextLabel(surfaceOf({ composition: desk, sessions: [], libraryOpen: false }))).toBe("Desk");
    expect(contextLabel(surfaceOf({ composition: board, sessions: [], libraryOpen: false }))).toBe("Ironshore research");
    expect(contextLabel(surfaceOf({ composition: board, sessions: [], libraryOpen: true }))).toBe("Library");
  });

  it("names a session by its phase", () => {
    expect(contextLabel(surfaceOf({ composition: prep, sessions: session("planned"), libraryOpen: false }))).toBe("Session 12 · Prepare");
    expect(contextLabel(surfaceOf({ composition: prep, sessions: session("ready"), libraryOpen: false }))).toBe("Session 12 · Prepare");
    expect(contextLabel(surfaceOf({ composition: prep, sessions: session("in_play"), libraryOpen: false }))).toBe("Session 12 · Stage");
    expect(contextLabel(surfaceOf({ composition: prep, sessions: session("played"), libraryOpen: false }))).toBe("Session 12 · Settlement");
  });

  it("names the Narrative views after the world", () => {
    expect(contextLabel({ kind: "narrative", worldName: "Ironshore" })).toBe("Ironshore · Narrative");
  });

  it("marks one rail destination per surface", () => {
    expect(currentDestination(surfaceOf({ composition: desk, sessions: [], libraryOpen: false }))).toBe("desk");
    expect(currentDestination(surfaceOf({ composition: prep, sessions: session("planned"), libraryOpen: false }))).toBe("sessions");
    expect(currentDestination(surfaceOf({ composition: desk, sessions: [], libraryOpen: true }))).toBe("library");
    expect(currentDestination({ kind: "narrative", worldName: null })).toBe("narrative");
  });
});
