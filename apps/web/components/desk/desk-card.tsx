"use client";

import { memo, useContext, useMemo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { cardTitle, DEFAULT_CARD_HEIGHT, type DeskCard as DeskCardModel } from "@/lib/world/model";
import type { Tier } from "@/lib/desk/zoom";
import { FAMILY_LABELS, objectFamily, objectMedia, resolveDisclosure, wornFace } from "@/lib/world/object-presentation";
import { BoardFaceContext, CardTiesContext } from "@/components/world-objects/world-card";
import type { CloseUp } from "@/components/world-objects/recognition-card";
import { Orbit, ORBIT_TUNING } from "@/components/story/orbit";
import { useDwell } from "@/components/story/use-dwell";
import { connectionCount, MORE, orbitersOf } from "@/lib/desk/orbiters";
import { WorldObjectCard } from "@/components/world-objects/world-object-card";
import { BoardMark } from "./board-mark";
import { CornerGrip } from "@/components/canvas/corner-grip";
import { WritingEditor } from "../ui/text-editor";
import styles from "./world-placement.module.css";
import type { FocusSection } from "@/components/world-objects/use-focus-history";

const CardFace = memo(WorldObjectCard);

type Props = {
  /** Persistent content independent of the transient placement transform. */
  source?: DeskCardModel;
  card: DeskCardModel;
  tier?: Tier;
  /** Detail on zoom: this card is near enough to say more, or is the one being read. */
  close?: CloseUp;
  /** Its connections open in an orbit around it. */
  orbits?: boolean;
  selected: boolean;
  editing: boolean;
  expanded?: boolean;
  /** The selection actions hang beneath this card as its tray. */
  trayed?: boolean;
  /** In the GM's hand: picked up off the table, not slid along it. */
  carried?: boolean;
  /** A connection being drawn would land here. */
  wired?: boolean;
  /** Taking hold of the dot at the edge. `from` is where on the card it sits, 0 to 1. */
  onConnectStart?: (from: { x: number; y: number }, event: React.PointerEvent<HTMLElement>) => void;
  focused?: boolean;
  /** The zoom is heading into this one. */
  approached?: boolean;
  neighbour?: boolean;
  receded?: boolean;
  stacked?: boolean;
  rotation?: number;
  onPointerDown: (event: React.PointerEvent<HTMLElement>) => void;
  /** Contextual actions are owned by the Canvas; the placement only forwards the gesture. */
  onContextMenu?: (event: React.MouseEvent<HTMLElement>) => void;
  /** Optional Board-specific resize affordance. Geometry remains outside the card projection. */
  onResizeStart?: (event: React.PointerEvent<HTMLElement>) => void;
  onResizeBy?: (dx: number, dy: number) => void;
  onOpen?: (section?: FocusSection) => void;
  onExpand?: () => void;
  onFollow?: React.ComponentProps<typeof WorldObjectCard>["onFollow"];
  onMeasure?: (width: number, height: number) => void;
  onRequestEdit: () => void;
  /** Optional representation-label editing, kept as a Board projection concern. */
  onTitleChange?: (label: string) => void;
  onBodyChange: (body: string) => void;
  onEndEdit: () => void;
  /** It has a board of its own: double-click goes inside, and the mark says so. */
  onEnter?: () => void;
  /** Drawn on the card, in its own units: the pins of a map. */
  children?: React.ReactNode;
};

/** The placement owns geometry and gestures; family projections own their content. */
export function DeskCard({ card, source, tier = "mid", close, orbits = false, selected, editing, expanded = false, trayed = false, carried = false, wired = false, onConnectStart, focused = false, approached = false, neighbour = false, receded = false, stacked = false, rotation = 0, onPointerDown, onContextMenu, onResizeStart, onResizeBy, onOpen, onExpand, onFollow, onMeasure, onRequestEdit, onTitleChange, onBodyChange, onEndEdit, onEnter, children }: Props) {
  const node = useRef<HTMLElement>(null);
  const [titleEditing, setTitleEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState(() => cardTitle(card));
  const [titleEditorRect, setTitleEditorRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const titleCommitted = useRef(false);
  const titleInput = useRef<HTMLInputElement>(null);
  const disclosure = resolveDisclosure(tier, expanded);
  // A compact card is as tall as its one line; its saved height returns with any other face.
  const face = wornFace(card, useContext(BoardFaceContext)), hugs = face === "compact" && disclosure === "card";
  const pictured = !!objectMedia(card) && (disclosure === "marker" || disclosure === "card" && face === "full-art");
  // Camera updates change placement handlers on every frame. Forward gestures
  // to the latest committed handlers without re-rendering unchanged faces.
  const handlers = useRef({ onOpen, onFollow, onExpand });
  useLayoutEffect(() => { handlers.current = { onOpen, onFollow, onExpand }; });
  const actions = useMemo(() => ({
    focus: (section?: FocusSection) => handlers.current.onOpen?.(section),
    follow: (link: Parameters<NonNullable<Props["onFollow"]>>[0]) => handlers.current.onFollow?.(link),
    expand: () => handlers.current.onExpand?.()
  }), []);
  // Close up, the face no longer sets the card's height, so the height it had is held for it.
  const shape = `${card.layout.width}/${card.layout.height}/${card.objectId}`, nearing = disclosure === "card" && !editing && !hugs ? close : undefined;
  const [held, setHeld] = useState<{ shape: string; height: number } | null>(null);
  useLayoutEffect(() => {
    if (!nearing) setHeld(null);
    else setHeld(was => was?.shape === shape ? was : { shape, height: node.current?.offsetHeight ?? card.layout.height });
  }, [nearing, shape, card.layout.height]);
  const nearby = nearing && held?.shape === shape ? nearing : undefined;
  const inked = useMemo(() => orbits ? card.links.filter(link => link.truthState === "ink") : [], [orbits, card.links]);
  const turns = orbits && disclosure === "card" && !editing && !carried && nearby !== "full" && inked.length > 0;
  const { phase, enter, leave, open: openOrbit, close: closeOrbit } = useDwell({ wait: ORBIT_REST, disabled: !turns });
  const [orbit, setOrbit] = useState({ scale: 1, height: 0, byKey: false });
  const ties = useMemo(() => {
    if (!turns) return null;
    const look = (byKey: boolean) => setOrbit({ scale: Number.parseFloat(getComputedStyle(node.current!).getPropertyValue("--canvas-scale")) || 1, height: node.current!.offsetHeight, byKey });
    return { count: connectionCount(inked), open: phase === "open" || phase === "pressed", onOpen: (byKey: boolean) => { look(byKey); openOrbit(); }, onEnter: () => { look(false); enter(); }, onLeave: leave };
  }, [turns, inked, phase, openOrbit, enter, leave]);
  const orbiters = useMemo(() => phase === "rest" ? [] : orbitersOf(inked), [phase, inked]);
  const orbitCard = useMemo(() => ({ width: card.layout.width * orbit.scale, height: (orbit.height || card.layout.height) * orbit.scale }), [card.layout.width, card.layout.height, orbit]);
  // The seats were measured for this zoom. Moving the camera puts them away.
  const out = phase !== "rest";
  useEffect(() => {
    if (!out) return;
    window.addEventListener("wheel", closeOrbit, { passive: true });
    return () => window.removeEventListener("wheel", closeOrbit);
  }, [out, closeOrbit]);
  const edge = useEdgeDot(!!onConnectStart && !editing);
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const stableFootprint = useRef<{ width: number; height: number } | null>(null);
  const measure = useRef(onMeasure);
  measure.current = onMeasure;
  useEffect(() => {
    const element = node.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      if (!editingRef.current && element.offsetWidth > 0 && element.offsetHeight > 0) stableFootprint.current = { width: element.offsetWidth, height: element.offsetHeight };
      measure.current?.(element.offsetWidth, element.offsetHeight);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (!titleEditing) { setTitleEditorRect(null); return; }
    const article = node.current;
    const heading = article?.querySelector<HTMLElement>("[data-card-title]");
    if (!article || !heading) return;
    const articleRect = article.getBoundingClientRect();
    const headingRect = heading.getBoundingClientRect();
    const scale = article.offsetWidth ? articleRect.width / article.offsetWidth : 1;
    setTitleEditorRect({ left: (headingRect.left - articleRect.left) / scale, top: (headingRect.top - articleRect.top) / scale, width: headingRect.width / scale, height: headingRect.height / scale });
  }, [titleEditing, disclosure, card.objectId]);
  useLayoutEffect(() => {
    if (titleEditing && titleEditorRect) { titleInput.current?.focus({ preventScroll: true }); titleInput.current?.select(); }
  }, [titleEditing, titleEditorRect]);
  const finishTitle = (commit: boolean) => {
    if (titleCommitted.current) return;
    titleCommitted.current = true;
    if (commit) onTitleChange?.(titleDraft.trim());
    setTitleEditing(false);
  };
  const beginTitleEdit = () => {
    if (!onTitleChange || !card.representation) { onRequestEdit(); return; }
    setTitleDraft(cardTitle(card));
    titleCommitted.current = false;
    setTitleEditing(true);
  };
  return <article ref={node} className={styles.placement}
    data-card-id={card.cardId} data-maturity={card.maturity} data-selected={selected || undefined}
    data-editing={editing || undefined} data-kind={card.representation?.kind} data-tier={tier}
    data-paper-tint={card.presentation?.tint || undefined}
    data-disclosure={disclosure} data-trayed={trayed || undefined} data-focused={focused || undefined} data-approached={approached || undefined} data-neighbour={neighbour || undefined} data-receded={receded || undefined}
    data-stacked={stacked || undefined} data-carried={carried || undefined} data-wired={wired || undefined} data-sized={card.layout.height !== DEFAULT_CARD_HEIGHT || undefined}
    onPointerMove={edge.move} onPointerLeave={edge.leave}
    style={{ left: 0, top: 0, transform: `translate(${card.layout.x}px, ${card.layout.y}px) rotate(${rotation}deg)`, width: card.layout.width, height: editing ? stableFootprint.current?.height ?? card.layout.height : nearby ? held!.height : disclosure === "expanded" ? card.presentation?.reading?.height : undefined, minHeight: editing ? (stableFootprint.current?.height ?? card.layout.height) : disclosure === "expanded" || hugs ? undefined : card.layout.height, zIndex: out ? 1_000_000 : expanded ? card.z + 100 : card.z, "--carry-turn": `${Math.min(1.1, 280 / card.layout.width)}deg`, "--carry-grow": 1 + Math.min(.025, 7 / card.layout.width) } as React.CSSProperties}
    tabIndex={editing ? -1 : 0} aria-description={selected ? "Selected" : undefined}
    aria-label={card.representation ? `${card.representation.kind}: ${cardTitle(card) || "unnamed"}` : cardTitle(card) ? cardTitle(card).slice(0, 120) : objectMedia(card) ? "Picture" : "Empty card"}
    onPointerDown={event => {
      if ((event.target as Element).closest("[data-resize-handle]")) { onResizeStart?.(event); return; }
      if ((event.target as Element).closest("button, a, input, textarea, [contenteditable]")) { event.stopPropagation(); return; }
      // The scrollbar of an entry being read whole moves the words, not the card.
      if ((event.target as HTMLElement).dataset.reading && event.nativeEvent.offsetX > (event.target as HTMLElement).clientWidth) { event.stopPropagation(); return; }
      onPointerDown(event);
    }}
    onContextMenu={event => { if ((event.target as Element).closest('input, textarea, [contenteditable]')) { event.stopPropagation(); return; } onContextMenu?.(event); }}
    onDoubleClick={event => {
      event.stopPropagation();
      const target = event.target as Element;
      if (target.closest("button, a, input, textarea, [contenteditable]")) return;
      if (target.closest("[data-card-title]") && onTitleChange && card.representation) {
        beginTitleEdit();
        return;
      }
      if (onEnter) onEnter(); else if (onOpen) onOpen(); else onRequestEdit();
    }}
    onKeyDown={event => {
      if (editing || event.target !== event.currentTarget || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key.toLowerCase() === "f" && onOpen) { event.preventDefault(); event.stopPropagation(); onOpen(); }
      else if (event.key.toLowerCase() === "e" && onExpand) { event.preventDefault(); event.stopPropagation(); onExpand(); }
      else if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); if (onEnter) onEnter(); else if (onOpen) onOpen(); else onRequestEdit(); }
      else if (event.key === "F2") { event.preventDefault(); event.stopPropagation(); beginTitleEdit(); }
    }}>
    {out ? <span className={styles.orbit} onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}>
      <Orbit label={`Connected to ${cardTitle(card)}`} entities={orbiters} card={orbitCard} phase={phase} tuning={ORBIT_TUNING} takeFocus={orbit.byKey} onEnter={enter} onLeave={leave}
        onClose={restore => { closeOrbit(); if (restore) node.current?.focus({ preventScroll: true }); }}
        onPick={entity => { closeOrbit(); if (entity.id === MORE) { onOpen?.("relationships"); return; } const link = inked.find(item => item.other.objectId === entity.id); if (link) onFollow?.(link); }}/>
    </span> : null}
    {titleEditing ? <input ref={titleInput} className={styles.titleEditor} style={titleEditorRect ? { left: titleEditorRect.left, top: titleEditorRect.top, width: titleEditorRect.width, minHeight: titleEditorRect.height } : { visibility: "hidden" }} autoFocus value={titleDraft} aria-label="Card title" onChange={event => setTitleDraft(event.target.value)} onPointerDown={event => event.stopPropagation()} onKeyDown={event => { event.stopPropagation(); if (event.key === "Escape") { event.preventDefault(); finishTitle(false); } else if (event.key === "Enter") { event.preventDefault(); finishTitle(true); } }} onBlur={() => finishTitle(true)} /> : null}
    {editing ? <div className={styles.editingShell}>
      <header className={styles.editingHeader}><span>{FAMILY_LABELS[objectFamily(card)]}</span><span>{card.maturity}</span></header>
      <div className={styles.writing}><WritingEditor value={card.body} ariaLabel="Card text" placeholder="Write anything…" className={styles.writingFrame} editorClassName={styles.editor} onCommit={body => { flushSync(() => onBodyChange(body)); onEndEdit(); }} onCancel={onEndEdit}/></div>
    </div> : <CardTiesContext.Provider value={ties}><CardFace card={source ?? card} disclosure={disclosure} close={nearby} selected={selected} onExpand={onExpand && actions.expand} onFocus={onOpen && actions.focus} onFollow={onFollow && actions.follow}/></CardTiesContext.Provider>}
    {children}
    {onEnter && !editing ? <button type="button" className={styles.enter} aria-label={`Open ${cardTitle(card)}’s board`} title="Open board (double-click)" onClick={onEnter}><BoardMark /></button> : null}
    {edge.at && onConnectStart ? <span className={styles.edgeDot} data-edge-dot title="Drag to connect" style={{ left: `${edge.at.x * 100}%`, top: `${edge.at.y * 100}%` }}
      onPointerDown={event => { event.stopPropagation(); onConnectStart(edge.at!, event); edge.leave(); }}/> : null}
    {!editing && onResizeStart ? <CornerGrip radius={14} selected={selected} overPicture={pictured} onStart={onResizeStart} onStep={onResizeBy}/> : null}
  </article>;
}

