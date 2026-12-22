import { REACH, snapTo, type Guide } from "@/lib/canvas/snap";
import { savePlayPreference, usePlayPreference } from "@/components/desk/play-preferences";
import styles from "./guides.module.css";

/** Thin lines in the canvas's own space, one pixel wide at any zoom. */
export function Guides({ guides, scale }: { guides: readonly Guide[]; scale: number }) {
  if (!guides.length) return null;
  const px = 1 / scale;
  return <svg className={styles.guides} width="1" height="1" aria-hidden="true" data-guides={guides.length}>
    {guides.map((g, i) => {
      if (g.kind === "line") return g.axis === "x" ? <path key={i} d={`M${g.at} ${g.from - 10 * px}V${g.to + 10 * px}`} strokeWidth={px} /> : <path key={i} d={`M${g.from - 10 * px} ${g.at}H${g.to + 10 * px}`} strokeWidth={px} />;
      // A gap is a short bar with ends, once for each of the two that match.
      const end = 4 * px, a = g.from + px, b = g.to - px;
      return <path key={i} data-gap d={g.axis === "x" ? `M${a} ${g.at - end}v${end * 2}M${a} ${g.at}H${b}M${b} ${g.at - end}v${end * 2}` : `M${g.at - end} ${a}h${end * 2}M${g.at} ${a}V${b}M${g.at - end} ${b}h${end * 2}`} strokeWidth={1.5 * px} />;
    })}
  </svg>;
}

/** How things line up while they are moved. It belongs to the person, so it is the same on every canvas. */
export function useSnapping() {
  const cards = usePlayPreference("relic.canvas.snapCards") !== "false", dots = usePlayPreference("relic.canvas.snapDots") === "true";
  return {
    cards, dots,
    /** Hold Alt to put something exactly where you want it. */
    snap: (own: Parameters<typeof snapTo>[0], others: Parameters<typeof snapTo>[1], scale: number, pitch: number, free: boolean) => snapTo(own, free || !cards ? [] : others, REACH / scale, dots && !free ? pitch : undefined),
    options: { label: "Line things up", options: [
      { label: "With each other", checked: cards, onSelect: () => savePlayPreference("relic.canvas.snapCards", String(!cards)) },
      { label: "On the dots", checked: dots, onSelect: () => savePlayPreference("relic.canvas.snapDots", String(!dots)) }
    ] }
  };
}
