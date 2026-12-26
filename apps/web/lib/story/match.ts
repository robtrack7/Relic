/**
 * A session holds its own copy of each scene, so the GM can reword it for the evening. This keeps the copies true to the
 * story until the session ends: whatever the GM has not touched follows the canvas, and what they wrote themselves stays.
 * While it is being played, nothing the table has been to is taken away.
 *
 * What leaves the story leaves the session too, marked `deleted`, and comes back if the GM undoes that. What the GM took out
 * of the session is `archived`, and never comes back by itself.
 */
import { randomUUID } from "node:crypto";
import type { Sql, TransactionSql } from "postgres";
import { asBeatId, asSceneId, asSessionId, asWorldObjectId, type WorldId } from "@/lib/world/model";
import { PostgresDeskRepository } from "@/lib/world/postgres-store";
import type { Beat, Scene } from "./model";
import { beatWords, bringIn } from "./prepare";
import { canPrepare } from "./start";
import { readStory, type OpenStory } from "./store";

type Copy = { id: string; session: string; title: string; purpose: string | null; place: string | null; lifecycle: "active" | "deleted"; source: string; known: string; /** Being played now. */ live: boolean; /** The table is in it. */ here: boolean };
type Line = { id: string; scene: string; body: string; beat: string | null; words: string | null; source: string | null; title: string | null; author: string; /** The table has been to it. */ reached: boolean; lifecycle: "active" | "archived" | "deleted" };
type Past = { id: string; title: string; summary: string; cast: unknown };
type Change =
  | { do: "leave"; copy: Copy }
  | { do: "return"; copy: Copy }
  | { do: "scene"; copy: Copy; title: string; purpose: string | null; place: string | null }
  | { do: "reword"; line: Line; body: string }
  | { do: "rename"; line: Line; title: string; revision: number }
  | { do: "drop"; line: Line }
  | { do: "take"; line: Line }
  | { do: "whole"; beat: string; session: string; source: string; revision: number; scene: Scene }
  | { do: "add"; copy: Copy; scene: Scene; beat: Beat };

const said = (b: Beat) => beatWords(b).slice(0, 2000), plain = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const cut = (text: string) => { const all = text.trim(); return (all.length > 500 ? `${all.slice(0, 499).replace(/\s+\S*$/, "")}…` : all) || null; };
const ONLY = /^Only if .*?\.(?:\s+|$)/;

