import { BLANK_WORLD } from "@/lib/fixtures/worlds/blank";
import { isReferenceWorldKey, REFERENCE_WORLD_IDS, type ReferenceWorldKey } from "@/lib/fixtures/worlds/ids";
import { IRONSHORE_WORLD } from "@/lib/fixtures/worlds/ironshore";
import { playIronshoreToStage } from "@/lib/fixtures/worlds/ironshore/live";
import { seedWorld } from "@/lib/fixtures/worlds/seed";
import type { WorldFixture } from "@/lib/fixtures/worlds/types";
import { MemoryDeskRepository } from "@/lib/world/memory-store";
import type { DeskView, Prep, Workspace, WorldId } from "@/lib/world/model";
import type { DeskRepository } from "@/lib/world/repository";
import { installStoryWorld } from "./world-store";

const FIXTURES: Readonly<Record<ReferenceWorldKey, WorldFixture>> = { ironshore: IRONSHORE_WORLD, blank: BLANK_WORLD };

/** What a world story receives in `loaded.world`. */
export type StoryWorld = Readonly<{
  key: ReferenceWorldKey;
  id: WorldId;
  repository: DeskRepository;
  desk: DeskView;
  workspace: Workspace;
  /** The Session being prepared or played, if the world has one. It happens on the Desk. */
  prep: Prep | null;
}>;

/**
 * Builds a fresh copy of a reference world for one story: a new in-memory
 * store, seeded through the port, installed as the store the actions use.
 * Fresh per story, so one story's writes never leak into the next.
 */
/** `moment: "stage"` plays Ironshore to Figma 65:509 (Session 12 live, round 2). */
export async function loadStoryWorld(key: ReferenceWorldKey, moment: "prepare" | "stage" = "prepare"): Promise<StoryWorld> {
  const repository = new MemoryDeskRepository();
  const id = REFERENCE_WORLD_IDS[key];
  await seedWorld(repository, id, FIXTURES[key]);
  if (moment === "stage" && key === "ironshore") await playIronshoreToStage(repository, id);
  installStoryWorld(repository, key);
  const [desk, workspace] = await Promise.all([repository.openDesk(id), repository.openWorld(id)]);
  const planned = workspace.sessions.find(session => session.state === "planned" || session.state === "ready" || session.state === "in_play");
  const prep = planned ? await repository.openPrep(planned.compositionId) : null;
  return { key, id, repository, desk, workspace, prep };
}

/**
 * Which world a story renders: `parameters.world` pins one ("ironshore" or
 * "blank"); `true` follows the World toolbar switch.
 */
export function storyWorldKey(parameter: unknown, global: unknown): ReferenceWorldKey | null {
  if (isReferenceWorldKey(parameter)) return parameter;
  if (parameter === true) return isReferenceWorldKey(global) ? global : "ironshore";
  return null;
}
