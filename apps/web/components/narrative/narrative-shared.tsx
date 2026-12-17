"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";

import type { Saga, StoryBeat } from "@/lib/narrative/model";
import styles from "./narrative.module.css";

/** The stage's own size; layouts are recomputed from it, never scaled. */
export function useStageSize(): [RefObject<HTMLDivElement | null>, { width: number; height: number }] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 1440, height: 900 });
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => {
      const { width, height } = node.getBoundingClientRect();
      if (width && height) setSize(current => current.width === Math.round(width) && current.height === Math.round(height) ? current : { width: Math.round(width), height: Math.round(height) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, size];
}

const STATE_LABEL: Record<StoryBeat["state"], string> = { established: "Settled", planned: "Planned", possible: "Possible", revised: "Pending revision", "set-aside": "Set aside" };
const WEIGHT_LABEL = { 1: "Minor", 2: "Turning", 3: "Pivotal" } as const;

/** One beat, read (Figma `Chronicle Entry` 280:3014). */
export function BeatEntry({ saga, beat, onClose, onOpenInWeave, onEdit, placement = { right: 20, bottom: 90 } }: {
  saga: Saga; beat: StoryBeat; onClose: () => void; onOpenInWeave?: (beatId: string) => void; onEdit?: (beatId: string) => void; placement?: { right: number; bottom: number };
}) {
  const threads = beat.threadIds.map(id => saga.threads.find(thread => thread.id === id)?.name).filter((name): name is string => Boolean(name));
  const objects = beat.objectIds.map(id => saga.objects.find(object => object.id === id)?.name).filter((name): name is string => Boolean(name));
  const arc = saga.arcs.find(candidate => candidate.id === beat.arcId);
  return <section className={styles.entry} style={placement} aria-label={`Story Beat: ${beat.title}`}>
    <h2>{beat.title}</h2>
    <p className={styles.entryKind}>{threads.length > 1 ? "Shared Event" : "Story Beat"} · {STATE_LABEL[beat.state]}</p>
    {beat.was ? <p>Was: <em>{beat.was}</em></p> : null}
    {beat.note ? <p>{beat.note}</p> : null}
    <dl>
      <dt>Threads</dt><dd>{threads.join(", ") || "—"}</dd>
      <dt>Arc</dt><dd>{arc ? `${arc.numeral ? `${arc.numeral} ` : ""}${arc.name}` : "—"}</dd>
      <dt>Told</dt><dd>{beat.session ? `Session ${beat.session}` : "Not yet told"}</dd>
      <dt>Weight</dt><dd>{WEIGHT_LABEL[beat.weight]}</dd>
      {objects.length ? <><dt>World</dt><dd>{objects.join(", ")}</dd></> : null}
    </dl>
    {onEdit || onOpenInWeave ? <div className={styles.entryActions}>
      {onEdit ? <button type="button" data-primary onClick={() => onEdit(beat.id)}>Edit details</button> : null}
      {onOpenInWeave ? <button type="button" onClick={() => onOpenInWeave(beat.id)}>Open in the Weave</button> : null}
    </div> : null}
    <button type="button" className={styles.entryClose} aria-label="Close" onClick={onClose}>
      <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" /></svg>
    </button>
  </section>;
}
