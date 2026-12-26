/** The Story canvas in the world's own database. Only the GM's own save reaches `saveStory`; the Librarian has its tools. */
import type { Sql, TransactionSql } from "postgres";
import { refreshPlannedLinks } from "@/lib/narrative/prepared-links";
import { readReviews } from "@/lib/narrative/review-store";
import { createStoryItem, readStoryItems, updateStoryItem, type StoryItem } from "@/lib/narrative/story-store";
import { readThreads } from "@/lib/narrative/thread-store";
import type { StoryBeat } from "@/lib/narrative/model";
import { asWorldObjectId, type WorldId } from "@/lib/world/model";
import { safeMediaUrl } from "@/lib/world/object-presentation";
import { PostgresDeskRepository } from "@/lib/world/postgres-store";
import { arrange } from "./arrange";
import { worldEvents } from "./events";
import { loops, readAsideBeats, readBeats, readCanvas, readKept, readEntityLinks, readImage, readPiece, readWas, readWays, roomsIn, withIds, UUID, type Canvas, type Patch } from "./canvas";
import type { ThreadTies } from "./threads";
import { holds, isStanding, THREAD_COLOURS, threadsOf, type AsideScene, type Entity, type EntityKind, type Link, type Scene, type StoryDoc, type StorySession, type Thread } from "./model";

export type OpenStory = Readonly<{
  doc: StoryDoc;
  entities: readonly Entity[];
  sessions: readonly StorySession[];
  /** What each scene was at when it was read, so a save never overwrites something newer. */
  revisions: Readonly<Record<string, number>>;
  canvasRevision: number;
  /** What each thread is linked to in the world, whether or not a scene has used it yet. */
  ties?: ThreadTies;
}>;
export type Saved = { saved: true; revisions: Record<string, number>; canvasRevision: number } | { stale: true } | { refused: string };

const KIND: Record<string, EntityKind> = { character: "person", place: "place", faction: "faction", artifact: "thing", source: "clue", note: "clue" };
export { WORLD_KIND } from "./model";

const strings = (v: unknown) => Array.isArray(v) ? v.filter((id): id is string => typeof id === "string") : [];

/** A settled account is one passage. The first sentence is its name when it is short enough to be one. */
export function nameAccount(account: string): { title: string; text: string } {
  const text = account.trim();
  if (text.length <= 90 && !text.includes("\n")) return { title: text, text: "" };
  const [first = ""] = text.split(/(?<=[.!?])\s|\n/);
  if (first.length <= 90) return { title: first, text: text.slice(first.length).trim() };
  const cut = text.slice(0, 70), end = cut.lastIndexOf(" ");
  return { title: `${cut.slice(0, end > 30 ? end : 70)}…`, text };
}

/** Events the world already holds. `placed` ones have a place in story time. `loose` ones wait on the shelf until the GM finds them one. */
export type WorldEvents = Readonly<{ placed: readonly StoryBeat[]; loose: readonly LooseEvent[] }>;
export type LooseEvent = Readonly<{ id: string; title: string; settled: boolean; threadIds: readonly string[]; with: readonly string[]; /** What happened, when the event has a name of its own. */ text?: string }>;

