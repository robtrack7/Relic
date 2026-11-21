"use client";

import type { ReactNode } from "react";

import { Button } from "@/components/ui/control";
import { isResolved, type ChangeDecision, type ChangeIcon, type ChangeSet, type Decisions, type SettlementItem } from "@/lib/narrative/settlement";
import styles from "./settlement.module.css";

/**
 * A Relic glyph from the Figma icon set (`public/icons`), painted in the
 * current text colour so it follows Daylight and Lamplit.
 */
export function Glyph({ name, size = 16 }: { name: ChangeIcon | "check" | "history"; size?: number }) {
  return <span className={styles.glyph} aria-hidden="true" style={{ width: size, height: size, maskImage: `url(/icons/${name}.svg)`, WebkitMaskImage: `url(/icons/${name}.svg)` }} />;
}

const ICON: Record<SettlementItem["kind"], ChangeIcon> = {
  event: "event", relationship: "connect", "thread-state": "thread", proposal: "character", "set-aside": "set-aside", revise: "history"
};

/**
 * The change set (REV-004 in Figma 210:2567): what happened, and what it
 * changes, in three groups. Each row's bar says what settling does with it:
 * ink settles as history, amber waits on the GM, the rule colour is a plan only.
 */
export function ChangeSetView({ set, decisions, onDecide, settled = false, notice }: {
  set: ChangeSet;
  /** A line under the legend, e.g. that this is the sample Session. */
  notice?: ReactNode;
  decisions: Decisions;
  onDecide: (id: string, decision: ChangeDecision | null) => void;
  settled?: boolean;
}) {
  const groups = [
    { id: "events", title: "Events", meta: "become history in the Chronicle", items: set.events, plan: false },
    { id: "world", title: "The world changes", meta: `as of Session ${set.session.number}`, items: set.world, plan: false },
    { id: "weave", title: "The Weave", meta: "plans to reconcile · nothing here is history", items: set.weave, plan: true }
  ] as const;

  return <div className={styles.changeSet} role="region" aria-label="Change set" tabIndex={0}>
    <header className={styles.changeSetHeader}>
      <h2>What happened, and what it changes</h2>
      <ul className={styles.legend} aria-label="Row marks">
        <li data-bar="history">Settles as history</li>
        <li data-bar="pending">Pending your review</li>
        <li data-bar="plan">Plans only</li>
      </ul>
      {notice}
    </header>
    {groups.map(group => group.items.length ? <section key={group.id} className={styles.group} aria-labelledby={`settle-${group.id}`}>
      <header><h3 id={`settle-${group.id}`}>{group.title}</h3><span>{group.meta}</span></header>
      <ul>
        {group.items.map(item => <ChangeRow key={item.id} item={item} plan={group.plan} decision={decisions[item.id] ?? null}
          resolved={isResolved(item, decisions)} settled={settled} onDecide={decision => onDecide(item.id, decision)} />)}
      </ul>
    </section> : null)}
  </div>;
}

function ChangeRow({ item, plan, decision, resolved, settled, onDecide }: {
  item: SettlementItem; plan: boolean; decision: ChangeDecision | null; resolved: boolean; settled: boolean;
  onDecide: (decision: ChangeDecision | null) => void;
}) {
  const bar = !resolved ? "pending" : plan ? "plan" : "history";
  const [primary, quiet] = item.actions ?? ["Accept", "Not now"];
  return <li className={styles.row} data-bar={bar} data-declined={decision === "declined" || undefined}>
    <span className={styles.rowIcon}><Glyph name={ICON[item.kind]} /></span>
    <div className={styles.rowText}>
      <p>{item.title}</p>
      <span>{item.detail}</span>
    </div>
    {item.review === "reviewed"
      ? <span className={styles.reviewed}><Glyph name="check" size={14} />Reviewed</span>
      : decision
        ? <span className={styles.answered}>
          <span data-decision={decision}>{answerLabel(item, decision)}</span>
          {settled ? null : <Button className={styles.rowButton} variant="quiet" density="compact" onClick={() => onDecide(null)} aria-label={`Undo: ${item.title}`}>Undo</Button>}
        </span>
        : <span className={styles.rowActions} role="group" aria-label={`Review: ${item.title}`}>
          <Button className={styles.rowButton} variant="primary" density="compact" disabled={settled} onClick={() => onDecide("accepted")}>{primary}</Button>
          <Button className={styles.rowButton} variant="secondary" density="compact" disabled={settled} onClick={() => onDecide("declined")}>{quiet}</Button>
        </span>}
  </li>;
}

/** What a row says once answered, in the GM's own terms. */
function answerLabel(item: SettlementItem, decision: ChangeDecision) {
  if (decision === "accepted") return item.kind === "set-aside" ? "Set aside" : item.kind === "revise" ? "Revised" : "Accepted";
  return item.kind === "set-aside" ? "Kept" : item.kind === "revise" ? "Left as written" : "Not now";
}
