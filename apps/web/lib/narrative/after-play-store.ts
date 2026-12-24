/**
 * After play, in the world's own database: one reading of the session, the
 * story changes it proposed, and what the GM did with each. Only the GM's own
 * actions reach `acceptChange`. A change is saved whole or not at all.
 */
import { notesFor } from "@/lib/librarian/notes";
import { randomUUID } from "node:crypto";
import type { Sql, TransactionSql } from "postgres";
import { finish, nameKey, partsOf, readPart, type Asking, type Evidence, type Found, type Known, type Met } from "@/lib/librarian/after-play";
import { BudgetError } from "@/lib/librarian/budget";
import { settleScene } from "@/lib/story/actions";
import { canvasOf, diff, readCanvas, type Canvas } from "@/lib/story/canvas";
import { prepareSceneIn } from "@/lib/story/prepare";
import { buildSketch } from "@/lib/story/sketch-store";
import { readStory, saveStoryIn, StoryRefused } from "@/lib/story/store";
import { richPlainText, richText, type EntityDocument } from "@/lib/world/entity-document";
import { asCaptureId, asCardId, asClaimId, asCompositionId, asWorldObjectId, type Capture, type WorldId } from "@/lib/world/model";
import { PostgresDeskRepository } from "@/lib/world/postgres-store";
import { relationshipCardinality, relationshipTypeFor } from "@/lib/world/relationship-types";
import type { WriteResult } from "@/lib/world/repository";
import { putOnDesk } from "@/lib/world/to-desk";
import { readReviews, saveReviewIn } from "./review-store";
import { reviewEntries, type Review } from "./session-review";
import { editChange, type AfterPlay, type BeatMatch, type ChangeStatus, type Mutation, type Path, type Quote, type StoryChange } from "./story-change";
import { readStoryItems, updateStoryItem, type StoryItem } from "./story-store";
import { importedTranscripts } from "./transcript-store";
import { readAgainstPlan, takeStep, untake, type PlanMark } from "@/lib/librarian/campaign/after";
import { campaignOf, runningCampaign, savePlanIn } from "@/lib/librarian/campaign/store";

type Part = { ids: string[]; state: "waiting" | "done" | "failed"; told: string };
type Run = { id: string; session_id: string; state: "reading" | "ready" | "failed" | "superseded"; parts: Part[]; recap: string; beats: BeatMatch[]; paths: Path[]; message: string | null; stalled: boolean };
type Row = Omit<StoryChange, "status"> & { run: string; position: number; applied: Applied | null; status: ChangeStatus | "superseded" };
/** What accepting a change wrote. */
type Applied = Readonly<{
  objects: readonly { id: string; document: number }[];
  claims: readonly { id: string; version: number }[];
  /** Standing facts these took the place of. */
  replaced: readonly { id: string; version: number }[];
  ended: readonly { id: string; version: number }[];
  /** The event, and the raw notes it now stands for. */
  event?: { id: string; covers: readonly string[] };
  scene?: { before: StoryItem; revision: number; covers?: readonly string[] };
  pressures: readonly { id: string; by: number }[];
  /** Where the plan was, a step at a time. */
  plan?: { campaign: string; marks: readonly PlanMark[] };
}>;

/** Why a change could not be saved, or taken back, in words for the GM. */
class Stuck extends Error {}
const wrote = <T,>(result: WriteResult<T>, otherwise: string): T => { if (result.state === "ok") return result.data; throw new Stuck(result.state === "refused" ? result.reason : otherwise); };

/* What there is to read, and what is already known */

async function evidenceOf(sql: Sql, world: WorldId, session: string): Promise<Evidence[]> {
  const [notes, passages] = await Promise.all([
    sql<{ id: string; body: string }[]>`select c.id,c.body from session_captures c join sessions s on s.id=c.session_id
      where s.world_id=${world} and s.id=${session} and c.kind in ('fragment','mark') and trim(c.body)<>'' order by c.seq`,
    sql<{ id: string; who: string; text: string }[]>`select 'voice:'||t.id||':'||(p.n-1)||':'||t.revision as id,p.line->>'speaker' as who,p.line->>'text' as text
      from transcript_segments t join session_recordings r on r.id=t.recording_id join sessions s on s.id=r.session_id
      cross join lateral jsonb_array_elements(t.passages) with ordinality p(line,n)
      where s.world_id=${world} and s.id=${session} order by r.started_at,r.seq,t.position_ms,p.n`
  ]);
  return [...notes.map(n => ({ id: n.id, said: `The GM's own note: ${n.body}` })), ...passages.map(p => ({ id: p.id, said: `${p.who}: ${p.text}` }))];
}

/** One reading's own order stands. What an earlier reading left behind goes in where its lines were said. */
function inTime<T extends { run: string; evidence: readonly string[] }>(rows: readonly T[], evidence: readonly Evidence[]): T[] {
  // A corrected line is still the same line.
  const line = (id: string) => id.startsWith("voice:") ? id.replace(/:\d+$/, "") : id, spot = new Map(evidence.map((e, i) => [line(e.id), i]));
  const middle = (row: T) => { const at = row.evidence.flatMap(id => id.startsWith("voice:") ? spot.get(line(id)) ?? [] : []).sort((a, b) => a - b); return at.length ? at[at.length >> 1]! : Infinity; };
  const latest = rows.at(-1)?.run, all = rows.filter(r => r.run === latest);
  for (const row of rows) if (row.run !== latest) { const at = middle(row), i = all.findIndex(r => middle(r) > at); all.splice(i < 0 ? all.length : i, 0, row); }
  return all;
}

async function quotesFor(sql: Sql, world: WorldId, session: string, ids: readonly string[]): Promise<Record<string, Quote>> {
  if (!ids.length) return {};
  const [notes, passages] = await Promise.all([
    sql<{ id: string; body: string }[]>`select c.id,c.body from session_captures c join sessions s on s.id=c.session_id where s.world_id=${world} and s.id=${session} and c.id::text=any(${ids as string[]}::text[])`,
    sql<{ id: string; who: string; text: string; at: string | null }[]>`
      select 'voice:'||t.id||':'||(p.n-1)||':'||v.revision as id,p.line->>'speaker' as who,p.line->>'text' as text,
        case when r.timed then to_char((t.position_ms/1000.0+(p.line->>'start')::numeric)*interval '1 second','HH24:MI:SS') end as at
      from transcript_segments t join session_recordings r on r.id=t.recording_id join sessions s on s.id=r.session_id
      cross join lateral (select t.revision,t.passages union all select revision,passages from transcript_versions where segment_id=t.id) v
      cross join lateral jsonb_array_elements(v.passages) with ordinality p(line,n)
      where s.world_id=${world} and s.id=${session} and 'voice:'||t.id||':'||(p.n-1)||':'||v.revision=any(${ids as string[]}::text[])`
  ]);
  return Object.fromEntries([...notes.map(n => [n.id, { who: "Your note", text: n.body }] as const), ...passages.map(({ id, who, text, at }) => [id, { who, text, ...(at ? { at } : {}) }] as const)]);
}

