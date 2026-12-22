"use client";
import { useRef, useState } from "react";
import { FloatingSurface } from "@/components/ui/floating-surface";
import type { Stretch } from "@/lib/story/arcs";
import type { Viewport } from "@/lib/desk/viewport";
import form from "./menus.module.css";
import styles from "./story.module.css";

/** The space Now's own pill takes to the right of its line. */
const PILL = 78;
const said = (n: number) => n === 1 ? "1 scene" : `${n} scenes`;

/** Planned sessions as they stand on the canvas: a line where each ends, and its name above the scenes it holds. */
export function ArcLines({ stretches, next, start, hasNow, viewport, height, onMove, onEdit, onPlan }: {
  stretches: readonly Stretch[]; /** The number the next one would have, or nothing when there is no room to offer it. */ next?: number;
  start: number; hasNow: boolean; viewport: Viewport; height: number;
  onMove: (session: number, by: number) => void; onEdit: (session: number, at: Element) => void; onPlan: () => void;
}) {
  const X = (x: number) => Math.round(x * viewport.scale + viewport.x), last = stretches.at(-1);
  return <>
    {stretches.map((s, i) => {
      const right = X(s.to), left = i ? X(s.from) : X(start) + (hasNow ? PILL : 0), room = right - left - 24, name = `Session ${s.session}`;
      return <div key={s.session} className={styles.arc}>
        <span className={styles.arcLine} data-arc={s.session} aria-hidden="true" style={{ height: Math.max(0, height - 300), transform: `translateX(${right}px)` }} />
        {room > 14 ? <div className={styles.arcName} style={{ transform: `translateX(${(left + right) / 2}px)` }}>
          <button type="button" style={{ maxWidth: room }} title={s.aim || s.name} onClick={event => onEdit(s.session, event.currentTarget)}>
            <strong>{room < 74 ? <span className={styles.unseen}>Session </span> : "Session "}{s.session}</strong>{s.name && room > 190 ? <> <span>{s.name}</span></> : room > 130 ? <> <small>{said(s.scenes.length)}</small></> : null}
          </button>
        </div> : null}
        <button type="button" className={styles.arcGrip} data-arc={s.session} aria-label={`End of ${name}. Arrow keys move it`} data-number={room > 14 ? undefined : ""} title={`${name} ends here. Drag to move it.`} style={{ transform: `translateX(${right}px)` }}
          onKeyDown={event => { const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key]; if (!by) return; event.preventDefault(); event.stopPropagation(); onMove(s.session, by * (event.shiftKey ? 120 : 24)); }}>{room > 14 ? null : s.session}</button>
      </div>;
    })}
    {next ? <div className={styles.arc}><button type="button" className={styles.arcPlan} style={{ transform: `translateX(${last ? X(last.to) + 14 : X(start) + (hasNow ? PILL : 6)}px)` }} onClick={onPlan}>Plan Session {next}</button></div> : null}
  </>;
}

/** What one planned session is for, and what to do with it next. */
export function ArcEditor({ triggerRef, stretch, titles, ready, busy, onClose, onSave, onPrepare, onAsk, onRemove }: {
  triggerRef: React.RefObject<HTMLElement | null>; stretch: Stretch; titles: readonly string[]; /** Everything here is already in the session. */ ready: boolean; busy?: boolean;
  onClose: (restore: boolean) => void; onSave: (words: { name: string; aim: string }) => void; /** Only the next session can be prepared. */ onPrepare?: () => void; onAsk?: () => void; onRemove: () => void;
}) {
  const [name, setName] = useState(stretch.name ?? ""), [aim, setAim] = useState(stretch.aim ?? ""), saved = useRef(false);
  const save = () => { if (saved.current) return; saved.current = true; if (name.trim() !== (stretch.name ?? "") || aim.trim() !== (stretch.aim ?? "")) onSave({ name, aim }); };
  const act = (then: () => void) => () => { save(); onClose(false); then(); };
  return (
    <FloatingSurface open onClose={restore => { save(); onClose(restore); }} triggerRef={triggerRef} label={`Session ${stretch.session}`} placement="bottom" align="center" role="dialog" width={320}>
      <div className={form.form} onKeyDown={event => { if (event.key !== "Escape") event.stopPropagation(); if (event.key === "Enter" && event.target instanceof HTMLInputElement) { event.preventDefault(); save(); onClose(true); } }}>
        <label>Session {stretch.session}<input value={name} maxLength={120} placeholder="Give it a name" onChange={event => setName(event.target.value)} /></label>
        <label>What you want from it<textarea value={aim} maxLength={600} rows={3} placeholder="Where it should get to, who should turn up, what to put in their way" onChange={event => setAim(event.target.value)} /></label>
        <p className={form.told}>{titles.length ? titles.length > 5 ? `${titles.slice(0, 5).join(" · ")} · ${titles.length - 5} more` : titles.join(" · ") : "No scenes yet. Drag some in, or move its line."}</p>
        <div className={form.arcActions}>
          {onPrepare && !ready ? <button type="button" data-primary disabled={busy || !titles.length} onClick={act(onPrepare)}>Prepare it</button> : null}
          {ready && stretch.started ? <a href={`/session/${stretch.started.id}?view=story`}>Open preparation</a> : null}
          {onAsk ? <button type="button" onClick={act(onAsk)}>Write it with the Librarian</button> : null}
          <button type="button" className={form.remove} onClick={() => { saved.current = true; onRemove(); }}>Remove</button>
        </div>
      </div>
    </FloatingSurface>
  );
}
