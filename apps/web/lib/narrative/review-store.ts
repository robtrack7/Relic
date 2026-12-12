import type { Sql } from "postgres";
import type { WorldId } from "@/lib/world/model";
import { validateReview, type Review } from "./session-review";

export async function readReviews(sql: Sql, world: WorldId) {
  return sql<Review[]>`
    select distinct on (s.id) s.id as "sessionId", s.number, r.revision, r.entries
    from sessions s join session_reviews r on r.session_id = s.id
    where s.world_id = ${world} and s.state = 'played'
    order by s.id, r.revision desc`;
}

export async function saveReview(sql: Sql, world: WorldId, sessionId: string, revision: number, input: unknown) {
  return sql.begin(async tx => {
    const [session] = await tx`
      select id from sessions where id = ${sessionId} and world_id = ${world}
      and state = 'played' and ended_at <= now() - interval '60 seconds' for update`;
    if (!session) return { error: "Wait until the session’s undo period ends, then try again." };
    const [latest] = await tx`select coalesce(max(revision), 0) as revision from session_reviews where session_id = ${sessionId}`;
    if (revision !== latest?.revision) return { error: "This review changed in another tab. Copy your edits before reloading." };
    const captures = await tx<{ id: string }[]>`select id from session_captures where session_id = ${sessionId} and kind = 'fragment'`;
    const entries = validateReview(input, captures.map(row => row.id));
    if (!entries) return { error: "Check each event’s wording and whole-number story position." };
    await tx`insert into session_reviews (session_id, revision, entries)
      values (${sessionId}, ${revision + 1}, ${tx.json(entries)})`;
    return { revision: revision + 1 };
  });
}

