import { cache } from "react";
import { redirect } from "next/navigation";
import { ownedWorlds } from "./world-access";
import { scopedRepository } from "./scoped-repository";
import { cookies } from "next/headers";

import { isReferenceWorldKey, REFERENCE_WORLD_IDS } from "@/lib/fixtures/worlds/ids";
import { db } from "@/lib/world/db";
import type { WorldId } from "@/lib/world/model";
import { PostgresDeskRepository } from "@/lib/world/postgres-store";
import type { DeskRepository } from "@/lib/world/repository";

export const WORLD_COOKIE = "relic-world";
export const OWNER_COOKIE = "relic-workspace";

export function pinnedWorld() {
  const key = process.env.RELIC_WORLD?.trim();
  return isReferenceWorldKey(key) ? REFERENCE_WORLD_IDS[key] : null;
}

export const currentWorld = cache(async (): Promise<WorldId> => {
  const pinned = pinnedWorld();
  if (pinned) return pinned;
  const jar = await cookies();
  const chosen = jar.get(WORLD_COOKIE)?.value;
  if (process.env.NODE_ENV !== "production" && isReferenceWorldKey(chosen)) return REFERENCE_WORLD_IDS[chosen];
  const worlds = await ownedWorlds(db(), jar.get(OWNER_COOKIE)?.value);
  const active = worlds.find(w => w.id === chosen);
  if (active) return active.id;
  redirect("/worlds");
});

/**
 * How the app gets at the world.
 *
 * The return type is the port, not the implementation. Everything above this
 * line knows only `DeskRepository`, which is what lets the storage underneath
 * change without the app noticing.
 *
 * Never call this at module scope. `next build` imports route modules, and a
 * connection opened during the build is a connection opened on a machine that
 * has no database.
 */
export function deskRepository(): DeskRepository {
  return scopedRepository(PostgresDeskRepository.open(db()), db(), currentWorld);
}
