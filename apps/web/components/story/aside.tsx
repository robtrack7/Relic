"use client";
import { useRef, useState } from "react";
import { Confirm } from "@/components/ui/confirm";
import { type Beat, type Entity, type Scene } from "@/lib/story/model";
import type { Unplayed } from "@/lib/story/aside";
import type { Point } from "@/lib/desk/viewport";
import { beneath } from "./around";
import { Chevron } from "./threads";
import story from "./story.module.css";
import threads from "./threads.module.css";
import styles from "./aside.module.css";

export type MissedRow = Readonly<{ key: string; scene: string; beat?: string; title: string; where?: string }>;
const keyOf = (scene: string, beat?: string) => beat ? `${scene}/${beat}` : scene;
/** What a session never reached, as rows to answer: scenes first, then beats left out of scenes that were played. */
export const missedRows = ({ scenes, beats }: Unplayed): MissedRow[] => [
  ...scenes.map(s => ({ key: keyOf(s.id), scene: s.id, title: s.title || "Untitled" })),
  ...beats.flatMap(({ scene, beats }) => beats.map(b => ({ key: keyOf(scene.id, b.id), scene: scene.id, beat: b.id, title: b.title, where: scene.title || "Untitled" })))
];

/** Each stays planned unless the GM says otherwise. */
export function NotPlayed({ rows, aside, busy, onChoose }: { rows: readonly MissedRow[]; aside: ReadonlySet<string>; busy?: ReadonlySet<string>; onChoose: (row: MissedRow, aside: boolean) => void }) {
  return <ul className={styles.missed} aria-label="Not played">
    {rows.map(row => <li key={row.key}>
      <span><strong>{row.title}</strong>{row.where ? <small>In {row.where}</small> : null}</span>
      <div role="radiogroup" aria-label={`What to do with ${row.title}`}>
        {([[false, "Keep planned"], [true, "Set aside"]] as const).map(([to, label]) =>
          <button key={label} type="button" role="radio" aria-checked={aside.has(row.key) === to} disabled={busy?.has(row.key)} onClick={() => { if (aside.has(row.key) !== to) onChoose(row, to); }}>{label}</button>)}
      </div>
    </li>)}
  </ul>;
}

export type AsideItem = Readonly<{ id: string; title: string; note?: string; text?: string; beats?: readonly string[]; who?: readonly string[] }>;
const skipped = (session?: number) => session ? `Not played in Session ${session}` : undefined;
const namesOf = (links: Beat["entities"], entities: ReadonlyMap<string, Entity>) => [...new Set((links ?? []).flatMap(l => entities.get(l.entityId)?.name ?? []))];
export const asideScene = ({ id, scene, session }: { id: string; scene: Scene; session?: number }, entities: ReadonlyMap<string, Entity>): AsideItem =>
  ({ id, title: scene.title || "Untitled", note: skipped(session), text: scene.text, beats: scene.beats.map(b => b.title), who: namesOf([...scene.entities, ...scene.beats.flatMap(b => b.entities ?? [])], entities) });
export const asideBeat = ({ id, beat, session }: { id: string; beat: Beat; session?: number }, entities: ReadonlyMap<string, Entity>): AsideItem =>
  ({ id, title: beat.title, note: skipped(session), text: beat.text, who: namesOf(beat.entities, entities) });

/** Plans the story moved past, gathered off the path. Shut until the GM wants them. */
export function SetAside({ items, label = "Set aside", onRestore, onReuse, onThrow }: {
  items: readonly AsideItem[]; label?: string; onRestore: (id: string) => void; /** Deleted scenes only come back or go. */ onReuse?: (id: string, at: Point) => void; onThrow: (id: string) => void;
}) {
  const [open, setOpen] = useState(false), [reading, setReading] = useState<string | null>(null), [asking, setAsking] = useState<AsideItem | null>(null), asked = useRef<HTMLButtonElement | null>(null);
  if (!items.length) return null;
  return <section className={threads.open} data-shut={!open || undefined} aria-label={label}>
    <button type="button" className={threads.head} aria-expanded={open} onClick={() => setOpen(!open)}><span>{label}</span><em>{items.length}</em><Chevron /></button>
    {open ? <ul className={styles.list}>{items.map(item => { const on = reading === item.id; return <li key={item.id} data-open={on || undefined}>
      <button type="button" className={styles.item} aria-expanded={on} onClick={() => setReading(on ? null : item.id)}><strong>{item.title}</strong>{item.note ? <small>{item.note}</small> : null}</button>
      {on ? <div className={styles.whole}>
        {item.text ? <p>{item.text}</p> : null}
        {item.beats?.length ? <ol>{item.beats.map((b, i) => <li key={i}>{b}</li>)}</ol> : null}
        {item.who?.length ? <small>With {item.who.join(", ")}</small> : null}
        <div>
          <button type="button" className={story.primary} onClick={() => onRestore(item.id)}>{onReuse ? "Restore plan" : "Restore"}</button>
          {onReuse ? <><button type="button" className={story.secondary} aria-haspopup="menu" onClick={event => onReuse(item.id, beneath(event.currentTarget))}>Reuse…</button>
            <button type="button" className={story.plain} onClick={() => onThrow(item.id)}>Delete</button></>
          : <button type="button" className={story.plain} aria-haspopup="dialog" onClick={event => { asked.current = event.currentTarget; setAsking(item); }}>Delete for good</button>}
        </div>
      </div> : null}
    </li>; })}</ul> : null}
    {asking ? <Confirm triggerRef={asked} title={`Delete “${asking.title}” for good?`} act="Delete for good" onClose={() => setAsking(null)} onConfirm={() => { setAsking(null); onThrow(asking.id); }}>It won’t be kept here any more.</Confirm> : null}
  </section>;
}