const MOST_THINGS = 90;
async function knownTo(sql: Sql, world: WorldId, session: string, evidence: readonly Evidence[]): Promise<Known> {
  const [rows, ties, { doc, sessions }, settled, campaign] = await Promise.all([
    sql<{ id: string; name: string; kind: string; document: EntityDocument | null; body: string | null; facts: { name: string; value: string }[] }[]>`
      select distinct on(o.id) o.id,trim(r.label) as name,r.kind,d.document,f.body,
        coalesce((select jsonb_agg(jsonb_build_object('name',c.claim_kind,'value',left(c.value,160)) order by c.recorded_at) from claims c where c.subject_id=o.id and c.lifecycle='active' and c.object_value is null),'[]') as facts
      from world_objects o join representations r on r.object_id=o.id left join entity_documents d on d.object_id=o.id left join fragments f on f.object_id=o.id
      where o.world_id=${world} and o.lifecycle='active' and r.lifecycle='active' and r.kind not in ('thread','event') and coalesce(trim(r.label),'')<>'' order by o.id,r.seq`,
    sql<{ claim: string; from: string; kind: string; to: string }[]>`select c.id as claim,c.subject_id as "from",c.claim_kind as kind,c.object_value as "to"
      from claims c join world_objects o on o.id=c.subject_id where o.world_id=${world} and c.lifecycle='active' and c.object_value is not null order by c.recorded_at`,
    readStory(sql, world, ""),
    sql<{ title: string }[]>`select c.title from settlement_changes c join settlement_runs r on r.id=c.run_id where r.session_id=${session} and c.status='settled' and not c.mutations @> '[{"do":"plan"}]' order by c.decided_at`,
    runningCampaign(sql, world)
  ]);
  // What a power in the plan does next is decided with the plan, not twice.
  const planned = new Set(Object.values(campaign?.made.pressures ?? {}));
  // Those the table spoke of first. A long world would otherwise crowd them out.
  const heard = evidence.map(e => e.said).join("\n").toLowerCase(), spoken = (name: string) => name.toLowerCase().split(/[^\p{L}\p{N}]+/u).some(word => word.length > 3 && heard.includes(word)) ? 1 : 0;
  const things = [...rows].sort((a, b) => spoken(b.name) - spoken(a.name)).slice(0, MOST_THINGS), here = new Map(things.map(t => [t.id, { id: t.id, name: t.name }]));
  const about = (row: (typeof rows)[number]) => {
    const block = row.document?.blocks.find(b => b.kind === "text" && b.role === "narrative");
    const said = (block?.kind === "text" ? richPlainText(block.content) : "").trim() || (row.body ?? "").trim();
    return said.replace(/\s+/g, " ").slice(0, 220);
  };
  const prepared = new Set(sessions.find(s => s.id === session)?.scenes ?? []);
  return {
    things: things.map(t => ({ ...here.get(t.id)!, kind: t.kind === "artifact" ? "thing" : t.kind, about: about(t), facts: t.facts.slice(0, 8) })),
    ties: ties.flatMap(t => { const from = here.get(t.from), to = here.get(t.to); return from && to ? [{ claim: t.claim, from, kind: t.kind, to }] : []; }).slice(0, 200),
    scenes: doc.story.scenes.filter(s => !s.record && !s.sheet && s.state !== "happened" && s.kind !== "gap").sort((a, b) => Number(prepared.has(b.id)) - Number(prepared.has(a.id))).slice(0, 60)
      .map(s => { const thread = doc.story.threads.find(t => t.id === s.thread && t.name); return { id: s.id, title: s.title, text: s.text.replace(/\s+/g, " ").slice(0, 240), prepared: prepared.has(s.id), ...(thread ? { thread: { id: thread.id, name: thread.name } } : {}) }; }),
    threads: doc.story.threads.filter(t => t.name).map(({ id, name }) => ({ id, name })),
    pressures: doc.story.pressures.filter(p => !planned.has(p.id)).map(({ id, name, next, filled, steps }) => ({ id, name, next, filled, steps })),
    settled: settled.map(s => s.title)
  };
}

/* Reading */

const runColumns = (sql: Sql | TransactionSql) => sql`id,session_id,state,parts,recap,beats,paths,message,state='reading' and moved_at<now()-interval '4 minutes' as stalled`;
const latestRun = async (sql: Sql | TransactionSql, world: WorldId, session: string) => (await sql<Run[]>`select ${runColumns(sql)} from settlement_runs where world_id=${world} and session_id=${session} and state<>'superseded' order by created_at desc limit 1`)[0];

/** Begin a reading, or pick up the parts of the last one that failed. */
export async function beginReading(sql: Sql, world: WorldId, session: string, again = false): Promise<{ run: string } | { problem: string }> {
  return sql.begin(async tx => {
    await tx`select id from worlds where id=${world} for update`;
    const [played] = await tx`select id from sessions where id=${session} and world_id=${world} and state='played'
      and (settlement_confirmed_at is not null or ended_at<=now()-interval '60 seconds') for update`;
    if (!played) return { problem: "Wait until the session’s undo period ends, then try again." };
    const last = await latestRun(tx, world, session);
    if (last?.state === "reading" && !last.stalled) return { problem: "The Librarian is already reading this session." };
    if (last && !again && (last.stalled || last.parts.some(p => p.state !== "done") || last.message)) {
      await tx`update settlement_runs set state='reading',message=null,moved_at=now(),parts=${tx.json(last.parts.map(p => p.state === "done" ? p : { ...p, state: "waiting" }))} where id=${last.id}`;
      return { run: last.id };
    }
    const evidence = await evidenceOf(tx as unknown as Sql, world, session);
    if (!evidence.length) return { problem: "There is nothing to read yet. Add a transcript, or write down what happened." };
    // What the GM has already decided stands. Only what was still waiting makes way for the new reading.
    await tx`update settlement_changes c set status='superseded',version=c.version+1 from settlement_runs r where r.id=c.run_id and r.session_id=${session} and c.status in ('pending','attention')`;
    await tx`update settlement_runs set state='superseded' where session_id=${session} and state<>'superseded'`;
    const id = randomUUID();
    await tx`insert into settlement_runs(id,world_id,session_id,state,parts) values(${id},${world},${session},'reading',${tx.json(partsOf(evidence).map(ids => ({ ids, state: "waiting", told: "" })))})`;
    return { run: id };
  });
}

