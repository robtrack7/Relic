"use client";

import { useEffect, useRef, useState } from "react";
import { loadEntityAction } from "@/app/entity-actions";
import { FloatingSurface } from "@/components/ui/floating-surface";
import { Glyph, type GlyphName } from "@/components/ui/glyph";
import { isShown, pictureBox, spotOnCard, spotOnPicture } from "@/lib/desk/picture-spot";
import type { Point, Size } from "@/lib/desk/viewport";
import type { EntitySnapshot } from "@/lib/world/entity-document";
import type { DeskCard, ObjectRef, PicturePin, WorldEntry } from "@/lib/world/model";
import { FAMILY_LABELS, objectMedia } from "@/lib/world/object-presentation";
import { expandedCardView } from "@/lib/world/world-card";
import { BoardMark } from "./board-mark";
import { naturalSize } from "./picture-size";
import type { DeskStore } from "./use-desk";
import styles from "./picture-pins.module.css";

const sizes = new Map<string, Size | null>();
/** How big the picture really is, asked once each. */
function useNaturalSize(src: string | undefined) {
  const [, known] = useState(0);
  useEffect(() => {
    if (!src || sizes.has(src)) return;
    let live = true;
    void naturalSize(src).then(size => { sizes.set(src, size); if (live) known(n => n + 1); });
    return () => { live = false; };
  }, [src]);
  return src ? sizes.get(src) ?? null : null;
}

const kindOf = (ref: ObjectRef) => ref.kind ?? "fragment";
const glyphOf = (ref: ObjectRef): GlyphName => ref.kind === null || ref.kind === "note" ? "fragment" : ref.kind;
/** Narrower than this on screen, a map shows its pins without names; narrower still, without pins. */
const NAMED = 360, PINNED = 130;

export type Placing = Readonly<{ target: ObjectRef | null; spot: Point | null }>;

