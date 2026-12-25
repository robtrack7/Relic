import { createHash, randomInt, randomUUID } from "node:crypto";
import type { Sql } from "postgres";
import { asWorldId, type WorldId } from "./model";
import { worldNameRefusal } from "./repository";

export function ownerDigest(token: string | undefined) {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  return createHash("sha256").update(token).digest("hex");
}

/** The workspaces a browser was linked to, by the credential that owns each. */
const linkedOwners = (sql: Sql, digest: string) => sql`
  select k.owner_digest from workspace_browsers b join ai_workspaces k on k.id = b.workspace_id where b.browser_digest = ${digest}`;

/** Its own worlds, and those of any workspace it was linked to. */
export async function ownedWorlds(sql: Sql, token?: string) {
  const digest = ownerDigest(token);
  if (!digest) return [];
  return sql<{ id: WorldId; name: string }[]>`
    select w.id, w.name from worlds w join world_access a on w.id = a.world_id
    where a.owner_digest = ${digest} or a.owner_digest in (${linkedOwners(sql, digest)}) order by w.created_at desc`;
}

/** Whose world this is, when this browser may open it. Notes, limits and Librarian work are filed under the owner, whichever browser is used. */
export async function ownerOf(sql: Sql, token: string | undefined, world: string): Promise<string | null> {
  const digest = ownerDigest(token);
  if (!digest) return null;
  const [row] = await sql<{ owner_digest: string }[]>`select a.owner_digest from world_access a
    where a.world_id = ${world} and (a.owner_digest = ${digest} or a.owner_digest in (${linkedOwners(sql, digest)}))`;
  return row?.owner_digest ?? null;
}

export async function createWorld(sql: Sql, token: string, name: string) {
  const digest = ownerDigest(token);
  const title = name.trim();
  if (!digest || worldNameRefusal(title)) throw new Error("Invalid world details");
  const id = asWorldId(randomUUID());
  await sql.begin(async tx => {
    // A browser that only has linked worlds adds to those, so the new one shows up in the other browser too.
    const [linked] = await tx<{ owner_digest: string }[]>`select k.owner_digest from workspace_browsers b join ai_workspaces k on k.id = b.workspace_id
      where b.browser_digest = ${digest} and not exists (select 1 from world_access where owner_digest = ${digest}) order by b.added_at limit 1`;
    const owner = linked?.owner_digest ?? digest;
    await tx`insert into ai_workspaces(owner_digest) values (${owner}) on conflict do nothing`;
    await tx`insert into worlds (id, name, created_at) values (${id}, ${title}, now())`;
    await tx`insert into world_access (world_id, owner_digest) values (${id}, ${owner})`;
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

/** Redeem once and invalidate every other browser's access in the same transaction. */
export async function recoverWorkspace(sql: Sql, key: string, replacement: string) {
  const digest = ownerDigest(key);
  const next = ownerDigest(replacement);
  if (!digest || !next) return false;
  return sql.begin(async tx => {
    const [match] = await tx`delete from workspace_recovery where recovery_digest=${digest} returning owner_digest`;
    if (!match) return false;
    const [workspace] = await tx`update ai_workspaces set owner_digest=${next} where owner_digest=${match.owner_digest} returning id`;
    if (workspace) {
      await tx`delete from workspace_browsers where workspace_id=${workspace.id}`;
      await tx`delete from workspace_links where workspace_id=${workspace.id}`;
    }
    await tx`update librarian_notes set owner_digest=${next} where owner_digest=${match.owner_digest}`;
    const moved = await tx`update world_access set owner_digest=${next} where owner_digest=${match.owner_digest} returning world_id`;
    return moved.length > 0;
  });
}

/** No letter or digit that could be read as another. */
const LETTERS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const codeDigest = (code: string) => {
  const plain = code.toUpperCase().replace(/[^0-9A-Z]/g, "");
  return plain.length === 10 ? createHash("sha256").update(`link:${plain}`).digest("hex") : null;
};

/** A code that lets one more browser open these worlds. A new one replaces the last. */
export async function makeLinkCode(sql: Sql, token: string | undefined): Promise<string | null> {
  const owner = ownerDigest(token);
  if (!owner) return null;
  const plain = Array.from({ length: 10 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
  const rows = await sql`
    insert into workspace_links(workspace_id, code_digest, expires_at)
    select id, ${codeDigest(plain)}, now() + interval '10 minutes' from ai_workspaces k
      where k.owner_digest = ${owner} and exists (select 1 from world_access where owner_digest = ${owner})
    on conflict (workspace_id) do update set code_digest = excluded.code_digest, expires_at = excluded.expires_at
    returning 1`;
  return rows.length === 1 ? `${plain.slice(0, 5)}-${plain.slice(5)}` : null;
}

/** Works once. The browser that made the code keeps its access. */
export async function linkBrowser(sql: Sql, code: string, token: string, label: string) {
  const digest = codeDigest(code), browser = ownerDigest(token);
  if (!digest || !browser) return false;
  return sql.begin(async tx => {
    const [match] = await tx`delete from workspace_links where code_digest = ${digest} and expires_at > now() returning workspace_id`;
    if (!match) return false;
    await tx`insert into workspace_browsers(workspace_id, browser_digest, label) values (${match.workspace_id}, ${browser}, ${label.slice(0, 80) || "Another browser"})
      on conflict (workspace_id, browser_digest) do update set label = excluded.label`;
    return true;
  });
}

export type LinkedBrowser = Readonly<{ id: string; label: string; addedAt: Date }>;
/** The browsers linked to this one's worlds. Only the browser that owns them can see or remove them. */
export async function linkedBrowsers(sql: Sql, token: string | undefined): Promise<LinkedBrowser[]> {
  const owner = ownerDigest(token);
  if (!owner) return [];
  return sql<LinkedBrowser[]>`select left(b.browser_digest, 16) as id, b.label, b.added_at as "addedAt"
    from workspace_browsers b join ai_workspaces k on k.id = b.workspace_id where k.owner_digest = ${owner} order by b.added_at`;
}
export async function unlinkBrowser(sql: Sql, token: string | undefined, id: string) {
  const owner = ownerDigest(token);
  if (!owner || !/^[0-9a-f]{16}$/.test(id)) return false;
  const rows = await sql`delete from workspace_browsers b using ai_workspaces k
    where k.id = b.workspace_id and k.owner_digest = ${owner} and left(b.browser_digest, 16) = ${id} returning 1`;
  return rows.length > 0;
}

/** Enough of the browser's name to tell it from the others. */
export function browserName(agent: string | null): string {
  const browser = /Edg\//.test(agent ?? "") ? "Edge" : /OPR\//.test(agent ?? "") ? "Opera" : /Firefox\//.test(agent ?? "") ? "Firefox" : /Claude|Electron\//.test(agent ?? "") ? "App browser" : /Chrome\//.test(agent ?? "") ? "Chrome" : /Safari\//.test(agent ?? "") ? "Safari" : "Browser";
  const system = /Windows/.test(agent ?? "") ? "Windows" : /Android/.test(agent ?? "") ? "Android" : /iPhone|iPad/.test(agent ?? "") ? "iOS" : /Mac OS/.test(agent ?? "") ? "Mac" : /Linux/.test(agent ?? "") ? "Linux" : "";
  return system ? `${browser} on ${system}` : browser;
}
