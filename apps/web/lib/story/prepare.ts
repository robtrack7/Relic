/** Put a scene in front of the next session: its place, its people and its beats, ready to run. */
import { randomUUID } from "node:crypto";
import type { Sql, TransactionSql } from "postgres";
import { asBeatId, asCompositionId, asSceneId, asSessionId, asWorldObjectId, type SceneId, type SessionId, type WorldId } from "@/lib/world/model";
import { PostgresDeskRepository } from "@/lib/world/postgres-store";
import { addPiece, connect, placeBeside, setState } from "./actions";
import { plannedSessions } from "./arcs";
import { tallness } from "./arrange";
import { diff } from "./canvas";
import { CARD_WIDTH, type Beat, type Entity, type Scene, type StoryDoc } from "./model";
import { aheadIn, canPrepare, leadingTo, sameTitle } from "./start";
import { readStory, saveStoryIn, StoryRefused, type OpenStory } from "./store";

export type Prepared = { sessionId: SessionId; started: boolean; /** The session's own copy of it. */ scene: SceneId } | { problem: string };
/** Where in a session it goes. Unsaid, it finds its own place from the story. */
export type Spot = Readonly<{ /** The next session nobody has played, unless one is named. */ session?: string; /** The session opens on it. */ first?: boolean; /** The session's scene it stands in front of. Null is the end. */ before?: string | null }>;