/** Events left out of `events` would lose their places at the next save, so without any the world's own are read. */
export async function readStory(sql: Sql, world: WorldId, name: string, events?: WorldEvents): Promise<OpenStory> {
  const { placed, loose } = events ?? await worldEvents(sql, world);
  const [items, named, reviews, rows, lines, things, sessions, tied] = await Promise.all([
    readStoryItems(sql, world), readThreads(sql, world), readReviews(sql, world),
    sql<{ revision: number; canvas: unknown }[]>`select revision,canvas from story_canvas where world_id=${world}`,
    sql<{ from: string; to: string; metadata: { way?: string; beats?: unknown; condition?: string; standing?: string } }[]>`
      select from_item_id as "from",to_item_id as "to",metadata from story_links where world_id=${world} and kind='follows' order by from_item_id,to_item_id`,
    sql<{ id: string; kind: string; name: string; image: string | null }[]>`
      select distinct on(o.id) o.id,r.kind,coalesce(nullif(trim(r.label),''),'Untitled') as name,r.fields->>'image' as image
      from world_objects o join representations r on r.object_id=o.id
      where o.world_id=${world} and o.lifecycle='active' and r.lifecycle='active' and r.kind not in ('thread','event') order by o.id,r.seq`,
    sql<(Omit<StorySession, "scenes" | "beats" | "reached" | "starts"> & { scenes: string[]; beats: string[]; reached: string[]; starts: string | null })[]>`
      select s.id,s.number,s.title,s.state,coalesce(array_agg(b.story_source) filter (where b.story_source is not null),'{}') as scenes,
        coalesce(array_agg(b.story_beat) filter (where b.story_beat is not null),'{}') as beats,
        coalesce(array_agg(distinct b.story_source) filter (where b.story_source is not null and exists(select 1 from session_beats r where r.scene_id=b.scene_id and r.lifecycle='active' and r.reached_at is not null)),'{}') || coalesce(array_agg(distinct b.story_beat) filter (where b.reached_at is not null and b.story_beat is not null),'{}') as reached,
        exists(select 1 from session_reviews v where v.session_id=s.id) as reviewed,
        (select (select h.story_source from session_beats h where h.scene_id=p.id and h.lifecycle='active' and h.story_source is not null limit 1) from session_scenes p where p.session_id=s.id and p.lifecycle='active' order by p.position,p.seq limit 1) as starts
      from sessions s left join session_beats b on b.session_id=s.id and b.lifecycle='active'
      where s.world_id=${world} group by s.id order by s.number`,
    sql<{ thread: string; other: string }[]>`
      select t.id as thread,l.other from world_objects t
      join lateral (
        select other,min(seq) as seq from (
          select case when c.subject_id=t.id then c.object_value else c.subject_id end as other,c.seq from claims c
          where c.lifecycle='active' and c.object_value is not null and (c.subject_id=t.id or c.object_value=t.id)
          -- A thread kept on something's own board is about it, linked or not.
          union all select b.focus_object_id,9223372036854775807 from composition_items i join compositions b on b.id=i.composition_id
          where i.object_id=t.id and i.lifecycle='active' and b.focus_object_id is not null and b.focus_object_id<>t.id) every_tie
        group by other) l on true
      where t.world_id=${world} and t.lifecycle='active' and exists(select 1 from representations r where r.object_id=t.id and r.kind='thread' and r.lifecycle='active')
      order by t.id,l.seq`
  ]);
  const canvas = readCanvas(rows[0]?.canvas);
  const threadIds = new Set([...named.map(t => t.id), ...canvas.unnamed]);
  /** `theirs` is every thread the world has it on. A thread the GM has only coloured is known to the canvas alone. */
  const on = (id: string, own: string | undefined, theirs: readonly string[] = []) => {
    const t = own && threadIds.has(own) ? own : canvas.on[id], also = [...new Set(theirs)].filter(x => x !== t && threadIds.has(x));
    return t && threadIds.has(t) ? { thread: t, ...(also.length ? { also } : {}) } : {};
  };
  /** Once the GM has said which threads a record is on, that stands. */
  const alongside = (id: string, linked: readonly string[] = []) => canvas.on[id] === undefined ? linked : canvas.also?.[id] ?? [];
  const order = new Map<string, number>();

  const scenes: Scene[] = [];
  for (const { id, title: account, order: at, session, objectIds } of reviews.flatMap(r => r.entries.filter(e => e.decision === "accepted").map(e => ({ ...e, session: r.number, objectIds: e.subjectId ? [e.subjectId] : [] })))) {
    order.set(id, at);
    const evidence = named.find(t => t.plan.evidence.includes(id))?.id;
    scenes.push({ id, kind: "scene", ...nameAccount(account), state: "happened", beats: [], entities: objectIds.map(entityId => ({ entityId })), session, record: "review", order: at, ...on(id, canvas.on[id] ?? evidence, alongside(id)) });
  }
  for (const beat of placed) {
    order.set(beat.id, beat.order);
    scenes.push({ id: beat.id, kind: "scene", ...nameAccount(beat.title), state: beat.state === "established" ? "happened" : "planned", beats: [], entities: [], record: "object", order: beat.order, ...on(beat.id, canvas.on[beat.id] ?? beat.threadIds.find(t => threadIds.has(t)), alongside(beat.id, beat.threadIds)) });
  }
  // Putting one on the canvas says where it sits, not when it happened, so nothing about the event itself changes.
  for (const event of loose) scenes.push({ id: event.id, kind: "scene", ...(event.text ? { title: event.title, text: event.text } : nameAccount(event.title)), state: event.settled ? "happened" : "planned", beats: [], entities: event.with.map(entityId => ({ entityId })), record: "object", ...on(event.id, canvas.on[event.id] ?? event.threadIds.find(t => threadIds.has(t)), alongside(event.id, event.threadIds)) });
  const revisions: Record<string, number> = {}, aside: AsideScene[] = [];
  for (const item of items) {
    revisions[item.id] = item.revision;
    if (item.state === "retired") {
      // Set aside is off every board and out of the record, and still the GM's to bring back.
      const kept = item.metadata.aside as { state?: string; thread?: unknown; also?: unknown } | undefined;
      if (kept) { const [thread, ...also] = [kept.thread, ...strings(kept.also)].filter((t): t is string => typeof t === "string" && threadIds.has(t)); aside.push({ id: item.id, scene: { ...sceneOf(item, { ...(thread ? { thread } : {}), ...(also.length ? { also } : {}) }), state: kept.state === "possible" ? "possible" : "planned" }, ...readKept(kept) }); }
      continue;
    }
    order.set(item.id, item.storyOrder);
    scenes.push(sceneOf(item, on(item.id, canvas.unnamed.includes(canvas.on[item.id] ?? "") ? canvas.on[item.id] : item.threadIds.find(t => threadIds.has(t)), item.threadIds)));
  }
  /** “Only if” they took a way out of a choice is that way, so it is drawn from there and not said twice. */
  const byWay = (link: Omit<Link, "id">): Omit<Link, "id"> => {
    const { condition, ...rest } = link, said = condition?.trim().toLowerCase(), way = said && !link.way ? scenes.find(s => s.id === link.from)?.ways?.find(w => w.title.trim().toLowerCase() === said) : undefined;
    return way ? { ...rest, way: way.id } : link;
  };
  // Consequences planned on a thread before the canvas existed. They become scenes of their own the first time the GM touches one.
  const links: Omit<Link, "id">[] = lines.map(({ from, to, metadata }) => byWay({ from, to, ...(metadata?.way ? { way: metadata.way } : {}), ...(strings(metadata?.beats).length ? { beats: strings(metadata.beats) } : {}), ...(metadata?.condition ? { condition: metadata.condition } : {}), ...(isStanding(metadata?.standing) ? { standing: metadata.standing } : {}) }));
  for (const thread of named) for (const [i, branch] of thread.plan.branches.entries()) {
    if (revisions[branch.id] !== undefined) continue;
    order.set(branch.id, 1e6 + i);
    scenes.push({ id: branch.id, kind: "scene", title: branch.title, text: "", state: branch.carried ? "planned" : "possible", beats: [], entities: [], thread: thread.id });
    if (branch.from !== "now") links.push({ from: branch.from, to: branch.id });
  }

  const here = new Set(scenes.map(s => s.id)), everywhere = new Set([...here, ...aside.map(a => a.id)]), dated = new Set(placed.map(b => b.id));
  const shelf = canvas.shelf.filter(id => here.has(id) && !dated.has(id));
  for (const { id } of loose) if (!canvas.at[id] && !shelf.includes(id)) shelf.push(id);
  const joined = withIds([...links, ...canvas.links].filter(l => here.has(l.from) && here.has(l.to)));
  const threads: Thread[] = [...named.map(t => ({ id: t.id, name: t.name })), ...canvas.unnamed.filter(id => !named.some(t => t.id === id)).map(id => ({ id, name: "" }))]
    .map((t, i) => ({ ...t, colour: canvas.colours[t.id] ?? THREAD_COLOURS[i % 7] as string }));
  const known = new Set(threads.map(t => t.id)), sagas = (canvas.sagas ?? []).map(s => ({ ...s, threads: s.threads.filter(id => known.has(id)) })).filter(s => s.threads.length);
  const entities: Entity[] = things.flatMap(({ id, kind, name, image }) => { const as = KIND[kind], src = image ? safeMediaUrl(image) : undefined; return as ? [{ id, name, kind: as, ...(src ? { image: src } : {}) }] : []; });
  // A fragment has no name of its own, so it goes by its first words. Only those the story mentions are worth reading.
  const already = new Set(entities.map(e => e.id)), mentioned = [...new Set([...canvas.kept ?? [], ...[...scenes, ...aside.map(a => a.scene)].flatMap(s => [...s.entities, ...[...s.beats, ...(s.aside ?? []).map(a => a.beat)].flatMap(b => b.entities ?? [])].map(e => e.entityId))])].filter(id => !already.has(id));
  if (mentioned.length) for (const { id, body } of await sql<{ id: string; body: string | null }[]>`
    select o.id,(select body from fragments where object_id=o.id) as body from world_objects o
    where o.world_id=${world} and o.lifecycle='active' and o.id=any(${mentioned}::uuid[]) and not exists(select 1 from representations r where r.object_id=o.id and r.lifecycle='active') order by o.id`)
    entities.push({ id, name: body?.trim().split("\n")[0]?.slice(0, 80) || "Untitled note", kind: "clue" });
  const there = new Set(entities.map(e => e.id)), kept = canvas.kept?.filter(id => there.has(id)) ?? [];
  const doc: StoryDoc = {
    story: {
      name: canvas.name || name, scenes, links: joined, threads, ...(aside.length ? { aside } : {}),
      pressures: rows[0] ? canvas.pressures : named.filter(t => t.plan.evidence.length).map(t => ({ id: t.id, name: t.name, next: t.plan.question ?? "", steps: Math.min(10, t.plan.threshold), filled: Math.min(10, t.plan.threshold, t.plan.evidence.length) }))
    },
    layout: {
      at: Object.fromEntries(Object.entries(canvas.at).filter(([id]) => everywhere.has(id))), shelf, ...(canvas.sizes ? { sizes: Object.fromEntries(Object.entries(canvas.sizes).filter(([id]) => everywhere.has(id))) } : {}), ...roomsIn(canvas.rooms, everywhere), ...(kept.length ? { kept } : {}), cards: canvas.cards, ...(sagas.length ? { sagas } : {}), ...(canvas.arcs ? { arcs: canvas.arcs } : {}), ...(canvas.whatIf ? { whatIf: canvas.whatIf } : {}), ...(canvas.asked ? { asked: canvas.asked } : {}),
      folds: canvas.folds.map(f => ({ ...f, members: f.members.filter(id => here.has(id)) })).filter(holds)
    }
  };
  const ties: Record<string, string[]> = {};
  for (const { thread, other } of tied) if (there.has(other)) (ties[thread] ??= []).push(other);
  return {
    doc: arrange(doc, order), revisions, canvasRevision: rows[0]?.revision ?? 0,
    entities, ties,
    sessions: sessions.map(({ starts, ...s }) => ({ ...s, scenes: s.scenes.map(own), reached: s.reached.map(own), ...(starts ? { starts: own(starts) } : {}) }))
  };
}

