"use client";
import { useEffect, useRef, useState } from "react";
import { CanvasGlyph } from "@/components/canvas/canvas-controls";
import styles from "./picture-viewer.module.css";

type Look = { zoom: number; x: number; y: number };
const WHOLE: Look = { zoom: 1, x: 0, y: 0 };
const CLOSEST = 8;

/** One picture held up over the board. The board stays live around it. */
export function PictureViewer({ src, alt, name, onClose, onShelve }: { src: string; alt: string; name: string; onClose: () => void; onShelve?: () => void }) {
  const [look, setLook] = useState<Look>(WHOLE);
  const frame = useRef<HTMLDivElement>(null), window_ = useRef<HTMLElement>(null), held = useRef<{ id: number; x: number; y: number } | null>(null);
  useEffect(() => { setLook(WHOLE); window_.current?.focus({ preventScroll: true }); }, [src]);
  /** Closer to, or further from, the point under the pointer. */
  const closer = (by: number, at?: { clientX: number; clientY: number }) => setLook(now => {
    const zoom = Math.min(CLOSEST, Math.max(1, now.zoom * by)), box = frame.current?.getBoundingClientRect();
    if (zoom === 1 || !box) return zoom === now.zoom ? now : { ...now, zoom, ...(zoom === 1 ? { x: 0, y: 0 } : {}) };
    const px = at ? at.clientX - box.left - box.width / 2 : 0, py = at ? at.clientY - box.top - box.height / 2 : 0, k = zoom / now.zoom;
    return { zoom, x: px - (px - now.x) * k, y: py - (py - now.y) * k };
  });
  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const wheel = (event: WheelEvent) => { event.preventDefault(); event.stopPropagation(); closer(Math.exp(-event.deltaY * 0.0018), event); };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, []);
  const label = name || "Picture";
  return <section ref={window_} className={styles.viewer} role="dialog" aria-label={label} tabIndex={-1} onContextMenu={event => event.stopPropagation()}
    onKeyDown={event => {
      event.stopPropagation();
      const step = { ArrowLeft: [48, 0], ArrowRight: [-48, 0], ArrowUp: [0, 48], ArrowDown: [0, -48] }[event.key];
      if (event.key === "Escape") { event.preventDefault(); onClose(); }
      else if (event.key === "+" || event.key === "=") closer(1.25);
      else if (event.key === "-") closer(0.8);
      else if (event.key === "0") setLook(WHOLE);
      else if (step && look.zoom > 1) { event.preventDefault(); setLook(now => ({ ...now, x: now.x + step[0]!, y: now.y + step[1]! })); }
    }}>
    <header className={styles.bar}>
      <h2>{label}</h2>
      <div role="group" aria-label="Zoom">
        <button type="button" aria-label="Zoom out" disabled={look.zoom === 1} onClick={() => closer(0.8)}><CanvasGlyph name="zoomOut" /></button>
        <button type="button" className={styles.scale} aria-label="See the whole picture" title="See the whole picture" onClick={() => setLook(WHOLE)}>{Math.round(look.zoom * 100)}%</button>
        <button type="button" aria-label="Zoom in" disabled={look.zoom === CLOSEST} onClick={() => closer(1.25)}><CanvasGlyph name="zoomIn" /></button>
      </div>
      {onShelve ? <button type="button" className={styles.shelve} onClick={onShelve}>Move to shelf</button> : null}
      <button type="button" aria-label="Close picture" title="Close (Esc)" onClick={onClose}><CanvasGlyph name="close" /></button>
    </header>
    <div ref={frame} className={styles.frame} data-close={look.zoom > 1 || undefined}
      onDoubleClick={event => look.zoom > 1 ? setLook(WHOLE) : closer(2.5, event)}
      onPointerDown={event => { if (event.button !== 0 || look.zoom === 1) return; event.currentTarget.setPointerCapture(event.pointerId); held.current = { id: event.pointerId, x: event.clientX, y: event.clientY }; }}
      onPointerMove={event => { const was = held.current; if (was?.id !== event.pointerId) return; held.current = { id: was.id, x: event.clientX, y: event.clientY }; setLook(now => ({ ...now, x: now.x + event.clientX - was.x, y: now.y + event.clientY - was.y })); }}
      onPointerUp={() => { held.current = null; }} onPointerCancel={() => { held.current = null; }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} draggable={false} style={{ transform: `translate(${look.x}px, ${look.y}px) scale(${look.zoom})` }} />
    </div>
  </section>;
}
