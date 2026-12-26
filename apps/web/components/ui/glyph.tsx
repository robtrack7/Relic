import styles from "./glyph.module.css";

/** The Relic glyph set (Figma page 06, `public/icons`): 24-grid strokes. */
export type GlyphName =
  | "character" | "place" | "fragment" | "faction" | "artifact" | "source" | "event" | "thread" | "scene"
  | "check" | "connect" | "set-aside" | "history" | "canvas" | "collapse"
  | "sessions" | "collapse-left" | "edit" | "plus" | "stage" | "focus" | "close"
  | "pin" | "stack" | "chevron-right" | "more" | "delete";

/**
 * A Relic glyph painted in the current text colour (a CSS mask), so it
 * follows Daylight and Lamplit and any `color` a part sets.
 */
export function Glyph({ name, size = 16, className }: { name: GlyphName; size?: number; className?: string }) {
  return <span className={className ? `${styles.glyph} ${className}` : styles.glyph} aria-hidden="true"
    style={{ width: size, height: size, maskImage: `url(/icons/${name}.svg)`, WebkitMaskImage: `url(/icons/${name}.svg)` }} />;
}
