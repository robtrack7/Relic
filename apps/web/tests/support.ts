import { db } from "@/lib/world/db";
import { MemoryDeskRepository } from "@/lib/world/memory-store";
import { PostgresDeskRepository } from "@/lib/world/postgres-store";
import type { DeskRepository, WriteResult } from "@/lib/world/repository";

/** True when the suite runs against the in-memory store rather than Postgres. */
export const MEMORY_REPOSITORY = process.env.RELIC_TEST_REPOSITORY === "memory";

let memory: MemoryDeskRepository | null = null;

/**
 * The repository a store test writes through.
 *
 * `RELIC_TEST_REPOSITORY=memory` selects the in-memory store. It is one shared
 * instance per test file, because a test that opens the repository more than
 * once still expects one world behind it — exactly as every Postgres handle
 * shares one database. Tests stay isolated by working in worlds of their own.
 */
export function testRepository(): DeskRepository {
  if (MEMORY_REPOSITORY) return (memory ??= new MemoryDeskRepository());
  return PostgresDeskRepository.open(db());
}

/**
 * Unwraps a write that the test is not about.
 *
 * Most of what a suite writes is arrangement: capture three things so that the
 * fourth line can assert something about relationships. Those writes must
 * succeed, and if one does not, every assertion after it is meaningless — so it
 * throws, loudly and by name, rather than letting the real assertion fail
 * somewhere confusing.
 *
 * Deliberately not for the write under test. `expect(result.state).toBe(...)`
 * is the point of those, and routing them through here would hide the three
 * states — conflict, refused, missing — that most of this schema exists to
 * distinguish.
 */
export function must<T>(result: WriteResult<T>, what: string): T {
  if (result.state !== "ok") {
    throw new Error(`${what} was expected to succeed but came back ${result.state}`);
  }
  return result.data;
}
