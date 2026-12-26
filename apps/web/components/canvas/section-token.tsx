"use client";

import { useLayoutEffect, useRef } from "react";
import type { DeskCard, SpatialCollection } from "@/lib/world/model";
import type { Rect } from "@/lib/desk/viewport";
import { TOKEN_CARD, TOKEN_CARD_MAX, TOKEN_WIDTH } from "@/lib/desk/overview";
import { WorldObjectCard } from "@/components/world-objects/world-object-card";
import { Glyph } from "@/components/ui/glyph";
import styles from "./section-token.module.css";

/** A Section seen from far out: its name, its count and its top card, at one size on screen (Figma 425:7121). */
export function SectionToken({ collection, rect, top, scale, selected, dropTarget, faceHeight, onFace, onMoveStart, onOpen, onNudge, onLight, onContextMenu }: {
  collection: SpatialCollection; rect: Rect; top: DeskCard; scale: number; selected: boolean; dropTarget: boolean;
  /** The top card's own height at full size, once it has been drawn. */
  faceHeight: number; onFace: (height: number) => void;
  onMoveStart: (event: React.PointerEvent<HTMLElement>) => void;
  onOpen: () => void; onNudge: (dx: number, dy: number) => void; onLight: (lit: boolean) => void;
  onContextMenu: (event: React.MouseEvent<HTMLElement>) => void;
}) {
  const count = collection.cardIds.length, face = TOKEN_CARD / Math.max(1, top.layout.width);
  const drawn = useRef<HTMLSpanElement>(null), report = useRef(onFace);
  report.current = onFace;
  useLayoutEffect(() => {
    const node = drawn.current;
    if (!node) return;
    const seen = new ResizeObserver(() => { if (node.offsetHeight) report.current(node.offsetHeight); });
    seen.observe(node);
    return () => seen.disconnect();
  }, []);
  return <div className={styles.token} data-section-token={collection.id} data-selected={selected || undefined} data-drop-target={dropTarget || undefined} role="button" tabIndex={0}
    aria-description="Enter opens this board" title="Open board (double-click)"
    style={{ left: rect.x, top: rect.y, width: TOKEN_WIDTH, height: rect.height * scale, transform: `scale(${1 / scale})` }}
    onPointerDown={onMoveStart} onContextMenu={onContextMenu}
    onPointerEnter={() => onLight(true)} onPointerLeave={() => onLight(false)} onFocus={() => onLight(true)} onBlur={() => onLight(false)}
    onKeyDown={event => {
      const step = event.shiftKey ? 32 : 8, delta = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, [number, number]>)[event.key];
      if (event.key === "Enter") onOpen(); else if (delta) onNudge(...delta); else return;
      event.preventDefault(); event.stopPropagation();
    }}>
    <span className={styles.name}><Glyph name="canvas" size={12} /><strong>{collection.title}</strong><small>{count}<i>{count === 1 ? " card" : " cards"}</i></small></span>
    <span className={styles.stack} data-many={count > 1 || undefined} aria-hidden="true" inert style={{ width: TOKEN_CARD, height: Math.min(TOKEN_CARD_MAX, faceHeight * face) }}>
      <span ref={drawn} className={styles.face} style={{ width: top.layout.width, transform: `scale(${face})` }}><WorldObjectCard card={top} /></span>
    </span>
  </div>;
}