const AT_ONCE = 3, ROOM = 1000;
/** Read what is left of a run. Each part is kept as it finishes, so one that fails takes nothing else with it. */
export async function read(sql: Sql, world: WorldId, run: string, asking: Asking): Promise<void> {
  asking = { ...asking, notes: await notesFor(world, { voiced: false }) };
  const [row] = await sql<Run[]>`select ${runColumns(sql)} from settlement_runs where id=${run} and world_id=${world} and state='reading'`;
  if (!row) return;
  let trouble: string | null = null;
  try {
    const session = row.session_id, evidence = new Map((await evidenceOf(sql, world, session)).map(e => [e.id, e])), known = await knownTo(sql, world, session, [...evidence.values()]);
    const met: Met = new Map();
    for (const { mutations } of await sql<{ mutations: Mutation[] }[]>`select c.mutations from settlement_changes c join settlement_runs r on r.id=c.run_id where r.session_id=${session} and (c.run_id=${run} or c.status='settled')`)
      for (const m of mutations) if (m.do === "new") met.set(nameKey(m.name), { object: m.object, kind: m.kind, name: m.name, summary: m.summary });
    const waiting = row.parts.flatMap((p, i) => p.state === "waiting" ? [i] : []);
    const next = async (): Promise<void> => {
      const i = waiting.shift();
      if (i === undefined) return;
      let told = "", changes: Found[] | null = null;
      try {
        const said = row.parts[i]!.ids.flatMap(id => evidence.get(id) ?? []);
        const answer = said.length ? await readPart(asking, known, said, met, { part: i + 1, of: row.parts.length }) : { told: "", changes: [] };
        const recorded = new Set(known.settled.map(nameKey));
        if (answer) ({ told, changes } = { ...answer, changes: answer.changes.filter(c => !recorded.has(nameKey(c.title))) });
      } catch (error) { if (error instanceof BudgetError) { trouble = error.message; waiting.length = 0; } }
      await sql.begin(async tx => {
        const [now] = await tx<{ parts: Part[] }[]>`select parts from settlement_runs where id=${run} and state='reading' for update`;
        if (!now) { waiting.length = 0; return; }
        const parts = now.parts.map((p, n): Part => n === i ? { ...p, state: changes ? "done" : "failed", told } : p);
        await tx`update settlement_runs set parts=${tx.json(parts)},moved_at=now() where id=${run}`;
        for (const [n, c] of (changes ?? []).entries()) await tx`insert into settlement_changes(id,run_id,position,title,detail,evidence,mutations)
          values(${randomUUID()},${run},${i * ROOM + n + 1},${c.title},${c.detail},${tx.json(c.evidence as string[])},${tx.json(c.mutations as never)})`;
      });
      return next();
    };
    await Promise.all(Array.from({ length: AT_ONCE }, next));
    const [now] = await sql<Run[]>`select ${runColumns(sql)} from settlement_runs where id=${run} and state='reading'`;
    if (!now) return;
    if (!now.parts.some(p => p.state === "done")) { await sql`update settlement_runs set state='failed',moved_at=now(),message=${trouble ?? "The Librarian couldn’t read this session. Try again in a moment."} where id=${run}`; return; }
    await onceEach(sql, run);
    const told = now.parts.flatMap(p => p.told ? [p.told] : []);
    if (!trouble) try { await conclude(sql, world, session, run, asking, known, now.parts); } catch (error) { trouble = error instanceof BudgetError ? error.message : "The recap and next paths couldn’t be written. Try again to add them."; }
    if (!trouble) try { await followPlan(sql, world, session, run, asking, told); } catch (error) { trouble = error instanceof BudgetError ? error.message : "The campaign plan couldn’t be brought up to date. Try again to add what changed in it."; }
    await sql`update settlement_runs set state='ready',moved_at=now(),message=${trouble} where id=${run} and state='reading'`;
  } catch {
    await sql`update settlement_runs set state='failed',moved_at=now(),message='The Librarian couldn’t read this session. Try again in a moment.' where id=${run} and state='reading'`;
  }
}

/** A planned scene happens once. The first change set in it settles it, and what else took place there stands as events of its own. */
async function onceEach(sql: Sql, run: string) {
  await sql.begin(async tx => {
    const rows = await tx<{ id: string; status: string; mutations: Mutation[] }[]>`select id,status,mutations from settlement_changes where run_id=${run} and status<>'superseded' order by position for update`, played = new Set<string>();
    for (const { id, status, mutations } of rows) {
      const scene = mutations.find(m => m.do === "scene");
      if (!scene) continue;
      if (played.has(scene.scene) && status === "pending") await tx`update settlement_changes set mutations=${tx.json(mutations.map(m => m === scene ? eventIn(scene) : m) as never)} where id=${id}`;
      else played.add(scene.scene);
    }
  });
}
const eventIn = ({ about, thread }: Extract<Mutation, { do: "scene" }>): Mutation => ({ do: "event", ...(about ? { about } : {}), ...(thread ? { thread } : {}) });

async function conclude(sql: Sql, world: WorldId, session: string, run: string, asking: Asking, known: Known, parts: readonly Part[]) {
  const [changes, beats] = await Promise.all([
    sql<(Found & { id: string; position: number })[]>`select id,position,title,detail,evidence,mutations from settlement_changes where run_id=${run} and status<>'superseded' and not mutations @> '[{"do":"plan"}]' order by position`,
    sql<{ id: string; body: string }[]>`select id,body from session_beats where session_id=${session} and lifecycle='active' order by position,id`
  ]);
  const rest = await finish(asking, known, parts.flatMap(p => p.told ? [p.told] : []), changes, beats);
  if (!rest) throw new Error("No conclusion");
  await sql.begin(async tx => {
    for (const { change, end } of rest.over) await tx`update settlement_changes set mutations=mutations||${tx.json([end] as never)} where id=${changes[change]!.id} and status='pending' and version=1`;
    for (const { change, end } of rest.over) changes[change] = { ...changes[change]!, mutations: [...changes[change]!.mutations, end] };
    // Two parts that saw the same event become one change, holding what both of them found. One part never reads an event twice.
    for (const group of rest.same) {
      const parts = new Set<number>(), [kept, ...more] = group.map(n => changes[n]!).filter(c => { const part = Math.floor((c.position - 1) / ROOM); return !parts.has(part) && parts.add(part); });
      if (!kept || !more.length) continue;
      const said = new Set(kept.mutations.map(m => JSON.stringify(m))), started = kept.mutations.some(m => m.do === "event" || m.do === "scene");
      const mutations = [...kept.mutations, ...more.flatMap(c => c.mutations).filter(m => !(started && (m.do === "event" || m.do === "scene")) && !said.has(JSON.stringify(m)) && said.add(JSON.stringify(m)))];
      const [open] = await tx`update settlement_changes set evidence=${tx.json([...new Set([...kept.evidence, ...more.flatMap(c => c.evidence)])].slice(0, 12))},mutations=${tx.json(mutations as never)} where id=${kept.id} and status='pending' and version=1 returning id`;
      if (open) await tx`update settlement_changes set status='superseded',version=version+1 where id=any(${more.map(c => c.id)}::uuid[]) and status='pending'`;
    }
    // Read again after a part failed: a path the GM already took stays theirs.
    const [now] = await tx<{ paths: Path[] }[]>`select paths from settlement_runs where id=${run} for update`;
    await tx`update settlement_runs set recap=${rest.recap},beats=${tx.json(rest.beats as never)},paths=${tx.json([...(now?.paths ?? []).filter(p => p.taken && p.taken !== "dismissed"), ...rest.paths] as never)},moved_at=now() where id=${run}`;
  });
}

