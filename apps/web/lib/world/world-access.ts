import { createHash, randomUUID } from "node:crypto";
import type { Sql } from "postgres";
import { asWorldId, type WorldId } from "./model";
import { worldNameRefusal } from "./repository";

export function ownerDigest(token: string | undefined) {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  return createHash("sha256").update(token).digest("hex");
}

export async function ownedWorlds(sql: Sql, token?: string) {
  const digest = ownerDigest(token);
  if (!digest) return [];
  return sql<{ id: WorldId; name: string }[]>`
    select w.id, w.name from worlds w join world_access a on w.id = a.world_id
    where a.owner_digest = ${digest} order by w.created_at desc`;
}

export async function createWorld(sql: Sql, token: string, name: string) {
  const digest = ownerDigest(token);
  const title = name.trim();
  if (!digest || worldNameRefusal(title)) throw new Error("Invalid world details");
  const id = asWorldId(randomUUID());
  await sql.begin(async tx => {
    await tx`insert into ai_workspaces(owner_digest) values (${digest}) on conflict do nothing`;
    await tx`insert into worlds (id, name, created_at) values (${id}, ${title}, now())`;
    await tx`insert into world_access (world_id, owner_digest) values (${id}, ${digest})`;
    await tx`insert into compositions (id, world_id, kind, name, version, created_at)
      values (${randomUUID()}, ${id}, 'desk', 'Desk', 1, now())`;
  });
  return id;
}


/** Only one current recovery key per workspace. Never store the plaintext key. */
export async function replaceRecoveryKey(sql: Sql, token: string | undefined, key: string) {
  const owner = ownerDigest(token);
  const recovery = ownerDigest(key);
  if (!owner || !recovery) return false;
  const rows = await sql`
    insert into workspace_recovery(owner_digest, recovery_digest)
    select ${owner}, ${recovery} where exists (select 1 from world_access where owner_digest=${owner})
    on conflict (owner_digest) do update set recovery_digest=excluded.recovery_digest
    returning 1`;
  return rows.length === 1;
}

/** Redeem once and invalidate the previous browser's access in the same transaction. */
export async function recoverWorkspace(sql: Sql, key: string, replacement: string) {
  const digest = ownerDigest(key);
  const next = ownerDigest(replacement);
  if (!digest || !next) return false;
  return sql.begin(async tx => {
    const [match] = await tx`delete from workspace_recovery where recovery_digest=${digest} returning owner_digest`;
    if (!match) return false;
    await tx`update ai_workspaces set owner_digest=${next} where owner_digest=${match.owner_digest}`;
    await tx`update librarian_notes set owner_digest=${next} where owner_digest=${match.owner_digest}`;
    const moved = await tx`update world_access set owner_digest=${next} where owner_digest=${match.owner_digest} returning world_id`;
    return moved.length > 0;
  });
}
