/** Written transcripts, kept in the same tables as recorded ones so search, corrections and citations work on both. */
import { createHash, randomUUID } from "node:crypto";
import type { Sql } from "postgres";
import type { WorldId } from "@/lib/world/model";
import { readTranscript, type Passage } from "./transcript";

export type Imported = Readonly<{ id: string; name: string; passages: number }>;
const IN_A_SEGMENT = 30;

export async function importedTranscripts(sql: Sql, world: WorldId, session: string): Promise<Imported[]> {
  return sql<Imported[]>`select r.id,r.imported as name,coalesce(sum(jsonb_array_length(t.passages)),0)::int as passages
    from session_recordings r join sessions s on s.id=r.session_id left join transcript_segments t on t.recording_id=r.id
    where s.world_id=${world} and s.id=${session} and r.imported is not null group by r.id order by r.seq`;
}

export async function addTranscript(sql: Sql, world: WorldId, session: string, source: unknown, name: unknown): Promise<{ added: Imported } | { problem: string }> {
  if (typeof source !== "string") return { problem: "Paste a transcript or choose a file." };
  const read = readTranscript(source);
  if ("problem" in read) return read;
  const called = typeof name === "string" && name.trim() ? name.trim().slice(0, 120) : "Pasted transcript", digest = createHash("sha256").update(source.trim()).digest("hex");
  return sql.begin(async tx => {
    const [played] = await tx<{ started: string }[]>`select started_at as started from sessions where id=${session} and world_id=${world} and state='played' for update`;
    if (!played) return { problem: "Add a transcript once the session has been played." };
    if ((await tx`select 1 from transcript_segments t join session_recordings r on r.id=t.recording_id where r.session_id=${session} and t.digest like ${`${digest}%`} limit 1`).length) return { problem: "This transcript is already here." };
    const id = randomUUID(), length = Math.ceil(read.passages.at(-1)!.end * 1000);
    await tx`insert into session_recordings(id,session_id,started_at,ended_at,imported,timed)
      values(${id},${session},${played.started},${played.started}::timestamptz+${length}*interval '1 millisecond',${called},${read.timed})`;
    let last = -1;
    for (let i = 0; i < read.passages.length; i += IN_A_SEGMENT) {
      const group = read.passages.slice(i, i + IN_A_SEGMENT), position = Math.max(last + 1, Math.floor(group[0]!.start * 1000)), from = position / 1000;
      last = position;
      const passages = group.map((p): Passage => ({ speaker: p.speaker, text: p.text, start: Math.max(0, p.start - from), end: Math.max(0.1, p.end - from) }));
      await tx`insert into transcript_segments(id,recording_id,position_ms,duration_ms,digest,passages)
        values(${randomUUID()},${id},${position},${Math.max(1, Math.ceil(Math.max(...passages.map(p => p.end)) * 1000))},${`${digest}:${i}`},${tx.json(passages)})`;
    }
    return { added: { id, name: called, passages: read.passages.length } };
  });
}

/** Take back a transcript added by mistake. One the story already cites stays, or its evidence would point at nothing. */
export async function removeTranscript(sql: Sql, world: WorldId, session: string, id: string): Promise<{ removed: true } | { problem: string }> {
  return sql.begin(async tx => {
    const [row] = await tx`select r.id from session_recordings r join sessions s on s.id=r.session_id where r.id=${id} and s.id=${session} and s.world_id=${world} and r.imported is not null for update of s,r`;
    if (!row) return { problem: "That transcript is no longer here." };
    const [cited] = await tx`with segments as (select id from transcript_segments where recording_id=${id}), cites as (
        select e from (select entries from session_reviews where session_id=${session} order by revision desc limit 1) v,jsonb_array_elements(v.entries) x,jsonb_array_elements_text(coalesce(x->'evidence','[]')) e
        union all select e from beat_reviews b join session_beats sb on sb.id=b.beat_id,jsonb_array_elements_text(b.evidence) e where sb.session_id=${session}
        union all select e from settlement_changes c join settlement_runs r on r.id=c.run_id,jsonb_array_elements_text(c.evidence) e where r.session_id=${session} and c.status='settled')
      select 1 from cites join segments on split_part(cites.e,':',2)=segments.id::text limit 1`;
    if (cited) return { problem: "Something you accepted cites this transcript, so it stays. Revert that first." };
    await tx`update settlement_changes c set status='superseded',version=c.version+1 from settlement_runs r where r.id=c.run_id and r.session_id=${session} and c.status in ('pending','attention','reverted')
      and exists(select 1 from jsonb_array_elements_text(c.evidence) e join transcript_segments t on t.id::text=split_part(e,':',2) where t.recording_id=${id})`;
    await tx`delete from session_recordings where id=${id}`;
    return { removed: true as const };
  });
}