/** The pins on one picture. They keep their size on screen, and their place on the picture. */
export function PicturePins({ card, scale, pins, doors, placing, still, openPin, onOpen, onEnter, onMove, onSpot }: {
  card: DeskCard; scale: number; pins: readonly PicturePin[];
  doors: ReadonlyMap<string, number>;
  /** A pin is being put down: the next click on the picture says where. */
  placing?: Placing | null;
  /** Another tool is in hand, so pins are only to be seen. */
  still?: boolean;
  openPin: string | null;
  onOpen: (pin: PicturePin, anchor: HTMLElement) => void;
  onEnter: (pin: PicturePin) => void;
  onMove: (pin: PicturePin, spot: Point) => void;
  onSpot: (spot: Point, anchor: HTMLElement) => void;
}) {
  const media = objectMedia(card), natural = useNaturalSize(media?.src);
  const frame = { width: card.layout.width, height: card.layout.height }, box = pictureBox(frame, natural, media?.position);
  const layer = useRef<HTMLDivElement>(null), ghost = useRef<HTMLSpanElement>(null);
  const [held, setHeld] = useState<{ id: string; spot: Point } | null>(null);
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const [hover, setHover] = useState<Point | null>(null);
  const picking = !!placing && !placing.spot;
  const place = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (picking) place.current?.focus({ preventScroll: true }); else setHover(null); }, [picking]);
  const at = (event: { clientX: number; clientY: number }): Point => {
    const rect = layer.current!.getBoundingClientRect();
    return spotOnPicture(box, { x: (event.clientX - rect.left) * frame.width / rect.width, y: (event.clientY - rect.top) * frame.height / rect.height });
  };
  const wide = card.layout.width * scale;
  if (wide < PINNED && !placing) return null;
  const style = (spot: Point) => { const on = spotOnCard(box, spot); return { left: on.x, top: on.y }; };
  const aim = placing?.spot ?? hover ?? (picking ? { x: .5, y: .5 } : null);
  return <div ref={layer} className={styles.pins} data-pins data-named={wide >= NAMED || undefined} data-still={still || !!placing || undefined}>
    {pins.map(pin => {
      const spot = held?.id === pin.id ? held.spot : pin, door = doors.has(pin.target.objectId);
      if (!isShown(frame, spotOnCard(box, spot)) || placing?.target?.objectId === pin.target.objectId) return null;
      return <button type="button" key={pin.id} className={styles.pin} style={style(spot)} data-pin={pin.id} data-door={door || undefined} data-open={openPin === pin.id || undefined} data-held={held?.id === pin.id || undefined}
        aria-label={`${pin.target.label}, ${FAMILY_LABELS[kindOf(pin.target)]}${door ? ", has its own board" : ""}`} aria-haspopup="dialog" aria-expanded={openPin === pin.id} tabIndex={still || placing ? -1 : 0}
        onPointerDown={event => { if (event.button !== 0) return; event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false }; }}
        onPointerMove={event => {
          const now = drag.current;
          if (now?.id !== event.pointerId || (!now.moved && Math.hypot(event.clientX - now.x, event.clientY - now.y) < 5)) return;
          now.moved = true; setHeld({ id: pin.id, spot: at(event) });
        }}
        onPointerUp={event => { if (drag.current?.moved) onMove(pin, at(event)); setHeld(null); }}
        onPointerCancel={() => { drag.current = null; setHeld(null); }}
        onClick={event => { const moved = drag.current?.moved; drag.current = null; if (!moved) onOpen(pin, event.currentTarget); }}
        onDoubleClick={event => { event.stopPropagation(); onEnter(pin); }}
        onKeyDown={event => { if (event.key !== "Escape") event.stopPropagation(); }}>
        <i aria-hidden="true">{door ? <BoardMark size={15} /> : <Glyph name={glyphOf(pin.target)} size={14} />}</i><span>{pin.target.label}</span>
      </button>;
    })}
    {picking ? <button ref={place} type="button" className={styles.surface} data-pin-spot aria-label="Arrow keys move the pin. Enter places it."
      onPointerDown={event => { if (event.button === 0) event.stopPropagation(); }} onPointerMove={event => setHover(at(event))}
      onClick={event => onSpot(event.detail === 0 ? aim! : at(event), ghost.current ?? event.currentTarget)}
      onKeyDown={event => {
        const by = event.shiftKey ? .05 : .01, step = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] }[event.key];
        if (event.key !== "Escape") event.stopPropagation();
        if (!step) return;
        event.preventDefault();
        setHover(now => { const from = now ?? { x: .5, y: .5 }; return { x: Math.min(1, Math.max(0, from.x + step[0]!)), y: Math.min(1, Math.max(0, from.y + step[1]!)) }; });
      }} /> : null}
    {aim ? <span ref={ghost} className={styles.pin} data-ghost style={style(aim)} aria-hidden="true"><i><Glyph name={placing?.target ? glyphOf(placing.target) : "place"} size={14} /></i>{placing?.target ? <span>{placing.target.label}</span> : null}</span> : null}
  </div>;
}

/** What goes at the spot: something the world has, or a new place. */
export function PinPicker({ anchor, store, taken, onPick, onCreate, onClose }: {
  anchor: HTMLElement; store: Pick<DeskStore, "search">; /** Already on this picture, and the picture itself. */ taken: ReadonlySet<string>;
  onPick: (ref: ObjectRef) => void; onCreate: (label: string) => Promise<unknown>; onClose: (restore: boolean) => void;
}) {
  const trigger = useRef<HTMLElement | null>(anchor), [query, setQuery] = useState(""), [found, setFound] = useState<readonly WorldEntry[]>([]), [state, setState] = useState<"ready" | "making" | "failed">("ready");
  trigger.current = anchor;
  const { search } = store, words = query.trim();
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      // Places first, because a map is mostly places; anything else once it is asked for by name.
      void Promise.all([search({ query: words, kinds: ["place"], limit: 12 }), words ? search({ query: words, limit: 12 }) : []])
        .then(([places, rest]) => { if (live) { setFound([...places, ...rest.filter(entry => entry.ref.kind !== "place")]); setState("ready"); } }).catch(() => { if (live) setState("failed"); });
    }, words ? 160 : 0);
    return () => { live = false; clearTimeout(timer); };
  }, [search, words]);
  const offered = found.filter(entry => !taken.has(entry.ref.objectId)).slice(0, 7);
  const known = found.some(entry => entry.ref.kind === "place" && entry.ref.label.toLowerCase() === words.toLowerCase());
  const make = async () => { if (!words || state === "making") return; setState("making"); await onCreate(words); setState("ready"); };
  return <FloatingSurface open label="Add pin" role="dialog" triggerRef={trigger} placement="right" align="start" width={300} onClose={onClose}>
    <form className={styles.picker} onSubmit={event => { event.preventDefault(); if (offered[0] && words) onPick(offered[0].ref); else void make(); }}>
      <label htmlFor="pin-search">Pin a place</label>
      <input id="pin-search" value={query} maxLength={120} autoComplete="off" placeholder="Search or name a place" onChange={event => setQuery(event.target.value)} />
      {offered.length ? <ul>{offered.map(({ ref }) => <li key={ref.objectId}><button type="button" onClick={() => onPick(ref)}><Glyph name={glyphOf(ref)} size={16} /><span>{ref.label}</span><small>{FAMILY_LABELS[kindOf(ref)]}</small></button></li>)}</ul>
        : words && state !== "failed" ? null : <p>{state === "failed" ? "Couldn’t search. Try again." : "No places yet"}</p>}
      {words && !known ? <button type="button" className={styles.make} disabled={state === "making"} onClick={() => void make()}><Glyph name="plus" size={16} />{state === "making" ? "Creating…" : `Create place “${words}”`}</button> : null}
    </form>
  </FloatingSurface>;
}

