"use client";

import { useId, useRef, useState, type FormEvent } from "react";

import { FloatingSurface } from "@/components/ui/floating-surface";
import { Button } from "@/components/ui/control";
import type { Saga } from "@/lib/narrative/model";
import type { Planning } from "./thread-editor";
import styles from "./narrative.module.css";

/** What a right-click or the New menu is aimed at. */
export type NarrativeTarget =
  | { kind: "space"; order?: number; threadId?: string }
  | { kind: "thread"; id: string; order?: number }
  | { kind: "beat"; id: string }
  | { kind: "possibility"; id: string }
  | { kind: "pressure"; id: string };

export type QuickKind = "thread" | "beat" | "event" | "arc" | "npc" | "ripple";
export type QuickAddRequest = {
  kind: QuickKind;
  point: { x: number; y: number };
  threadId?: string;
  order?: number;
  /** For a ripple: the consequence it follows, or "now". */
  from?: string;
  /** For an NPC: the story item the new character joins. */
  joinItem?: string;
};

const HEADINGS: Record<QuickKind, string> = {
  thread: "New thread", beat: "New story beat", event: "New planned event", arc: "New arc", npc: "New NPC", ripple: "New consequence"
};
const PLACEHOLDERS: Record<QuickKind, string> = {
  thread: "The harbour strike", beat: "The bell rings at low tide", event: "The Drowned Court convenes",
  arc: "The Sunken Bargain", npc: "Maren Holt, tide-warden", ripple: "The guild hires strikebreakers"
};

/**
 * A small composer anchored where the GM asked for it. One field and Enter
 * covers the common case; details stay in the Story panel.
 */
export function QuickAdd({ request, saga, planning, onClose, onEdit }: {
  request: QuickAddRequest;
  saga: Saga;
  planning: Planning;
  onClose: () => void;
  /** Opens a newly made story item in the Story panel. */
  onEdit: (id: string) => void;
}) {
  const anchor = useRef<HTMLSpanElement>(null);
  const titleId = useId();
  const { kind } = request;
  const after = saga.now.order + 1;
  const [title, setTitle] = useState("");
  // A consequence must grow from a thread; with only one, it is the obvious choice.
  const [threadId, setThreadId] = useState(request.threadId ?? (kind === "ripple" && planning.threads.length === 1 ? planning.threads[0]!.id : ""));
  const [order, setOrder] = useState(Math.max(after, request.order ?? after));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const threads = planning.threads;
  const story = kind === "beat" || kind === "event" || kind === "arc";
  const rippleThread = threads.find(t => t.id === (request.from && request.from !== "now" ? request.from.split("/")[0] : threadId));

  async function create(edit: boolean) {
    const name = title.trim();
    if (!name || busy) return;
    setBusy(true); setError("");
    try {
      if (kind === "thread") {
        if (!await planning.create(name)) throw Error("thread");
      } else if (kind === "npc") {
        const id = await planning.createCharacter?.(name);
        if (!id) throw Error("npc");
        const item = planning.items?.find(i => i.id === request.joinItem);
        if (item && planning.saveStory) {
          const participants = [...((item.metadata.participants ?? []) as string[]), id];
          await planning.saveStory({ ...item, participants, follows: (item.metadata.follows ?? []) as string[] });
        }
      } else if (kind === "ripple") {
        if (!rippleThread) { setError("Choose the thread this consequence grows from."); return; }
        const from = request.from && request.from !== "now" ? request.from.split("/")[1]! : "now";
        const plan = { ...rippleThread.plan, branches: [...rippleThread.plan.branches, { id: crypto.randomUUID(), title: name, from, carried: false }] };
        if (!await planning.save(rippleThread.id, rippleThread.revision, plan)) throw Error("ripple");
      } else {
        const saved = await planning.saveStory?.({
          kind, title: name, summary: "", storyOrder: kind === "arc" ? after : order, arcId: null,
          threadIds: kind !== "arc" && threadId ? [threadId] : [], participants: [], follows: []
        });
        if (!saved) throw Error("story");
        if (edit) onEdit(saved.id);
      }
      onClose();
    } catch {
      setError(kind === "ripple" ? "This thread changed since the page loaded. Reload and try again." : "Couldn’t save. Your words are still here.");
    } finally { setBusy(false); }
  }

  const submit = (event: FormEvent) => { event.preventDefault(); void create(false); };
  return <>
    <span ref={anchor} aria-hidden="true" className={styles.quickAnchor} style={{ left: request.point.x, top: request.point.y }} />
    <FloatingSurface open label={HEADINGS[kind]} role="dialog" triggerRef={anchor} placement="bottom" align="start" width={300} onClose={onClose}>
      <form className={styles.quickAdd} onSubmit={submit} aria-labelledby={titleId}>
        <h2 id={titleId}>{HEADINGS[kind]}</h2>
        <input autoFocus required aria-label={kind === "npc" || kind === "thread" ? "Name" : "Title"} maxLength={kind === "thread" || kind === "npc" ? 120 : 180}
          placeholder={PLACEHOLDERS[kind]} value={title} onChange={e => setTitle(e.target.value)} disabled={busy} />
        {(kind === "beat" || kind === "event" || (kind === "ripple" && (!request.from || request.from === "now"))) && threads.length ? <label>
          <span>Thread</span>
          <select value={threadId} onChange={e => setThreadId(e.target.value)} disabled={busy}>
            {kind === "ripple" ? <option value="" disabled>Choose a thread</option> : <option value="">No thread yet</option>}
            {threads.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label> : null}
        {kind === "beat" || kind === "event" ? <label>
          <span>Story position</span>
          <input type="number" min={after} value={order} onChange={e => setOrder(Math.max(after, e.target.valueAsNumber || after))} disabled={busy} />
          <small>Now is {saga.now.order}. Plans sit after it.</small>
        </label> : null}
        {kind === "ripple" && rippleThread && request.from && request.from !== "now" ? <p className={styles.quickNote}>Follows a consequence of {rippleThread.name}.</p> : null}
        {kind === "npc" && request.joinItem ? <p className={styles.quickNote}>Joins {planning.items?.find(i => i.id === request.joinItem)?.title ?? "this beat"}.</p> : null}
        {kind === "thread" ? <p className={styles.quickNote}>Threads carry an open question through the story.</p> : null}
        {kind === "ripple" && !threads.length ? <p className={styles.quickNote}>Make a thread first; consequences grow from a thread.</p> : null}
        {error ? <p role="alert" className={styles.quickError}>{error}</p> : null}
        <div className={styles.quickActions}>
          <Button type="submit" variant="primary" density="compact" disabled={busy || !title.trim()}>{busy ? "Saving…" : "Create"}</Button>
          {story ? <Button type="button" variant="quiet" density="compact" disabled={busy || !title.trim()} onClick={() => void create(true)}>Create and add details</Button> : null}
        </div>
      </form>
    </FloatingSurface>
  </>;
}