/** What was played, held against the campaign's plan. Each step of it waits for the GM like any other change. */
async function followPlan(sql: Sql, world: WorldId, session: string, run: string, asking: Asking, told: readonly string[]) {
  const campaign = await runningCampaign(sql, world);
  if (!campaign?.plan || !campaign.size || campaign.stage !== "running") return;
  const [changes, decided] = await Promise.all([
    sql<Pick<Found, "title" | "evidence">[]>`select title,evidence from settlement_changes where run_id=${run} and status<>'superseded' and not mutations @> '[{"do":"plan"}]' order by position`,
    sql<{ mutations: Mutation[] }[]>`select c.mutations from settlement_changes c join settlement_runs r on r.id=c.run_id where r.session_id=${session} and c.status='settled' and c.mutations @> '[{"do":"plan"}]'`
  ]);
  if (!changes.length) return;
  const steps = await readAgainstPlan(asking, { campaign: campaign.id, size: campaign.size, plan: campaign.plan, decided: decided.flatMap(d => d.mutations.flatMap(m => m.do === "plan" ? [m.step] : [])) }, told, changes);
  if (!steps) throw new Error("No reading of the plan");
  await sql.begin(async tx => {
    // Read again after something failed: these take the place of the last ones still waiting.
    await tx`update settlement_changes set status='superseded',version=version+1 where run_id=${run} and status in ('pending','attention') and mutations @> '[{"do":"plan"}]'`;
    const [{ last } = { last: 0 }] = await tx<{ last: number }[]>`select coalesce(max(position),0)::int as last from settlement_changes where run_id=${run}`;
    for (const [n, c] of steps.entries()) await tx`insert into settlement_changes(id,run_id,position,title,detail,evidence,mutations)
      values(${randomUUID()},${run},${last + n + 1},${c.title},${c.detail},${tx.json(c.evidence as string[])},${tx.json(c.mutations as never)})`;
  });
}

/* Seeing */

const changeColumns = (sql: Sql | TransactionSql) => sql`c.id,c.run_id as run,c.position,c.title,c.detail,c.reason,c.evidence,c.mutations,c.status,c.applied,c.version`;
export async function afterPlay(sql: Sql, world: WorldId, session: string, able: boolean): Promise<AfterPlay> {
  const [run, evidence, transcripts] = await Promise.all([latestRun(sql, world, session), evidenceOf(sql, world, session), importedTranscripts(sql, world, session)]);
  const rows = run ? inTime(await sql<Row[]>`select ${changeColumns(sql)} from settlement_changes c join settlement_runs r on r.id=c.run_id where r.session_id=${session} and r.world_id=${world}
    and (c.status='settled' or (c.run_id=${run.id} and c.status<>'superseded')) order by r.created_at,c.position`, evidence) : [];
  const seen = new Set(run?.parts.flatMap(p => p.ids)), parts = run?.parts ?? [], beats = run?.beats ?? [];
  return {
    state: !run ? "none" : run.stalled ? "failed" : run.state as AfterPlay["state"], ...(run ? { run: run.id } : {}),
    parts: { total: parts.length, done: parts.filter(p => p.state === "done").length, failed: run?.state === "reading" && !run.stalled ? 0 : parts.filter(p => p.state !== "done").length },
    ...(run?.stalled ? { message: "Reading stopped before it finished." } : run?.message ? { message: run.message } : {}),
    recap: run?.recap ?? "", beats, paths: run?.paths ?? [],
    changes: rows.map(({ id, version, status, title, detail, reason, evidence, mutations, applied }) => ({ id, version, status: status as ChangeStatus, title, detail, ...(reason ? { reason } : {}), evidence, mutations, ...(applied?.event ? { wrote: [applied.event.id, ...applied.event.covers] } : applied?.scene?.covers?.length ? { wrote: applied.scene.covers } : {}) })),
    quotes: await quotesFor(sql, world, session, [...new Set([...rows.flatMap(r => r.evidence), ...beats.flatMap(b => b.evidence)])]),
    offDesk: await offDesk(sql, world, session), transcripts, unread: run ? evidence.filter(e => !seen.has(e.id)).length : evidence.length, able
  };
}

/** What this session's accepted changes made and the Desk doesn't hold, places first so that people can stand beside them. */
const offDesk = (sql: Sql | TransactionSql, world: WorldId, session: string) => sql<{ id: string; name: string }[]>`
  select o.id,trim(r.label) as name from world_objects o join lateral (select label,kind from representations where object_id=o.id and lifecycle='active' order by seq limit 1) r on true
  where o.world_id=${world} and o.lifecycle='active' and o.id::text in (select x->>'id' from settlement_changes c join settlement_runs s on s.id=c.run_id cross join lateral jsonb_array_elements(c.applied->'objects') x where s.session_id=${session} and s.world_id=${world} and c.status='settled')
    and not exists(select 1 from composition_items i join compositions d on d.id=i.composition_id where d.world_id=${world} and d.kind='desk' and i.object_id=o.id and i.lifecycle='active')
  order by r.kind<>'place',r.label`;

/** Put them on the Desk, each beside something there that it is tied to. */
export async function toDesk(sql: Sql, world: WorldId, session: string): Promise<Decided> {
  return decide(() => sql.begin(async tx => {
    await tx`select id from worlds where id=${world} for update`;
    const wanted = await offDesk(tx, world, session);
    if (!await putOnDesk(tx, world, wanted.map(w => w.id))) throw new Stuck("The Desk changed while these were being added. Try again.");
  }));
}

