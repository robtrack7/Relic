import { asWorldId, type WorldId } from "@/lib/world/model";
import type { WorldFixture } from "./types";

/** The reference worlds' fixed ids, so a reset world keeps its links and cookies. */
export const REFERENCE_WORLD_IDS: Readonly<Record<WorldFixture["key"], WorldId>> = {
  ironshore: asWorldId("a1c0f1e5-0000-4000-8000-000000000001"),
  blank: asWorldId("a1c0f1e5-0000-4000-8000-000000000000")
};

export type ReferenceWorldKey = WorldFixture["key"];
export const REFERENCE_WORLD_KEYS: readonly ReferenceWorldKey[] = ["ironshore", "blank"];

export function isReferenceWorldKey(value: unknown): value is ReferenceWorldKey {
  return typeof value === "string" && (REFERENCE_WORLD_KEYS as readonly string[]).includes(value);
}

/**
 * A stable UUID-shaped id for one thing in one world: the same fixture always
 * seeds the same ids. FNV-1a over four salts; browser-safe, not cryptographic.
 */
export function fixtureId(world: WorldId, ...parts: readonly (string | number)[]): string {
  const input = `${world}/${parts.join("/")}`;
  const words = [0x811c9dc5, 0x01000193, 0x2545f491, 0x9e3779b9].map(seed => {
    let hash = seed >>> 0;
    for (let index = 0; index < input.length; index++) {
      hash ^= input.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, "0");
  }).join("");
  // Version 4 / variant 10 nibbles, so Postgres and validators see a well-formed UUID.
  return `${words.slice(0, 8)}-${words.slice(8, 12)}-4${words.slice(13, 16)}-${(8 + (parseInt(words[16]!, 16) & 3)).toString(16)}${words.slice(17, 20)}-${words.slice(20, 32)}`;
}