async function changesFor(tx: Sql | TransactionSql, world: WorldId, { doc, entities }: Pick<OpenStory, "doc" | "entities">): Promise<Change[]> {
  const copies = await tx<Copy[]>`select p.id,p.session_id as session,p.title,p.purpose,p.place_id as place,p.lifecycle,b.story_source as source,b.source_title as known,s.state='in_play' as live,p.id=s.current_scene_id as here
    from session_scenes p join sessions s on s.id=p.session_id join session_beats b on b.scene_id=p.id and b.story_source is not null and b.lifecycle=p.lifecycle
    where s.world_id=${world} and s.state in ('planned','ready','in_play') and p.lifecycle in ('active','deleted') order by p.seq`;
  // A plan once came in as a single beat, in no scene. It comes whole now.
  const loose = await tx<{ beat: string; session: string; source: string; revision: number }[]>`select b.id as beat,b.session_id as session,b.story_source as source,c.revision from session_beats b join sessions s on s.id=b.session_id join current_story_sources c on c.world_id=s.world_id and c.source=b.story_source
    where s.world_id=${world} and s.state in ('planned','ready') and b.lifecycle='active' and b.scene_id is null and b.body=b.source_title order by b.position,b.seq`;
  const whole = loose.flatMap((l): Change[] => { const scene = doc.story.scenes.find(s => s.id === l.source.split("/").at(-1)); return canPrepare(doc, scene) ? [{ do: "whole", ...l, scene }] : []; });
  if (!copies.length) return whole;
  const lines = await tx<Line[]>`select id,scene_id as scene,body,story_beat as beat,story_words as words,story_source as source,source_title as title,author,lifecycle,reached_at is not null as reached from session_beats where scene_id=any(${copies.map(c => c.id)}::uuid[]) order by position,seq`;
  const own = (c: Copy) => c.source.split("/").at(-1)!, byId = new Map(doc.story.scenes.map(s => [s.id, s]));
  const past = await tx<Past[]>`select item_id as id,snapshot->>'title' as title,coalesce(snapshot->>'summary','') as summary,snapshot->'metadata'->'participants' as cast from story_revisions where world_id=${world} and item_id=any(${copies.map(own)}::uuid[])`;
  // Before a session starts, the database itself keeps the line that names the scene up to date.
  const named = copies.some(c => c.live) ? new Map((await tx<{ source: string; title: string; revision: number }[]>`select source,title,revision from current_story_sources where world_id=${world} and source=any(${copies.map(c => c.source)}::text[])`).map(s => [s.source, s])) : null;
  const places = new Set(entities.filter(e => e.kind === "place").map(e => e.id)), changes: Change[] = [...whole];
  for (const copy of copies) {
    const scene = byId.get(own(copy)), was = past.filter(p => p.id === own(copy)), here = lines.filter(l => l.scene === copy.id), active = here.filter(l => l.lifecycle === "active"), been = copy.live && (copy.here || active.some(l => l.reached));
    const same = [copy.known, ...was.map(p => p.title)].some(t => plain(t) === plain(copy.title));
    if (!canPrepare(doc, scene)) {
      const untouched = same && !been && active.every(l => l.source ? l.body === l.title : l.beat ? l.body === l.words : l.body.startsWith("If they choose: "));
      if (copy.lifecycle === "active" && untouched) changes.push({ do: "leave", copy });
      continue;
    }
    if (copy.lifecycle === "deleted") {
      if (!copies.some(c => c.lifecycle === "active" && c.session === copy.session && own(c) === own(copy)) && !changes.some(c => c.do === "return" && c.copy.session === copy.session && own(c.copy) === own(copy))) changes.push({ do: "return", copy });
      continue;
    }
    // Its name, what it is about and where it happens, each unless the GM has said otherwise for the evening.
    const only = ONLY.exec(copy.purpose ?? "")?.[0] ?? "", about = plain((copy.purpose ?? "").slice(only.length)), text = plain(scene.text);
    const told = was.some(p => about === plain(p.summary) || about === plain(cut(p.summary)) || about.endsWith("…") && plain(p.summary).startsWith(about.slice(0, -1)));
    const place = scene.entities.find(e => places.has(e.entityId))?.entityId ?? null, theirs = copy.place && was.some(p => Array.isArray(p.cast) && p.cast.includes(copy.place)), still = scene.entities.some(e => e.entityId === copy.place);
    const next = { title: same ? scene.title || "Untitled scene" : copy.title, purpose: told && about !== text ? cut(`${only}${scene.text.trim()}`) : copy.purpose, place: !copy.place || theirs && !still ? place : copy.place };
    if (next.title !== copy.title || plain(next.purpose) !== plain(copy.purpose) || next.place !== copy.place) changes.push({ do: "scene", copy, ...next });

    const head = copy.live && active.find(l => l.source), source = head && named?.get(copy.source);
    if (head && source && head.title !== source.title) changes.push({ do: "rename", line: head, title: source.title, revision: source.revision });

    const planned = new Set(scene.beats.map(b => b.id));
    for (const beat of scene.beats) {
      const mine = here.filter(l => l.beat === beat.id), on = mine.find(l => l.lifecycle === "active"), body = said(beat);
      if (on) { if (on.body === on.words && on.body !== body) changes.push({ do: "reword", line: on, body }); continue; }
      if (mine.some(l => l.lifecycle === "archived")) continue;
      const gone = mine.find(l => l.lifecycle === "deleted");
      if (gone) { changes.push({ do: "take", line: gone }); if (gone.body !== body) changes.push({ do: "reword", line: gone, body }); }
      // One prepared before beats knew where they came from is the same beat.
      else if (!active.some(l => !l.beat && !l.source && l.body === body)) changes.push({ do: "add", copy, scene, beat });
    }
    for (const line of active) if (line.beat && !planned.has(line.beat) && line.body === line.words && !(copy.live && line.reached)) changes.push({ do: "drop", line });
  }
  return changes;
}

