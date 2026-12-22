/** Bringing records onto the Desk, each beside something there that it is tied to. */
import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { beside, clusterAt, middleOf } from "@/lib/desk/arrange";
import { asCardId, asCompositionId, asWorldObjectId, type WorldId } from "./model";
import { PostgresDeskRepository } from "./postgres-store";

/** Places those that aren't there yet. False when the Desk changed underneath and nothing was placed. */
export async function putOnDesk(tx: TransactionSql, world: WorldId, ids: readonly string[]): Promise<boolean> {
  const [desk] = await tx<{ id: string }[]>`select id from compositions where world_id=${world} and kind='desk'`;
  if (!desk) return false;
  const at = new Map((await tx<{ id: string; x: number; y: number; width: number; height: number }[]>`select object_id as id,x,y,width,height from composition_items where composition_id=${desk.id} and lifecycle='active'`).map(({ id, ...rect }) => [id, rect]));
  const wanted = ids.filter(id => !at.has(id));
  if (!wanted.length) return true;
  const ties = await tx<{ a: string; b: string; line: string | null }[]>`select subject_id as a,object_value as b,relationship_id as line from claims where lifecycle='active' and object_value is not null and (subject_id=any(${wanted}::uuid[]) or object_value=any(${wanted}::uuid[])) order by claim_kind<>'location',recorded_at`;
  const placements = wanted.map(id => {
    const anchor = ties.flatMap(t => t.a === id ? [t.b] : t.b === id ? [t.a] : []).flatMap(other => at.get(other) ?? [])[0], taken = [...at.values()];
    const layout = anchor ? beside(anchor, taken) : clusterAt(1, middleOf(taken), taken)[0]!;
    at.set(id, layout);
    return { cardId: asCardId(randomUUID()), objectId: asWorldObjectId(id), layout };
  });
  if ((await PostgresDeskRepository.within(tx).referenceObjects({ compositionId: asCompositionId(desk.id), placements })).state !== "ok") return false;
  // What they are tied to is drawn from the start, by the newcomer's own card.
  const drawn = new Set<string>();
  for (const { cardId, objectId } of placements) {
    const lines = ties.flatMap(t => t.line && !drawn.has(t.line) && (t.a === objectId || t.b === objectId) && at.has(t.a) && at.has(t.b) ? [t.line] : []);
    for (const line of lines) drawn.add(line);
    if (lines.length) await tx`update composition_items set presentation=jsonb_set(presentation,'{semanticEdges}',${tx.json(lines)}) where id=${cardId}`;
  }
  return true;
}
