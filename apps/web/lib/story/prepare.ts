/** Put a scene in front of the next session: its place, its people and its beats, ready to run. */
import { randomUUID } from "node:crypto";
import type { Sql, TransactionSql } from "postgres";
import { asBeatId, asCompositionId, asSceneId, asSessionId, asWorldObjectId, type SessionId, type WorldId } from "@/lib/world/model";
import { PostgresDeskRepository } from "@/lib/world/postgres-store";
import { plannedSessions } from "./arcs";
import type { Beat, Entity, Scene, StoryDoc } from "./model";
import { readStory } from "./store";

export type Prepared = { sessionId: SessionId; started: boolean } | { problem: string };

export class Problem extends Error {}
/** A beat as the running order says it. */
export const beatWords = (b: Beat) => b.text ? `${b.title}. ${b.text}` : b.title;

/** The scene keeps its story. Prepare gets its own copy of the running order, tied to the scene by its first beat. */
export async function prepareScene(sql: Sql, world: WorldId, sceneId: string): Promise<Prepared> {
  try {
    return await sql.begin(tx => prepareSceneIn(tx, world, sceneId)) as Prepared;
  } catch (error) {
    if (error instanceof Problem) return { problem: error.message };
    throw error;
  }
}

/** Everything planned for the next session, in the order it stands on the canvas. What is already in the session is left alone, and so is anything the GM has written about the evening. */
export async function prepareStretch(sql: Sql, world: WorldId, session: number): Promise<Prepared> {
  try {
    return await sql.begin(async tx => {
      const { doc, sessions } = await readStory(tx as unknown as Sql, world, ""), [stretch] = plannedSessions(doc, sessions);
      if (!stretch || stretch.session !== session) throw new Problem("Only the next session can be prepared.");
      if (!stretch.scenes.length) throw new Problem("No scenes yet");
      let made: { sessionId: SessionId; started: boolean } | undefined;
      for (const id of stretch.scenes) {
        const put = await prepareSceneIn(tx, world, id, stretch.name);
        if ("problem" in put) throw new Problem(`${doc.story.scenes.find(s => s.id === id)?.title || "One scene"}: ${put.problem}`);
        made = { sessionId: put.sessionId, started: made?.started || put.started };
      }
      await tx`update sessions set title=case when ${stretch.name ?? null}::text is not null and title ~ '^Session [0-9]+$' then ${stretch.name ?? null}::text else title end,
        intent=case when coalesce(trim(intent),'')='' then ${stretch.aim?.slice(0, 500) ?? null}::text else intent end, version=version+1
        where id=${made!.sessionId} and world_id=${world} and (${stretch.name ?? null}::text is not null and title ~ '^Session [0-9]+$' or ${stretch.aim ?? null}::text is not null and coalesce(trim(intent),'')='')`;
      return made!;
    }) as Prepared;
  } catch (error) {
    if (error instanceof Problem) return { problem: error.message };
    throw error;
  }
}

/** The same, inside a transaction the caller holds. A problem is returned, and the caller's savepoint takes back anything half done. */
export async function prepareSceneIn(tx: TransactionSql, world: WorldId, sceneId: string, /** What to call the session, when this starts one. */ called?: string): Promise<Prepared> {
  try {
    return await tx.savepoint(async sp => {
      const tx = sp;
      // Sessions and stories are both numbered and saved under the world's own lock.
      if (!(await tx`select id from worlds where id=${world} for no key update`).length) throw new Problem("This world is gone.");
      const scoped = tx as unknown as Sql, repository = PostgresDeskRepository.within(tx);
      const { doc, entities, sessions } = await readStory(scoped, world, "");
      const scene = doc.story.scenes.find(s => s.id === sceneId);
      if (!scene || scene.state === "happened" || scene.sheet) throw new Problem("That scene is already played.");
      const [source] = await tx<{ source: string; revision: number }[]>`
        select source,revision from current_story_sources where world_id=${world} and (source=${sceneId} or source like ${`%/${sceneId}`})`;
      if (!source) throw new Problem("Turn it into a scene first.");

      let next = sessions.find(s => s.state === "planned" || s.state === "ready"), sessionId = next && asSessionId(next.id);
      if (next?.scenes.includes(sceneId)) return { sessionId: sessionId!, started: false };
      const started = !sessionId;
      if (!sessionId) {
        sessionId = asSessionId(randomUUID());
        const made = await repository.createSession({ worldId: world, sessionId, compositionId: asCompositionId(randomUUID()), title: called?.trim().slice(0, 120) || `Session ${Math.max(0, ...sessions.map(s => s.number)) + 1}` });
        if (made.state !== "ok") throw new Problem("Couldn’t start the next session.");
      }
      await bringIn(tx, world, sessionId, scene, { doc, entities, source: source as { source: string; revision: number } });
      return { sessionId, started };
    }) as Prepared;
  } catch (error) {
    if (error instanceof Problem) return { problem: error.message };
    throw error;
  }
}