/** Brings every session being prepared or played up to date with the story. Says whether anything changed. */
export async function matchStory(sql: Sql, world: WorldId, open?: OpenStory): Promise<boolean> {
  if (!(await sql`select 1 from sessions s join session_beats b on b.session_id=s.id where s.world_id=${world} and s.state in ('planned','ready','in_play') and b.story_source is not null and b.lifecycle<>'archived' limit 1`).length) return false;
  if (!(await changesFor(sql, world, open ?? await readStory(sql, world, ""))).length) return false;
  return sql.begin(async tx => {
    await tx`select id from worlds where id=${world} for no key update`;
    await tx`select id from sessions where world_id=${world} and state in ('planned','ready','in_play') order by id for update`;
    // Read again now that nobody else can change it.
    const now = await readStory(tx as unknown as Sql, world, ""), known = new Set(now.entities.map(e => e.id)), repository = PostgresDeskRepository.within(tx), grown = new Map<string, { copy: Copy; scene: Scene }>();
    const changes = await changesFor(tx, world, now);
    for (const c of changes) {
      if (c.do === "leave" || c.do === "return") {
        const [from, to] = c.do === "leave" ? ["active", "deleted"] : ["deleted", "active"];
        await tx`update session_scenes set lifecycle=${to!},version=version+1 where id=${c.copy.id}`;
        await tx`update session_beats set lifecycle=${to!},version=version+1 where scene_id=${c.copy.id} and lifecycle=${from!}`;
      } else if (c.do === "whole") {
        await tx`update session_beats set lifecycle='archived',version=version+1 where id=${c.beat}`;
        await bringIn(tx, world, asSessionId(c.session), c.scene, { doc: now.doc, entities: now.entities, source: { source: c.source, revision: c.revision } });
      } else if (c.do === "scene") await tx`update session_scenes set title=${c.title},purpose=${c.purpose},place_id=${c.place},version=version+1 where id=${c.copy.id}`;
      else if (c.do === "reword") await tx`update session_beats set body=${c.body},story_words=${c.body},version=version+1 where id=${c.line.id}`;
      else if (c.do === "rename") await tx`update session_beats set body=${c.line.body === c.line.title ? c.title : c.line.body},source_title=${c.title},story_revision=${c.revision},version=version+1 where id=${c.line.id}`;
      else if (c.do === "drop" || c.do === "take") await tx`update session_beats set lifecycle=${c.do === "drop" ? "deleted" : "active"},version=version+1 where id=${c.line.id}`;
      else {
        await repository.setBeat({ sessionId: asSessionId(c.copy.session), sceneId: asSceneId(c.copy.id), beatId: asBeatId(randomUUID()), body: said(c.beat), refs: (c.beat.entities ?? []).filter(e => known.has(e.entityId)).map(e => asWorldObjectId(e.entityId)), author: "gm", storyBeat: c.beat.id });
        grown.set(c.copy.id, c);
      }
    }
    // A new beat stands in the running order where it stands in its scene.
    for (const { copy, scene } of grown.values()) {
      const rows = await tx<{ id: string; beat: string | null; source: string | null }[]>`select id,story_beat as beat,story_source as source from session_beats where scene_id=${copy.id} and lifecycle='active' order by position,seq`;
      const order = scene.beats.map(b => b.id), fresh = new Set(changes.flatMap(c => c.do === "add" && c.copy.id === copy.id ? [c.beat.id] : [])), done = rows.filter(r => !r.beat || !fresh.has(r.beat));
      for (const id of order.filter(id => fresh.has(id))) {
        const row = rows.find(r => r.beat === id), before = order.slice(0, order.indexOf(id)).reverse();
        const after = before.map(b => done.findIndex(r => r.beat === b)).find(i => i >= 0) ?? done.findIndex(r => r.source);
        if (row) done.splice(after + 1, 0, row);
      }
      await repository.reorderBeats({ sessionId: asSessionId(copy.session), sceneId: asSceneId(copy.id), beatIds: done.map(r => asBeatId(r.id)) });
    }
    return changes.length > 0;
  }) as Promise<boolean>;
}