/** A session names a scene by its thread as well, when it came from one's plan. */
const own = (source: string) => source.split("/").at(-1) as string;

function sceneOf({ id, kind, title, summary, state, metadata: m }: StoryItem, thread: Pick<Scene, "thread" | "also">): Scene {
  const parts = m.parts && typeof m.parts === "object" ? m.parts as Record<string, unknown> : {};
  const piece = readPiece(m.piece, kind === "arc" ? "anchor" : "scene"), image = readImage(m.image), was = readWas(m.was);
  return {
    id, kind: piece, title, text: summary, state: state === "established" ? "happened" : state === "possible" ? "possible" : "planned",
    beats: readBeats(m.beats), ...readAsideBeats(m.asideBeats), entities: readEntityLinks(strings(m.participants).map(entityId => ({ entityId, part: parts[entityId] }))), ...thread,
    ...(piece === "choice" ? { ways: readWays(m.ways) } : {}), ...(image ? { image } : {}), ...(typeof m.session === "number" ? { session: m.session } : {}), ...(was ? { was } : {}),
    ...(m.author === "librarian" ? { maker: "librarian" as const } : {}), ...(m.drafted === true || m.author === "librarian" ? { drafted: true as const } : {}), ...(m.sheet === true ? { sheet: true } : {})
  };
}

