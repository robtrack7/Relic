/** Puts the Librarian's sketch into the world once the GM agrees, and takes all of it out again. Always pencil. */
import type { Sql, TransactionSql } from "postgres";
import { createStoryItem, readStoryItems, updateStoryItem, type StoryItem } from "@/lib/narrative/story-store";
import type { WorldId } from "@/lib/world/model";
import { canvasOf, loops, readCanvas, type Canvas } from "./canvas";
import { namedIn, sketchInto, type SketchPlan } from "./sketch";
import { adoptPlans, readStory } from "./store";

type Line = Readonly<{ from: string; to: string; metadata: Record<string, string> }>;
/** Enough to undo exactly what was built, and to notice when the GM has worked on it since. */
export type Built = Readonly<{ items: readonly { id: string; revision: number }[]; closed: readonly { id: string; revision: number; state: StoryItem["state"] }[]; lines: readonly Line[]; /** The canvas before and after, and where scenes that stepped aside had stood. */ canvas?: Readonly<{ was: number; now: number; at: Canvas["at"] }> }>;

export async function buildSketch(tx: TransactionSql, world: WorldId, plan: SketchPlan): Promise<Built | { refused: string }> {
  if (!(await tx`select id from worlds where id=${world} for update`).length) return { refused: "This world is no longer here." };
  const scoped = tx as unknown as Sql;
  const ends = new Set(plan.scenes.flatMap(s => [...s.into.map(l => l.from), ...s.onto]));
  await adoptPlans(tx, world, ends);
  const { doc } = await readStory(scoped, world, ""), items = new Map((await readStoryItems(scoped, world)).map(i => [i.id, i]));
  const before = new Map(doc.story.scenes.map(s => [s.id, s]));
  const ours = new Set(plan.scenes.map(s => s.scene.id));
  if ([...ends].some(id => !ours.has(id) && !before.has(id))) return { refused: "A scene this joins has gone since it was sketched. Ask the Librarian again." };
  const drawn = sketchInto(doc, plan);
  if ("refused" in drawn) return drawn;
  if (drawn.added.length !== plan.scenes.length) return { refused: "These scenes are already in the story." };

  const written = (item: StoryItem | null) => { if (!item) throw new Error("story item not written"); items.set(item.id, item); return { id: item.id, revision: item.revision }; };
  const orders = new Map(doc.story.scenes.map(s => [s.id, items.get(s.id)?.storyOrder ?? s.order ?? 0])), last = Math.max(0, ...orders.values());
  const known = await tx<{ id: string; name: string; kind: string }[]>`select distinct on(o.id) o.id,r.label as name,r.kind from world_objects o join representations r on r.object_id=o.id where o.world_id=${world} and o.lifecycle='active' and r.lifecycle='active' order by o.id,r.seq`;
  const people = new Set(known.map(r => r.id)), nameable = known.filter(k => k.kind === "character" || k.kind === "faction");
  const after = new Map(drawn.doc.story.scenes.map(s => [s.id, s])), unnamed = new Set(doc.story.threads.filter(t => !t.name).map(t => t.id));

  const made: { id: string; revision: number }[] = [];
  for (const { scene: { id }, into } of plan.scenes) {
    const scene = after.get(id)!, listed = scene.entities.filter(e => people.has(e.entityId)), from = into.filter(l => items.has(l.from));
    // Whoever the scene is written about is in it, listed or not, so Stage has them to hand.
    const cast: typeof listed = [...listed, ...namedIn([scene.title, scene.text, ...scene.beats.map(b => b.title)].join(". "), nameable).filter(e => !listed.some(l => l.entityId === e)).map(entityId => ({ entityId }))];
    const order = into.length ? Math.max(...into.map(l => orders.get(l.from) ?? 0)) + 1 : last + 1 + made.length;
    orders.set(id, order);
    made.push(written(await createStoryItem(scoped, world, {
      id, worldId: world, kind: "beat", title: scene.title, summary: scene.text, state: scene.state === "possible" ? "possible" : "planned", storyOrder: order, arcId: null, revision: 0,
      threadIds: scene.thread ? [scene.thread] : [],
      metadata: JSON.parse(JSON.stringify({ piece: scene.kind, participants: cast.map(e => e.entityId), parts: Object.fromEntries(cast.filter(e => e.part).map(e => [e.entityId, e.part])), follows: from.map(l => l.from), beats: scene.beats, ways: scene.ways, author: "librarian" }))
    })));
  }
  const lines: Line[] = [];
  const take = async (from: string, to: string) => {
    const [row] = await tx<{ metadata: Record<string, string> }[]>`delete from story_links where world_id=${world} and from_item_id=${from} and to_item_id=${to} and kind='follows' returning metadata`;
    if (row) lines.push({ from, to, metadata: row.metadata });
  };
  const recorded = (id: string) => !items.has(id), kept: Canvas["links"][number][] = [];
  for (const l of drawn.cut) if (!recorded(l.from) && !recorded(l.to)) await take(l.from, l.to);
  for (const l of drawn.doc.story.links) if (ours.has(l.from) || ours.has(l.to)) {
    const { id: _, from, to, ...metadata } = l;
    if (recorded(from) || recorded(to)) kept.push({ from, to, ...metadata });
    else await tx`insert into story_links(world_id,from_item_id,to_item_id,kind,metadata) values(${world},${from},${to},'follows',${tx.json(metadata)})`;
  }
  const closed: Built["closed"][number][] = [];
  for (const id of drawn.closed) {
    const gap = items.get(id)!;
    for (const l of doc.story.links) if ((l.from === id || l.to === id) && !recorded(l.from) && !recorded(l.to)) await take(l.from, l.to);
    closed.push({ ...written(await updateStoryItem(scoped, world, id, gap.revision, { ...gap, state: "retired" })), state: gap.state });
  }

  const [row] = await tx<{ revision: number; canvas: unknown }[]>`select revision,canvas from story_canvas where world_id=${world}`;
  const was = row ? readCanvas(row.canvas) : canvasOf(doc), moved = Object.entries(drawn.doc.layout.at).filter(([id, at]) => { const old = doc.layout.at[id]; return !old || old.x !== at.x || old.y !== at.y; });
  const canvas: Canvas = {
    ...was, at: { ...doc.layout.at, ...was.at, ...Object.fromEntries(moved) },
    links: [...was.links.filter(l => !drawn.cut.some(c => c.from === l.from && c.to === l.to)), ...kept],
    on: { ...was.on, ...Object.fromEntries(made.flatMap(({ id }) => { const t = after.get(id)!.thread; return t && unnamed.has(t) ? [[id, t]] : []; })) }
  };
  await tx`insert into story_canvas(world_id,revision,canvas) values(${world},${(row?.revision ?? 0) + 1},${tx.json(canvas as never)})
    on conflict(world_id) do update set revision=excluded.revision,canvas=excluded.canvas,updated_at=now()`;
  const aside = Object.fromEntries(moved.flatMap(([id]) => { const old = was.at[id] ?? doc.layout.at[id]; return old && !ours.has(id) ? [[id, old]] : []; }));
  return { items: made, closed, lines, canvas: { was: row?.revision ?? 0, now: (row?.revision ?? 0) + 1, at: aside } };
}