/* Deciding */

async function lockChange(tx: TransactionSql, world: WorldId, session: string, id: string, version: number) {
  // Every write to a world's story waits its turn on the world itself.
  await tx`select id from worlds where id=${world} for update`;
  const [row] = await tx<Row[]>`select ${changeColumns(tx)} from settlement_changes c join settlement_runs r on r.id=c.run_id where c.id=${id} and r.session_id=${session} and r.world_id=${world} for update of c`;
  if (!row || row.status === "superseded") throw new Stuck("This change was replaced by a newer reading.");
  if (row.version !== version) throw new Stuck("This change was decided in another tab. It has been read again.");
  return row;
}

export type Decided = { ok: true } | { problem: string };
const decide = async (work: () => Promise<unknown>): Promise<Decided> => { try { await work(); return { ok: true }; } catch (error) { if (error instanceof Stuck) return { problem: error.message }; throw error; } };

/** The GM's decision that this happened. */
export async function acceptChange(sql: Sql, world: WorldId, session: string, id: string, version: number, ink: boolean): Promise<Decided> {
  const saved = await decide(() => sql.begin(async tx => {
    const row = await lockChange(tx, world, session, id, version);
    if (row.status === "settled") throw new Stuck("This is already in the story.");
    const applied = await apply(tx, world, session, row, ink);
    await tx`update settlement_changes set status='settled',applied=${tx.json(applied as never)},reason=null,version=version+1,decided_at=now() where id=${id}`;
  }));
  // Nothing was written. Keep the reason with the change so it can be seen, edited and tried again.
  if ("problem" in saved) await sql`update settlement_changes set status='attention',reason=${saved.problem},version=version+1 where id=${id} and version=${version} and status in ('pending','attention','reverted','declined')`;
  return saved;
}

export async function acceptAll(sql: Sql, world: WorldId, session: string, ink: boolean): Promise<{ saved: number; left: number }> {
  const rows = await sql<{ id: string; version: number }[]>`select c.id,c.version from settlement_changes c join settlement_runs r on r.id=c.run_id where r.session_id=${session} and r.world_id=${world} and c.status='pending' order by c.position`;
  let saved = 0;
  for (const { id, version } of rows) if ("ok" in await acceptChange(sql, world, session, id, version, ink)) saved++;
  return { saved, left: rows.length - saved };
}

async function apply(tx: TransactionSql, world: WorldId, session: string, change: Row, ink: boolean): Promise<Applied> {
  const repo = PostgresDeskRepository.within(tx), [played] = await tx<{ number: number }[]>`select number from sessions where id=${session}`, when = `Session ${played!.number}`;
  const objects: Applied["objects"][number][] = [], claims: Applied["claims"][number][] = [], replaced: Applied["replaced"][number][] = [], ended: Applied["ended"][number][] = [], pressures: Applied["pressures"][number][] = [];
  const event = change.mutations.find(m => m.do === "event"), scene = change.mutations.find(m => m.do === "scene");

  for (const m of change.mutations) if (m.do === "new") {
    const [there] = await tx<{ lifecycle: string }[]>`select lifecycle from world_objects where id=${m.object} and world_id=${world} for update`;
    if (there?.lifecycle === "active") continue;
    if (there) await tx`update world_objects set lifecycle='active',version=version+1 where id=${m.object}`;
    const made = wrote(await repo.createEntity({ worldId: world, objectId: asWorldObjectId(m.object), kind: m.kind, label: m.name }), `${m.name} couldn’t be made.`);
    await tx`update representations set label=${m.name},version=version+1 where object_id=${m.object} and lifecycle='active' and label is distinct from ${m.name}`;
    const document = { ...made.document, blocks: made.document.blocks.map(b => b.kind === "text" && b.role === "narrative" ? { ...b, content: richText(m.summary) } : b) };
    const written = m.summary ? wrote(await repo.saveEntityDocument({ worldId: world, objectId: made.objectId, author: "librarian", observedVersion: made.document.version, document }), `${m.name} couldn’t be written.`) : made;
    if (ink) wrote(await repo.settleTruth({ objectId: made.objectId, maturity: "ink", claims: [], author: "gm" }), `${m.name} couldn’t be set in ink.`);
    objects.push({ id: m.object, document: written.document.version });
  }

  const end = async (id: string) => {
    wrote(await repo.endRelationship({ claimId: asClaimId(id), ended: { label: when } }), "A tie this ends has been removed since.");
    ended.push({ id, version: (await tx<{ version: number }[]>`select version from claims where id=${id}`)[0]!.version });
  };
  for (const m of change.mutations) if (m.do === "end") {
    const [claim] = await tx<{ lifecycle: string }[]>`select c.lifecycle from claims c join world_objects o on o.id=c.subject_id where c.id=${m.claim} and o.world_id=${world}`;
    if (!claim || claim.lifecycle === "archived") throw new Stuck(`“${m.from} ${m.kind} ${m.to}” has been removed or reworded since. Edit this change to leave that part out.`);
    if (claim.lifecycle === "active") await end(m.claim);
  }
  for (const m of change.mutations) if (m.do === "tie" || m.do === "fact") {
    const subject = m.do === "tie" ? m.from : m.of, other = m.do === "tie" ? m.to : null, kind = m.do === "tie" ? m.kind : m.name, type = relationshipTypeFor(kind);
    const names = (await tx<{ id: string; label: string | null }[]>`select distinct on(o.id) o.id,r.label from world_objects o left join representations r on r.object_id=o.id and r.lifecycle='active' where o.world_id=${world} and o.lifecycle='active' and o.id=any(${[subject.id, ...(other ? [other.id] : [])]}::uuid[]) order by o.id,r.seq`);
    for (const need of [subject, ...(other ? [other] : [])]) if (!names.some(n => n.id === need.id)) throw new Stuck(`${need.name} is no longer in the world.`);
    const alike = type ? [type.key, type.label] : [kind.toLowerCase()];
    const standing = await tx<{ id: string; version: number; claim_kind: string; value: string; other: string | null }[]>`select id,version,claim_kind,value,object_value as other from claims
      where subject_id=${subject.id} and lifecycle='active' and story_order is null and lower(claim_kind)=any(${alike}::text[]) for update`;
    if (standing.some(s => other ? s.other === other.id : m.do === "fact" && !s.other && s.value === m.value)) continue;
    // Where someone was, or whom they served, stays on the record as something that ended.
    if (relationshipCardinality(kind) === "one" && type) for (const s of standing) if (s.other) await end(s.id);
    const plain = standing.filter(s => !s.other), claimId = asClaimId(randomUUID());
    const made = wrote(await repo.setClaim({ subjectId: asWorldObjectId(subject.id), claimId, claimKind: other ? kind : plain[0]?.claim_kind ?? kind, value: m.do === "tie" ? names.find(n => n.id === m.to.id)?.label?.trim() || m.to.name : m.value,
      objectValue: other ? asWorldObjectId(other.id) : null, author: "librarian" }), `What changed about ${subject.name} couldn’t be saved.`);
    replaced.push(...await tx<{ id: string; version: number }[]>`select id,version from claims where id=any(${plain.map(s => s.id)}::uuid[]) and lifecycle='archived'`);
    let version = made.version;
    if (ink) version = wrote(await repo.settleTruth({ objectId: asWorldObjectId(subject.id), maturity: null, claims: [{ claimId, truth: "ink", observedVersion: version }], author: "gm" }), `What changed about ${subject.name} couldn’t be set in ink.`).claims[0]!.version;
    claims.push({ id: claimId, version });
  }

  let planned: Applied["plan"];
  for (const m of change.mutations) if (m.do === "plan") {
    const campaign = await campaignOf(tx, world, { id: m.campaign });
    if (!campaign?.plan) throw new Stuck("The campaign plan is no longer here.");
    const taken = takeStep(campaign.plan, m.step);
    if ("stuck" in taken) throw new Stuck(taken.stuck);
    const saved = await savePlanIn(tx, world, campaign.id, campaign.revision, taken.plan);
    if ("refused" in saved) throw new Stuck(saved.refused);
    planned = { campaign: campaign.id, marks: [...planned?.marks ?? [], taken.mark] };
  }

  let happened: Applied["event"], settled: Applied["scene"];
  if (event) happened = await record(tx, world, session, change, event.about?.id);
  if (scene) {
    const { doc, revisions, canvasRevision } = await readStory(tx as unknown as Sql, world, ""), before = (await readStoryItems(tx as unknown as Sql, world)).find(i => i.id === scene.scene), now = doc.story.scenes.find(s => s.id === scene.scene);
    if (!now) throw new Stuck(`“${scene.title}” is no longer on the Story canvas.`);
    if (now.state === "happened") throw new Stuck(`“${scene.title}” has already happened. Edit this change to leave that part out.`);
    // The account replaces the plan, which is kept beneath it.
    const patch = diff(doc, settleScene(doc, scene.scene, played!.number, { title: now.title, text: [change.title, scene.instead].filter(Boolean).join(" ") }), revisions, canvasRevision);
    const saved = patch && await tx.savepoint(sp => saveStoryIn(sp, world, { ...patch, canvas: undefined })).catch(error => { if (error instanceof StoryRefused) throw new Stuck(error.message); throw error; });
    if (!saved || !("saved" in saved)) throw new Stuck(`“${scene.title}” changed while this was being saved. Try again.`);
    settled = { before: before ?? (await readStoryItems(tx as unknown as Sql, world)).find(i => i.id === scene.scene)!, revision: saved.revisions[scene.scene]!, covers: await answered(tx, world, session, change) };
  }
  const moved = change.mutations.filter(m => m.do === "pressure");
  if (moved.length || happened && event?.thread) await redraw(tx, world, canvas => ({
    ...canvas, ...(happened && event?.thread ? { on: { ...canvas.on, [happened.id]: event.thread.id } } : {}),
    pressures: canvas.pressures.map(p => { const m = moved.find(x => x.pressure === p.id); if (!m) return p; const filled = Math.min(p.steps, Math.max(0, p.filled + m.by)); pressures.push({ id: p.id, by: filled - p.filled }); return { ...p, filled }; })
  }));
  return { objects, claims, replaced, ended, pressures, ...(happened ? { event: happened } : {}), ...(settled ? { scene: settled } : {}), ...(planned ? { plan: planned } : {}) };
}

