"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { openShelf, shelve } from "@/app/narrative/shelf";
import { overNode, Shelf, useShelfOpen } from "@/components/shelf/shelf";
import shelfStyles from "@/components/shelf/shelf.module.css";
import { beneath, Pin } from "@/components/story/around";
import { PicturePicker } from "@/components/story/picture-picker";
import type { Point } from "@/lib/desk/viewport";
import type { ShelfAnswer, ShelfChange, ShelfItem } from "@/lib/story/shelf";
import { asWorldObjectId, cardTitle, type CardId } from "@/lib/world/model";
import { DeskContextMenu } from "./desk-context-menu";
import type { SurfaceControlsRef } from "./surface-controls";
import type { DeskStore } from "./use-desk";

/** What the canvas needs so a card can be dropped on the shelf. */
export type ShelfDrop = Readonly<{ over: (event: { clientX: number; clientY: number }) => boolean; hover: (ids: readonly CardId[] | null) => void; aside: (ids: readonly CardId[]) => void }>;
type Server = Readonly<{ open: () => Promise<readonly ShelfItem[]>; change: (change: ShelfChange) => Promise<ShelfAnswer> }>;
const SERVER: Server = { open: openShelf, change: shelve };
const LOST = "Couldn’t reach the world, so the shelf is as it was.";

