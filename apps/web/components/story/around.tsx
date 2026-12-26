"use client";
import { forwardRef, memo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { UpMark } from "@/components/desk/board-mark";
import type { Point } from "@/lib/desk/viewport";
import { type Entity, type Pressure, type Scene, type StorySession } from "@/lib/story/model";
import { beatDots } from "@/lib/story/view";
import { NotPlayed, type MissedRow } from "./aside";
import { KindGlyph } from "./orbit";
import { Picture } from "./picture";
import styles from "./story.module.css";

const Cross = () => <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>;

/** An overlay needs something to hang from, and what was pressed may be gone by the time it opens. */
export function Pin({ point, children }: { point: Point; children: (anchor: React.RefObject<HTMLSpanElement | null>) => ReactNode }) {
  const anchor = useRef<HTMLSpanElement>(null);
  return <><span ref={anchor} aria-hidden="true" className={styles.pin} style={{ left: point.x, top: point.y }} />{children(anchor)}</>;
}
export const beneath = (at: Element): Point => { const r = at.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom }; };

/** Tells the canvas how far the heading reaches down, so that the Now marker starts below it. */
export function measured(node: HTMLElement | null) {
  if (!node) return;
  const canvas = node.parentElement!, seen = new ResizeObserver(() => canvas.style.setProperty("--story-heading", `${node.offsetHeight}px`));
  seen.observe(node);
  return () => seen.disconnect();
}

