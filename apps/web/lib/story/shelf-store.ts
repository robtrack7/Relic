/** The shelf as the Desk and Boards change it. It is kept with the Story canvas, so every view shows the same one. */
import { randomUUID } from "node:crypto";
import type { Sql, TransactionSql } from "postgres";
import type { WorldId } from "@/lib/world/model";
import { addPiece, keepAside, removeScenes, takeUp, toShelf } from "./actions";
import { diff } from "./canvas";
import type { Scene, StoryDoc } from "./model";
import { makeNewcomerIn } from "./newcomer";
import { shelfItems, type ShelfAnswer, type ShelfChange, type ShelfItem } from "./shelf";
import { readStory, saveStoryIn, StoryRefused, type OpenStory, type WorldEvents } from "./store";

class Problem extends Error {}
const itemsOf = ({ doc, entities }: OpenStory) => shelfItems(doc, new Map(entities.map(e => [e.id, e])));

export const readShelf = async (sql: Sql, world: WorldId, events: WorldEvents): Promise<readonly ShelfItem[]> => itemsOf(await readStory(sql, world, "", events));

/** A note card holds words. Anything with beats, people or choices would lose them. */
const isWhole = (s: Scene) => s.beats.length > 0 || s.entities.length > 0 || !!s.ways?.length || !!s.thread;

export async function changeShelf(sql: Sql, world: WorldId, events: WorldEvents, change: ShelfChange): Promise<ShelfAnswer> {
  try {
    return await sql.begin(async tx => {
      if (!(await tx`select id from worlds where id=${world} for update`).length) throw new Problem("This world is no longer here.");
      const read = () => readStory(tx as unknown as Sql, world, "", events), open = await read();
      const { doc, placed } = await changed(tx, world, open.doc, change);
      const patch = diff(open.doc, doc, open.revisions, open.canvasRevision);
      if (patch && !("saved" in await saveStoryIn(tx, world, patch))) throw new Problem("The shelf changed in the meantime. Try again.");
      return { items: itemsOf(await read()), ...(placed ? { placed } : {}) };
    });
  } catch (error) {
    if (error instanceof Problem || error instanceof StoryRefused) return { problem: error.message };
    throw error;
  }
}

async function changed(tx: TransactionSql, world: WorldId, doc: StoryDoc, change: ShelfChange): Promise<{ doc: StoryDoc; placed?: string }> {
  if (change.do === "jot") return { doc: toShelf(addPiece(doc, { id: change.id, kind: "idea", title: change.title, state: "possible", ...(change.image ? { image: change.image } : {}) }, { x: 0, y: 0 }), new Set([change.id])) };
  if (change.do === "aside") {
    const found = await tx<{ id: string; kind: string | null }[]>`select o.id,(select kind from representations where object_id=o.id and lifecycle='active' order by seq limit 1) as kind
      from world_objects o where o.world_id=${world} and o.lifecycle='active' and o.id=any(${[...change.ids]}::uuid[])`;
    if (found.length !== new Set(change.ids).size) throw new Problem("One of those is no longer in the world.");
    if (found.some(o => o.kind === "thread")) throw new Problem("A thread runs through the whole story, so it can’t be set aside.");
    // An event with no place in time is on the shelf already.
    if (found.some(o => o.kind === "event" && !doc.layout.shelf.includes(o.id))) throw new Problem("That event has its place in the story, so it can’t be set aside.");
    return { doc: keepAside(doc, found.filter(o => o.kind !== "event").map(o => o.id)) };
  }
  if (doc.layout.kept?.includes(change.id)) return { doc: takeUp(doc, change.id), placed: change.id };
  const scene = doc.layout.shelf.includes(change.id) ? doc.story.scenes.find(s => s.id === change.id) : undefined;
  if (!scene) throw new Problem("That is no longer on the shelf.");
  if (scene.record) { if (change.do === "take") return { doc, placed: scene.id }; throw new Problem("That event stays on the shelf until it has a place in the story."); }
  const without = removeScenes(doc, new Set([scene.id]));
  if (change.do === "drop") return { doc: without };
  if (isWhole(scene)) throw new Problem("That is a whole scene. Its place is on the Story canvas.");
  // A note card shows its words, so its title is the first of them.
  const placed = randomUUID();
  if (!await makeNewcomerIn(tx, world, { id: placed, name: scene.title.slice(0, 120), kind: "clue", line: scene.text ? `${scene.title}\n${scene.text}` : scene.title.length > 120 ? scene.title : undefined })) throw new Problem("That idea couldn’t become a card. Try again.");
  if (scene.image) await tx`update representations set fields=coalesce(fields,'{}'::jsonb)||${tx.json({ image: scene.image })} where object_id=${placed}`;
  return { doc: without, placed };
}
