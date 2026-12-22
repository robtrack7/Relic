"use client";
import { useLayoutEffect, useRef, useState } from "react";
import type { Beat, Entity, Scene } from "@/lib/story/model";
import { KindGlyph } from "./orbit";
import { Picture } from "./picture";
import { linkedTo } from "./scene-card";
import styles from "./story.module.css";

export const OPEN_WIDTH = 412;

/** A scene opened where it stands: its words, its beats, who is in it. The story stays around it. */
export function OpenCard({ scene, x, y, width, height, entities, onGrown, onWords, onClose, onBeat, onRetitle, onDrop, onLink, onPick, onMore, onInside }: {
  scene: Scene; x: number; y: number; width: number; height: number; entities: ReadonlyMap<string, Entity>;
  onGrown: (height: number) => void; onWords: (words: { title: string; text: string }) => void; onClose: () => void;
  onBeat: (title: string, from?: string) => void; onRetitle: (beatId: string, title: string) => void; onDrop: (beatId: string) => void;
  onLink: (at: HTMLElement) => void; onPick: (entity: Entity & { part?: string }, at: HTMLElement) => void; onMore: (entity: Entity & { part?: string }, at: HTMLElement) => void; onInside: () => void;
}) {
  const inner = useRef<HTMLDivElement>(null);
  const [next, setNext] = useState("");
  const [branching, setBranching] = useState<string | null>(null);
  useLayoutEffect(() => {
    const node = inner.current;
    if (!node) return;
    const measure = () => onGrown(node.offsetHeight + 2);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(node);
    return () => watch.disconnect();
  }, [onGrown]);
  const linked = linkedTo(scene, entities), place = linked.find(e => e.kind === "place"), others = linked.filter(e => e !== place);
  const steps = stepsOf([...scene.beats, { id: NEXT, title: "", ...(branching ? { from: branching } : {}) }]), beside = new Set(steps.filter(s => s.depth).map(s => s.row));
  return (
    <div className={styles.opened} data-editing style={{ transform: `translate(${x}px, ${y}px)`, width, height }} role="group" aria-label={`${scene.title}, open`}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === "Escape" || (event.key === "Enter" && event.target instanceof HTMLTextAreaElement)) { event.preventDefault(); onClose(); }
      }}>
      <div ref={inner} className={styles.openedInner}>
        <div className={styles.editor}>
          <Keep multiline autoFocus className={styles.title} label="Scene title" value={scene.title} onKeep={title => title && onWords({ title, text: scene.text })} />
          <Keep multiline className={styles.text} label="What happens in this scene" placeholder="What happens here?" value={scene.text} onKeep={text => onWords({ title: scene.title, text })} />
        </div>
        <ol className={styles.steps} aria-label="Beats">
          {steps.map(({ beat, row, depth, up }) => {
            const at = { gridRow: row + 1, "--depth": depth, "--up": up } as React.CSSProperties, shape = { "data-side": depth ? (depth > 1 ? "deep" : "") : undefined, "data-up": up > 0 || undefined, "data-wide": (!depth && !beside.has(row)) || undefined };
            return beat.id === NEXT ? (
              <li key={`${NEXT}-${branching ?? ""}`} data-new {...shape} style={at}>
                <input autoFocus={!!branching} value={next} maxLength={300} placeholder={branching ? "Or this happens" : scene.beats.length ? "What else happens here?" : "What happens first?"} aria-label="Add a beat" onChange={event => setNext(event.target.value)}
                  onKeyDown={event => {
                    if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); if (next.trim()) { onBeat(next.trim(), branching ?? undefined); setNext(""); setBranching(null); } }
                    else if (event.key === "Escape" && (next || branching)) { event.preventDefault(); event.stopPropagation(); setNext(""); setBranching(null); }
                  }}
                  onBlur={() => { if (next.trim()) { onBeat(next.trim(), branching ?? undefined); setNext(""); } setBranching(null); }} />
              </li>
            ) : (
              <li key={beat.id} {...shape} style={at} title={beat.title}>
                <Keep value={beat.title} label={`Beat: ${beat.title}`} onKeep={title => title ? onRetitle(beat.id, title) : onDrop(beat.id)} />
                <button type="button" aria-label={`Branch from ${beat.title}`} title="Another way it could go" onClick={() => setBranching(beat.id)}>
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" aria-hidden="true"><path d="M3 2v3c0 3 2 4 7 4M8 7l2.5 2L8 11" /></svg>
                </button>
              </li>
            );
          })}
        </ol>
        <div className={styles.openedFoot}>
          {others.slice(0, 5).map(e => <button key={e.id} type="button" className={styles.portrait} aria-label={e.name} title={e.part ? `${e.name}. ${e.part}` : e.name} onClick={event => onPick(e, event.currentTarget)} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); onMore(e, event.currentTarget); }}>{e.image ? <Picture src={e.image} width={72} /> : <KindGlyph kind={e.kind} />}</button>)}
          <button type="button" className={styles.portrait} data-add aria-label="Link someone or something" title="Who or what is here?" onClick={event => onLink(event.currentTarget)}>
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true"><path d="M10 5v10M5 10h10" /></svg>
          </button>
          <span>{others.length < 4 ? place?.name : null}</span>
          <button type="button" className={styles.secondary} onClick={onInside}>Go inside</button>
        </div>
      </div>
    </div>
  );
}

