import { BoardMark, UpMark } from "./board-mark";
import styles from "./crossing-cue.module.css";

export type Approach = Readonly<{ way: "in" | "out"; name: string; amount: number }>;
/** Says where the zoom is heading, and how much further there is to go. */
export function CrossingCue({ way, name, amount }: Approach) {
  return <div className={styles.cue} data-way={way} data-crossing-cue role="status" style={{ "--amount": amount } as React.CSSProperties}>
    {way === "in" ? <BoardMark size={16} /> : <UpMark size={16} />}<span>{way === "in" ? "Into" : "Up to"} {name}</span>
  </div>;
}