/** Change how the canvas reads without disturbing where anything is. */
async function redraw(tx: TransactionSql, world: WorldId, change: (canvas: Canvas) => Canvas) {
  const [row] = await tx<{ revision: number; canvas: unknown }[]>`select revision,canvas from story_canvas where world_id=${world} for update`;
  const canvas = change(row ? readCanvas(row.canvas) : canvasOf((await readStory(tx as unknown as Sql, world, "")).doc));
  await tx`insert into story_canvas(world_id,revision,canvas) values(${world},${(row?.revision ?? 0) + 1},${tx.json(canvas as never)}) on conflict(world_id) do update set revision=excluded.revision,canvas=excluded.canvas,updated_at=now()`;
}

/** The session's review as it stands, whole, with every note accounted for. */
export async function reviewOf(sql: Sql | TransactionSql, world: WorldId, session: string): Promise<Review> {
  const scoped = sql as unknown as Sql, reviews = await readReviews(scoped, world), mine = reviews.find(r => r.sessionId === session);
  const notes = await sql<{ id: string; body: string; kind: Capture["kind"] }[]>`select id,body,kind from session_captures where session_id=${session} order by seq desc`;
  const [{ number, latest } = { number: 0, latest: 0 }] = await sql<{ number: number; latest: number }[]>`select number,coalesce((select max(story_order) from story_items where world_id=${world} and state='established'),0)::int as latest from sessions where id=${session}`;
  const start = Math.max(latest, 0, ...reviews.filter(r => r.sessionId !== session).flatMap(r => r.entries.filter(e => e.decision === "accepted").map(e => e.order)));
  return { sessionId: session, number, revision: mine?.revision ?? 0, recap: mine?.recap ?? "", entries: reviewEntries(notes.map(n => ({ ...n, id: asCaptureId(n.id) }) as Capture), mine?.entries ?? [], start) };
}

/** The notes a played scene was told from stop asking too. */
async function answered(tx: TransactionSql, world: WorldId, session: string, change: Row): Promise<string[]> {
  const review = await reviewOf(tx, world, session), covers = review.entries.filter(e => change.evidence.includes(e.id) && e.decision === "pending").map(e => e.id);
  if (covers.length) await saveNotes(tx, world, session, review, e => covers.includes(e.id) ? { ...e, decision: "declined" } : e);
  return covers;
}
async function saveNotes(tx: TransactionSql, world: WorldId, session: string, review: Review, change: (entry: Review["entries"][number]) => Review["entries"][number]) {
  const saved = await saveReviewIn(tx, world, session, review.revision, review.entries.map(change), review.recap ?? "");
  if ("error" in saved) throw new Stuck(saved.error);
}

