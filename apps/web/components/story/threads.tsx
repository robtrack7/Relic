"use client";
import { useCallback, useEffect, useState, type PointerEvent, type Ref } from "react";
import { UpMark } from "@/components/desk/board-mark";
import { type CastMember, castAcross, CAST, castSeats } from "@/lib/story/threads";
import { paint, type Entity, type Thread } from "@/lib/story/model";
import type { Rect } from "@/lib/desk/viewport";
import { beneath, measured } from "./around";
import { KindGlyph } from "./orbit";
import { Picture } from "./picture";
import styles from "./story.module.css";
import own from "./threads.module.css";

const SHUT = "relic.story.threads.shut";
/** Open unless this GM has shut it. A matter of taste, so it belongs to this browser. */
export function useThreadsOpen(): [boolean, (open: boolean) => void] {
  const [open, set] = useState(true);
  useEffect(() => { try { set(localStorage.getItem(SHUT) !== "1"); } catch { /* a private window remembers nothing */ } }, []);
  return [open, useCallback(to => { set(to); try { localStorage.setItem(SHUT, to ? "0" : "1"); } catch { /* the same */ } }, [])];
}

/** Threads the GM has thought of and the story hasn't reached. Each can be opened, or dragged to where it begins. */
export function OpenThreads({ ref, threads, from, open, onToggle, onOpen, onBegin, onTake, onMenu }: {
  ref?: Ref<HTMLElement>; threads: readonly Thread[]; /** What each is linked to, in a few words. */ from: (id: string) => string;
  open: boolean; onToggle: () => void; onOpen: (id: string) => void; onBegin: (id: string) => void; onTake: (id: string, event: PointerEvent) => void; onMenu: (id: string, at: { x: number; y: number }) => void;
}) {
  return <section ref={ref} className={own.open} data-shut={!open || undefined} aria-label="Open threads">
    <button type="button" className={own.head} aria-expanded={open} onClick={onToggle}><span>Open threads</span><em>{threads.length}</em><Chevron /></button>
    {open ? <ul>{threads.map(t => { const about = from(t.id); return (
      <li key={t.id} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); onMenu(t.id, { x: event.clientX, y: event.clientY }); }}>
        <button type="button" className={own.thread} style={{ color: paint(t.colour) }} title="Open, or drag onto the story" onPointerDown={event => onTake(t.id, event)} onClick={event => { if (event.detail === 0) onOpen(t.id); }}
          onKeyDown={event => { if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) { event.preventDefault(); event.stopPropagation(); onMenu(t.id, beneath(event.currentTarget)); } }}>
          <i aria-hidden="true" /><span><strong>{t.name}</strong>{about ? <small>{about}</small> : null}</span>
        </button>
        <button type="button" className={own.add} aria-label={`Add a scene to ${t.name}`} title="Add a scene" onClick={() => onBegin(t.id)}><Plus /></button>
      </li>
    ); })}</ul> : null}
  </section>;
}

