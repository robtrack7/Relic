import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import postgres from "postgres";

/**
 * The store suite runs against a real Postgres, so `pnpm test` is not
 * hermetic. It runs in a database of its own, `relic_test` on the local
 * Supabase server, so it never writes into the worlds the dev app shows
 * (`pnpm world:seed`). This creates that database on first run and applies any
 * migration it has not seen, so a new migration needs no manual step.
 *
 * `RELIC_TEST_REPOSITORY=memory` runs the suite against the in-memory store
 * and needs no database at all.
 */

const SERVER = "postgresql://postgres:postgres@127.0.0.1:54422";
export const TEST_DATABASE_URL = process.env.RELIC_TEST_DATABASE_URL?.trim() || `${SERVER}/relic_test`;
const MIGRATIONS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../supabase/migrations");

export default async function setup(): Promise<void> {
  if (process.env.RELIC_TEST_REPOSITORY === "memory") return;
  const target = new URL(TEST_DATABASE_URL);
  const name = decodeURIComponent(target.pathname.slice(1));
  if (!/^[a-z_][a-z0-9_]*$/.test(name) || name === "postgres") {
    throw new Error(`Refusing to run the store suite against "${name}". Point RELIC_TEST_DATABASE_URL at a dedicated test database.`);
  }

  const admin = postgres(new URL("/postgres", target).toString(), { max: 1, connect_timeout: 5, onnotice: () => {} });
  try {
    const exists = await admin`select 1 from pg_database where datname = ${name}`;
    if (!exists.length) await admin.unsafe(`create database ${name}`);
  } catch (error) {
    throw explain(error, target.toString());
  } finally {
    await admin.end({ timeout: 5 });
  }

  const sql = postgres(TEST_DATABASE_URL, { max: 1, connect_timeout: 5, onnotice: () => {} });
  try {
    await sql`create table if not exists relic_test_migrations (name text primary key, applied_at timestamptz not null default now())`;
    const applied = new Set(((await sql`select name from relic_test_migrations`) as unknown as { name: string }[]).map(row => row.name));
    for (const file of readdirSync(MIGRATIONS).filter(entry => entry.endsWith(".sql")).sort()) {
      if (applied.has(file)) continue;
      const body = readFileSync(path.join(MIGRATIONS, file), "utf8");
      await sql.begin(async tx => {
        await tx.unsafe(body);
        await tx`insert into relic_test_migrations (name) values (${file})`;
      });
    }
  } catch (error) {
    throw explain(error, TEST_DATABASE_URL);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

function explain(error: unknown, url: string): Error {
  const reason = error instanceof Error ? error.message : String(error);
  const unreachable = reason.includes("ECONNREFUSED") || reason.includes("connect_timeout") || reason.includes("CONNECT_TIMEOUT");
  return new Error(unreachable
    ? `Cannot reach Relic's database server at ${url}.\nThe local Supabase stack is not running. Start it with:\n  npx supabase start`
    : reason);
}
