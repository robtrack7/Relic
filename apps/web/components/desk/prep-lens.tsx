import { Glyph } from "@/components/ui/glyph";
import styles from "./desk.module.css";

/** Playing one session, on the Desk or on its scene's own board. Changing between them would stop a recording, so it waits. */
export function StageViewBar({ sessionId, sessionNumber, on, recording, scene }: { sessionId: string; sessionNumber: number; on: "desk" | "story"; recording?: boolean; /** The scene being played, when the GM is looking elsewhere. */ scene?: { title: string; go: () => void } }) {
  const place = (to: "desk" | "story", label: string) => recording && on !== to
    ? <button type="button" disabled title="Stop recording first">{label}</button>
    : <a href={`/session/${sessionId}?view=${to}`} aria-current={on === to ? "page" : undefined}>{label}</a>;
  return <div className={styles.prepLens} data-on={on} role="group" aria-label={`Playing Session ${sessionNumber}`}>
    <nav aria-label="Play beside">{place("story", "Scene")}{place("desk", "Desk")}</nav>
    {scene ? <button type="button" title={`Back to ${scene.title}`} onClick={scene.go}><span>Back to {scene.title}</span></button> : null}
  </div>;
}

/** Preparing one session, seen from the Desk or from the story. What it uses stays bright, and the rest steps back until the GM asks for it. */
export function PrepLensBar({ sessionId, sessionNumber, on, view, count, lit, onLit }: {
  sessionId: string; sessionNumber: number; on: "desk" | "story"; /** The word for what is counted. */ view: readonly [one: string, many: string]; count: number; lit: boolean; onLit: (lit: boolean) => void;
}) {
  const place = (to: "desk" | "story", label: string, href: string) => <a href={href} aria-current={on === to ? "page" : undefined}>{label}</a>;
  return <div className={styles.prepLens} data-on={on} role="group" aria-label={`Preparing Session ${sessionNumber}`}>
    <nav aria-label="Prepare beside">{place("story", "Story", `/session/${sessionId}?view=story`)}{place("desk", "Desk", `/session/${sessionId}`)}</nav>
    {count ? <button type="button" aria-pressed={lit} title={`${count} ${count === 1 ? view[0] : view[1]} in Session ${sessionNumber}`} onClick={() => onLit(!lit)}><Glyph name="focus" size={16} /><span>Focus</span></button> : null}
  </div>;
}
