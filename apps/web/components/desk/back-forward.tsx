"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { IconButton } from "@/components/ui/control";
import { browserHistory, callThis, goTo, hasReturned, isCalled, noteMove, NOWHERE, waysHere, type Place, type Stop, type Ways } from "@/lib/desk/places";
import { DeskContextMenu } from "./desk-context-menu";
import styles from "./back-forward.module.css";

const HOLD = 420;
const Chevron = ({ to }: { to: "back" | "forward" }) => <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={to === "back" ? "M9.75 3.5L5.25 8l4.5 4.5" : "M6.25 3.5L10.75 8l-4.5 4.5"} /></svg>;

/** Back to the board or scene the GM was just on, and forward again. Holding either one lists the last few. */
export function BackForward({ place, held }: { place: Place; /** Why the GM can't leave this page just now. */ held?: string }) {
  const [ways, setWays] = useState<Ways>(NOWHERE), [list, setList] = useState<{ stops: readonly Stop[]; point: { x: number; y: number }; from: HTMLElement } | null>(null);
  const router = useRouter();
  useEffect(() => { if (hasReturned()) router.refresh(); }, [router]);
  const { id, name, world } = place, now = useRef(place), path = useRef("");
  useEffect(() => {
    now.current = { id, name, world }; path.current = location.pathname;
    callThis(now.current); setWays(waysHere(now.current));
  }, [id, name, world]);
  useEffect(() => {
    const history = browserHistory();
    if (!history) return;
    let here = true;
    const moved = (event: Event) => {
      const type = (event as Event & { navigationType?: string | null }).navigationType, same = type === "replace";
      // The router tidies the entry it has just moved to, which is not a move of its own.
      if (!same && location.pathname !== path.current) noteMove(type);
      // The router changes history in the middle of drawing, when nothing may be updated yet.
      queueMicrotask(() => {
        // Another page says its own name once it is there.
        if (!here || location.pathname !== path.current) return;
        if (same || !isCalled(history.currentEntry?.key)) callThis(now.current);
        setWays(waysHere(now.current));
      });
    };
    history.addEventListener("currententrychange", moved);
    return () => { here = false; history.removeEventListener("currententrychange", moved); };
  }, []);

  const press = useRef<{ timer: ReturnType<typeof setTimeout>; long: boolean } | null>(null);
  const open = useCallback((all: readonly Stop[], from: HTMLElement) => { const box = from.getBoundingClientRect(), stops = all.filter((stop, i) => all.findIndex(other => other.id === stop.id) === i); setList({ stops, from, point: { x: box.left, y: box.bottom + 4 } }); }, []);
  const shut = (stop: Stop) => !!held && stop.path !== location.pathname;
  const way = (to: "back" | "forward") => {
    const stops = ways[to], next = stops[0], off = !next || shut(next), word = to === "back" ? "Back" : "Forward";
    const let_go = () => { if (press.current) clearTimeout(press.current.timer); };
    return <IconButton className={styles.way} label={next ? held && off ? held : `${word} to ${next.name}` : word} disabled={off} tooltipPlacement="bottom" aria-keyshortcuts={to === "back" ? "Alt+ArrowLeft" : "Alt+ArrowRight"}
      onPointerDown={(event: PointerEvent<HTMLButtonElement>) => { if (event.button !== 0 || stops.length < 2) return; const from = event.currentTarget; let_go(); const mine = { long: false, timer: setTimeout(() => { mine.long = true; open(stops, from); }, HOLD) }; press.current = mine; }}
      onPointerUp={let_go} onPointerLeave={let_go} onContextMenu={event => { event.preventDefault(); let_go(); if (stops.length) open(stops, event.currentTarget); }}
      onClick={() => { const long = press.current?.long; press.current = null; if (!long && next) goTo(next); }}><Chevron to={to} /></IconButton>;
  };
  return <div className={styles.ways} role="group" aria-label="Where you’ve been">
    {way("back")}{way("forward")}
    {list ? <DeskContextMenu point={list.point} label="Recent" onClose={restore => { setList(null); if (restore) list.from.focus(); }}
      groups={[{ label: "Recent", actions: list.stops.map(stop => ({ label: stop.name, disabled: shut(stop), onSelect: () => goTo(stop) })) }]} /> : null}
  </div>;
}
