"use client";

import { useMemo, useState } from "react";
import { recentBoards } from "@/lib/desk/saved-view";
import type { CompositionSummary, SessionSummary, Workspace } from "@/lib/world/model";
import { FAMILY_LABELS } from "@/lib/world/object-presentation";
import styles from "./board-switcher.module.css";

const TABS = [["recent", "Recent"], ["places", "Places"], ["threads", "Threads"], ["sessions", "Sessions"]] as const;
type Tab = (typeof TABS)[number][0];
const NONE: Record<Tab, string> = {
  recent: "No boards yet.",
  places: "No places with boards yet.",
  threads: "Threads are in Story.",
  sessions: "No sessions yet."
};
const STEP: Record<SessionSummary["state"], string> = { planned: "Prepare", ready: "Prepare", in_play: "Stage", played: "Settlement" };

/** Every board of this world (Figma 545:4490). The Desk is home, so it is always first. */
export function BoardSwitcher({ workspace, active, onBoard, onSession }: {
  workspace: Workspace; active: string; onBoard: (board: CompositionSummary) => void; onSession: (session: SessionSummary) => void;
}) {
  const [tab, setTab] = useState<Tab>("recent"), [query, setQuery] = useState("");
  const [visited] = useState(() => recentBoards(workspace.worldId));
  const { desk, boards } = useMemo(() => {
    // A session is reached as a session, so the board it was prepared on is not a place of its own.
    const prepared = new Set(workspace.sessions.map(session => session.compositionId as string)), all = workspace.compositions.filter(board => !prepared.has(board.compositionId));
    const rank = (board: CompositionSummary) => { const at = visited.indexOf(board.compositionId); return at < 0 ? visited.length : at; };
    return { desk: all.find(board => board.kind === "desk"), boards: all.filter(board => board.kind !== "desk").sort((a, b) => rank(a) - rank(b)) };
  }, [workspace, visited]);
  const words = query.trim().toLowerCase(), matches = (name: string) => name.toLowerCase().includes(words);
  const shown = words ? boards.filter(board => matches(board.name)) : tab === "sessions" ? [] : tab === "recent" ? boards : boards.filter(board => board.focus?.kind === (tab === "places" ? "place" : "thread"));
  const sessions = words ? workspace.sessions.filter(session => matches(session.title)) : tab === "sessions" ? workspace.sessions : [];
  const home = desk && (words ? matches(desk.name) : tab === "recent") ? [desk] : [];
  const count = boards.length + home.length;
  return <div className={styles.switcher}>
    <header><h2>Boards</h2><p>{boards.length ? `${boards.length} ${boards.length === 1 ? "board" : "boards"} in ${workspace.name ?? "this world"}` : workspace.name ?? "This world"}</p></header>
    <input type="search" className={styles.search} aria-label="Search boards and sessions" placeholder="Search boards and sessions" value={query} onChange={event => setQuery(event.target.value)} />
    {words ? null : <div role="group" aria-label="Show" className={styles.tabs}>{TABS.map(([key, label]) => <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>)}</div>}
    <div className={styles.list} data-count={count}>
      {[...home, ...shown].map(board => <Row key={board.compositionId} name={board.name} current={board.compositionId === active}
        note={board.kind === "desk" ? "Home" : board.focus ? FAMILY_LABELS[board.focus.kind ?? "fragment"] : "Board"} detail={`${board.cardCount} ${board.cardCount === 1 ? "card" : "cards"}`} onOpen={() => onBoard(board)} />)}
      {sessions.map(session => <Row key={session.sessionId} name={session.title} current={session.compositionId === active} note={`Session ${session.number}`} detail={STEP[session.state]} onOpen={() => onSession(session)} />)}
      {!home.length && !shown.length && !sessions.length ? <p className={styles.none}>{words ? `No matches for “${query.trim()}”` : NONE[tab]}</p> : null}
    </div>
  </div>;
}

function Row({ name, note, detail, current, onOpen }: { name: string; note: string; detail: string; current: boolean; onOpen: () => void }) {
  return <button type="button" className={styles.row} aria-label={name} aria-current={current || undefined} onClick={onOpen}>
    <i aria-hidden="true" /><span><strong>{name}</strong>{name === note ? null : <small>{note}</small>}</span><em>{detail}</em>
  </button>;
}
