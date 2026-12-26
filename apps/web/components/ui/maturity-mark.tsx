import styles from "./maturity-mark.module.css";

/** Ink is a solid dot, Pencil a dashed ring. The word is for the pointer and the screen reader; only controls that choose between them spell it out. */
export function MaturityMark({ state, quiet = false }: { state: "pencil" | "ink"; /** The word is already written beside it. */ quiet?: boolean }) {
  const word = state === "ink" ? "Ink" : "Pencil";
  return <span className={styles.mark} data-maturity-mark={state} {...(quiet ? { "aria-hidden": true } : { role: "img", "aria-label": word, title: word })}>
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">{state === "ink" ? <circle cx="5" cy="5" r="4.5" fill="currentColor" /> : <circle cx="5" cy="5" r="4.25" fill="none" stroke="currentColor" strokeWidth="1.25" strokeDasharray="2.2 2.25" />}</svg>
  </span>;
}
