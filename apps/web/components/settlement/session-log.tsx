"use client";
import { stamp, type LogKind, type LogRow } from "@/lib/narrative/session-log";
import styles from "./session-log.module.css";

const NAMES: Record<LogKind, string> = {
  start: "Session started", end: "Session ended", scene: "Scene", beat: "Beat", capture: "Capture", mark: "Mark", roll: "Dice roll",
  recording: "Recording started", stopped: "Recording stopped", encounter: "Encounter started"
};
/** About what one line of the carriage holds beside the kind of thing it is. */
const LINE = 24;

/** What was said, marked and rolled, by the clock. A row that holds more than its line opens to show it. */
export function SessionLog({ rows }: { rows: readonly LogRow[] }) {
  return <ol className={styles.log}>{rows.map(row => {
    const long = row.kind !== "roll" && (row.text.length > LINE || row.text.includes("\n"));
    const line = <><time>{stamp(row.at)}</time><b>{NAMES[row.kind]}</b>{row.text ? <span data-result={row.kind === "roll" || undefined}>{row.text}</span> : null}</>;
    return <li key={row.id} data-kind={row.kind}>{long || row.more
      ? <details><summary>{line}</summary><div>{long ? <p>{row.text}</p> : null}{row.more ? <p data-how>{row.more}</p> : null}</div></details>
      : <div className={styles.row}>{line}</div>}</li>;
  })}</ol>;
}