/** A pin looked at without leaving the map. */
export function PinPreview({ pin, anchor, worldId, inside, parent, onEnter, onFocus, onMove, onRemove, onRelate, onClose }: {
  pin: PicturePin; anchor: HTMLElement; worldId: string; /** Cards on its board, when it has one. */ inside: number | undefined;
  /** The place this board is the inside of. A pin says nothing about it, so the GM is asked. */ parent: ObjectRef | null;
  onEnter: () => void; onFocus: () => void; onMove: () => void; onRemove: () => void; onRelate: () => Promise<boolean>; onClose: (restore: boolean) => void;
}) {
  const trigger = useRef<HTMLElement | null>(anchor), [entity, setEntity] = useState<EntitySnapshot | null>(null), [failed, setFailed] = useState(false), [related, setRelated] = useState(false);
  trigger.current = anchor;
  const { target } = pin;
  useEffect(() => {
    let live = true;
    setEntity(null); setFailed(false); setRelated(false);
    void loadEntityAction({ worldId, objectId: target.objectId }).then(result => { if (!live) return; if (result.state === "ok") setEntity(result.data); else setFailed(true); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [worldId, target.objectId]);
  const view = entity ? expandedCardView(entity as Parameters<typeof expandedCardView>[0], entity.claims, entity.links) : null, media = entity ? objectMedia(entity) : undefined;
  const offer = entity && parent && target.kind === "place" && parent.objectId !== target.objectId && !related
    && !entity.links.some(link => link.other.objectId === parent.objectId || (link.direction === "out" && link.claimKind === "location"));
  return <FloatingSurface open label={target.label} role="dialog" triggerRef={trigger} placement="right" align="start" width={300} onClose={onClose}>
    <div className={styles.preview}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {media ? <img src={media.src} alt="" style={{ objectPosition: media.position }} /> : null}
      <p className={styles.kind}>{view?.label ?? FAMILY_LABELS[kindOf(target)]}</p>
      <h2>{target.label}</h2>
      {view?.full ? <p className={styles.words}>{view.full}</p> : failed ? <p role="alert">Couldn’t load this.</p> : entity ? <p className={styles.quiet}>No description yet</p> : <p className={styles.quiet} role="status">Opening…</p>}
      <div className={styles.main}>
        <button type="button" data-primary onClick={onEnter}><BoardMark size={16} />{target.kind === "thread" ? "Show in Story" : "Open board"}</button>
        <button type="button" onClick={onFocus}>Open card</button>
      </div>
      {inside !== undefined ? <p className={styles.quiet}>{inside} {inside === 1 ? "card" : "cards"}</p> : null}
      {offer ? <button type="button" className={styles.offer} onClick={() => { void onRelate().then(ok => { if (ok) setRelated(true); }); }}><Glyph name="connect" size={16} />Add “{target.label} is in {parent.label}”</button> : null}
      {related ? <p className={styles.quiet} role="status">Added</p> : null}
      <div className={styles.less}><button type="button" onClick={onMove}>Move pin</button><button type="button" onClick={onRemove}>Remove pin</button></div>
    </div>
  </FloatingSurface>;
}