async function record(tx: TransactionSql, world: WorldId, session: string, change: Row, about?: string): Promise<{ id: string; covers: string[] }> {
  const review = await reviewOf(tx, world, session), id = `gm-${randomUUID()}`, cited = new Set(change.evidence);
  // The notes this account was written from are answered by it, so they stop asking.
  const covers = review.entries.filter(e => cited.has(e.id) && e.decision === "pending").map(e => e.id);
  const told = inTime(await tx<{ id: string; run: string; evidence: string[]; event: string | null }[]>`select c.id,c.run_id as run,c.evidence,case when c.status='settled' then coalesce(c.applied->'event'->>'id',c.applied->'scene'->'before'->>'id') end as event from settlement_changes c join settlement_runs r on r.id=c.run_id where r.session_id=${session} and (c.status='settled' or c.id=${change.id}) order by r.created_at,c.position`, await evidenceOf(tx as unknown as Sql, world, session));
  const [known] = about ? await tx`select id from world_objects where id=${about} and world_id=${world} and lifecycle='active'` : [];
  // Accepted in any order, events still stand in the order they happened.
  const placed = await tx<{ id: string; order: number }[]>`select id,story_order as order from story_items where world_id=${world} and state='established' and story_order is not null`;
  const orders = new Map([...placed, ...review.entries].map(e => [e.id, e.order])), mine = told.findIndex(c => c.id === change.id), at = (rows: readonly { event: string | null }[]) => rows.flatMap(c => c.event && orders.has(c.event) ? [orders.get(c.event)!] : []);
  const earlier = at(told.slice(0, mine)), later = new Set(told.slice(mine + 1).flatMap(c => c.event ? [c.event] : [])), next = at(told.slice(mine + 1)), accepted = review.entries.filter(e => e.decision === "accepted").map(e => e.order);
  const order = earlier.length ? Math.max(...earlier) + 1 : next.length ? Math.min(...next) : covers.length ? Math.min(...covers.map(c => orders.get(c)!)) : accepted.length ? Math.max(...accepted) + 1 : await firstOrder(tx, world, session);
  const shift = next.length ? Math.max(0, order + 1 - Math.min(...next)) : 0;
  const entries = [...review.entries.map(e => covers.includes(e.id) ? { ...e, decision: "declined" as const } : shift && later.has(e.id) ? { ...e, order: e.order + shift } : e),
    { id, title: change.title, order, evidence: [...change.evidence], ...(known ? { subjectId: about! } : {}), decision: "accepted" as const }];
  const saved = await saveReviewIn(tx, world, session, review.revision, entries, review.recap ?? "");
  if ("error" in saved) throw new Stuck(saved.error);
  return { id, covers };
}
async function firstOrder(tx: TransactionSql, world: WorldId, session: string) {
  const [items] = await tx<{ latest: number }[]>`select coalesce(max(story_order),0)::int as latest from story_items where world_id=${world} and state='established'`;
  return Math.max(items!.latest, ...(await readReviews(tx as unknown as Sql, world)).filter(r => r.sessionId !== session).flatMap(r => r.entries.filter(e => e.decision === "accepted").map(e => e.order))) + 1;
}

/** Take a change back out, exactly. Anything built on it since stops this, and is named. */
export async function revertChange(sql: Sql, world: WorldId, session: string, id: string, version: number): Promise<Decided> {
  return decide(() => sql.begin(async tx => {
    const { status, applied, title } = await lockChange(tx, world, session, id, version);
    if (status !== "settled" || !applied) throw new Stuck("This isn’t in the story.");
    const repo = PostgresDeskRepository.within(tx), scoped = tx as unknown as Sql;
    if (applied.scene) {
      const { before, revision } = applied.scene, now = (await readStoryItems(scoped, world)).find(i => i.id === before.id);
      if (!now || now.revision !== revision) throw new Stuck(`“${before.title}” has been changed on the Story canvas since. Nothing was reverted.`);
      if (!await updateStoryItem(scoped, world, before.id, revision, before)) throw new Stuck("The story changed while this was being reverted. Try again.");
      const covers = applied.scene.covers ?? [];
      if (covers.length) await saveNotes(tx, world, session, await reviewOf(tx, world, session), e => covers.includes(e.id) && e.decision === "declined" ? { ...e, decision: "pending" } : e);
    }
    if (applied.event) {
      const { id: event, covers } = applied.event;
      const [cited] = await tx`select 1 from (select distinct on(b.beat_id) b.evidence from beat_reviews b join session_beats s on s.id=b.beat_id where s.session_id=${session} order by b.beat_id,b.revision desc) b,jsonb_array_elements_text(b.evidence) e where split_part(e,':',3)=${event}`;
      if (cited) throw new Stuck("A prepared beat’s outcome cites this event. Change that decision first.");
      const review = await reviewOf(tx, world, session);
      const saved = await saveReviewIn(tx, world, session, review.revision, review.entries.filter(e => e.id !== event).map(e => covers.includes(e.id) && e.decision === "declined" ? { ...e, decision: "pending" } : e), review.recap ?? "");
      if ("error" in saved) throw new Stuck(saved.error);
    }
    const claims = applied.claims.map(c => c.id), objects = applied.objects.map(o => o.id);
    const touched = await tx`select id from claims where (id=any(${claims}::uuid[]) or id=any(${applied.ended.map(c => c.id)}::uuid[]) or id=any(${applied.replaced.map(c => c.id)}::uuid[])) for update`;
    const versions = new Map((await tx<{ id: string; version: number }[]>`select id,version from claims where id=any(${touched.map(c => c.id)}::uuid[])`).map(c => [c.id, c.version]));
    if ([...applied.claims, ...applied.ended, ...applied.replaced].some(c => versions.get(c.id) !== c.version)) throw new Stuck("Something this recorded has been changed since. Nothing was reverted.");
    if (claims.length) await tx`update claims set lifecycle='archived',version=version+1 where id=any(${claims}::uuid[])`;
    if (applied.replaced.length) await tx`update claims set lifecycle='active',version=version+1 where id=any(${applied.replaced.map(c => c.id)}::uuid[])`;
    for (const c of applied.ended) wrote(await repo.endRelationship({ claimId: asClaimId(c.id), observedVersion: c.version, ended: null }), "A tie this ended has been changed since. Nothing was reverted.");
    if (objects.length) {
      const [used] = await tx<{ label: string }[]>`select coalesce(r.label,'Someone new') as label from world_objects o join representations r on r.object_id=o.id and r.lifecycle='active' left join entity_documents d on d.object_id=o.id where o.id=any(${objects}::uuid[])
        and (exists(select 1 from claims c where c.lifecycle in ('active','ended') and (c.subject_id=o.id or c.object_value=o.id))
          or exists(select 1 from composition_items i where i.object_id=o.id and i.lifecycle='active' and i.version>1) or exists(select 1 from session_beat_refs b where b.object_id=o.id)
          or exists(select 1 from story_items i where i.world_id=${world} and i.state<>'retired' and i.metadata->'participants' ? o.id::text)
          or d.version<>(select (x->>'document')::int from jsonb_array_elements(${tx.json(applied.objects as never)}::jsonb) x where x->>'id'=o.id::text)) limit 1`;
      if (used) throw new Stuck(`${used.label} is used elsewhere now, so “${title}” stays. Nothing was reverted.`);
      // A card nobody has touched since it was put down goes with what it shows.
      await tx`update composition_items set lifecycle='archived',version=version+1 where object_id=any(${objects}::uuid[]) and lifecycle='active'`;
      await tx`update world_objects set lifecycle='archived',version=version+1 where id=any(${objects}::uuid[])`;
    }
    if (applied.plan) {
      const campaign = await campaignOf(tx, world, { id: applied.plan.campaign }), back = campaign?.plan && untake(campaign.plan, applied.plan.marks);
      if (!campaign || !back) throw new Stuck("This part of the plan has been changed since. Nothing was reverted.");
      const saved = await savePlanIn(tx, world, campaign.id, campaign.revision, back);
      if ("refused" in saved) throw new Stuck(saved.refused);
    }
    if (applied.pressures.some(p => p.by)) await redraw(tx, world, canvas => ({ ...canvas, pressures: canvas.pressures.map(p => { const by = applied.pressures.find(x => x.id === p.id)?.by ?? 0; return { ...p, filled: Math.min(p.steps, Math.max(0, p.filled - by)) }; }) }));
    await tx`update settlement_changes set status='reverted',applied=null,reason=null,version=version+1,decided_at=now() where id=${id}`;
  }));
}