/** Scenes this undo has already put back once: the revision they had then, and the number they carry now. */
export type Stood = Map<string, Readonly<{ was: number; now: number }>>;
export const stands = (stood: Stood, id: string, wanted: number, now: number) => now === wanted || (stood.get(id)?.was === wanted && stood.get(id)?.now === now);

/** Takes a whole sketch out again, or says what the GM has since built on it and leaves everything alone. Run in a savepoint: a message means roll back. */
export async function removeSketch(tx: TransactionSql, world: WorldId, built: Built, stood: Stood = new Map()): Promise<string | null> {
  if (!(await tx`select id from worlds where id=${world} for update`).length) return "This world is no longer here.";
  const scoped = tx as unknown as Sql, items = new Map((await readStoryItems(scoped, world)).map(i => [i.id, i])), ours = new Set(built.items.map(i => i.id));
  for (const { id, revision } of built.items) {
    const now = items.get(id);
    if (!now || !stands(stood, id, revision, now.revision) || now.state === "established" || now.state === "retired") return `${now && now.state !== "retired" ? `“${now.title}” has changed` : "One of these scenes has gone"} since it was built, so nothing was undone.`;
    const [used] = await tx`select 1 from session_beats b join sessions s on s.id=b.session_id where s.world_id=${world} and b.story_source=${id} and b.lifecycle='active' limit 1`;
    if (used) return `“${now.title}” is in a session, so nothing was undone.`;
  }
  const newer = (await tx<{ to: string; title: string }[]>`select l.to_item_id as "to",i.title from story_links l join story_items i on i.id=l.to_item_id
    where l.world_id=${world} and l.kind='follows' and l.from_item_id=any(${[...ours]}::uuid[]) and i.created_at > (select max(created_at) from story_items where id=any(${[...ours]}::uuid[]))`).find(l => !ours.has(l.to));
  if (newer) return `“${newer.title}” follows on from these scenes, so nothing was undone.`;

  await tx`delete from story_links where world_id=${world} and (from_item_id=any(${[...ours]}::uuid[]) or to_item_id=any(${[...ours]}::uuid[]))`;
  for (const { id } of built.items) { const old = items.get(id)!; if (!await updateStoryItem(scoped, world, id, old.revision, { ...old, state: "retired", metadata: { ...old.metadata, follows: [] } })) return "These scenes changed, so nothing was undone."; }
  for (const { id, revision, state } of built.closed) { const gap = items.get(id); if (gap?.revision === revision && gap.state === "retired") items.set(id, (await updateStoryItem(scoped, world, id, revision, { ...gap, state }))!); }
  const live = (id: string) => { const i = items.get(id); return !!i && i.state !== "retired" && !ours.has(id); };
  for (const { from, to, metadata } of built.lines) if (live(from) && live(to)) {
    const lines = await tx<{ from: string; to: string }[]>`select from_item_id as "from",to_item_id as "to" from story_links where world_id=${world} and kind='follows'`;
    if (!loops([...lines, { from, to }])) await tx`insert into story_links(world_id,from_item_id,to_item_id,kind,metadata) values(${world},${from},${to},'follows',${tx.json(metadata)}) on conflict do nothing`;
  }
  // What stepped aside for these scenes steps back, unless the canvas has been rearranged since.
  const [row] = await tx<{ revision: number; canvas: unknown }[]>`select revision,canvas from story_canvas where world_id=${world}`;
  if (row && built.canvas && stands(stood, "canvas", built.canvas.now, row.revision)) {
    const canvas = readCanvas(row.canvas), at = Object.fromEntries(Object.entries({ ...canvas.at, ...built.canvas.at }).filter(([id]) => !ours.has(id)));
    await tx`update story_canvas set revision=${row.revision + 1},canvas=${tx.json({ ...canvas, at } as never)},updated_at=now() where world_id=${world}`;
    stood.set("canvas", { was: built.canvas.was, now: row.revision + 1 });
  }
  return null;
}
