import type { Sql, TransactionSql } from "postgres";
import type { WorldId } from "@/lib/world/model";
import { validateReview, type Review } from "./session-review";

export async function readReviews(sql: Sql, world: WorldId) {
  return sql<Review[]>`
    select distinct on (s.id) s.id as "sessionId", s.number, r.revision, r.entries, r.recap
    from sessions s join session_reviews r on r.session_id = s.id
    where s.world_id = ${world} and s.state = 'played'
    order by s.id, r.revision desc`;
}

export async function reviewHistory(sql: Sql, world: WorldId, sessionId: string, evidence:readonly string[] = []) {
  const cited=Array.from(new Set(evidence.flatMap(id=>{
    const match=/^review:(\d{1,9}):/.exec(id);
    return match?[Number(match[1])]:[];
  })));
  return sql<Review[]>`
    select s.id as "sessionId", s.number, r.revision, r.entries, r.recap
    from sessions s join session_reviews r on r.session_id=s.id
    where s.id=${sessionId} and s.world_id=${world} and s.state='played'
    and (r.revision=any(${sql.array(cited)}::int[]) or r.revision in (
      select revision from session_reviews where session_id=s.id order by revision desc limit 10
    ))
    order by r.revision desc`;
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

export async function passageEvidence(sql:Sql,world:WorldId,sessionId:string,previous:string[]=[]){
  return sql<{id:string;label:string;current:boolean}[]>`
    select 'voice:'||t.id||':'||(p.n-1)||':'||v.revision as id,
      case when not r.timed then '' when r.imported is not null then to_char((t.position_ms/1000.0+(p.line->>'start')::numeric)*interval '1 second','HH24:MI:SS')||' · '
        else to_char(r.started_at + (t.position_ms/1000.0+(p.line->>'start')::numeric)*interval '1 second','HH24:MI:SS')||' UTC · ' end
        ||(p.line->>'speaker')||' · '||(p.line->>'text') as label,
      v.revision=t.revision as current
    from transcript_segments t join session_recordings r on r.id=t.recording_id
    join sessions s on s.id=r.session_id
    cross join lateral (select t.revision,t.passages union all
      select revision,passages from transcript_versions where segment_id=t.id) v
    cross join lateral jsonb_array_elements(v.passages) with ordinality p(line,n)
    where s.world_id=${world} and s.id=${sessionId}
    and (v.revision=t.revision or 'voice:'||t.id||':'||(p.n-1)||':'||v.revision = any(${sql.array(previous)}::text[]))
    order by r.started_at,t.position_ms,p.n`;
}

export async function saveReview(sql: Sql, world: WorldId, sessionId: string, revision: number, input: unknown, recap = "", checkImpact?:(tx:Sql)=>Promise<boolean>) {
  return sql.begin(tx => saveReviewIn(tx, world, sessionId, revision, input, recap, checkImpact));
}

/** The same save, inside a transaction the caller holds. */
export async function saveReviewIn(tx: TransactionSql, world: WorldId, sessionId: string, revision: number, input: unknown, recap = "", checkImpact?:(tx:Sql)=>Promise<boolean>): Promise<{revision:number}|{error:string}> {
  if (typeof recap !== "string" || recap.length > 4000) return {error: "Keep the recap under 4,001 characters."};
  const [session] = await tx`
    select id from sessions where id = ${sessionId} and world_id = ${world}
    and state = 'played' and (settlement_confirmed_at is not null or ended_at <= now() - interval '60 seconds') for update`;
  if (!session) return { error: "Wait until the session’s undo period ends, then try again." };
  const [latest] = await tx`select coalesce(max(revision), 0) as revision from session_reviews where session_id = ${sessionId}`;
  if (revision !== latest?.revision) return { error: "This changed in another tab. Copy your edits, then reload." };
  const captures = await tx<{ id: string;kind:string }[]>`select id,kind from session_captures where session_id = ${sessionId}`;
  const refs=Array.isArray(input)?input.flatMap(e=>Array.isArray(e?.evidence)?e.evidence.filter((id:unknown)=>typeof id==="string"&&id.startsWith("voice:")):[]):[];
  const passages=refs.length?await passageEvidence(tx as unknown as Sql,world,sessionId,refs):[];
  const entries = validateReview(input, captures.filter(c=>c.kind==="fragment").map(row => row.id),
    [...captures,...passages].map(row=>row.id));
  if (!entries) return { error: "Every event needs some words and a whole number for its order." };
  const subjects = [...new Set(entries.flatMap(e => e.subjectId ? [e.subjectId] : []))];
  if (subjects.length) {
    const found = await tx`select id from world_objects where world_id=${world}
      and id in ${tx(subjects)} and lifecycle='active' for share`;
    if (found.length !== subjects.length) return { error: "One event is about something no longer here. Choose someone else, or no one." };
  }
  if(checkImpact&&!await checkImpact(tx as unknown as Sql))
    return {error:"Something that mentions this changed just now. Check again before you save."};
  await tx`insert into session_reviews (session_id, revision, entries, recap)
    values (${sessionId}, ${revision + 1}, ${tx.json(entries)}, ${recap})`;
  return { revision: revision + 1 };
}