/** The world's shelf, as a board sees it. Ideas come off it as note cards, and cards go onto it without leaving the world. */
export function useDeskShelf({ store, controls, onLanded, server = SERVER }: { store: DeskStore; controls: SurfaceControlsRef; onLanded: (ids: readonly CardId[]) => void; server?: Server }) {
  const [items, setItems] = useState<readonly ShelfItem[]>([]);
  const [open, setOpen] = useShelfOpen(true);
  const [arriving, setArriving] = useState<readonly string[] | null>(null);
  const [notice, say] = useState<string | null>(null);
  const [held, setHeld] = useState<{ item: ShelfItem; at: Point } | null>(null);
  const [menu, setMenu] = useState<{ item: ShelfItem; point: Point } | null>(null);
  const [picking, setPicking] = useState<Point | null>(null);
  const node = useRef<HTMLDivElement>(null), line = useRef<Promise<unknown>>(Promise.resolve()), waiting = useRef(0);

  const read = useCallback(() => { if (waiting.current) return; server.open().then(now => { if (!waiting.current) setItems(now); }).catch(() => {}); }, [server]);
  useEffect(() => { read(); }, [read]);
  // The Librarian, or another window, may have put something there.
  useEffect(() => { if (open) read(); window.addEventListener("focus", read); return () => window.removeEventListener("focus", read); }, [open, read]);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => say(null), 6500); return () => clearTimeout(timer); }, [notice]);

  /** One change at a time. The shelf shows it straight away, and shows the truth again if it didn't hold. */
  const send = useCallback((change: ShelfChange, meanwhile: (now: readonly ShelfItem[]) => readonly ShelfItem[]) => {
    setItems(meanwhile);
    waiting.current++;
    const done = line.current.then(() => server.change(change)).catch((): ShelfAnswer => ({ problem: LOST })).then(answer => {
      waiting.current--;
      if ("problem" in answer) { say(answer.problem); read(); return null; }
      if (!waiting.current) setItems(answer.items);
      return answer;
    });
    line.current = done;
    return done;
  }, [read, server]);

  const aside = useCallback((ids: readonly CardId[]) => {
    const cards = ids.flatMap(id => store.byId.get(id) ?? []), objects = [...new Set(cards.map(c => c.objectId as string))];
    if (!objects.length) return;
    setOpen(true);
    void send({ do: "aside", ids: objects }, now => [...now, ...cards.filter(c => !now.some(i => i.id === c.objectId)).map(c => ({ id: c.objectId, title: cardTitle(c) || "Untitled note", is: "card" as const }))]).then(answer => {
      if (!answer) return;
      store.remove(ids);
      say(`${cards.length === 1 ? `${cardTitle(cards[0]!) || "That note"} is` : `${cards.length} cards are`} on the shelf, and still in the Library.`);
    });
  }, [send, setOpen, store]);

  const land = useCallback((item: ShelfItem, at: Point | undefined) => {
    const where = at ?? controls.current?.landing();
    if (!where) return;
    void send({ do: "take", id: item.id }, now => item.is === "event" ? now : now.filter(i => i.id !== item.id)).then(async answer => {
      if (!answer?.placed) return;
      const cards = await store.pullIn([{ objectId: asWorldObjectId(answer.placed), label: item.title, kind: null }], where, !!at);
      if (cards.length) onLanded(cards); else say(`${item.title} is in the Library, but it couldn’t be placed here.`);
    });
  }, [controls, onLanded, send, store]);

  const take = (id: string, event: React.PointerEvent) => {
    const item = items.find(i => i.id === id);
    if (!item || event.button !== 0) return;
    const from = { x: event.clientX, y: event.clientY }, pointer = event.pointerId;
    let moved = false;
    const move = (e: PointerEvent) => { if (e.pointerId !== pointer) return; moved ||= Math.hypot(e.clientX - from.x, e.clientY - from.y) > 4; if (moved) setHeld({ item, at: { x: e.clientX, y: e.clientY } }); };
    const stop = () => { setHeld(null); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", stop); window.removeEventListener("keydown", key, true); };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      stop();
      if (!moved) { land(item, undefined); return; }
      const at = overNode(node.current, e) ? undefined : controls.current?.at?.(e);
      if (at) land(item, at);
    };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); stop(); } };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", stop); window.addEventListener("keydown", key, true);
  };
  const jot = (title: string, image?: string) => { const id = crypto.randomUUID(); void send({ do: "jot", id, title, ...(image ? { image } : {}) }, now => [...now, { id, title, is: "idea", ...(image ? { image } : {}) }]); };
  const drop = (item: ShelfItem) => void send({ do: "drop", id: item.id }, now => now.filter(i => i.id !== item.id)).then(answer => { if (answer && item.is === "card") say(`${item.title} is off the shelf, and still in the Library.`); });

  const hover = useCallback((ids: readonly CardId[] | null) => setArriving(was => ids ? was ?? ids.map(id => { const c = store.byId.get(id); return c ? cardTitle(c) || "Untitled note" : ""; }) : null), [store.byId]);
  const shelf = useMemo((): ShelfDrop => ({ over: event => overNode(node.current, event), aside, hover }), [aside, hover]);
  const element = (above: ReactNode) => <>
    <Shelf ref={node} above={above} items={items} open={open} ready={!!arriving} arriving={arriving ?? undefined} notice={notice} verb={() => "Put on the board"}
      onToggle={() => setOpen(!open)} onTake={take} onPlace={id => { const item = items.find(i => i.id === id); if (item) land(item, undefined); }} onJot={jot}
      onPicture={at => setPicking(beneath(at))} onMenu={(id, point) => { const item = items.find(i => i.id === id); if (item) setMenu({ item, point }); }} />
    {menu ? <DeskContextMenu point={menu.point} label={menu.item.title} onClose={() => setMenu(null)} groups={[{ actions: [
      { label: "Put on the board", onSelect: () => land(menu.item, undefined) },
      ...(menu.item.is === "event" ? [] : menu.item.is === "card" ? [{ label: "Take off the shelf", onSelect: () => drop(menu.item) }] : [{ label: "Throw away", destructive: true, onSelect: () => drop(menu.item) }])
    ] }]} /> : null}
    {picking ? <Pin point={picking}>{anchor => <PicturePicker triggerRef={anchor} linked={[]} onClose={() => setPicking(null)} onPick={image => { setPicking(null); if (image) jot("Picture", image); }} />}</Pin> : null}
    {held ? createPortal(<div className={shelfStyles.held} style={{ transform: `translate(${held.at.x + 10}px, ${held.at.y + 10}px)` }} aria-hidden="true">{held.item.title}</div>, document.body) : null}
  </>;
  return { shelf, element };
}
