import { cookies } from "next/headers";

import { isReferenceWorldKey, REFERENCE_WORLD_IDS, type ReferenceWorldKey } from "@/lib/fixtures/worlds/ids";
import { db } from "@/lib/world/db";
import type { WorldId } from "@/lib/world/model";
import { PostgresDeskRepository } from "@/lib/world/postgres-store";
import type { DeskRepository } from "@/lib/world/repository";

/** The cookie the dev-only world switcher writes (Profile menu). */
export const WORLD_COOKIE = "relic-world";

/**
 * Which world this request is in, until Relic grows accounts.
 *
 * Development serves one of the reference worlds (`pnpm world:seed`), chosen
 * in the Profile menu and remembered in a cookie; Ironshore unless chosen
 * otherwise. `RELIC_WORLD` pins it, which is how production and previews name
 * theirs.
 */
export async function currentWorldKey(): Promise<ReferenceWorldKey> {
  const pinned = process.env.RELIC_WORLD?.trim();
  if (isReferenceWorldKey(pinned)) return pinned;
  if (process.env.NODE_ENV !== "production") {
    const chosen = (await cookies()).get(WORLD_COOKIE)?.value;
    if (isReferenceWorldKey(chosen)) return chosen;
  }
  return "ironshore";
}

export async function currentWorld(): Promise<WorldId> {
  return REFERENCE_WORLD_IDS[await currentWorldKey()];
}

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
  return PostgresDeskRepository.open(db());
}
