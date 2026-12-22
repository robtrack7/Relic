/** Someone named on the Story canvas: into the Library with a line about them, then tied to the scene and brought to the Desk if the GM says so. */
import { randomUUID } from "node:crypto";
import type { Sql, TransactionSql } from "postgres";
import { richText } from "@/lib/world/entity-document";
import { asClaimId, asWorldObjectId, type WorldId } from "@/lib/world/model";
import { PostgresDeskRepository } from "@/lib/world/postgres-store";
import { relationshipTypeFor } from "@/lib/world/relationship-types";
import { putOnDesk } from "@/lib/world/to-desk";
import type { EntityKind } from "./model";
import { WORLD_KIND } from "./store";

class Refused extends Error {}

type Made = Readonly<{ id: string; name: string; kind: EntityKind; line?: string }>;
export const makeNewcomer = (sql: Sql, world: WorldId, made: Made): Promise<boolean> =>
  sql.begin(tx => makeNewcomerIn(tx, world, made)).catch(error => { if (error instanceof Refused) return false; throw error; });

/** The same, inside a transaction the caller holds. */
export async function makeNewcomerIn(tx: TransactionSql, world: WorldId, made: Made): Promise<boolean> {
  const repo = PostgresDeskRepository.within(tx), entity = await repo.createEntity({ worldId: world, objectId: asWorldObjectId(made.id), kind: WORLD_KIND[made.kind], label: made.name });
  if (entity.state !== "ok") return false;
  if (!made.line) return true;
  const { document } = entity.data, blocks = document.blocks.map(b => b.kind === "text" && b.role === "narrative" ? { ...b, content: richText(made.line!) } : b);
  const saved = await repo.saveEntityDocument({ worldId: world, objectId: entity.data.objectId, author: "gm", observedVersion: document.version, document: { ...document, blocks } });
  if (saved.state !== "ok") throw new Refused();
  return true;
}

export type Settling = Readonly<{ id: string; desk: boolean; ties: readonly { from: string; to: string; kind: string }[] }>;
/** Says what was left alone or went wrong. Nothing when all of it was done. */
export async function settleNewcomer(sql: Sql, world: WorldId, { id, desk, ties }: Settling): Promise<string | null> {
  return sql.begin(async tx => {
    await tx`select id from worlds where id=${world} for update`;
    const names = new Map((await tx<{ id: string; name: string }[]>`select o.id,trim(r.label) as name from world_objects o join lateral (select label from representations where object_id=o.id and lifecycle='active' order by seq limit 1) r on true
      where o.world_id=${world} and o.lifecycle='active' and o.id=any(${[...new Set([id, ...ties.flatMap(t => [t.from, t.to])])]}::uuid[])`).map(o => [o.id, o.name]));
    if (!names.has(id)) return "They are no longer in the Library.";
    const repo = PostgresDeskRepository.within(tx), left: string[] = [];
    for (const { from, to, kind } of ties) {
      const value = names.get(to);
      if (!value || !names.has(from)) continue;
      const type = relationshipTypeFor(kind);
      // Someone is in one place at a time. What is already recorded stays.
      if (type?.cardinality === "one") {
        const [standing] = await tx<{ value: string }[]>`select value from claims where subject_id=${from} and claim_kind=${type.key} and lifecycle='active' limit 1`;
        if (standing) { left.push(`${names.get(from)} is already at ${standing.value}, so that was left alone.`); continue; }
      }
      const saved = await repo.setClaim({ subjectId: asWorldObjectId(from), claimId: asClaimId(randomUUID()), claimKind: kind, value, objectValue: asWorldObjectId(to), author: "gm" });
      if (saved.state !== "ok") throw new Refused();
    }
    if (desk && !await putOnDesk(tx, world, [id])) throw new Refused();
    return left.join(" ") || null;
  }).catch(error => { if (error instanceof Refused) return "Something changed in the meantime, so nothing was connected. Try again."; throw error; });
}
