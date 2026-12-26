"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FloatingSurface } from "@/components/ui/floating-surface";
import { Glyph } from "@/components/ui/glyph";
import { linkedTo } from "@/lib/desk/first-board";
import type { CardId, DeskCard, ObjectRef } from "@/lib/world/model";
import { FAMILY_LABELS } from "@/lib/world/object-presentation";
import styles from "./board-switcher.module.css";
import own from "./board-offer.module.css";

const read = (key: string): string[] => { try { const ids = JSON.parse(localStorage.getItem(key) ?? "[]"); return Array.isArray(ids) ? ids : []; } catch { return []; } };

/** What has been linked to a place since its board was laid out. It is offered, and never comes in by itself. */
export function BoardOffer({ boardId, focus, cards, onAdd }: { boardId: string; focus: DeskCard; cards: readonly DeskCard[]; onAdd: (refs: readonly ObjectRef[]) => Promise<readonly CardId[]> }) {
  const key = `relic.board.passed.${boardId}`, [passed, setPassed] = useState<readonly string[] | null>(null), [open, setOpen] = useState(false), trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => { setPassed(read(key)); }, [key]);
  const pass = (ids: readonly string[]) => setPassed(now => { const next = [...new Set([...now ?? [], ...ids])]; try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* a private window remembers nothing */ } return next; });
  const on = useMemo(() => new Set(cards.map(card => card.objectId as string)), [cards]);
  // Taking a card off is an answer: it isn't offered straight back.
  const before = useRef(on);
  useEffect(() => { const gone = [...before.current].filter(id => !on.has(id)); before.current = on; if (gone.length) pass(gone); });
  const waiting = useMemo(() => passed ? linkedTo(focus.objectId, focus.links).filter(ref => !on.has(ref.objectId) && !passed.includes(ref.objectId)) : [], [focus, on, passed]);
  const name = focus.representation?.label ?? focus.sheet?.label ?? "this";
  if (!waiting.length) return null;
  return <div className={own.offer} role="group" aria-label={`Also linked to ${name}`}>
    <button ref={trigger} type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(was => !was)}><Glyph name="connect" size={16} />{waiting.length} more linked to {name}</button>
    <button type="button" aria-label="Dismiss" title="Dismiss" onClick={() => { setOpen(false); pass(waiting.map(ref => ref.objectId)); }}><Glyph name="close" size={16} /></button>
    {open ? <FloatingSurface open label={`Also linked to ${name}`} role="dialog" triggerRef={trigger} placement="bottom" width={320} onClose={restore => { setOpen(false); if (restore) trigger.current?.focus(); }}>
      <div className={styles.switcher}>
        <div className={styles.list}>{waiting.map(ref => <button key={ref.objectId} type="button" className={styles.row} onClick={() => { void onAdd([ref]); if (waiting.length === 1) setOpen(false); }}><Glyph name="plus" size={16} /><span><strong>{ref.label}</strong><small>{FAMILY_LABELS[ref.kind ?? "fragment"]}</small></span></button>)}</div>
        {waiting.length > 1 ? <button type="button" className={own.all} onClick={() => { setOpen(false); void onAdd(waiting); }}>Add all {waiting.length}</button> : null}
      </div>
    </FloatingSurface> : null}
  </div>;
}