/** Copies a scene into a session: its place, its beats and everyone in it. Each beat remembers which one it was. Throws what went wrong. */
export async function bringIn(tx: TransactionSql, world: WorldId, sessionId: SessionId, scene: Scene, { doc, entities, source, inPlay }: { doc: StoryDoc; entities: readonly Entity[]; source: { source: string; revision: number }; inPlay?: boolean }) {
  const repository = PostgresDeskRepository.within(tx), sceneId = scene.id;
  const kinds = new Map(entities.map(e => [e.id, e.kind])), here = scene.entities.filter(e => kinds.has(e.entityId));
  const place = here.find(e => kinds.get(e.entityId) === "place"), named = scene.thread && (await tx`select id from world_objects where id=${scene.thread} and world_id=${world} and lifecycle='active'`).length ? [scene.thread] : [];
  const id = asSceneId(randomUUID());
  // A side of a branch says when it is the one to run.
  const only = doc.story.links.filter(l => l.to === sceneId).flatMap(l => { const way = l.way && doc.story.scenes.find(s => s.id === l.from)?.ways?.find(w => w.id === l.way)?.title; return way ? [`they choose “${way.replace(/[.!]+$/, "")}”`] : l.condition ? [l.condition.replace(/^(only )?if /i, "").replace(/[.!]+$/, "")] : []; });
  const purpose = [only.length ? `Only if ${only.join(", or if ")}.` : "", scene.text.trim()].filter(Boolean).join(" ");
  const set = await repository.setScene({ sessionId, sceneId: id, title: scene.title || "Untitled scene", purpose: (purpose.length > 500 ? `${purpose.slice(0, 499).replace(/\s+\S*$/, "")}…` : purpose) || null, placeId: place ? asWorldObjectId(place.entityId) : null });
  if (set.state !== "ok") throw new Problem("Couldn’t add this scene to the session.");
  const beat = async (body: string, refs: readonly string[], from?: { source: string; revision: number }, storyBeat?: string) => {
    const written = await repository.setBeat({
      sessionId, beatId: asBeatId(randomUUID()), sceneId: id, body: body.slice(0, 2000), refs: [...new Set(refs)].map(asWorldObjectId), author: "gm",
      ...(from ? { storySource: from.source, storyRevision: from.revision, inPlay } : {}), ...(storyBeat ? { storyBeat } : {})
    });
    if (written.state !== "ok") throw new Problem(written.state === "refused" ? written.reason : "Couldn’t add this scene to the session.");
  };
  await beat(scene.title || "Untitled scene", [...named, ...here.map(e => e.entityId)], source);
  for (const b of scene.beats) await beat(beatWords(b), (b.entities ?? []).map(e => e.entityId).filter(e => kinds.has(e)), undefined, b.id);
  for (const way of scene.ways ?? []) await beat(`If they choose: ${way.title}`, []);
  // It runs after the scenes it follows on the canvas, and after other ways on from them, wherever those stand in the evening.
  const earlier = doc.story.links.filter(l => l.to === sceneId).map(l => l.from), near = [...new Set([...earlier, ...doc.story.links.filter(l => earlier.includes(l.from) && l.to !== sceneId).map(l => l.to)])];
  const [stand] = near.length ? await tx<{ after: number | null }[]>`select max(p.position) as after from session_scenes p join session_beats b on b.scene_id=p.id
    where p.session_id=${sessionId} and p.lifecycle='active' and b.lifecycle='active' and p.id<>${id} and split_part(reverse(b.story_source),'/',1)=any(${near.map(n => [...n].reverse().join(""))}::text[])` : [];
  if (stand?.after != null) {
    await tx`update session_scenes set position=position+1 where session_id=${sessionId} and lifecycle='active' and position>${stand.after} and id<>${id}`;
    await tx`update session_scenes set position=${stand.after + 1} where id=${id}`;
  }
  // Everyone the scene names is in tonight's context, unless the GM already has them there.
  const cast = [...new Set([...named, ...here.map(e => e.entityId), ...scene.beats.flatMap(b => b.entities?.map(e => e.entityId) ?? []).filter(e => kinds.has(e))])];
  if (cast.length) await tx`insert into session_context(id,session_id,object_id,position)
    select gen_random_uuid(),${sessionId},c.id,(select coalesce(max(position),0) from session_context where session_id=${sessionId})+c.n
    from unnest(${cast}::uuid[]) with ordinality c(id,n) where not exists(select 1 from session_context x where x.session_id=${sessionId} and x.object_id=c.id)`;
  return id;
}
