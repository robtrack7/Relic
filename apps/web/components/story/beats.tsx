"use client";
import { memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Beat, Entity } from "@/lib/story/model";
import { gather } from "@/lib/story/orbit";
import { beatDots, beatStep } from "@/lib/story/view";
import type { Growing, Hands } from "./hands";
import { Orbit, ORBIT_TUNING } from "./orbit";
import styles from "./beats.module.css";
import { NEVER_MS, useDwell } from "./use-dwell";

const FAN = { width: 22, height: 22 };

/**
 * A scene's beats, as connected dots beneath its card. Resting on a dot opens it
 * where it stands: the dot becomes its title and the ones after it move along.
 */
export const Beats = memo(function Beats({ sceneId, beats, entities, hands, growing, above, width, quiet, held, calm, locked }: {
  sceneId: string; beats: readonly Beat[]; entities: ReadonlyMap<string, Entity>; hands: Hands;
  growing?: Growing | null;
  above?: boolean;
  /** How wide the card is. The dots close up rather than run past it. */
  width: number;
  /** Something else has the GM's attention. */
  quiet?: boolean;
  /** The beat whose fan has a menu open. */
  held?: string;
  calm?: boolean;
  /** A settled record's beats are history. */
  locked?: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [extra, setExtra] = useState(0);
  const pill = useRef<HTMLDivElement>(null);
  const shown = editing ?? (quiet ? null : open);

  const [step, dots] = useMemo(() => {
    const spread = (all: readonly Beat[]) => { const x = beatStep(all, width - 72, 20); return [x, beatDots(all, { x, y: 12 })] as const; };
    if (!growing) return spread(beats);
    const list = [...beats], blank: Beat = { id: "new", title: "", ...(growing.from ? { from: growing.from } : {}) };
    list.splice(growing.after ? list.findIndex(b => b.id === growing.after) + 1 : list.length, 0, blank);
    return spread(list);
  }, [beats, growing, width]);
  const wide = growing ? "new" : shown;
  const opened = dots.find(d => d.beat.id === wide);

  useLayoutEffect(() => {
    const node = pill.current;
    if (!wide || !node) { setExtra(0); return; }
    const measure = () => setExtra(node.offsetWidth - 8);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(node);
    return () => watch.disconnect();
  }, [wide, editing]);

  const beat = beats.find(b => b.id === shown);
  const linked = useMemo(() => (beat?.entities ?? []).flatMap(l => { const e = entities.get(l.entityId); return e ? [{ ...e, part: l.part }] : []; }), [beat, entities]);
  const orbiters = useMemo(() => gather(linked, 5), [linked]);
  const { phase, enter, leave, open: fan, close } = useDwell({ wait: calm ? NEVER_MS : ORBIT_TUNING.wait, held: !!held, disabled: quiet || !!editing || !!(locked && beat && !orbiters.length) });
  const fanned = phase === "open" || phase === "pressed" || phase === "closing";

  if (!beats.length && !growing) return locked ? null : (
    <button type="button" className={styles.first} data-above={above || undefined} aria-label="Add a beat to this scene" title="What happens first?"
      onPointerDown={event => event.stopPropagation()} onClick={() => hands.growing({ sceneId })}>
      <svg width="9" height="9" viewBox="0 0 9 9" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" aria-hidden="true"><path d="M4.5 1.5v6M1.5 4.5h6" /></svg>
    </button>
  );

  const push = (x: number) => opened && x > opened.x ? extra : 0;
  const main = dots.filter(d => d.main);
  const finish = (title: string, more: boolean) => {
    if (!growing) return;
    hands.growing(null);
    if (title.trim()) hands.beat(sceneId, title.trim(), { after: growing.after, from: growing.from }, more);
  };
  const last = main.at(-1)!, more = !locked && !growing && !editing && !fanned;
  const top = above ? { bottom: "calc(100% + 11px)" } : { top: "calc(100% + 11px)" };
  return (
    <div className={styles.beats} data-fanned={fanned || undefined} data-beats role="group" aria-label="Beats" style={{ ...top, width: Math.max(...dots.map(d => d.x)) + 12 + extra + (more ? 30 : 0), height: Math.max(...dots.map(d => d.y)) + 6 }}
      onPointerLeave={() => { if (!fanned) setOpen(null); }}>
      {main.slice(1).map((d, i) => {
        const from = main[i]!, start = from.x + (from.beat.id === wide ? extra : push(from.x)), end = d.x + push(d.x);
        return <span key={d.beat.id} className={styles.run} style={{ translate: `${start}px 0`, width: end - start, top: d.y }} />;
      })}
      {dots.map(d => d.from ? (
        <svg key={d.beat.id} className={styles.branch} width="1" height="1" aria-hidden="true" style={{ translate: `${d.x + push(d.x)}px ${d.y}px` }}>
          <path d={d.from.y === d.y ? `M${-step} 0H0` : `M${-step} ${d.from.y - d.y}C${-step * .55} ${d.from.y - d.y} ${-step * .65} 0 0 0`} />
        </svg>
      ) : null)}
      {dots.map((d, i) => {
        const { id, title } = d.beat, wideHere = wide === id;
        return (
          <div key={id} className={styles.spot} data-open={wideHere || undefined} style={{ translate: `${d.x + push(d.x)}px ${d.y}px` }}>
            {wideHere && fanned ? <div className={styles.fan}><Orbit label={`In ${title}`} arrangement="fan" card={FAN} phase={phase} entities={orbiters} owner={id} held={held === id} onEnter={enter} onLeave={() => { leave(); }}
              onClose={() => { if (held) return; close(); setOpen(null); }} onPick={(entity, at) => hands.pick(sceneId, id, entity, at)} onMore={(entity, at) => hands.more(sceneId, id, entity, at)} onAdd={locked ? undefined : at => hands.link(sceneId, id, at)} /></div> : null}
            {id === "new" || editing === id ? (
              <div ref={pill} className={styles.pill} data-editing>
                <i aria-hidden="true" />
                <Line initial={title} label={id === "new" ? "What happens?" : "Beat"}
                  onDone={(text, more) => { if (id === "new") finish(text, more); else { setEditing(null); if (text.trim() && text.trim() !== title) hands.retitle(sceneId, id, text.trim()); } }} />
              </div>
            ) : (
              <button type="button" className={styles.dot} data-first={i === 0 || undefined} data-beat={locked ? undefined : id} aria-label={title} aria-expanded={wideHere}
                onPointerEnter={() => { if (quiet || held) return; if (open !== id && fanned) return; setOpen(id); enter(); }} onPointerLeave={leave}
                onFocus={event => { if (event.currentTarget.matches(":focus-visible")) setOpen(id); }} onBlur={() => { if (!fanned) setOpen(null); }}
                onClick={() => { if (!locked) { close(); setEditing(id); } }}
                onContextMenu={event => { if (locked) return; event.preventDefault(); event.stopPropagation(); close(); hands.beatMenu(sceneId, id, { x: event.clientX, y: event.clientY }); }}
                onKeyDown={event => {
                  if (event.key.toLowerCase() === "e" && !event.ctrlKey && !event.metaKey) { event.preventDefault(); event.stopPropagation(); fan(); }
                  else if (event.key === "Escape" && fanned) { event.preventDefault(); event.stopPropagation(); close(); }
                  else if ((event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) && !locked) {
                    event.preventDefault(); event.stopPropagation();
                    const r = event.currentTarget.getBoundingClientRect();
                    hands.beatMenu(sceneId, id, { x: r.left, y: r.bottom + 6 });
                  }
                }}>
                {wideHere ? <span ref={pill as React.RefObject<HTMLDivElement>} className={styles.pill} aria-hidden="true"><i />{title}</span> : null}
              </button>
            )}
          </div>
        );
      })}
      {more ? <button type="button" className={styles.more} data-more aria-label="Add another beat" title="What else happens?"
        style={{ translate: `${last.x + push(last.x) + 22}px ${last.y}px` }}
        onPointerDown={event => event.stopPropagation()} onClick={() => hands.growing({ sceneId })}>
        <svg width="9" height="9" viewBox="0 0 9 9" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" aria-hidden="true"><path d="M4.5 1.5v6M1.5 4.5h6" /></svg>
      </button> : null}
    </div>
  );
});

/** One line of writing that grows with its words. Enter keeps it, Tab keeps it and goes on, Escape lets it go. */
export function Line({ initial = "", label, className, stays, onDone }: { initial?: string; label: string; className?: string; /** It is always there to write in, so leaving it empty finishes nothing. */ stays?: boolean; onDone: (text: string, more: boolean) => void }) {
  const [text, setText] = useState(initial);
  const done = useRef(false);
  const finish = (value: string, more = false) => { if (!done.current && !(stays && !value.trim())) { done.current = true; onDone(value, more); } };
  return (
    <span className={`${styles.grow} ${className ?? ""}`} data-value={text || label} data-editing>
      <input value={text} placeholder={label} aria-label={label} maxLength={300} size={1} autoFocus onFocus={event => event.currentTarget.select()}
        onChange={event => setText(event.target.value)} onBlur={() => finish(text)}
        onKeyDown={event => {
          event.stopPropagation();
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter" || (event.key === "Tab" && !event.shiftKey && text.trim())) { event.preventDefault(); finish(text, event.key === "Tab"); }
          else if (event.key === "Escape") { event.preventDefault(); if (stays) { setText(""); event.currentTarget.blur(); } else finish(initial); }
        }} />
    </span>
  );
}
