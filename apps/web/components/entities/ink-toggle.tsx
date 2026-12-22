"use client";
import { useState } from "react";
import type { EntitySession } from "./entity-session";
import styles from "./entity-workspace.module.css";

/**
 * Pencil or Ink, set by the GM. Maturity describes how settled the object
 * is; it says nothing about the truth of individual claims.
 */
export function InkToggle({ maturity, session }: { maturity: "pencil" | "ink"; session: EntitySession }) {
  const [saving, setSaving] = useState(false);
  const choose = async (next: "pencil" | "ink") => {
    if (next === maturity || saving) return;
    setSaving(true);
    try { await session.setMaturity(next); } finally { setSaving(false); }
  };
  return <span className={styles.inkToggle} role="radiogroup" aria-label="Maturity" aria-busy={saving || undefined} title="Creative maturity; independent of story truth">
    {(["pencil", "ink"] as const).map(value =>
      <button key={value} type="button" role="radio" aria-checked={maturity === value} data-maturity={value} disabled={saving} onClick={() => void choose(value)}>
        {value === "ink" ? "Ink" : "Pencil"}
      </button>)}
  </span>;
}
