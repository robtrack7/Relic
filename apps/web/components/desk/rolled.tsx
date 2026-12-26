"use client";
import { useState } from "react";
import { readReceipt } from "@/lib/mechanics/dice";
import styles from "./rolled.module.css";

/** What a roll came to. How it got there waits for the pointer, the keyboard or a tap. */
export function Rolled({ body }: { body: string }) {
  const { result, how } = readReceipt(body), [shown, setShown] = useState(false);
  if (!how) return <strong className={styles.result}>{result}</strong>;
  return <button type="button" className={styles.rolled} data-shown={shown || undefined} aria-label={`Rolled ${result}, from ${how}`} title={how} onClick={() => setShown(!shown)}>
    <strong className={styles.result}>{result}</strong><span className={styles.how}>{how}</span>
  </button>;
}
