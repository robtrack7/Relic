import type { Sql } from "postgres";
import type { WorldId } from "@/lib/world/model";
import { validateReview, type Review } from "./session-review";

export async function readReviews(sql: Sql, world: WorldId) {
  return sql<Review[]>`
    select distinct on (s.id) s.id as "sessionId", s.number, r.revision, r.entries, r.recap
    from sessions s join session_reviews r on r.session_id = s.id
    where s.world_id = ${world} and s.state = 'played'
    order by s.id, r.revision desc`;
}

export async function reviewHistory(sql: Sql, world: WorldId, sessionId: string) {
  return sql<Review[]>`
    select s.id as "sessionId", s.number, r.revision, r.entries, r.recap
    from sessions s join session_reviews r on r.session_id=s.id
    where s.id=${sessionId} and s.world_id=${world} and s.state='played'
    order by r.revision desc limit 10`;
}

export async function reviewSubjects(sql: Sql, world: WorldId) {
  return sql<{id: string; name: string}[]>`
    select distinct on (o.id) o.id, coalesce(r.label, 'Untitled') || ' · ' || r.kind as name
    from world_objects o join representations r on r.object_id=o.id
    where o.world_id=${world} and o.lifecycle='active' and r.lifecycle='active'
    order by o.id, r.seq desc`;
}

export async function subjectEvents(sql: Sql, world: WorldId, id: string) {
  return sql<{sessionId: string; number: number; title: string; position: number}[]>`
    select s.id as "sessionId", s.number, e->>'title' as title, (e->>'order')::int as position
    from sessions s
    join lateral (select entries from session_reviews where session_id=s.id order by revision desc limit 1) r on true
    cross join lateral jsonb_array_elements(r.entries) e
    where s.world_id=${world} and s.state='played' and e->>'decision'='accepted' and e->>'subjectId'=${id}
    order by position, s.number`;
}

export async function saveReview(sql: Sql, world: WorldId, sessionId: string, revision: number, input: unknown, recap = "") {
  if (typeof recap !== "string" || recap.length > 4000) return {error: "Keep the recap under 4,001 characters."};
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
    const subjects = [...new Set(entries.flatMap(e => e.subjectId ? [e.subjectId] : []))];
    if (subjects.length) {
      const found = await tx`select id from world_objects where world_id=${world}
        and id in ${tx(subjects)} and lifecycle='active' for share`;
      if (found.length !== subjects.length) return { error: "An event links to an unavailable object. Clear the link or choose another." };
    }
    await tx`insert into session_reviews (session_id, revision, entries, recap)
      values (${sessionId}, ${revision + 1}, ${tx.json(entries)}, ${recap})`;
    return { revision: revision + 1 };
  });
}