type Step = { beat: Beat; row: number; depth: number; up: number };
/** Not yet a beat: where the next one is being written. */
const NEXT = "next";
/**
 * Beats in two columns, as they run: what happens down the left, and each way it
 * could branch to the right of the beat it leaves. A branch of a branch steps in
 * beneath it. `up` is how many rows back a beat joins from.
 */
export function stepsOf(beats: readonly Beat[]): Step[] {
  const here = new Set(beats.map(b => b.id)), branches = (id: string) => beats.filter(b => b.from === id);
  const steps: Step[] = [];
  let row = -1, side = 0;
  const branch = (beat: Beat, depth: number, from: number) => {
    const at = side++;
    steps.push({ beat, row: at, depth, up: at - from });
    for (const b of branches(beat.id)) branch(b, depth + 1, at);
  };
  for (const beat of beats.filter(b => !b.from || !here.has(b.from))) {
    const out = branches(beat.id), last = row;
    row = out.length ? Math.max(row + 1, side) : row + 1;
    steps.push({ beat, row, depth: 0, up: last < 0 ? 0 : row - last });
    side = Math.max(side, row);
    if (out.length) for (const b of out) branch(b, 1, row);
  }
  return steps;
}

/** A field that keeps its words when the GM leaves it or presses Enter. Escape first lets go of what was typed. */
export function Keep({ value, label, placeholder, className, multiline, autoFocus, onKeep }: { value: string; label: string; placeholder?: string; className?: string; multiline?: boolean; autoFocus?: boolean; onKeep: (text: string) => void }) {
  const [text, setText] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const dropped = useRef(false);
  useLayoutEffect(() => { const node = field.current; if (multiline && node) { node.style.height = "0"; node.style.height = `${node.scrollHeight}px`; } });
  const keep = () => { if (!dropped.current && text !== null && text.trim() !== value) onKeep(text.trim()); dropped.current = false; setText(null); };
  const shared = {
    className, value: text ?? value, placeholder, "aria-label": label, autoFocus,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setText(event.target.value), onBlur: keep,
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (event.nativeEvent.isComposing) { event.stopPropagation(); return; }
      if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.blur(); }
      else if (event.key === "Escape" && text !== null) { event.preventDefault(); event.stopPropagation(); dropped.current = true; event.currentTarget.blur(); }
      else if (event.key !== "Escape") event.stopPropagation();
    }
  };
  return multiline ? <textarea ref={field} rows={1} maxLength={12000} {...shared} /> : <input maxLength={300} {...shared} />;
}
