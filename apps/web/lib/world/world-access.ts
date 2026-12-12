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
    await tx`insert into worlds (id, name, created_at) values (${id}, ${title}, now())`;
    await tx`insert into world_access (world_id, owner_digest) values (${id}, ${digest})`;
    await tx`insert into compositions (id, world_id, kind, name, version, created_at)
      values (${randomUUID()}, ${id}, 'desk', 'Desk', 1, now())`;
  });
  return id;
}

