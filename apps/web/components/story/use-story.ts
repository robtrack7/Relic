"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Outcome } from "@/lib/story/actions";
import { diff, merge, type Patch } from "@/lib/story/canvas";
import { commit, redo, startHistory, undo, type History } from "@/lib/story/history";
import type { Entity, EntityKind, StoryDoc, StorySession } from "@/lib/story/model";
import type { Settling } from "@/lib/story/newcomer";
import type { OpenStory, Saved } from "@/lib/story/store";

/** The world behind the canvas. Storybook has none, and the canvas works the same without it. */
export type StoryWorld = {
  save: (patch: Patch) => Promise<Saved>;
  read: () => Promise<OpenStory>;
  create: (id: string, name: string, kind: EntityKind, line?: string) => Promise<boolean>;
  /** Ties someone new to the cast and brings them to the Desk. Says what was left alone, or nothing. */
  settle?: (newcomer: Settling) => Promise<string | null>;
};

const QUIET_MS = 500, RETRY_MS = 5000;

/**
 * The open story: one document with undo, saved to the world as it changes.
 * Nothing waits for the world. If it has moved on in the meantime, both sets of
 * changes are kept, and where they touch the same thing this GM's is.
 */
export function useStory(open: OpenStory, world?: StoryWorld) {
  const [history, setHistory] = useState<History<StoryDoc>>(() => startHistory(open.doc));
  const [entities, setEntities] = useState<readonly Entity[]>(open.entities);
  const [sessions, setSessions] = useState<readonly StorySession[]>(open.sessions);
  const [notice, setNotice] = useState<string | null>(null);
  const live = useRef(history);
  const saved = useRef(open);
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const making = useRef(new Map<string, Entity>());
  const refusedAt = useRef<StoryDoc | null>(null);
  const server = useRef(world);
  server.current = world;

  const put = useCallback((next: History<StoryDoc>) => { live.current = next; setHistory(next); }, []);

  /** What the world holds now, with this GM's unsaved changes on top. */
  const take = useCallback((fresh: OpenStory, step: boolean) => {
    const next = merge(saved.current.doc, live.current.present, fresh.doc);
    saved.current = fresh;
    const known = new Set(fresh.entities.map(e => e.id));
    setEntities([...fresh.entities, ...[...making.current.values()].filter(e => !known.has(e.id))]);
    setSessions(fresh.sessions);
    if (JSON.stringify(next) !== JSON.stringify(live.current.present)) put(step ? commit(live.current, next) : { ...live.current, present: next });
  }, [put]);

  /** One save at a time, each from what the last one left. */
  const flush = useCallback((): Promise<unknown> => {
    clearTimeout(timer.current);
    line.current = line.current.then(async () => {
      for (let attempt = 0; attempt < 3 && server.current; attempt++) {
        const now = live.current.present, patch = diff(saved.current.doc, now, saved.current.revisions, saved.current.canvasRevision);
        if (!patch || now === refusedAt.current) return;
        const result = await server.current.save(patch);
        if ("saved" in result) {
          saved.current = { ...saved.current, doc: now, revisions: { ...saved.current.revisions, ...result.revisions }, canvasRevision: result.canvasRevision };
          setNotice(n => n === OFFLINE ? null : n);
          return;
        }
        if ("refused" in result) { refusedAt.current = now; setNotice(`${result.refused} The last change isn’t saved. Ctrl+Z takes it back.`); return; }
        take(await server.current.read(), false);
      }
    }).catch(() => { setNotice(OFFLINE); timer.current = setTimeout(() => void flush(), RETRY_MS); });
    return line.current;
  }, [take]);

  /** Changes that came from elsewhere, such as the Librarian. They undo as one step. */
  const refresh = useCallback(() => flush().then(async () => { if (server.current) take(await server.current.read(), true); }).catch(() => {}), [flush, take]);

  const first = useRef(open);
  useEffect(() => { if (first.current !== open) { first.current = open; void refresh(); } }, [open, refresh]);

  useEffect(() => {
    if (!world || history.present === saved.current.doc) return;
    timer.current = setTimeout(() => void flush(), QUIET_MS);
    return () => clearTimeout(timer.current);
  }, [flush, history.present, world]);
  useEffect(() => {
    if (!world) return;
    const dirty = () => !!diff(saved.current.doc, live.current.present, saved.current.revisions, saved.current.canvasRevision);
    const hide = () => { if (document.visibilityState === "hidden") void flush(); };
    const leave = (event: BeforeUnloadEvent) => { if (dirty()) { void flush(); event.preventDefault(); } };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("beforeunload", leave);
    return () => { document.removeEventListener("visibilitychange", hide); window.removeEventListener("beforeunload", leave); if (dirty()) void flush(); };
  }, [flush, world]);

  /** Returns whether the change was made. A refusal tells the GM why. */
  const apply = useCallback((change: (doc: StoryDoc) => StoryDoc | Outcome, tag?: string): boolean => {
    const result = change(live.current.present);
    if ("refused" in result && result.refused) { setNotice(result.refused); return false; }
    setNotice(n => n === OFFLINE ? n : null);
    put(commit(live.current, "story" in result ? result : (result as { doc: StoryDoc }).doc, tag));
    return true;
  }, [put]);

  /** Someone new goes into the world straight away, so the save that mentions them always comes after. */
  const create = useCallback((name: string, kind: EntityKind, about?: string): Entity => {
    const made: Entity = { id: crypto.randomUUID(), name, kind };
    making.current.set(made.id, made);
    setEntities(now => [...now, made]);
    line.current = line.current.then(async () => {
      if (server.current && !await server.current.create(made.id, name, kind, about)) setNotice(`${name} couldn’t be added to the world. Try again.`);
      making.current.delete(made.id);
    }).catch(() => setNotice(OFFLINE));
    return made;
  }, []);
  /** Anything that needs a newcomer to exist waits for them. Everyone else is there already. */
  const present = useCallback(async (id: string) => { if (making.current.has(id)) await line.current; }, []);
  const settle = useCallback(async (newcomer: Settling, done: string) => {
    await present(newcomer.id);
    try { const told = await server.current?.settle?.(newcomer); setNotice(told ?? done); return true; } catch { setNotice("Couldn’t reach the world, so nothing was connected. Try again."); return false; }
  }, [present]);

  useEffect(() => {
    if (!notice || notice === OFFLINE) return;
    const timeout = setTimeout(() => setNotice(null), 6500);
    return () => clearTimeout(timeout);
  }, [notice]);

  return {
    doc: history.present, entities: useMemo(() => new Map(entities.map(e => [e.id, e])), [entities]), sessions,
    apply, create, present, settle, flush, refresh, notice, say: setNotice,
    current: useCallback(() => live.current.present, []),
    undo: useCallback(() => put(undo(live.current)), [put]),
    redo: useCallback(() => put(redo(live.current)), [put])
  };
}

const OFFLINE = "Couldn’t reach the world. Your changes are kept here and will be saved as soon as it answers.";
