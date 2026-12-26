"use client";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { mentionsOf, type Mentions, type Named } from "@/lib/world/mentions";
import styles from "./linked.module.css";

const Names = createContext<{ find: Mentions; open: (id: string) => void } | null>(null);
/** Everything written inside leads back to whoever and whatever it names. */
export function LinkedNames({ names, onOpen, children }: { names: readonly Named[]; onOpen: (id: string) => void; children: ReactNode }) {
  const find = useMemo(() => mentionsOf(names), [names]), value = useMemo(() => ({ find, open: onOpen }), [find, onOpen]);
  return <Names.Provider value={value}>{children}</Names.Provider>;
}

/** Writing with its names as links. Plain wherever nothing can be opened. */
export function Linked({ children: text, self }: { children: string; /** Whose page this is. */ self?: string }) {
  const names = useContext(Names);
  return names ? <>{names.find(text, self).map((piece, i) => typeof piece === "string" ? piece : <LinkTo key={i} id={piece.id}>{piece.text}</LinkTo>)}</> : <>{text}</>;
}

export function LinkTo({ id, children }: { id: string; children: ReactNode }) {
  const names = useContext(Names);
  return names ? <button type="button" className={styles.link} data-entity={id} onClick={event => { event.stopPropagation(); names.open(id); }}>{children}</button> : <>{children}</>;
}