export const StoryHeading = memo(function StoryHeading({ name, pressures, plan, away, onRename, onPressure, onEditPressure }: {
  /** Opens the plan behind the story, when there is one. */
  plan?: { open: boolean; toggle: () => void };
  /** The other way of seeing the whole story: its sagas, or every scene. */
  away?: { label: string; go: () => void; out?: boolean };
  name: string; pressures: readonly Pressure[]; onRename: (name: string) => void; onPressure: (pressure: Pressure) => void; onEditPressure: (id: string, at: Element) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  return (
    <div ref={measured} className={styles.heading}>
      {away?.out ? <button type="button" className={`${styles.planned} ${styles.up}`} title={`Up to ${away.label}`} onClick={away.go}><UpMark />{away.label}</button> : null}
      <label className={styles.name} data-value={(text ?? name) || "Untitled story"}>
        <span className={styles.unseen}>Story name</span>
        <input value={text ?? name} maxLength={120} spellCheck={false} placeholder="Untitled story" onChange={event => setText(event.target.value)}
          onBlur={() => { if (text !== null) onRename(text); setText(null); }}
          onKeyDown={event => { event.stopPropagation(); if (event.key === "Enter") event.currentTarget.blur(); else if (event.key === "Escape") { setText(null); const node = event.currentTarget; requestAnimationFrame(() => node.blur()); } }} />
      </label>
      {away && !away.out ? <button type="button" className={styles.planned} data-away onClick={away.go}>{away.label}</button> : null}
      {plan ? <button type="button" className={styles.planned} aria-pressed={plan.open} onClick={plan.toggle}>Campaign plan</button> : null}
      {pressures.length ? (
        <div className={styles.pressures} role="group" aria-label="Pressures">
          {pressures.map(p => (
            <div key={p.id} className={styles.pressure} data-pressure={p.id}>
              <button type="button" onClick={event => onEditPressure(p.id, event.currentTarget)}>{p.name || "Name"}</button>
              <span className={styles.dots} role="group" aria-label={`${p.name || "Pressure"}, ${p.filled} of ${p.steps}`}>
                {Array.from({ length: p.steps }, (_, i) => (
                  <button key={i} type="button" data-on={i < p.filled || undefined} aria-label={`Set to ${i + 1 === p.filled ? i : i + 1} of ${p.steps}`} onClick={() => onPressure({ ...p, filled: i + 1 === p.filled ? i : i + 1 })} />
                ))}
              </span>
              {p.next ? <small title={p.next}>{p.next}</small> : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
});

/** One person's way through the story. */
export function Following({ entity, here, all, onTake, onOpen, onClose }: { entity: Entity; here: number; all: number; onTake: (event: React.PointerEvent) => void; onOpen?: () => void; onClose: () => void }) {
  return (
    <div className={styles.following} role="status">
      <span className={styles.portrait} title={`Drag ${entity.name} onto a scene`} onPointerDown={onTake}>{entity.image ? <Picture src={entity.image} width={72} /> : <KindGlyph kind={entity.kind} />}</span>
      <strong>{entity.name}</strong>in {here} of {all} {all === 1 ? "scene" : "scenes"}
      {onOpen ? <button type="button" className={styles.plain} onClick={onOpen}>Open</button> : null}
      <button type="button" className={styles.close} aria-label={`Show all`} onClick={onClose}><Cross /></button>
    </div>
  );
}

export type Answer = Readonly<{ how: "planned" | "different" | "not yet" | "way"; way?: string; words?: { title: string; text: string } }>;

/** After a session: what became of each scene that was prepared for it, and what to do with the plans it never reached. Nothing is settled until the GM says so. */
export function AfterSession({ session, scenes, answers, begun, missed, aside, onAside, onAll, onInk, onLater }: {
  session: StorySession; scenes: readonly Scene[]; answers: Readonly<Record<string, Answer>>; /** The GM has answered something. */ begun: boolean;
  missed: readonly MissedRow[]; aside: ReadonlySet<string>; onAside: (row: MissedRow, aside: boolean) => void;
  onAll: () => void; onInk: () => void; onLater: () => void;
}) {
  const given = scenes.filter(s => answers[s.id]).length, inked = scenes.filter(s => answers[s.id] && answers[s.id]!.how !== "not yet").length, open = scenes.length - given, settles = inked || aside.size;
  return (
    <section className={styles.settle} data-missed={missed.length > 0 || undefined} aria-label={`After Session ${session.number}`}>
      <div><h2>Review Session {session.number}</h2>
      <p>{!scenes.length ? `${missed.length} not played` : given ? `${given} of ${scenes.length} reviewed` : `${scenes.length} ${scenes.length === 1 ? "scene" : "scenes"} to review`}</p></div>
      <div className={styles.choices}>
        {open && !begun ? <button type="button" className={styles.primary} onClick={onAll}>{missed.length ? "The rest as planned" : "All as planned"}</button> : <button type="button" className={styles.primary} onClick={onInk}>{settles ? "Settle session" : "Done"}</button>}
        <a className={styles.plain} href={`/settlement?session=${session.id}`}>All details</a>
        <button type="button" className={styles.plain} onClick={onLater}>Later</button>
      </div>
      {missed.length ? <div className={styles.missed}><h3>Not played</h3><NotPlayed rows={missed} aside={aside} onChoose={onAside} /></div> : null}
    </section>
  );
}
/** On the way in, above the sagas: the last session is still waiting, and its scenes are one step down. */
export function SettleFirst({ session, onGo, onLater }: { session: StorySession; onGo: () => void; onLater: () => void }) {
  return <section className={styles.settle} aria-label={`After Session ${session.number}`}>
    <div><h2>Review Session {session.number}</h2></div>
    <div className={styles.choices}><button type="button" className={styles.primary} onClick={onGo}>Review</button><button type="button" className={styles.plain} onClick={onLater}>Later</button></div>
  </section>;
}
export function HowItWent({ scene, answer, onAnswer }: { scene: Scene; answer?: Answer; onAnswer: (answer: Answer | undefined) => void }) {
  const choices: { label: string; value: Answer }[] = scene.kind === "choice" && scene.ways?.length
    ? [...scene.ways.map(w => ({ label: w.title, value: { how: "way" as const, way: w.id } })), { label: "Not yet", value: { how: "not yet" } }]
    : [{ label: "As planned", value: { how: "planned" } }, { label: "Changed", value: { how: "different", words: { title: scene.title, text: scene.text } } }, { label: "Not yet", value: { how: "not yet" } }];
  /** Beneath the last of its beats, however far they branch. */
  const clear = { "--drop": `${Math.max(0, ...beatDots(scene.beats).map(d => d.y - 5))}px` } as CSSProperties;
  return (
    <>
      <span className={styles.asks} style={clear} aria-hidden="true">How did this go?</span>
      <div className={`${styles.pill} ${styles.segments}`} style={clear} data-editing role="radiogroup" aria-label={`How ${scene.title} went`}>
        {choices.map(c => { const on = answer?.how === c.value.how && answer.way === c.value.way; return <button key={c.label} type="button" role="radio" aria-checked={on} onClick={() => onAnswer(on && c.value.how !== "different" ? undefined : c.value)}>{c.label}</button>; })}
      </div>
      {answer?.how === "different" ? <p className={styles.hadPlanned} style={clear}>Planned: {scene.title}</p> : null}
    </>
  );
}

/** What is being imagined, kept apart from the story until it earns its place. */
export function SheetFrame({ x, y, width, height, question, path, onAsk, onKeep, onPath, onDrop }: {
  x: number; y: number; width: number; height: number; question?: string; path: boolean; onAsk: (text: string) => void; onKeep: () => void; onPath: () => void; onDrop: () => void;
}) {
  const [text, setText] = useState<string | null>(null);
  return (
    <section className={styles.sheet} aria-label="What if" style={{ transform: `translate(${x}px, ${y}px)`, width, height }}>
      <input data-editing className={styles.sheetTitle} value={text ?? question ?? ""} maxLength={160} placeholder="What if…" aria-label="What if" onChange={event => setText(event.target.value)}
        onBlur={() => { if (text !== null) onAsk(text); setText(null); }} onKeyDown={event => { event.stopPropagation(); if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur(); }} />
      <div className={styles.sheetFoot} data-editing>
        <button type="button" className={styles.primary} onClick={onKeep}>Add to story</button>
        {path ? <button type="button" className={styles.secondary} onClick={onPath}>Add this path only</button> : null}
        <button type="button" className={styles.plain} onClick={onDrop}>Delete</button>
      </div>
    </section>
  );
}
