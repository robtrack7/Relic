"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { anchorRole, linkState, type Entity, type Scene, type SceneState, type StoryDoc, type StorySession } from "@/lib/story/model";
import { BEAT, paysOffIn, standBeats } from "@/lib/story/room";
import { nextSession, preparedFor } from "@/lib/story/view";
import { curveBetween } from "./links";
import { Line } from "./beats";
import { KindGlyph } from "./orbit";
import { Keep } from "./open-card";
import { Picture } from "./picture";
import { linkedTo } from "./scene-card";
import canvas from "./story.module.css";
import styles from "./scene-room.module.css";

type Linked = Entity & { part?: string };
type Adding = { after?: string; from?: string };
const DOOR = { width: 116, height: 146, gap: 70 };
const STEP = BEAT.width + BEAT.gap;

/**
 * Inside a scene: everything in it at a size to work with, and doors to the
 * scenes on either side. It is the same story, only closer.
 */
export function SceneRoom({ doc, scene, entities, sessions, preparing, onBack, onGo, onWords, onBeat, onBeatWords, onMoveBeat, onBeatMenu, onLink, onPick, onMore, onPicture, onCast, onPrepare }: {
  doc: StoryDoc; scene: Scene; entities: ReadonlyMap<string, Entity>; sessions: readonly StorySession[]; preparing?: boolean;
  onBack: () => void; onGo: (id: string) => void;
  onWords: (words: { title: string; text: string }) => void;
  onBeat: (title: string, where: Adding) => void;
  onBeatWords: (beatId: string, words: { title?: string; text?: string }) => void;
  onMoveBeat: (beatId: string, to: number) => void;
  onBeatMenu: (beatId: string, point: { x: number; y: number }) => void;
  onLink: (at: HTMLElement, beatId?: string) => void;
  onPick: (entity: Linked, at: HTMLElement, beatId?: string) => void;
  onMore: (entity: Linked, at: HTMLElement, beatId?: string) => void;
  onPicture: (at: HTMLElement) => void;
  onCast: (entityId: string, beatId: string) => void;
  onPrepare?: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [adding, setAdding] = useState<Adding | null>(null);
  const [held, setHeld] = useState<{ kind: "cast"; entity: Linked; x: number; y: number; over?: string } | { kind: "beat"; id: string; dx: number } | null>(null);
  const start = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const locked = !!scene.record;
  useEffect(() => { root.current?.focus({ preventScroll: true }); root.current?.scrollTo(0, 0); setAdding(null); }, [scene.id]);

  const linked = linkedTo(scene, entities), cast = linked.filter(e => e.kind === "person" || e.kind === "faction"), place = linked.find(e => e.kind === "place");
  const things = linked.filter(e => e !== place && !cast.includes(e)), picture = scene.image ?? place?.image;
  const byId = new Map(doc.story.scenes.map(s => [s.id, s]));
  const into = doc.story.links.filter(l => l.to === scene.id).flatMap(l => byId.get(l.from) ?? []), out = doc.story.links.filter(l => l.from === scene.id).flatMap(l => byId.get(l.to) ?? []);

  /* Everything in the middle stands on one measured floor, so lines can join it. */
  const floor = useMemo(() => {
    const beats = [...scene.beats];
    if (adding || !beats.length) {
      const blank = { id: "new", title: "", ...(adding?.from ? { from: adding.from } : {}) };
      beats.splice(adding?.after ? beats.findIndex(b => b.id === adding.after) + 1 : beats.length, 0, blank);
    }
    const stands = standBeats(beats), columns = Math.max(0, ...stands.map(s => s.column)) + 1;
    const up = Math.max(0, ...stands.map(s => -s.row)) * BEAT.row, down = Math.max(0, ...stands.map(s => s.row)) * BEAT.row;
    const doors = (n: number) => (n * (DOOR.height + 22) - 22) / 2;
    const middle = Math.max(up + 56, doors(into.length), doors(out.length)), height = middle + Math.max(down + 56, doors(into.length), doors(out.length));
    const left = into.length ? DOOR.width + DOOR.gap : 0, width = left + columns * STEP - BEAT.gap + (out.length ? DOOR.gap + DOOR.width : 0);
    return { stands, columns, middle, height, left, width, at: new Map(stands.map(s => [s.beat.id, { x: left + s.column * STEP, y: middle + s.row * BEAT.row }])) };
  }, [adding, into.length, out.length, scene.beats]);
  const doorY = (i: number, n: number) => floor.middle + (i - (n - 1) / 2) * (DOOR.height + 22);
  const ends = floor.stands.filter(s => !floor.stands.some(o => o.from.includes(s.beat.id)));

  /* Clues stand beneath the beat they turn up in. */
  const notes = useMemo(() => {
    let next = floor.left;
    return things.map(e => {
      const beat = scene.beats.find(b => b.entities?.some(l => l.entityId === e.id)), under = beat && floor.at.get(beat.id);
      return { e, beat, x: under?.x ?? -1, from: under, pays: paysOffIn(doc.story, scene, e.id) };
    }).sort((a, b) => a.x - b.x || 0).map(n => { const x = Math.max(next, n.x); next = x + BEAT.width + 24; return { ...n, x }; });
  }, [doc.story, floor, scene, things]);

  const drag = {
    onPointerMove: (event: React.PointerEvent) => {
      const from = start.current;
      if (!from || !held) return;
      if (!from.moved && Math.hypot(event.clientX - from.x, event.clientY - from.y) < 5) return;
      from.moved = true;
      if (held.kind === "beat") setHeld({ ...held, dx: event.clientX - from.x });
      else setHeld({ ...held, x: event.clientX, y: event.clientY, over: document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-room-beat]")?.dataset.roomBeat });
    },
    onPointerUp: (event: React.PointerEvent) => {
      const from = start.current, was = held;
      start.current = null;
      setHeld(null);
      if (!was || !from) return;
      if (was.kind === "cast") { if (from.moved && was.over) onCast(was.entity.id, was.over); return; }
      if (!from.moved) return;
      const main = floor.stands.filter(s => !s.beat.from && s.beat.id !== "new"), x = (floor.at.get(was.id)?.x ?? 0) + event.clientX - from.x;
      const others = main.filter(s => s.beat.id !== was.id), before = others.filter(s => (floor.at.get(s.beat.id)?.x ?? 0) < x).at(-1);
      const rest = scene.beats.filter(b => b.id !== was.id);
      onMoveBeat(was.id, before ? rest.findIndex(b => b.id === before.beat.id) + 1 + rest.filter(b => b.from === before.beat.id).length : 0);
    },
    onPointerCancel: () => { start.current = null; setHeld(null); }
  };
  const take = (event: React.PointerEvent, what: NonNullable<typeof held>) => {
    if (event.button !== 0 || (event.target as Element).closest("input, textarea, button")) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { x: event.clientX, y: event.clientY, moved: false };
    setHeld(what);
  };

  const ready = preparedFor(sessions, scene.id), state = (other?: SceneState) => linkState(scene.state, other ?? scene.state);
  const line = (key: string, a: { x: number; y: number }, b: { x: number; y: number }, as: SceneState) => {
    const [p, q, r, s] = curveBetween(a, b);
    return <path key={key} data-state={as} d={`M${p.x} ${p.y}C${q.x} ${q.y} ${r.x} ${r.y} ${s.x} ${s.y}`} />;
  };
  const noteTop = floor.height + 44;
  return (
    <div ref={root} className={styles.room} role="group" aria-label={`Inside ${scene.title}`} tabIndex={-1} data-editing>
      <header className={styles.head}>
        <div className={styles.words}>
          <button type="button" className={styles.back} onClick={onBack}><svg width="9" height="12" viewBox="0 0 9 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 1.5 2.5 6 7 10.5" /></svg>{doc.story.name}</button>
          {locked ? <h2 className={styles.title}>{scene.title}</h2> : <Keep multiline className={styles.title} label="Scene title" value={scene.title} onKeep={title => title && onWords({ title, text: scene.text })} />}
          {locked ? <p className={styles.prose}>{scene.text}</p> : <Keep multiline className={styles.prose} label="What happens in this scene" placeholder="What happens here?" value={scene.text} onKeep={text => onWords({ title: scene.title, text })} />}
        </div>
        <div className={styles.cast}>
          {cast.slice(0, 4).map(e => (
            <figure key={e.id} onPointerDown={event => take(event, { kind: "cast", entity: e, x: event.clientX, y: event.clientY })} {...drag}>
              <span data-plain={!e.image || undefined}>{e.image ? <Picture src={e.image} width={248} height={284} /> : <KindGlyph kind={e.kind} />}</span>
              <figcaption><button type="button" onClick={event => onPick(e, event.currentTarget)} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); onMore(e, event.currentTarget); }}>{e.name}</button>{e.part}</figcaption>
            </figure>
          ))}
          {locked ? null : <button type="button" className={styles.more} aria-label="Link someone or something" title="Who or what is here?" onClick={event => onLink(event.currentTarget)}>
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true"><path d="M10 5v10M5 10h10" /></svg>
          </button>}
        </div>
        {picture || !locked ? (
          <figure className={styles.place}>
            {locked ? picture ? <Picture src={picture} width={640} height={440} /> : null
              : <button type="button" data-empty={!picture || undefined} aria-label={picture ? "Change the picture" : "Add a picture"} title={picture ? "Change the picture" : undefined} onClick={event => onPicture(event.currentTarget)}>{picture ? <Picture src={picture} width={640} height={440} /> : "Add a picture"}</button>}
            {place ? <figcaption><button type="button" onClick={event => onPick(place, event.currentTarget)} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); onMore(place, event.currentTarget); }}>{place.name}</button></figcaption> : null}
          </figure>
        ) : null}
      </header>

      <div className={styles.lane} tabIndex={-1}>
        <div className={styles.floor} style={{ width: Math.max(floor.width, ...notes.map(n => n.x + BEAT.width)), height: noteTop + (notes.length ? 156 : 0) }}>
          <svg width="1" height="1" aria-hidden="true">
            {floor.stands.flatMap(s => s.from.map(id => { const a = floor.at.get(id)!, b = floor.at.get(s.beat.id)!; return line(`${id}>${s.beat.id}`, { x: a.x + BEAT.width, y: a.y }, b, scene.state); }))}
            {into.map((s, i) => line(`in-${s.id}`, { x: DOOR.width, y: doorY(i, into.length) }, { x: floor.left, y: floor.middle }, state(s.state)))}
            {out.map((s, i) => ends.map(e => { const a = floor.at.get(e.beat.id)!; return line(`out-${s.id}-${e.beat.id}`, { x: a.x + BEAT.width, y: a.y }, { x: floor.width - DOOR.width, y: doorY(i, out.length) }, state(s.state)); }))}
            {notes.map(n => n.from ? <path key={n.e.id} data-clue d={`M${n.from.x + 70} ${n.from.y + 20}C${n.from.x + 70} ${n.from.y + 80} ${n.x + 70} ${noteTop - 60} ${n.x + 70} ${noteTop}`} /> : null)}
          </svg>
          {into.map((s, i) => <Door key={s.id} scene={s} doc={doc} x={0} y={doorY(i, into.length)} onGo={onGo} />)}
          {out.map((s, i) => <Door key={s.id} scene={s} doc={doc} x={floor.width - DOOR.width} y={doorY(i, out.length)} onGo={onGo} />)}
          {floor.stands.map(({ beat }) => {
            const at = floor.at.get(beat.id)!, lifted = held?.kind === "beat" && held.id === beat.id;
            if (beat.id === "new") return (
              <div key="new" className={styles.beat} data-new style={{ left: at.x, top: at.y }}>
                {locked ? <span className={styles.beatText}>Nothing more was recorded.</span>
                  : <Line key={adding ? "adding" : "first"} label={adding?.from ? "Or this happens" : "What happens?"} onDone={(title, more) => { const where = adding ?? {}; setAdding(null); if (title.trim()) { onBeat(title.trim(), where); if (more) setAdding({}); } }} />}
              </div>
            );
            const who = (beat.entities ?? []).flatMap(l => { const e = entities.get(l.entityId); return e && e.kind !== "clue" ? [{ ...e, part: l.part }] : []; });
            return (
              <div key={beat.id} className={styles.beat} data-room-beat={beat.id} data-lifted={lifted || undefined} data-target={(held?.kind === "cast" && held.over === beat.id) || undefined}
                style={{ left: at.x, top: at.y, ...(lifted ? { translate: `${held.dx}px -50%` } : {}) }}
                onPointerDown={locked ? undefined : event => take(event, { kind: "beat", id: beat.id, dx: 0 })} {...drag}
                onContextMenu={event => { if (locked) return; event.preventDefault(); onBeatMenu(beat.id, { x: event.clientX, y: event.clientY }); }}>
                {locked ? <strong className={styles.beatTitle}>{beat.title}</strong> : <Keep multiline className={styles.beatTitle} label="Beat" value={beat.title} onKeep={title => title && onBeatWords(beat.id, { title })} />}
                {locked ? <span className={styles.beatText}>{beat.text}</span> : <Keep multiline className={styles.beatText} label={`More about ${beat.title}`} placeholder="Anything more" value={beat.text ?? ""} onKeep={text => onBeatWords(beat.id, { text })} />}
                {who.length ? <div className={styles.who}>{who.map(e => <button key={e.id} type="button" className={canvas.portrait} title={e.part ? `${e.name}. ${e.part}` : e.name} aria-label={e.name} onClick={event => onPick(e, event.currentTarget, beat.id)} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); onMore(e, event.currentTarget, beat.id); }}>{e.image ? <Picture src={e.image} width={52} /> : <KindGlyph kind={e.kind} />}</button>)}</div> : null}
                {locked ? null : <>
                  <button type="button" className={styles.next} aria-label={`What follows ${beat.title}`} title="What happens next" onClick={() => setAdding(beat.from ? { from: beat.id } : { after: beat.id })} />
                  <button type="button" className={styles.branch} aria-label={`Branch from ${beat.title}`} title="Another way it could go" onClick={() => setAdding({ from: beat.id })} />
                  <button type="button" className={styles.person} aria-label={`Link someone to ${beat.title}`} title="Who or what is in this beat?" onClick={event => onLink(event.currentTarget, beat.id)}>
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true"><path d="M6 2.5v7M2.5 6h7" /></svg>
                  </button>
                </>}
              </div>
            );
          })}
          {notes.map(({ e, x, pays, beat }) => (
            <div key={e.id} className={styles.clue} data-picture={e.image ? "" : undefined} style={{ left: x, top: noteTop }}>
              {e.image ? <Picture src={e.image} width={356} height={176} /> : null}
              <button type="button" onClick={event => onPick(e, event.currentTarget, beat?.id)} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); onMore(e, event.currentTarget, beat?.id); }}>{e.name}</button>
              {pays ? <span>Pays off in <button type="button" onClick={() => onGo(pays.id)}>{pays.title}</button></span> : e.part ? <span>{e.part}</span> : null}
            </div>
          ))}
        </div>
      </div>

      <div className={`${canvas.pill} ${styles.foot}`}>
        {scene.state === "happened" ? <span>{scene.session ? `Happened in Session ${scene.session}` : "This has happened"}</span>
          : ready ? <><span>Ready for Session {ready.number}</span><a className={canvas.primary} href={`/session/${ready.id}`}>{ready.state === "in_play" ? "Back to the table" : "Play from here"}</a></>
          : <><span>Not in a session yet</span><button type="button" className={canvas.primary} disabled={!onPrepare || preparing} onClick={onPrepare}>{preparing ? "Preparing…" : `Prepare for Session ${sessions.find(s => s.state === "planned" || s.state === "ready")?.number ?? nextSession(sessions)}`}</button></>}
      </div>
      {held?.kind === "cast" && start.current?.moved ? (
        <div className={styles.carried} style={{ transform: `translate(${held.x}px, ${held.y}px)` }}><span>{held.entity.image ? <Picture src={held.entity.image} width={104} /> : <KindGlyph kind={held.entity.kind} />}</span></div>
      ) : null}
    </div>
  );
}

const Door = ({ scene, doc, x, y, onGo }: { scene: Scene; doc: StoryDoc; x: number; y: number; onGo: (id: string) => void }) => (
  <button type="button" className={styles.door} data-state={scene.state} style={{ left: x, top: y }} onClick={() => onGo(scene.id)}>
    <span>{scene.title}</span>{scene.kind === "anchor" ? <small>{anchorRole(doc.story.links, scene.id)}</small> : null}
  </button>
);
