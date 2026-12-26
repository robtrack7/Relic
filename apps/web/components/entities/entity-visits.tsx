"use client";

import { useEffect, useRef } from "react";
import type { EntityContent } from "@/lib/world/entity-document";
import type { FocusPageId } from "@/lib/world/entity-composition";
import type { FocusFollowing } from "./entity-focus";
import { EntityBuilder, EntityFocus, EntityRecovery } from "./entity-surfaces";
import { useEntitySession } from "./entity-session";
import { useSurfaceTransition } from "@/components/ui/use-surface-transition";
import { useSharedArrival } from "@/lib/motion/use-shared-arrival";
import styles from "./entity-workspace.module.css";

export function EntityFocusVisit({ worldId, objectId, seed, active, open = active, page, onPageChange, onClose, onBuilder, onFollow, canBack, onBack, canForward, onForward, builderEntityId, origin, asOf, follow, onShowOnDesk, onOpenBoard }: {
  worldId: string; objectId: string; seed?: EntityContent; active: boolean;
  /** Still visible but closing (the dock withdraws around the last Focus). Defaults to `active`. */
  open?: boolean; page: FocusPageId;
  onPageChange: (page: FocusPageId) => void; onClose: () => void; onBuilder: () => void; onFollow: (id: string) => void; canBack?: boolean; onBack?: () => void; canForward?: boolean; onForward?: () => void; builderEntityId?: string | null; origin?: string; asOf?: string; follow?: FocusFollowing; onShowOnDesk?: () => void; onOpenBoard?: () => void;
}) {
  const { session, entity, status } = useEntitySession(worldId, objectId, seed);
  useEffect(() => { if (!active) void session.flush(); }, [active, session]);
  const visit = useRef<HTMLDivElement>(null);
  // The object's picture and name travel in from its card, and back to it on close.
  useSharedArrival(visit, objectId, { shown: open && !!entity, returnOnClose: true });
  return <div ref={visit} className={styles.visit} hidden={!active} inert={!active}>{entity ? <EntityFocus entity={entity} session={session} page={page} onPageChange={onPageChange} onClose={onClose} onBuilder={onBuilder} onFollow={onFollow} canBack={canBack} onBack={onBack} canForward={canForward} onForward={onForward} builderEntityId={builderEntityId} origin={origin} asOf={asOf} follow={follow} onShowOnDesk={onShowOnDesk} onOpenBoard={onOpenBoard}/> : <aside className={styles.focus} aria-label="Opening Focus"><div className={styles.loading}>{status === "loading" ? "Opening…" : <EntityRecovery session={session}/>}</div></aside>}</div>;
}
export function EntityBuilderVisit({ worldId, objectId, seed, active, onClose, onFollow, onAsk }: {
  worldId: string; objectId: string; seed?: EntityContent; active: boolean; onClose: () => void; onFollow: (id: string) => void; onAsk?: (passage: string) => void;
}) {
  const { session, entity, status } = useEntitySession(worldId, objectId, seed);
  useEffect(() => { if (!active) void session.flush(); }, [active, session]);
  const surface = useRef<HTMLDivElement>(null);
  const present = useSurfaceTransition(active, surface, "point");
  // Builder arrives from Focus when it is open, otherwise from the card.
  useSharedArrival(surface, objectId, { shown: active && !!entity });
  return <div ref={surface} className={styles.builderFrame} hidden={!present} inert={!active}>{entity ? <EntityBuilder entity={entity} session={session} onClose={onClose} onFollow={onFollow} onAsk={onAsk}/> : <section className={styles.builder} aria-label="Opening card"><div className={styles.loading}>{status === "loading" ? "Opening…" : <EntityRecovery session={session}/>}</div></section>}</div>;
}
