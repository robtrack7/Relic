"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";

import type { Saga } from "@/lib/narrative/model";
import { describeSettlement, type SettlementDiff } from "@/lib/narrative/settlement";
import { layoutSettlementPreview } from "@/lib/narrative/settlement-preview";
import weave from "@/components/narrative/narrative.module.css";
import styles from "./settlement.module.css";

/**
 * "After settling" (D31; Figma 210:2676): the Weave as it will read once the
 * Session settles, with every change ringed in Workflow amber, then the same
 * consequences in words. A preview only: nothing is written.
 */
export function SettlementPreview({ after, diff, note }: { after: Saga; diff: SettlementDiff; note?: string }) {
  const [plot, width] = useMeasuredWidth(312);
  const layout = useMemo(() => layoutSettlementPreview(after, diff, { width }), [after, diff, width]);
  const lines = describeSettlement(diff);
  const unplanned = new Set(diff.inked.filter(beat => beat.unplanned).map(beat => beat.id));

  return <section className={styles.after} aria-labelledby="after-settling-title" tabIndex={0}>
    <header className={styles.afterHeader}>
      <h2 id="after-settling-title">After settling</h2>
      <p>The Weave after settling: a preview; nothing is written yet.</p>
    </header>

    <figure className={styles.preview} aria-label={`The Weave ${diff.now.to}, preview`}>
      <div ref={plot} className={styles.previewPlot} style={{ height: layout.height }}>
        <svg width={layout.width} height={layout.height} aria-hidden="true">
          <defs>
            <clipPath id="settle-past"><rect x={0} y={0} width={layout.now.x} height={layout.height} /></clipPath>
            <clipPath id="settle-future"><rect x={layout.now.x} y={0} width={layout.width} height={layout.height} /></clipPath>
            <marker id="settle-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto">
              <path d="M1 1 7 4 1 7" fill="none" stroke="var(--workflow-accent)" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
            </marker>
          </defs>
          <line className={styles.wasLine} x1={layout.was.x} x2={layout.was.x} y1={layout.frontier.top} y2={layout.frontier.bottom} />
          <line className={styles.nowLine} x1={layout.now.x} x2={layout.now.x} y1={layout.frontier.top} y2={layout.frontier.bottom} />
          <line className={styles.nowMoves} x1={layout.was.x + 8} x2={layout.now.x - 10} y1={layout.frontier.arrowY} y2={layout.frontier.arrowY} markerEnd="url(#settle-arrow)" />

          {layout.threads.map(thread => <g key={thread.id}>
            <path d={thread.path} fill="none" stroke="var(--paper)" strokeWidth={5} />
            <path className={weave.line} data-tone="settled" data-spine={thread.spine || undefined} d={thread.path} clipPath="url(#settle-past)" />
            {thread.future ? <path className={weave.line} data-tone={thread.future} d={thread.path} clipPath="url(#settle-future)" /> : null}
          </g>)}

          {layout.nodes.map(node => node.kind === "event"
            ? <g key={node.id}><circle cx={node.x} cy={node.y} r={8} fill="var(--paper)" stroke="var(--ink)" strokeWidth={1.5} /><circle cx={node.x} cy={node.y} r={2.75} fill="var(--ink)" /></g>
            : <g key={node.id}><circle cx={node.x} cy={node.y} r={4.5} fill="var(--ink)" />
              {unplanned.has(node.id) ? <circle className={styles.unplannedRing} cx={node.x} cy={node.y} r={7} /> : null}</g>)}
          {layout.ghosts.map(ghost => <circle key={ghost.id} className={styles.ghost} cx={ghost.x} cy={ghost.y} r={4.5} />)}
          {layout.rings.map(ring => ring.round && ring.width === ring.height
            ? <circle key={ring.id} className={styles.changeRing} cx={ring.x + ring.width / 2} cy={ring.y + ring.height / 2} r={ring.width / 2} />
            : <rect key={ring.id} className={styles.changeRing} x={ring.x} y={ring.y} width={ring.width} height={ring.height} rx={ring.height / 2} />)}
        </svg>

        {layout.threads.map(thread => <span key={thread.id} className={styles.threadName} data-spine={thread.spine || undefined} style={{ top: thread.nameY }}>{thread.name}</span>)}
        {layout.eventLabel ? <span className={styles.weaveLabel} style={{ left: layout.eventLabel.x, top: layout.eventLabel.y }}>{layout.eventLabel.text}</span> : null}
        {layout.pills.map(pill => <span key={pill.id} className={styles.changePill} style={{ left: pill.x, top: pill.y }}>{pill.text}</span>)}
        <span className={styles.wasPill} style={{ left: layout.was.pill.x, top: layout.was.pill.y }}>{layout.was.label}</span>
        <span className={styles.nowPill} style={{ left: layout.now.pill.x, top: layout.now.pill.y }}>{layout.now.label}</span>
      </div>
      <figcaption className={styles.previewKey}>
        <span><i className={styles.keyRing} aria-hidden="true" />changes on settling</span>
        <span><i className={styles.keyLine} data-tone="planned" aria-hidden="true" />planned</span>
        <span><i className={styles.keyLine} data-tone="possible" aria-hidden="true" />possible</span>
      </figcaption>
    </figure>

    <dl className={styles.consequences}>
      {lines.map(line => <div key={line.heading}><dt>{line.heading}</dt><dd>{line.body}</dd></div>)}
    </dl>
    {note ? <p className={styles.afterNote}>{note}</p> : null}
  </section>;
}

/** The plot's own width (the Figma width until it has been measured). */
function useMeasuredWidth(fallback: number) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(fallback);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => { const next = Math.round(node.getBoundingClientRect().width); if (next) setWidth(Math.max(260, next)); };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}
