/** Everything a session left behind, in the order it happened. Read once the session is over. */
import type { Sql } from "postgres";
import { readReceipt } from "@/lib/mechanics/dice";
import type { Capture } from "@/lib/world/model";

export type LogKind = "start" | "end" | "scene" | "beat" | "capture" | "mark" | "roll" | "recording" | "stopped" | "encounter";
export type LogRow = Readonly<{ id: string; /** Since the session started. */ at: number; kind: LogKind; /** What it says on its one line. */ text: string; /** What opening it adds: how the dice fell, or where a mark is in the recording. */ more?: string }>;

/** hh:mm:ss */
export const stamp = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return [s / 3600, s / 60 % 60, s % 60].map(n => String(Math.floor(n)).padStart(2, "0")).join(":"); };

/** What was written, marked and rolled. A capture reads as it was written at the table. */
export const captureRows = (captures: readonly Capture[]): LogRow[] => captures.map(c => {
  const row = { id: c.id as string, at: c.elapsedMs, text: c.body };
  if (c.kind === "roll") { const { result, how } = readReceipt(c.body); return { ...row, kind: "roll", text: result, ...(how ? { more: how } : {}) }; }
  if (c.kind === "mark") return { ...row, kind: "mark", ...(c.recordingOffsetMs === null ? {} : { more: `${stamp(c.recordingOffsetMs)} into the recording` }) };
  return { ...row, kind: "capture" };
});

/** At the same moment, the session opens first and closes last, and a scene comes before what happened in it. */
const RANK: Record<LogKind, number> = { start: 0, recording: 1, scene: 2, beat: 3, encounter: 4, mark: 5, capture: 5, roll: 5, stopped: 6, end: 7 };
export const inOrder = (rows: readonly LogRow[]): LogRow[] => rows.map((row, i) => ({ row, i })).sort((a, b) => a.row.at - b.row.at || RANK[a.row.kind] - RANK[b.row.kind] || a.i - b.i).map(({ row }) => row);

/** The rest of the evening: when it began and ended, when recording ran, and where the table went. */
export async function sessionTimes(sql: Sql, session: string): Promise<LogRow[]> {
  const [[times], recordings, beats, fights] = await Promise.all([
    sql<{ started_at: Date | null; ended_at: Date | null }[]>`select started_at,ended_at from sessions where id=${session}`,
    // One brought in afterwards was never running at the table.
    sql<{ id: string; started_at: Date; ended_at: Date | null }[]>`select id,started_at,ended_at from session_recordings where session_id=${session} and imported is null order by seq`,
    sql<{ id: string; body: string; scene: string | null; heading: boolean; reached_at: Date }[]>`select b.id,b.body,p.title as scene,b.story_source is not null as heading,b.reached_at from session_beats b left join session_scenes p on p.id=b.scene_id
      where b.session_id=${session} and b.reached_at is not null and b.lifecycle='active' order by b.reached_at,b.seq`,
    sql<{ id: string; created_at: Date }[]>`select id,created_at from session_encounters where session_id=${session} order by seq`
  ]);
  if (!times?.started_at) return [];
  const from = times.started_at.getTime(), at = (d: Date) => Math.max(0, d.getTime() - from), rows: LogRow[] = [{ id: "start", at: 0, kind: "start", text: "" }];
  for (const r of recordings) { rows.push({ id: `${r.id}/on`, at: at(r.started_at), kind: "recording", text: "" }); if (r.ended_at) rows.push({ id: `${r.id}/off`, at: at(r.ended_at), kind: "stopped", text: "" }); }
  const entered = new Set<string>();
  for (const b of beats) {
    if (b.scene && !entered.has(b.scene)) { entered.add(b.scene); rows.push({ id: `${b.id}/scene`, at: at(b.reached_at), kind: "scene", text: b.scene }); }
    if (!b.heading && b.body !== b.scene) rows.push({ id: b.id, at: at(b.reached_at), kind: "beat", text: b.body });
  }
  for (const f of fights) rows.push({ id: f.id, at: at(f.created_at), kind: "encounter", text: "" });
  if (times.ended_at) rows.push({ id: "end", at: at(times.ended_at), kind: "end", text: "" });
  return rows;
}