/** Long enough that crossing a card never opens it. */
const ORBIT_REST = 500;

/** How near the edge counts as resting on it, on screen, and how long to rest there. */
const EDGE = 20, REST_MS = 220;

/** Rest the pointer on a card's edge and a dot comes up there, to draw a connection from. */
function useEdgeDot(ready: boolean) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), spot = useRef({ x: 0, y: 0 });
  const stop = () => { clearTimeout(timer.current); timer.current = undefined; };
  const leave = () => { stop(); setAt(null); };
  useEffect(() => { if (!ready) leave(); return stop; }, [ready]);
  const move = (event: React.PointerEvent<HTMLElement>) => {
    if (!ready || event.pointerType === "touch" || event.buttons) return;
    if ((event.target as Element).closest("[data-edge-dot]")) return;
    const box = event.currentTarget.getBoundingClientRect(), x = event.clientX - box.left, y = event.clientY - box.top;
    const near = Math.min(x, y, box.width - x, box.height - y);
    // A small card keeps most of itself for being picked up, and the corner is for resizing.
    const reach = Math.min(EDGE, Math.min(box.width, box.height) / 5), corner = box.width - x < 30 && box.height - y < 30;
    // Once it is up it stays within reach, so a hand that wanders a little doesn't lose it.
    if (near > (at ? reach * 2.5 : reach) || corner || (event.target as Element).closest("button, a, input, textarea")) { leave(); return; }
    const px = Math.min(1, Math.max(0, x / box.width)), py = Math.min(1, Math.max(0, y / box.height));
    const next = near === x ? { x: 0, y: py } : near === box.width - x ? { x: 1, y: py } : near === y ? { x: px, y: 0 } : { x: px, y: 1 };
    spot.current = next;
    if (!at && !timer.current) timer.current = setTimeout(() => { timer.current = undefined; setAt(spot.current); }, REST_MS);
  };
  return { at, move, leave };
}