class Refused extends Error {}
export { Refused as StoryRefused };

/** Everything the GM changed since the last save, in one piece: all of it is kept or none of it is. */
export async function saveStory(sql: Sql, world: WorldId, patch: Patch): Promise<Saved> {
  try {
    return await sql.begin(tx => saveStoryIn(tx, world, patch));
  } catch (error) {
    if (error instanceof Refused) return { refused: error.message };
    throw error;
  }
}

/** The same save, inside a transaction the caller holds. A refusal throws `StoryRefused`, so hold a savepoint around it. */
export async function saveStoryIn(tx: TransactionSql, world: WorldId, patch: Patch, /** Who made what is new in it. */ by: "gm" | "librarian" = "gm"): Promise<Saved> {
  if (!(await tx`select id from worlds where id=${world} for update`).length) throw new Refused("This world is gone.");
  const scoped = tx as unknown as Sql;
  const adopted = await adoptPlans(tx, world, new Set([...patch.removed, ...(patch.aside ?? []).map(a => a.id), ...patch.scenes.flatMap(s => [s.scene.id, ...s.into.map(l => l.from)])]));
  const items = new Map((await readStoryItems(scoped, world)).map(i => [i.id, i]));
  const [row] = await tx<{ revision: number; canvas: unknown }[]>`select revision,canvas from story_canvas where world_id=${world}`;
  if (patch.canvas && (row?.revision ?? 0) !== patch.canvasRevision) return { stale: true as const };
  for (const id of [...patch.scenes.map(s => s.scene.id), ...(patch.aside ?? []).map(a => a.id), ...patch.removed]) if (!adopted.has(id) && items.get(id)?.revision !== patch.revisions[id]) return { stale: true as const };

  const repository = PostgresDeskRepository.within(tx);
  for (const { id, name } of patch.threads) {
    const made = await repository.createEntity({ worldId: world, objectId: asWorldObjectId(id), kind: "thread", label: name });
    if (made.state !== "ok") throw new Refused("That thread can’t be named here.");
    await tx`update representations set label=${name},version=version+1 where object_id=${id} and kind='thread' and lifecycle='active' and label is distinct from ${name}`;
  }

  const mentioned = [...new Set([...patch.scenes, ...patch.aside ?? []].flatMap(({ scene }) => [...threadsOf(scene), ...scene.entities.map(e => e.entityId), ...[...scene.beats, ...(scene.aside ?? []).map(a => a.beat)].flatMap(b => b.entities?.map(e => e.entityId) ?? [])]))];
  const known = new Map(mentioned.length ? (await tx<{ id: string; thread: boolean }[]>`select o.id,coalesce(bool_or(r.kind='thread'),false) as thread from world_objects o left join representations r on r.object_id=o.id and r.lifecycle='active'
    where o.world_id=${world} and o.lifecycle='active' and o.id=any(${mentioned}::uuid[]) group by o.id`).map(r => [r.id, r.thread]) : []);

  const going = new Set(patch.removed);
  const orders = new Map([...items.values()].filter(i => i.state !== "retired").map(i => [i.id, i.storyOrder]));
  const latest = Math.max(0, ...[...items.values()].filter(i => i.state === "established").map(i => i.storyOrder),
    ...(await readReviews(scoped, world)).flatMap(r => r.entries.filter(e => e.decision === "accepted").map(e => e.order)));
  // Earlier scenes first, so a chain drawn in one go is numbered in order.
  const waiting = new Map(patch.scenes.map(s => [s.scene.id, s])), inOrder: typeof patch.scenes[number][] = [];
  const visit = (id: string) => { const s = waiting.get(id); if (!s) return; waiting.delete(id); s.into.forEach(l => visit(l.from)); inOrder.push(s); };
  for (const { scene } of patch.scenes) visit(scene.id);

  const revisions: Record<string, number> = {};
  const keep = (item: StoryItem | null) => { if (!item) throw new Error("story item not written"); items.set(item.id, item); revisions[item.id] = item.revision; };
  /** What a scene says, as the world keeps it. */
  const present = (b: Scene["beats"][number]) => ({ ...b, ...(b.entities ? { entities: b.entities.filter(e => known.has(e.entityId)) } : {}) }), castOf = (scene: Scene) => scene.entities.filter(e => known.has(e.entityId));
  const said = (scene: Scene) => { const cast = castOf(scene); return {
    piece: scene.kind, participants: cast.map(e => e.entityId), parts: Object.fromEntries(cast.filter(e => e.part).map(e => [e.entityId, e.part])),
    beats: scene.beats.map(present), asideBeats: scene.aside?.map(a => ({ ...a, beat: present(a.beat) })), ways: scene.ways, image: scene.image
  }; };
  /** Whose words a scene started as: the Librarian drew it, or filled in one that said nothing yet. */
  const drafted = (scene: Scene, old: StoryItem | undefined) => old?.metadata.drafted === true || old?.metadata.author === "librarian" || (old ? by === "librarian" && !old.summary.trim() && !!scene.text.trim() : by === "librarian" || !!scene.maker || !!scene.drafted) || undefined;
  for (const { scene, into } of inOrder) {
    const old = items.get(scene.id);
    const after = Math.max(-Infinity, ...into.map(l => orders.get(l.from) ?? -Infinity)) + 1;
    const storyOrder = old && old.state !== "retired" && (old.state === "established" || old.storyOrder >= after) ? old.storyOrder : Number.isFinite(after) ? after : latest + 1;
    orders.set(scene.id, storyOrder);
    const next: StoryItem = {
      id: scene.id, worldId: world, kind: old?.kind ?? "beat", title: scene.title, summary: scene.text, storyOrder, arcId: old?.arcId ?? null, revision: old?.revision ?? 0,
      state: scene.state === "happened" ? "established" : scene.state, threadIds: threadsOf(scene).filter(id => known.get(id)),
      metadata: JSON.parse(JSON.stringify({
        ...old?.metadata, aside: undefined, ...said(scene), drafted: drafted(scene, old), follows: into.map(l => l.from),
        session: scene.state === "happened" ? scene.session : undefined, was: scene.was, sheet: scene.sheet, author: old ? scene.maker === "librarian" && old.metadata.author === "librarian" ? "librarian" : "gm" : by
      }))
    };
    keep(old ? await updateStoryItem(scoped, world, scene.id, old.revision, next) : await createStoryItem(scoped, world, next));
    if (old && [old, next].every(i => i.state === "planned" || i.state === "possible")) await refreshPlannedLinks(tx, world, scene.id, { thread_ids: old.threadIds, metadata: old.metadata }, next);
  }
  for (const id of going) {
    const old = items.get(id);
    if (!old || old.state === "retired" && !old.metadata.aside) continue;
    if (old.kind === "arc") for (const child of [...items.values()].filter(i => i.arcId === id)) keep(await updateStoryItem(scoped, world, child.id, child.revision, { ...child, arcId: null }));
    keep(await updateStoryItem(scoped, world, id, old.revision, { ...old, state: "retired", arcId: null, metadata: JSON.parse(JSON.stringify({ ...old.metadata, follows: [], aside: undefined })) }));
  }

  for (const { id, scene, ...kept } of patch.aside ?? []) {
    const old = items.get(id), [thread, ...also] = threadsOf(scene);
    if (old?.state === "established") throw new Refused("That scene is already played.");
    const next: StoryItem = {
      id, worldId: world, kind: old?.kind ?? "beat", title: scene.title, summary: scene.text, state: "retired", storyOrder: old?.storyOrder ?? latest + 1, arcId: null, revision: old?.revision ?? 0, threadIds: threadsOf(scene).filter(t => known.get(t)),
      metadata: JSON.parse(JSON.stringify({ ...old?.metadata, ...said(scene), drafted: drafted(scene, old), follows: [], author: scene.maker === "librarian" && old?.metadata.author === "librarian" ? "librarian" : "gm", aside: { ...kept, state: scene.state, thread, also: also.length ? also : undefined } }))
    };
    keep(old ? await updateStoryItem(scoped, world, id, old.revision, next) : await createStoryItem(scoped, world, next));
    going.add(id);
  }

  const rewritten = [...patch.scenes.map(s => s.scene.id), ...going];
  if (rewritten.length) await tx`delete from story_links where world_id=${world} and kind='follows' and (to_item_id=any(${rewritten}::uuid[]) or from_item_id=any(${[...going]}::uuid[]))`;
  for (const { scene, into } of patch.scenes) for (const { from, ...metadata } of into) {
    const source = items.get(from);
    if (!source || source.state === "retired") throw new Refused("A linked scene is gone.");
    await tx`insert into story_links(world_id,from_item_id,to_item_id,kind,metadata) values(${world},${from},${scene.id},'follows',${tx.json(metadata)})`;
  }

  const canvas: Canvas = patch.canvas ?? readCanvas(row?.canvas);
  if (rewritten.length || patch.canvas) {
    const lines = await tx<{ from: string; to: string }[]>`select from_item_id as "from",to_item_id as "to" from story_links where world_id=${world} and kind='follows'`;
    if (loops([...lines, ...canvas.links])) throw new Refused("That would make a loop.");
  }
  let canvasRevision = row?.revision ?? 0;
  if (patch.canvas) {
    canvasRevision++;
    await tx`insert into story_canvas(world_id,revision,canvas) values(${world},${canvasRevision},${tx.json(patch.canvas as never)})
      on conflict(world_id) do update set revision=excluded.revision,canvas=excluded.canvas,updated_at=now()`;
  }
  return { saved: true as const, revisions, canvasRevision };
}

