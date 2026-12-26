import type { Sql } from "postgres";
import type { Named } from "./mentions";
import type { WorldId } from "./model";

/** What writing can name: everyone and everything with a name of its own. Notes, events and threads are called by a sentence, not a name. */
export const namedIn = async (sql: Sql, world: WorldId): Promise<Named[]> => (await sql<{ id: string; name: string; kind: string; board: string | null }[]>`select distinct on (o.id) o.id,trim(r.label) as name,r.kind,(select c.id from compositions c where c.focus_object_id=o.id limit 1) as board from world_objects o join representations r on r.object_id=o.id
  where o.world_id=${world} and o.lifecycle='active' and r.lifecycle='active' and r.kind in ('character','place','faction','item') and coalesce(trim(r.label),'')<>'' order by o.id,r.seq`).map(({ board, ...n }) => board ? { ...n, board } : n);