export class Problem extends Error {}
/** A beat as the running order says it. */
export const beatWords = (b: Pick<Beat, "title" | "text">) => b.text ? `${b.title}${/[.!?…]["”’)]*$/.test(b.title) ? "" : "."} ${b.text}` : b.title;
/** The other way round: a line of the running order as a beat of the story, named by its first sentence. */
export function beatFrom(body: string): Pick<Beat, "title" | "text"> {
  const said = body.trim(), [, first, rest] = said.length > 90 ? /^(.{8,180}?[.!?…]["”’)]*)\s+(\S[\s\S]*)$/.exec(said) ?? [] : [];
  return first && rest ? { title: first.replace(/([^.])\.$/, "$1"), text: rest } : said.length <= 300 ? { title: said } : { title: `${said.slice(0, 170).replace(/\s+\S*$/, "")}…`, text: said };
}

/** The scene keeps its story. Prepare gets its own copy of the running order, tied to the scene by its first beat. */
export async function prepareScene(sql: Sql, world: WorldId, sceneId: string, spot?: Spot): Promise<Prepared> {
  return await sql.begin(async tx => { if (spot) await decide(tx, world, sceneId); return prepareSceneIn(tx, world, sceneId, undefined, spot); }) as Prepared;
}

/** Choosing a scene for the evening is deciding to play it, so it stops being only possible. */
async function decide(tx: TransactionSql, world: WorldId, sceneId: string) {
  if (!(await tx`select id from worlds where id=${world} for update`).length) return;
  const { doc, revisions, canvasRevision } = await readStory(tx as unknown as Sql, world, ""), scene = doc.story.scenes.find(s => s.id === sceneId);
  const patch = scene?.state === "possible" && canPrepare(doc, scene) && diff(doc, setState(doc, [sceneId], "planned"), revisions, canvasRevision);
  if (patch) await saveStoryIn(tx, world, patch);
}

/**
 * A scene the GM thought of while preparing. It joins the story in pencil after the scene before it, and then the session,
 * so everything a session holds is somewhere on the canvas. One of that name already planned is the one they meant.
 */
export async function prepareNew(sql: Sql, world: WorldId, title: string, spot: Spot = {}): Promise<Prepared> {
  const said = title.replace(/\s+/g, " ").trim().slice(0, 180);
  if (!said) return { problem: "Give the scene a name." };
  try {
    return await sql.begin(async tx => {
      if (!(await tx`select id from worlds where id=${world} for update`).length) throw new Problem("This world is gone.");
      const open = await readStory(tx as unknown as Sql, world, ""), { doc, entities, sessions } = open, session = target(sessions, spot);
      const known = doc.story.scenes.filter(s => canPrepare(doc, s) && sameTitle(s.title, said)).sort((a, b) => Number(session?.scenes.includes(a.id) ?? false) - Number(session?.scenes.includes(b.id) ?? false))[0];
      const id = known?.id ?? randomUUID();
      if (!known) {
        const held = session ? (await running(tx, session.id)).filter(r => !!r.scene && canPrepare(doc, doc.story.scenes.find(s => s.id === r.scene))) : [];
        const at = spot.before ? held.findIndex(r => r.id === spot.before) : -1, before = spot.first || at === 0 ? undefined : at > 0 ? held[at - 1] : held.at(-1);
        await putInStory(tx, world, open, { id, title: said }, before?.scene ?? aheadIn(doc, entities).last?.id);
      }
      const done = await prepareSceneIn(tx, world, id, undefined, spot);
      if ("problem" in done) throw new Problem(done.problem);
      return done;
    }) as Prepared;
  } catch (error) {
    if (error instanceof Problem || error instanceof StoryRefused) return { problem: error.message };
    throw error;
  }
}

/** A session's scenes in running order, each with the scene of the story it came from, if it did. */
const running = async (tx: TransactionSql, session: string) => (await tx<{ id: string; source: string | null }[]>`select p.id,(select b.story_source from session_beats b where b.scene_id=p.id and b.lifecycle='active' and b.story_source is not null limit 1) as source
  from session_scenes p where p.session_id=${session} and p.lifecycle='active' order by p.position,p.seq`).map(r => ({ id: r.id, scene: r.source?.split("/").at(-1) }));

/** One more scene on the canvas, in pencil, joined to the one it follows. */
async function putInStory(tx: TransactionSql, world: WorldId, { doc, revisions, canvasRevision }: OpenStory, piece: Partial<Scene> & { id: string; title: string }, from?: string, by?: "librarian") {
  const heights = Object.fromEntries(doc.story.scenes.map(s => [s.id, tallness(s)])), edge = Object.values(doc.layout.at);
  const put = addPiece(doc, piece, from && doc.layout.at[from] ? placeBeside(doc, from, "after", heights, tallness({ kind: "scene", text: "", ...piece })) : { x: edge.length ? Math.min(...edge.map(p => p.x)) - CARD_WIDTH * 1.5 : 0, y: edge.length ? Math.min(...edge.map(p => p.y)) : 0 });
  const patch = diff(doc, from ? connect(put, from, piece.id).doc ?? put : put, revisions, canvasRevision), saved = patch && await saveStoryIn(tx, world, patch, by);
  if (!saved || !("saved" in saved)) throw new Problem("Couldn’t add that scene to the story.");
}

/**
 * A scene that only the session has, such as one the Librarian wrote for the evening, becomes a scene of the story with
 * everything in it, and the session's copy follows it from then on. When the story has one of that name, the two become one.
 */
export async function keepInStory(tx: TransactionSql, world: WorldId, session: string, sceneId: string, by?: "librarian"): Promise<string> {
  if (!(await tx`select id from worlds where id=${world} for update`).length) throw new Problem("This world is gone.");
  const open = await readStory(tx as unknown as Sql, world, ""), { doc, entities } = open, rows = await running(tx, session), at = rows.findIndex(r => r.id === sceneId), known = rows[at]?.scene;
  if (!target(open.sessions, { session })) throw new Problem("That session has already started.");
  if (at < 0) throw new Problem("That scene is no longer in the session.");
  if (known) return known;
  const [mine] = await tx<{ title: string; purpose: string | null; place: string | null }[]>`select title,purpose,place_id as place from session_scenes where id=${sceneId}`;
  const twin = doc.story.scenes.find(s => canPrepare(doc, s) && sameTitle(s.title, mine!.title) && !rows.some(r => r.scene === s.id));
  if (twin) {
    const done = await prepareSceneIn(tx, world, twin.id, undefined, { session });
    if ("problem" in done) throw new Problem(done.problem);
    return twin.id;
  }
  const beats = await tx<{ id: string; body: string; refs: string[] }[]>`select b.id,b.body,coalesce((select array_agg(r.object_id::text order by r.seq) from session_beat_refs r where r.beat_id=b.id),'{}') as refs from session_beats b where b.scene_id=${sceneId} and b.lifecycle='active' order by b.position,b.seq`;
  const can = new Set(entities.map(e => e.id)), link = (ids: readonly string[]) => [...new Set(ids)].filter(e => can.has(e)).map(entityId => ({ entityId }));
  const id = randomUUID(), made = beats.map(b => ({ row: b.id, beat: { id: randomUUID() as string, ...beatFrom(b.body), ...(link(b.refs).length ? { entities: link(b.refs) } : {}) } }));
  const before = rows.slice(0, at).reverse().find(r => r.scene && canPrepare(doc, doc.story.scenes.find(s => s.id === r.scene)));
  await putInStory(tx, world, open, { id, title: mine!.title.slice(0, 180), text: mine!.purpose ?? "", entities: link([...(mine!.place ? [mine!.place] : []), ...beats.flatMap(b => b.refs)]), beats: made.map(m => m.beat) }, before?.scene ?? aheadIn(doc, entities).last?.id, by);
  const [source] = await tx<{ source: string; revision: number }[]>`select source,revision from current_story_sources where world_id=${world} and source=${id}`, head = asBeatId(randomUUID());
  const written = await PostgresDeskRepository.within(tx).setBeat({ sessionId: asSessionId(session), sceneId: asSceneId(sceneId), beatId: head, body: mine!.title.slice(0, 180), refs: link([...(mine!.place ? [mine!.place] : []), ...beats.flatMap(b => b.refs)]).map(e => asWorldObjectId(e.entityId)), author: by ?? "gm", storySource: source!.source, storyRevision: source!.revision });
  if (written.state !== "ok") throw new Problem("Couldn’t add that scene to the story.");
  await tx`update session_beats set position=0 where id=${head}`;
  for (const m of made) await tx`update session_beats set story_beat=${m.beat.id},story_words=${beatWords(m.beat).slice(0, 2000)} where id=${m.row}`;
  return id;
}

const target = (sessions: Awaited<ReturnType<typeof readStory>>["sessions"], spot: Spot) => sessions.find(s => (s.state === "planned" || s.state === "ready") && (!spot.session || s.id === spot.session));

/** Puts one of the session's scenes somewhere else in its running order. */
async function moveTo(tx: TransactionSql, sessionId: string, scene: string, spot: Spot) {
  if (!spot.first && spot.before === undefined) return;
  const ids = (await tx<{ id: string }[]>`select id from session_scenes where session_id=${sessionId} and lifecycle='active' order by position,seq`).map(r => r.id).filter(id => id !== scene);
  const at = spot.first ? 0 : spot.before ? ids.indexOf(spot.before) : -1;
  ids.splice(at < 0 ? ids.length : at, 0, scene);
  await tx`update session_scenes p set position=o.n,version=p.version+1 from unnest(${ids}::uuid[]) with ordinality o(id,n) where p.id=o.id and p.position<>o.n`;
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

/** Makes a session hold the scenes the GM has just drawn into it, and lets go of those they drew out. All of it, or none. */
export async function fitSession(sql: Sql, world: WorldId, session: number, add: readonly string[], out: readonly string[]): Promise<Prepared | { sessionId: SessionId }> {
  try {
    return await sql.begin(async tx => {
      if (!(await tx`select id from worlds where id=${world} for update`).length) throw new Problem("This world is gone.");
      const { doc, sessions } = await readStory(tx as unknown as Sql, world, ""), held = sessions.find(s => s.number === session && (s.state === "planned" || s.state === "ready"));
      if (!held) throw new Problem("That session has already started.");
      const rows = await running(tx, held.id), repository = PostgresDeskRepository.within(tx);
      for (const id of out) for (const row of rows.filter(r => r.scene === id)) if ((await repository.removeScene({ sceneId: asSceneId(row.id) })).state !== "ok") throw new Problem("Couldn’t change that session. Try again.");
      for (const id of add) {
        await decide(tx, world, id);
        const put = await prepareSceneIn(tx, world, id, undefined, { session: held.id });
        if ("problem" in put) throw new Problem(`${doc.story.scenes.find(s => s.id === id)?.title || "One scene"}: ${put.problem}`);
      }
      return { sessionId: asSessionId(held.id) };
    }) as { sessionId: SessionId };
  } catch (error) {
    if (error instanceof Problem || error instanceof StoryRefused) return { problem: error.message };
    throw error;
  }
}

/** The same, inside a transaction the caller holds. A problem is returned, and the caller's savepoint takes back anything half done. */
export async function prepareSceneIn(tx: TransactionSql, world: WorldId, sceneId: string, /** What to call the session, when this starts one. */ called?: string, spot: Spot = {}): Promise<Prepared> {
  try {
    return await tx.savepoint(async sp => {
      const tx = sp;
      // Sessions and stories are both numbered and saved under the world's own lock.
      if (!(await tx`select id from worlds where id=${world} for no key update`).length) throw new Problem("This world is gone.");
      const scoped = tx as unknown as Sql, repository = PostgresDeskRepository.within(tx);
      const { doc, entities, sessions } = await readStory(scoped, world, "");
      const scene = doc.story.scenes.find(s => s.id === sceneId);
      if (!scene || scene.sheet) throw new Problem("That scene is no longer in the story.");
      if (scene.state === "happened") throw new Problem("That scene is already played.");
      const [source] = await tx<{ source: string; revision: number }[]>`
        select source,revision from current_story_sources where world_id=${world} and (source=${sceneId} or source like ${`%/${sceneId}`})`;
      if (!source) throw new Problem("Turn it into a scene first.");

      const next = target(sessions, spot);
      if (spot.session && !next) throw new Problem("That session has already started.");
      let sessionId = next && asSessionId(next.id);
      if (next?.scenes.includes(sceneId)) {
        const [there] = await tx<{ id: string | null }[]>`select scene_id as id from session_beats where session_id=${next.id} and story_source=${source.source} and lifecycle='active'`;
        // Brought in once as a beat on its own, before scenes came whole.
        if (there?.id) { await moveTo(tx, next.id, there.id, spot); return { sessionId: sessionId!, started: false, scene: asSceneId(there.id) }; }
        await tx`update session_beats set lifecycle='archived',version=version+1 where session_id=${next.id} and story_source=${source.source} and lifecycle='active'`;
      }
      const started = !sessionId;
      if (!sessionId) {
        sessionId = asSessionId(randomUUID());
        const made = await repository.createSession({ worldId: world, sessionId, compositionId: asCompositionId(randomUUID()), title: called?.trim().slice(0, 120) || `Session ${Math.max(0, ...sessions.map(s => s.number)) + 1}` });
        if (made.state !== "ok") throw new Problem("Couldn’t start the next session.");
      }
      const put = await bringIn(tx, world, sessionId, scene, { doc, entities, source: source as { source: string; revision: number } });
      await moveTo(tx, sessionId, put, spot);
      return { sessionId, started, scene: put };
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
  // The GM may have typed its name already, before the story had it or without knowing it did. What they wrote there comes along, and it stands where that stood.
  const [typed] = inPlay ? [] : (await tx<{ id: string; title: string; place: string | null; position: number }[]>`select p.id,p.title,p.place_id as place,p.position from session_scenes p where p.session_id=${sessionId} and p.lifecycle='active' and p.id<>${id}
    and not exists(select 1 from session_beats b where b.scene_id=p.id and b.lifecycle='active' and b.story_source is not null) order by p.position,p.seq`).filter(p => sameTitle(p.title, scene.title));
  if (typed) {
    await tx`update session_beats set scene_id=${id},position=position+1000,version=version+1 where scene_id=${typed.id} and lifecycle='active'`;
    await tx`update session_scenes set lifecycle='archived',version=version+1 where id=${typed.id}`;
    await tx`update session_scenes set position=${typed.position},place_id=coalesce(${typed.place}::uuid,place_id) where id=${id}`;
  }
  // It runs after the scenes it follows on the canvas, and after other ways on from them, wherever those stand in the evening.
  const earlier = doc.story.links.filter(l => l.to === sceneId).map(l => l.from), near = [...new Set([...earlier, ...doc.story.links.filter(l => earlier.includes(l.from) && l.to !== sceneId).map(l => l.to)])];
  const [stand] = near.length && !typed ? await tx<{ after: number | null }[]>`select max(p.position) as after from session_scenes p join session_beats b on b.scene_id=p.id
    where p.session_id=${sessionId} and p.lifecycle='active' and b.lifecycle='active' and p.id<>${id} and split_part(reverse(b.story_source),'/',1)=any(${near.map(n => [...n].reverse().join(""))}::text[])` : [];
  if (stand?.after != null) {
    await tx`update session_scenes set position=position+1 where session_id=${sessionId} and lifecycle='active' and position>${stand.after} and id<>${id}`;
    await tx`update session_scenes set position=${stand.after + 1} where id=${id}`;
  } else if (!typed) {
    // Nothing before it is in the session, but something it leads to may be, and that comes later.
    const back = new Map(doc.story.scenes.map(s => [s.id, doc.story.links.filter(l => l.to === s.id).map(l => l.from)])), later = doc.story.scenes.filter(s => leadingTo(back, s.id).has(sceneId)).map(s => s.id);
    const [front] = later.length ? await tx<{ at: number | null }[]>`select min(p.position) as at from session_scenes p join session_beats b on b.scene_id=p.id
      where p.session_id=${sessionId} and p.lifecycle='active' and b.lifecycle='active' and p.id<>${id} and split_part(reverse(b.story_source),'/',1)=any(${later.map(n => [...n].reverse().join(""))}::text[])` : [];
    if (front?.at != null) {
      await tx`update session_scenes set position=position+1 where session_id=${sessionId} and lifecycle='active' and position>=${front.at} and id<>${id}`;
      await tx`update session_scenes set position=${front.at} where id=${id}`;
    }
  }
  // Everyone the scene names is in tonight's context, unless the GM already has them there.
  const cast = [...new Set([...named, ...here.map(e => e.entityId), ...scene.beats.flatMap(b => b.entities?.map(e => e.entityId) ?? []).filter(e => kinds.has(e))])];
  if (cast.length) await tx`insert into session_context(id,session_id,object_id,position)
    select gen_random_uuid(),${sessionId},c.id,(select coalesce(max(position),0) from session_context where session_id=${sessionId})+c.n
    from unnest(${cast}::uuid[]) with ordinality c(id,n) where not exists(select 1 from session_context x where x.session_id=${sessionId} and x.object_id=c.id)`;
  return id;
}
