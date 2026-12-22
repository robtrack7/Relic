import { beforeAll, describe, expect, it } from "vitest";

import { REFERENCE_WORLD_IDS } from "@/lib/fixtures/worlds/ids";
import { IRONSHORE_WORLD } from "@/lib/fixtures/worlds/ironshore";
import { seedWorld } from "@/lib/fixtures/worlds/seed";
import { MemoryDeskRepository } from "@/lib/world/memory-store";
import type { Prep, Workspace } from "@/lib/world/model";
import { contextObjects, readiness, readinessLine } from "@/lib/world/session";

/**
 * Ironshore's Saga after seeding: eleven played evenings and Session 12 being
 * prepared, as Prepare shows it (Figma 64:69). Every value is read back
 * through the port.
 */
let workspace: Workspace;
let prep: Prep;

beforeAll(async () => {
  const repo = new MemoryDeskRepository();
  await seedWorld(repo, REFERENCE_WORLD_IDS.ironshore, IRONSHORE_WORLD);
  workspace = await repo.openWorld(REFERENCE_WORLD_IDS.ironshore);
  const twelve = workspace.sessions.find(session => session.number === 12)!;
  prep = (await repo.openPrep(twelve.compositionId))!;
});

describe("Ironshore's Sessions", () => {
  it("Sessions 1–11 were played, newest first after the one being prepared", () => {
    expect(workspace.sessions.map(session => session.number)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(workspace.sessions.filter(session => session.state === "played")).toHaveLength(11);
    expect(workspace.sessions[0]).toMatchObject({ number: 12, title: "The Bell at Low Tide", state: "planned", beatCount: 9 });
  });

  it("a played Session was started and ended", async () => {
    const repo = new MemoryDeskRepository();
    await seedWorld(repo, REFERENCE_WORLD_IDS.ironshore, IRONSHORE_WORLD);
    const one = (await repo.openWorld(REFERENCE_WORLD_IDS.ironshore)).sessions.find(session => session.number === 1)!;
    const played = (await repo.openPrep(one.compositionId))!.session;
    expect(played).toMatchObject({ title: "Under Oath", state: "played" });
    expect(played.startedAt).not.toBeNull();
    expect(played.endedAt).not.toBeNull();
  });

  it("Session 12: brief, three scenes and their beats", () => {
    expect(prep.session.intent).toMatch(/^The harbour reopens/);
    expect(prep.scenes.map(scene => scene.title)).toEqual(["Harbour reopens", "The Archivist’s door", "Night at the Spire"]);
    const count = (title: string) => prep.beats.filter(beat => beat.sceneId === prep.scenes.find(scene => scene.title === title)!.id).length;
    expect([count("Harbour reopens"), count("The Archivist’s door"), count("Night at the Spire")]).toEqual([3, 2, 4]);
    expect(prep.beats.slice(5, 8).map(beat => beat.body)).toEqual(["The stair, worn to a trough", "The bell cage is warm", "Something below answers"]);
  });

  it("in context: the whole Ironshore research Section and five more — nine things", () => {
    expect(prep.context[0]?.target).toMatchObject({ kind: "section", title: "Ironshore research" });
    expect(contextObjects(prep)).toHaveLength(9);
  });

  it("checklist: two done, two open, nothing blocking", () => {
    expect(prep.checklist.map(item => item.done)).toEqual([true, true, false, false]);
    expect(readinessLine(readiness(prep))).toBe("2 open items, nothing blocking");
    expect(readiness(prep).warnings).toEqual([]);
  });
});