/** Set a change aside, or put one set aside back to be decided. */
export async function setAside(sql: Sql, world: WorldId, session: string, id: string, version: number, aside: boolean): Promise<Decided> {
  return decide(() => sql.begin(async tx => {
    const row = await lockChange(tx, world, session, id, version);
    if (row.status === "settled") throw new Stuck("This is in the story. Revert it instead.");
    await tx`update settlement_changes set status=${aside ? "declined" : "pending"},reason=null,version=version+1,decided_at=now() where id=${id}`;
  }));
}

export async function rewordChange(sql: Sql, world: WorldId, session: string, id: string, version: number, input: unknown): Promise<Decided> {
  return decide(() => sql.begin(async tx => {
    const row = await lockChange(tx, world, session, id, version);
    if (row.status === "settled") throw new Stuck("This is in the story. Revert it before changing it.");
    const next = editChange(row, input);
    if (!next) throw new Stuck("Keep at least one part, and say what happened.");
    await tx`update settlement_changes set title=${next.title},mutations=${tx.json(next.mutations as never)},status='pending',reason=null,version=version+1 where id=${id}`;
    // Someone new is one person, whichever change names them.
    const news = new Map(next.mutations.flatMap(m => m.do === "new" ? [[m.object, m] as const] : []));
    if (news.size) for (const other of await tx<Row[]>`select ${changeColumns(tx)} from settlement_changes c where c.run_id=${row.run} and c.id<>${id} and c.status in ('pending','attention','declined','reverted') for update`) {
      const named = <T extends { id: string; name: string }>(n: T): T => news.has(n.id) ? { ...n, name: news.get(n.id)!.name } : n;
      const mutations = other.mutations.map((m): Mutation => m.do === "new" ? news.get(m.object) ?? m : m.do === "tie" ? { ...m, from: named(m.from), to: named(m.to) } : m.do === "fact" ? { ...m, of: named(m.of) } : m.do === "event" && m.about ? { ...m, about: named(m.about) } : m);
      if (JSON.stringify(mutations) !== JSON.stringify(other.mutations)) await tx`update settlement_changes set mutations=${tx.json(mutations as never)} where id=${other.id}`;
    }
  }));
}

/* What next */

/** Put a path on the Story canvas as something that could happen, or straight into the next session. */
export async function takePath(sql: Sql, world: WorldId, session: string, id: string, to: unknown): Promise<Decided> {
  if (to !== "story" && to !== "session" && to !== "dismissed" && to !== "back") return { problem: "That path can’t go there." };
  return decide(() => sql.begin(async tx => {
    await tx`select id from worlds where id=${world} for update`;
    const run = await latestRun(tx, world, session), scoped = tx as unknown as Sql;
    if (run) await tx`select id from settlement_runs where id=${run.id} for update`;
    const path = run?.paths.find(p => p.id === id);
    if (!run || !path) throw new Stuck("This path was replaced by a newer reading.");
    if (path.taken === "session" || path.taken === "story" && to !== "session") throw new Stuck("This path is already in your story.");
    let next: Path = { ...path, taken: to === "back" ? undefined : to };
    if (to === "story" || to === "session") {
      const state = to === "session" ? "planned" as const : "possible" as const, there = (await readStoryItems(scoped, world)).find(i => i.id === id && i.state !== "retired");
      if (there) { if (state === "planned" && there.state === "possible") await updateStoryItem(scoped, world, id, there.revision, { ...there, state }); }
      else {
        // The next session begins where this one ended, whichever moment gave rise to the path.
        const { doc } = await readStory(scoped, world, ""), { number } = await reviewOf(tx, world, session), orders = new Map((await readStoryItems(scoped, world)).map(i => [i.id, i.storyOrder]));
        const when = (s: { id: string; order?: number }) => s.order ?? orders.get(s.id) ?? 0, after = doc.story.scenes.filter(s => s.state === "happened" && s.session === number).sort((a, b) => when(b) - when(a))[0]?.id;
        const built = await buildSketch(tx, world, { title: path.title, scenes: [{ scene: { id, kind: "scene", title: path.title, text: path.text, state, maker: "librarian", beats: [], entities: path.with.map(w => ({ entityId: w.id })), ...(path.thread ? { thread: path.thread } : {}) }, into: after ? [{ from: after }] : [], onto: [] }] });
        if ("refused" in built) throw new Stuck(built.refused);
      }
      if (to === "session") {
        const ready = await prepareSceneIn(tx, world, id);
        if ("problem" in ready) throw new Stuck(ready.problem);
        const [named] = await tx<{ title: string }[]>`select title from sessions where id=${ready.sessionId}`;
        next = { ...next, session: { id: ready.sessionId, name: named!.title } };
      }
    }
    await tx`update settlement_runs set paths=${tx.json(run.paths.map(p => p.id === id ? next : p) as never)} where id=${run.id}`;
  }));
}
