"use client";
import { forwardRef, memo, useRef, useState, type ReactNode } from "react";
import type { Point } from "@/lib/desk/viewport";
import { isLoose, type Entity, type Pressure, type Scene, type StorySession } from "@/lib/story/model";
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

export const StoryHeading = memo(function StoryHeading({ name, pressures, onRename, onPressure, onEditPressure }: {
  name: string; pressures: readonly Pressure[]; onRename: (name: string) => void; onPressure: (pressure: Pressure) => void; onEditPressure: (id: string, at: Element) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  return (
    <div className={styles.heading}>
      <label className={styles.name} data-value={(text ?? name) || "Untitled story"}>
        <span className={styles.unseen}>Story name</span>
        <input value={text ?? name} maxLength={120} spellCheck={false} placeholder="Untitled story" onChange={event => setText(event.target.value)}
          onBlur={() => { if (text !== null) onRename(text); setText(null); }}
          onKeyDown={event => { event.stopPropagation(); if (event.key === "Enter") event.currentTarget.blur(); else if (event.key === "Escape") { setText(null); const node = event.currentTarget; requestAnimationFrame(() => node.blur()); } }} />
      </label>
      {pressures.length ? (
        <div className={styles.pressures} role="group" aria-label="Pressures">
          {pressures.map(p => (
            <div key={p.id} className={styles.pressure} data-pressure={p.id}>
              <button type="button" onClick={event => onEditPressure(p.id, event.currentTarget)}>{p.name || "Something is building"}</button>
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

/** Ideas and pictures kept close, off the canvas until they find their place. */
export const Shelf = forwardRef<HTMLDivElement, {
  kept: readonly Scene[]; open: boolean; ready?: boolean; arriving?: readonly string[]; onToggle: () => void;
  onTake: (id: string, event: React.PointerEvent) => void; onPlace: (id: string) => void; onJot: (text: string) => void; onPicture: (at: Element) => void;
}>(function Shelf({ kept, open, ready, arriving, onToggle, onTake, onPlace, onJot, onPicture }, ref) {
  const [idea, setIdea] = useState("");
  return (
    <div ref={ref}>
      {open ? (
        <section className={styles.tray} data-ready={ready || undefined} aria-label="Shelf">
          <div className={styles.trayRow}>
            <div className={styles.jot}>
              <input value={idea} maxLength={180} placeholder="Jot an idea" aria-label="Jot an idea" onChange={event => setIdea(event.target.value)}
                onKeyDown={event => { event.stopPropagation(); if (event.key === "Enter" && idea.trim()) { onJot(idea.trim()); setIdea(""); } else if (event.key === "Escape") event.currentTarget.blur(); }} />
              <button type="button" className={styles.secondary} onClick={event => onPicture(event.currentTarget)}>Add a picture</button>
            </div>
            {kept.map(s => (
              <button key={s.id} type="button" className={styles.kept} data-picture={s.image ? "" : undefined} data-event={isLoose(s) || undefined} title={isLoose(s) ? "An event in this world. Drag it onto the canvas." : "Drag onto the canvas"} aria-label={`${s.title || "Picture"}. Put on the canvas`}
                onPointerDown={event => onTake(s.id, event)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); onPlace(s.id); } }}>
                {s.image ? <Picture src={s.image} width={256} height={168} /> : s.title}
              </button>
            ))}
            {ready ? arriving?.map((title, i) => <span key={i} className={styles.kept} data-arriving aria-hidden="true">{title || "Picture"}</span>) : null}
            <div className={styles.trayNote}><h2>The shelf</h2><p>{!kept.length ? "Drag a scene here to set it aside, or jot something down before you lose it." : kept.some(isLoose) ? "Ideas and events with no place yet. Drag one onto the canvas when it fits." : "Ideas with no place yet. Drag one onto the canvas when it fits."}</p></div>
          </div>
        </section>
      ) : null}
      <div className={styles.shelf}>
        <button type="button" className={styles.shelfTab} data-ready={ready || undefined} aria-expanded={open} onClick={onToggle}>
          <svg width="17" height="15" viewBox="0 0 17 15" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M1.5 13h14M3.5 13V4h3v9M8 13V2h3v11M12.5 13l-1-8" /></svg>
          Shelf{kept.length ? <span>{kept.length}</span> : null}
        </button>
      </div>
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
      <button type="button" className={styles.close} aria-label={`Stop following ${entity.name}`} onClick={onClose}><Cross /></button>
    </div>
  );
}

export type Answer = Readonly<{ how: "planned" | "different" | "not yet" | "way"; way?: string; words?: { title: string; text: string } }>;

/** After a session: what became of each scene that was prepared for it. Nothing is set in ink until the GM says so. */
export function AfterSession({ session, scenes, answers, onAll, onInk, onLater }: {
  session: StorySession; scenes: readonly Scene[]; answers: Readonly<Record<string, Answer>>; onAll: () => void; onInk: () => void; onLater: () => void;
}) {
  const given = scenes.filter(s => answers[s.id]).length, inked = scenes.filter(s => answers[s.id] && answers[s.id]!.how !== "not yet").length;
  return (
    <section className={styles.settle} aria-label={`After Session ${session.number}`}>
      <div><h2>How did Session {session.number} go?</h2>
      <p>{given ? `${given} of ${scenes.length} answered. ${inked ? "Setting it in ink makes it part of the world’s history." : "Scenes that haven’t happened stay planned."}` : `${scenes.length === 1 ? "One scene was" : `${scenes.length} scenes were`} ready for the table. Say what became of ${scenes.length === 1 ? "it" : "each"}.`}</p></div>
      <div className={styles.choices}>
        {given ? <button type="button" className={styles.primary} onClick={onInk}>{inked ? "Set it in ink" : "Done"}</button> : <button type="button" className={styles.primary} onClick={onAll}>All as planned</button>}
        <a className={styles.plain} href={`/settlement?session=${session.id}`}>Full review</a>
        <button type="button" className={styles.plain} onClick={onLater}>Later</button>
      </div>
    </section>
  );
}
export function HowItWent({ scene, answer, onAnswer }: { scene: Scene; answer?: Answer; onAnswer: (answer: Answer | undefined) => void }) {
  const choices: { label: string; value: Answer }[] = scene.kind === "choice" && scene.ways?.length
    ? [...scene.ways.map(w => ({ label: w.title, value: { how: "way" as const, way: w.id } })), { label: "Not yet", value: { how: "not yet" } }]
    : [{ label: "As planned", value: { how: "planned" } }, { label: "Differently", value: { how: "different", words: { title: scene.title, text: scene.text } } }, { label: "Not yet", value: { how: "not yet" } }];
  return (
    <>
      <div className={`${styles.pill} ${styles.segments}`} data-editing role="radiogroup" aria-label={`How ${scene.title} went`}>
        {choices.map(c => { const on = answer?.how === c.value.how && answer.way === c.value.way; return <button key={c.label} type="button" role="radio" aria-checked={on} onClick={() => onAnswer(on && c.value.how !== "different" ? undefined : c.value)}>{c.label}</button>; })}
      </div>
      {answer?.how === "different" ? <p className={styles.hadPlanned}>You had planned: {scene.title}</p> : null}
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
        <button type="button" className={styles.primary} onClick={onKeep}>Keep in the story</button>
        {path ? <button type="button" className={styles.secondary} onClick={onPath}>Keep only this path</button> : null}
        <button type="button" className={styles.plain} onClick={onDrop}>Throw away</button>
      </div>
    </section>
  );
}
