"use client";

import type { ReactNode } from "react";

import { diceSpans, type EncounterReference } from "@/lib/world/encounter-reference";
import styles from "./stage.module.css";

/** What a GM reads to run a participant. Stage makes the hit points and dice live; the Template Builder only shows them. */
export function EncounterReferenceSheet({ reference, hp, hpValue, dice }: {
  reference: EncounterReference;
  hp: Readonly<{ current: number; max: number }> | null;
  hpValue?: ReactNode;
  dice?: (text: string, key: number) => ReactNode;
}) {
  return <>
    {reference.vitals.length ? <dl className={styles.vitals}>{reference.vitals.map(vital => <div key={vital.label}><dd>{vital.value}</dd><dt>{vital.label}</dt></div>)}</dl> : null}
    {hp ? <div className={styles.track}>
      <span className={styles.caps}>Hit points</span>
      <span className={styles.trackBar} aria-hidden="true"><i style={{ width: `${(hp.current / hp.max) * 100}%` }} /></span>
      {hpValue ?? <span className={styles.trackValue}>{hp.current} / {hp.max}</span>}
    </div> : null}
    {reference.turn.length ? <>
      <h3 className={styles.statSection}>On its turn</h3>
      {reference.turn.map((line, index) => <p key={index} className={styles.turnLine}>
        {line.name ? <strong>{line.name}</strong> : null}{line.name ? " " : null}
        {diceSpans(line.rest).map((span, at) => span.dice && dice ? dice(span.text, at) : <span key={at}>{span.text}</span>)}
      </p>)}
    </> : null}
    {reference.defences ? <p className={styles.defences}>{reference.defences}</p> : null}
  </>;
}
