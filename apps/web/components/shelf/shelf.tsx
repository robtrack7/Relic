"use client";
import { forwardRef, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { KindGlyph } from "@/components/story/orbit";
import { Picture } from "@/components/story/picture";
import type { ShelfItem } from "@/lib/story/shelf";
import styles from "./shelf.module.css";

const OPEN = "relic.shelf.open";
/** Open or shut, it stays that way from one view to the next. */
export function useShelfOpen(remember: boolean): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(false);
  useEffect(() => { try { if (remember && sessionStorage.getItem(OPEN)) setOpen(true); } catch {} }, [remember]);
  return [open, useCallback(next => { setOpen(next); try { if (remember) { if (next) sessionStorage.setItem(OPEN, "1"); else sessionStorage.removeItem(OPEN); } } catch {} }, [remember])];
}

export const overNode = (node: Element | null | undefined, { clientX: x, clientY: y }: { clientX: number; clientY: number }) => {
  return !!node && [node, ...node.querySelectorAll("[data-shelf-part]")].some((part, _, all) => {
    // The shelf is a pill and a strip. The space between them still belongs to the canvas.
    if (part === node && all.length > 1) return false;
    const r = part.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  });
};

/** Ideas, pictures and cards kept close, off the canvas until they find their place. A pill in the bottom row that opens into a strip above it. */
export const Shelf = forwardRef<HTMLDivElement, {
  items: readonly ShelfItem[]; open: boolean; /** Something is held over it. */ ready?: boolean; arriving?: readonly string[];
  /** Buttons at the far end of the open strip. */ actions?: ReactNode;
  /** What a chip does here, after its name. */
  verb: (item: ShelfItem) => string; notice?: string | null; /** Stands on top of the shelf. */ above?: ReactNode;
  onToggle: () => void; onTake: (id: string, event: React.PointerEvent) => void; onPlace: (id: string) => void; onJot: (text: string) => void; onPicture: (at: Element) => void;
  onMenu: (id: string, point: { x: number; y: number }) => void;
}>(function Shelf({ items, open, ready, arriving, verb, notice, above, actions, onToggle, onTake, onPlace, onJot, onPicture, onMenu }, ref) {
  const [idea, setIdea] = useState("");
  const [peek, setPeek] = useState<{ item: ShelfItem; left: number } | null>(null);
  const row = useRef<HTMLDivElement>(null), tray = useRef<HTMLElement>(null), nook = useRef<HTMLSpanElement>(null), tab = useRef<HTMLButtonElement>(null), count = useRef(items.length);
  const look = (item: ShelfItem, at: Element) => { const box = tray.current?.getBoundingClientRect(), r = at.getBoundingClientRect(); setPeek(item.image && box ? { item, left: Math.max(0, r.left + r.width / 2 - box.left - 110) } : null); };
  // Whatever was just put here is what the GM wants to see.
  useLayoutEffect(() => { if (row.current && ((count.current && items.length > count.current) || ready)) row.current.scrollLeft = row.current.scrollWidth; count.current = items.length; }, [items.length, ready]);
  // Beside an open panel there may be no room next to the tools for even the pill.
  const [tight, setTight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const measure = () => { const wide = tab.current!.offsetWidth; setTight(wide && nook.current!.offsetWidth < wide ? wide : null); };
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(nook.current!); seen.observe(tab.current!);
    return () => seen.disconnect();
  }, []);
  const shown = peek && items.some(i => i.id === peek.item.id) ? peek : null;
  return (
    <div ref={ref} className={styles.place} data-open={open || undefined} data-ready={ready || undefined} data-tight={tight ? "" : undefined} style={tight ? { "--tab": `${tight}px` } as CSSProperties : undefined} data-shelf>
      <span ref={nook} className={styles.nook} aria-hidden="true" />
      <button ref={tab} type="button" className={styles.tab} aria-expanded={open} data-shelf-part onClick={onToggle}>
        <svg width="17" height="15" viewBox="0 0 17 15" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M1.5 13h14M3.5 13V4h3v9M8 13V2h3v11M12.5 13l-1-8" /></svg>
        Shelf{items.length ? <span>{" "}{items.length}</span> : null}
      </button>
      {open ? (
        <section ref={tray} className={styles.tray} aria-label="Shelf" data-shelf-part>
        <div className={styles.contents}>
          <input value={idea} maxLength={180} placeholder="Jot an idea" aria-label="Jot an idea" onChange={event => setIdea(event.target.value)}
            onKeyDown={event => { event.stopPropagation(); if (event.key === "Enter" && idea.trim()) { onJot(idea.trim()); setIdea(""); } else if (event.key === "Escape") event.currentTarget.blur(); }} />
          <button type="button" className={styles.picture} aria-label="Add a picture" title="Add a picture" onClick={event => onPicture(event.currentTarget)}>
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2.5" y="4" width="15" height="12" rx="2" /><circle cx="7" cy="8.2" r="1.3" /><path d="M3 14l4.2-3.6 3 2.4 2.8-2.8 4 3.6" /></svg>
          </button>
          <div ref={row} className={styles.row} onWheel={event => { if (event.deltaY) event.currentTarget.scrollLeft += event.deltaY; }} onScroll={() => setPeek(null)} onPointerLeave={() => setPeek(null)}>
            {items.map(item => (
              <button key={item.id} type="button" className={styles.chip} data-is={item.is} data-picture={item.image && item.is !== "card" ? "" : undefined} title={item.image ? undefined : item.title} aria-label={`${item.title}. ${verb(item)}`}
                onPointerDown={event => { setPeek(null); onTake(item.id, event); }} onPointerEnter={event => { if (event.pointerType === "mouse") look(item, event.currentTarget); }}
                onFocus={event => { if (event.currentTarget.matches(":focus-visible")) look(item, event.currentTarget); }} onBlur={() => setPeek(null)}
                onContextMenu={event => { event.preventDefault(); event.stopPropagation(); setPeek(null); const r = event.currentTarget.getBoundingClientRect(); onMenu(item.id, event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : { x: r.left, y: r.bottom }); }}
                onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); onPlace(item.id); } }}>
                {item.is === "card" ? <><i>{item.image ? <Picture src={item.image} width={56} /> : <KindGlyph kind={item.kind ?? "clue"} />}</i><span>{item.title}</span></> : item.image ? <Picture src={item.image} width={128} height={80} /> : <span>{item.title}</span>}
              </button>
            ))}
            {ready ? arriving?.map((title, i) => <span key={i} className={styles.chip} data-arriving aria-hidden="true"><span>{title || "Picture"}</span></span>) : null}
            {!items.length && !ready ? <p>Drag something here to set it aside.</p> : null}
          </div>
          {actions}
        </div>
        {shown ? <figure className={styles.peek} style={{ left: shown.left }} aria-hidden="true"><Picture src={shown.item.image!} width={440} height={280} /><figcaption>{shown.item.title}</figcaption></figure> : null}
        </section>
      ) : null}
      {notice || above ? <div className={styles.above}>{notice ? <p className={styles.notice} role="status">{notice}</p> : null}{above}</div> : null}
    </div>
  );
});