/** Turn a thread's planned consequences into scenes, all at once, because each can hang from another. Sessions that used one keep their link. */
export async function adoptPlans(tx: TransactionSql, world: WorldId, touched: ReadonlySet<string>): Promise<Set<string>> {
  const adopted = new Set<string>();
  for (const thread of await readThreads(tx as unknown as Sql, world)) {
    const { branches } = thread.plan;
    if (!branches.some(b => touched.has(b.id))) continue;
    for (const [i, branch] of branches.entries()) {
      if (!UUID.test(branch.id)) continue;
      const follows = branch.from === "now" ? [] : [branch.from];
      const made = await tx`insert into story_items(id,world_id,kind,title,state,story_order,thread_ids,metadata)
        values(${branch.id},${world},'beat',${branch.title},${branch.carried ? "planned" : "possible"},${i + 1},${tx.json([thread.id])},${tx.json({ participants: [], follows, author: "gm" })}) on conflict(id) do nothing returning id`;
      if (!made.length) continue;
      adopted.add(branch.id);
      for (const from of follows) await tx`insert into story_links(world_id,from_item_id,to_item_id,kind) values(${world},${from},${branch.id},'follows')`;
      await tx`update session_beats b set story_source=${branch.id},story_revision=0,source_title=${branch.title} from sessions s where s.id=b.session_id and s.world_id=${world} and b.story_source=${`${thread.id}/${branch.id}`}`;
    }
    await tx`insert into thread_plans(thread_id,revision,plan) values(${thread.id},${thread.revision + 1},${tx.json({ ...thread.plan, branches: [] })})`;
  }
  return adopted;
}
