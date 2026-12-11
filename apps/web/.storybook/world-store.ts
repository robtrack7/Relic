import { REFERENCE_WORLD_IDS, type ReferenceWorldKey } from "@/lib/fixtures/worlds/ids";
import type { WorldId } from "@/lib/world/model";
import { MemoryDeskRepository } from "@/lib/world/memory-store";
import type { DeskRepository } from "@/lib/world/repository";

/**
 * Storybook's `@/lib/world/store` (aliased in main.ts). The app's server
 * actions run unchanged in the browser against the in-memory store holding
 * the story's reference world, so a story exercises the same validation and
 * repository semantics the dev app does.
 */
export const WORLD_COOKIE = "relic-world";

let repository: DeskRepository = new MemoryDeskRepository();
let worldKey: ReferenceWorldKey = "ironshore";

/** Installs the world a story renders. Called by the world loader in preview.tsx. */
export function installStoryWorld(next: DeskRepository, key: ReferenceWorldKey): void {
  repository = next;
  worldKey = key;
}

export function deskRepository(): DeskRepository {
  return repository;
}

export async function currentWorldKey(): Promise<ReferenceWorldKey> {
  return worldKey;
}

export async function currentWorld(): Promise<WorldId> {
  return REFERENCE_WORLD_IDS[worldKey];
}
