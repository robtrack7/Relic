import { Glyph } from "@/components/ui/glyph";
import styles from "./desk.module.css";

/** Preparing one session, seen from the Desk or from the story. What it uses stays bright, and the rest steps back until the GM asks for it. */
export function PrepLensBar({ sessionId, sessionNumber, on, view, count, lit, onLit }: {
  sessionId: string; sessionNumber: number; on: "desk" | "story"; /** The word for what is counted. */ view: readonly [one: string, many: string]; count: number; lit: boolean; onLit: (lit: boolean) => void;
}) {
  const place = (to: "desk" | "story", label: string, href: string) => <a href={href} aria-current={on === to ? "page" : undefined}>{label}</a>;
  return <div className={styles.prepLens} role="group" aria-label={`Preparing Session ${sessionNumber}`}>
    <nav aria-label="Prepare beside">{place("desk", "Desk", `/session/${sessionId}`)}{place("story", "Story", `/session/${sessionId}?view=story`)}</nav>
    <span className={styles.prepLensLabel}>Session {sessionNumber}{count ? ` · ${count} ${count === 1 ? view[0] : view[1]}` : ""}</span>
    {count ? <button type="button" aria-pressed={lit} title={lit ? "Show everything equally" : "Dim what this session doesn’t use"} onClick={() => onLit(!lit)}><Glyph name="focus" size={16} />Dim the rest</button> : null}
  </div>;
}
