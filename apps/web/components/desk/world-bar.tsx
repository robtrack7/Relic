"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { createBoardAction, createSessionAction } from "@/app/actions";
import {
  asCompositionId,
  asSessionId,
  type CompositionId,
  type CompositionSummary,
  type SessionSummary,
  type Workspace
} from "@/lib/world/model";

import styles from "./desk.module.css";
import { FloatingSurface } from "@/components/ui/floating-surface";
import { BackForward } from "./back-forward";
import { BoardSwitcher } from "./board-switcher";
import { boardHref } from "@/lib/desk/board-path";
import { CanvasGlyph } from "@/components/canvas/canvas-controls";
import { contextLabel, type WorkspaceSurface } from "@/lib/desk/context-label";

/** The rail destinations that open a chooser here rather than going somewhere. */
export type WorldNavigationRequest = { destination: "boards" | "sessions"; trigger: HTMLButtonElement };

/**
 * The world's compositions, and the way between them.
 *
 * A Board is not a folder and the Desk is not its parent — they are siblings,
 * each a view of the same world. The bar reads as a trail because that is how a
 * GM moves, but nothing here is a hierarchy.
 */
export function WorldBar({
  workspace,
  active,
  surface,
  navigationRequest,
  onNavigationClose,
  path = [],
  from = null,
  place,
  held
}: {
  workspace: Workspace;
  active: CompositionId;
  /** Where the GM stands; names the context label (D29). */
  surface: WorkspaceSurface;
  navigationRequest?: WorldNavigationRequest | null;
  onNavigationClose?: () => void;
  /** The boards passed through to get here, oldest first. */
  path?: readonly string[];
  /** Somewhere that isn't a board, such as a scene, when that is where the GM came from. */
  from?: Readonly<{ id: string; name: string; href: string }> | null;
  /** What Back and Forward call this, when it isn't the surface itself. */
  place?: Readonly<{ id: string; name: string }>;
  /** Why the GM can't leave just now. */
  held?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  /** Which thing is being named: a Board, a session, or nothing. */
  const [naming, setNaming] = useState<"board" | "session" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const navigationTrigger = useRef<HTMLButtonElement>(null);
  const [destination, setDestination] = useState<WorldNavigationRequest["destination"] | null>(null);
  const nameField = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!navigationRequest) { if (navigationTrigger.current) { setOpen(false); setDestination(null); } return; }
    navigationTrigger.current = navigationRequest.trigger;
    setDestination(navigationRequest.destination);
    setNaming(null);
    setError(null);
    setOpen(true);
  }, [navigationRequest]);

  const label = contextLabel(surface);
  const here = place ?? { id: surface.kind === "session" || surface.kind === "library" ? label : active, name: label };
  const route = from ? [from] : path.flatMap((id, i) => {
    const board = workspace.compositions.find(item => item.compositionId === id);
    return board ? [{ id, name: board.name, href: boardHref(id, path.slice(0, i)) }] : [];
  });

  useEffect(() => {
    if (naming !== null) nameField.current?.focus();
  }, [naming]);

  const go = (composition: CompositionSummary) => {
    setOpen(false);
    onNavigationClose?.();
    // Resolve the Desk in this world too. `/` opens the default world and can
    // otherwise discard the context of a session or linked composition.
    router.push(`/c/${composition.compositionId}`);
  };

  // A session is opened at its Prep, which is an ordinary composition route.
  // Prep is not a mode: it is this world, arranged for one evening. A played
  // session opens in Settlement (REV-002) instead.
  const goToSession = (session: SessionSummary) => {
    setOpen(false);
    onNavigationClose?.();
    router.push(session.state === "played" ? `/settlement?session=${session.sessionId}` : `/session/${session.sessionId}`);
  };

  const create = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Name this board first.");
      return;
    }
    const compositionId = asCompositionId(crypto.randomUUID());
    setError(null);
    startTransition(async () => {
      const result = await createBoardAction({
        worldId: workspace.worldId,
        compositionId,
        name: trimmed
      });
      if (result.state === "ok") {
        setNaming(null);
        setOpen(false);
        onNavigationClose?.();
        router.push(`/c/${compositionId}`);
      } else {
        setError("Couldn’t create that board. Try again.");
      }
    });
  };

  /** Starts a session and lands the GM on the Prep created with it. */
  const startSession = (title: string) => {
    const trimmed = title.trim();
    if (!trimmed) {
      setError("Name this session first.");
      return;
    }
    const compositionId = asCompositionId(crypto.randomUUID());
    const sessionId = asSessionId(crypto.randomUUID());
    setError(null);
    startTransition(async () => {
      const result = await createSessionAction({
        worldId: workspace.worldId,
        sessionId,
        compositionId,
        title: trimmed
      });
      if (result.state === "ok") {
        setNaming(null);
        setOpen(false);
        onNavigationClose?.();
        router.push(`/session/${sessionId}`);
      } else {
        setError("Couldn’t create that session. Try again.");
      }
    });
  };

  return (
    <div className={styles.worldBar} ref={wrapper}>
      <BackForward place={{ ...here, world: workspace.worldId }} held={held} />
      <span className={styles.worldName}>{workspace.name ?? "Untitled world"}</span>
      <span className={styles.trailMark} aria-hidden="true">
        ›
      </span>

      {route.length ? <nav className={styles.trail} aria-label="Up from here">
        {route.length > 2 ? <span aria-hidden="true">… ›</span> : null}
        {route.slice(-2).map(step => <span key={step.id}><Link href={step.href} title={step.name}>{step.name}</Link><b aria-hidden="true">›</b></span>)}
      </nav> : null}
      <button
        ref={trigger}
        type="button"
        className={styles.compositionButton}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Current Context: ${label}`}
        title={label}
        onClick={() => {
          setOpen((was) => !was);
          setDestination(null);
          setNaming(null);
          setError(null);
        }}
      >
        <span className={styles.compositionName}>{label}</span>
        <CanvasGlyph name="chevronDown" />
      </button>

      {open ? (
        <FloatingSurface open={open} label={destination === "boards" ? "Boards" : destination === "sessions" ? "Sessions" : "Current Context"} role="dialog" triggerRef={destination ? navigationTrigger : trigger} placement={destination ? "right" : "bottom"} align={destination ? "start" : "center"} width={320}
          onClose={restore => { setOpen(false); setNaming(null); setError(null); onNavigationClose?.(); if (restore) (destination ? navigationTrigger : trigger).current?.focus(); }}>
        <div className={styles.switcherContent}>
          {error ? <p className={styles.switcherError} role="alert">{error}</p> : null}
          {destination === null || destination === "boards" ? <>
          <BoardSwitcher workspace={workspace} active={active} onBoard={go} onSession={goToSession} />

          {naming === "board" ? (
            <form
              className={styles.namingRow}
              onSubmit={(event) => {
                event.preventDefault();
                const value = new FormData(event.currentTarget).get("name");
                create(typeof value === "string" ? value : "");
              }}
            >
              <input
                ref={nameField}
                name="name"
                className={styles.nameField}
                placeholder="Name this board"
                aria-label="Board name"
                maxLength={120}
                autoComplete="off"
              />
              <button type="submit" className={styles.primaryAction} disabled={pending}>
                Create
              </button>
            </form>
          ) : (
            <button
              type="button"
              className={styles.switcherAdd}
              onClick={() => setNaming("board")}
              disabled={pending}
            >
              + New board
            </button>
          )}
          {destination === null && <a className={styles.switcherAdd} href="/worlds">Switch or create a world</a>}

          </> : null}
          {destination === "sessions" ? <>
          {/* Sessions sit apart from the compositions rather than among them.
              A session *has* a Prep; offering the Prep on its own would be a
              way into tonight that arrived without knowing what tonight is. */}
          <p className={styles.switcherHeading}>Sessions</p>
          {workspace.sessions.length === 0 ? <p className={styles.switcherDescription}>No sessions yet</p> : null}
          {workspace.sessions.map((session) => (
            <button
              key={session.sessionId}
              type="button"
              className={styles.switcherItem}
              data-current={session.compositionId === active || undefined}
              aria-current={session.compositionId === active || undefined}
              aria-label={session.title}
              onClick={() => goToSession(session)}
            >
              <span className={styles.switcherName}>{session.title}</span>
              <span className={styles.switcherCount}>
                {session.state === "planned" || session.state === "ready" ? "Prepare" : session.state === "in_play" ? "Stage" : "Settlement"}
                {session.beatCount > 0 ? ` · ${session.beatCount} ${session.beatCount === 1 ? "beat" : "beats"}` : ""}
              </span>
            </button>
          ))}

          {naming === "session" ? (
            <form
              className={styles.namingRow}
              onSubmit={(event) => {
                event.preventDefault();
                const value = new FormData(event.currentTarget).get("name");
                startSession(typeof value === "string" ? value : "");
              }}
            >
              <input
                ref={nameField}
                name="name"
                className={styles.nameField}
                placeholder="Name this session"
                aria-label="Session name"
                maxLength={120}
                autoComplete="off"
              />
              <button type="submit" className={styles.primaryAction} disabled={pending}>
                Create
              </button>
            </form>
          ) : (
            <button
              type="button"
              className={styles.switcherAdd}
              onClick={() => setNaming("session")}
              disabled={pending}
            >
              + New session
            </button>
          )}
          </> : null}
        </div>
        </FloatingSurface>
      ) : null}
    </div>
  );
}