/** Where the story's own name stands, while one of its threads or sagas is seen on its own. */
export function PartHeading({ what, name, colour, count, out, onRename, onLeave, onCard, onColour }: {
  what: "thread" | "saga"; name: string; colour?: string; count: string; /** What it is part of. */ out: string;
  onRename: (name: string) => void; onLeave: () => void; onCard?: () => void; onColour?: (at: Element) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  return <div ref={measured} className={`${styles.heading} ${own.heading}`} style={{ color: colour ? paint(colour) : "var(--ink)" }}>
    <button type="button" className={`${styles.planned} ${styles.up}`} title={`Up to ${out}`} onClick={onLeave}><UpMark />{out}</button>
    {!colour ? null : onColour ? <button type="button" className={own.mark} aria-label="Thread colour" title="Thread colour" onClick={event => onColour(event.currentTarget)}><i aria-hidden="true" /></button> : <span className={own.mark} aria-hidden="true"><i /></span>}
    <label className={styles.name} data-value={(text ?? name) || `Name this ${what}`}>
      <span className={styles.unseen}>{what === "thread" ? "Thread name" : "Saga name"}</span>
      <input size={1} value={text ?? name} maxLength={120} spellCheck={false} placeholder={`Name this ${what}`} onChange={event => setText(event.target.value)}
        onBlur={() => { if (text?.trim()) onRename(text.trim()); setText(null); }}
        onKeyDown={event => { event.stopPropagation(); if (event.key === "Enter") event.currentTarget.blur(); else if (event.key === "Escape") { setText(null); const node = event.currentTarget; requestAnimationFrame(() => node.blur()); } }} />
    </label>
    <span className={own.count}>{count}</span>
    {onCard ? <button type="button" className={`${styles.planned} ${own.card}`} onClick={onCard}>Open card</button> : null}
  </div>;
}

const ABOVE = (m: CastMember) => m.entity.kind === "person";
/** Rows of people above and of everything else below, for a thread this wide. */
export function castRows(cast: readonly CastMember[], width: number, k = 1): { above: number; below: number } {
  const across = castAcross(width, k), rows = (n: number) => Math.min(CAST.rows, Math.ceil(n / across)), people = cast.filter(ABOVE).length;
  return { above: rows(people), below: rows(cast.length - people) };
}

/** The people, places and things of one thread, standing around its line. */
export function ThreadCast({ of = "thread", cast, middle, k, still, held, onPoint, onOpen, onMenu, onRest }: {
  of?: "thread" | "saga"; cast: readonly CastMember[]; middle: Rect; /** Keeps them readable from further out. */ k: number; still: boolean; /** Being carried to a scene. */ held?: string;
  onPoint: (id: string | null) => void; onOpen: (entity: Entity, at: Element) => void; onMenu: (entity: Entity, at: { x: number; y: number }) => void; /** Those there is no room for. */ onRest: (rest: readonly CastMember[], at: Element) => void;
}) {
  const people = cast.filter(ABOVE), rest = cast.filter(m => !ABOVE(m)), most = castAcross(middle.width, k) * CAST.rows;
  const row = (all: readonly CastMember[], side: "above" | "below") => {
    if (!all.length) return null;
    const over = all.length > most, shown = over ? all.slice(0, most - 1) : all, seats = castSeats(shown.length + (over ? 1 : 0), middle, side, k), place = (i: number) => ({ transform: `translate(${seats[i]!.x}px, ${seats[i]!.y}px) scale(${k})` });
    return <div role="group" aria-label={`${side === "above" ? "People" : "Places and things"} in this ${of}`}>
      {shown.map(({ entity: e, scenes }, i) => <button key={e.id} type="button" className={own.who} data-entity={e.id} data-unused={!scenes.length || undefined} data-held={held === e.id || undefined} style={place(i)} tabIndex={still ? -1 : 0}
        aria-label={`${e.name}, ${scenes.length ? `in ${scenes.length} ${scenes.length === 1 ? "scene" : "scenes"}` : "not in a scene yet"}`} title={scenes.length ? undefined : `Not in a scene yet`}
        onPointerEnter={() => onPoint(e.id)} onPointerLeave={() => onPoint(null)} onFocus={event => { if (event.currentTarget.matches(":focus-visible")) onPoint(e.id); }} onBlur={() => onPoint(null)}
        onClick={event => onOpen(e, event.currentTarget)} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); onMenu(e, { x: event.clientX, y: event.clientY }); }}>
        <span className={own.disc}>{e.image ? <Picture src={e.image} width={64} /> : <KindGlyph kind={e.kind} />}</span><span className={own.words}>{e.name}</span>
      </button>)}
      {over ? <button type="button" className={own.who} style={place(shown.length)} aria-label={`${all.length - shown.length} more`} onClick={event => onRest(all.slice(shown.length), event.currentTarget)}><span className={own.disc}><b>+{all.length - shown.length}</b></span><span className={own.words}>More</span></button> : null}
    </div>;
  };
  return <>{row(people, "above")}{row(rest, "below")}</>;
}

export const Chevron = () => <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 5.5L7 9l3.5-3.5" /></svg>;
const Plus = () => <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9" /></svg>;
