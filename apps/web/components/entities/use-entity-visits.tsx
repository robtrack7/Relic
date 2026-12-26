"use client";
import { useCallback, useRef, useState } from "react";
import type { FocusPageId } from "@/lib/world/entity-composition";
import { entitySession } from "./entity-session";
import { EntityBuilderVisit, EntityFocusVisit } from "./entity-visits";

/**
 * Focus and the Builder for a surface that holds no cards of its own. Everything
 * opened stays mounted, so writing in progress survives moving between records.
 */
export function useEntityVisits({ worldId, origin, onShowOnDesk, boards, onOpenBoard, onClosed, onAsk }: {
  worldId: string; /** Where closing returns to. */ origin: string; onShowOnDesk?: (id: string) => void;
  /** What has a board of its own, and how to go there. */
  boards?: { has: (id: string) => boolean }; onOpenBoard?: (id: string) => void;
  /** Records may have been renamed or given a picture while they were open. */
  onClosed?: () => void; onAsk?: (opening: string) => void;
}) {
  const [visits, setVisits] = useState<readonly string[]>([]);
  const [pages, setPages] = useState<Readonly<Record<string, FocusPageId>>>({});
  const [trail, setTrail] = useState<{ ids: readonly string[]; index: number }>({ ids: [], index: -1 });
  const [focused, setFocused] = useState<string | null>(null);
  const [building, setBuilding] = useState<string | null>(null);
  const [request, setRequest] = useState(0);
  const last = useRef<string | null>(null);

  const show = useCallback((id: string) => { setVisits(was => was.includes(id) ? was : [...was, id]); setFocused(id); last.current = id; }, []);
  const open = useCallback((id: string, page?: FocusPageId) => {
    if (page) setPages(was => ({ ...was, [id]: page }));
    show(id); setRequest(n => n + 1);
    setTrail(was => was.ids[was.index] === id ? was : { ids: [...was.ids.slice(0, was.index + 1), id], index: was.index + 1 });
  }, [show]);
  const step = (by: number) => { const index = trail.index + by, id = trail.ids[index]; if (id) { setTrail({ ...trail, index }); show(id); } };
  const close = () => { const id = focused; setFocused(null); setTrail({ ids: [], index: -1 }); if (id) void entitySession(worldId, id).flush().finally(onClosed); };
  const build = (id: string) => { open(id); setBuilding(id); requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-entity-builder]")?.focus({ preventScroll: true })); };
  const closeBuilder = () => { if (building) void entitySession(worldId, building).flush().finally(onClosed); setBuilding(null); };

  return {
    open, close, build,
    shell: {
      focusOpen: !!focused, focusRequest: request, builderActive: !!building,
      onFocusOpenChange: (on: boolean) => { if (!on) close(); else if (last.current) show(last.current); },
      focusPanel: visits.length ? visits.map(id => <EntityFocusVisit key={id} worldId={worldId} objectId={id} active={(focused ?? last.current) === id} open={focused === id} page={pages[id] ?? "overview"}
        onPageChange={page => setPages(was => ({ ...was, [id]: page }))} onClose={close} onBuilder={() => build(id)} onFollow={id => open(id)} canBack={trail.index > 0} onBack={() => step(-1)} canForward={trail.index < trail.ids.length - 1} onForward={() => step(1)}
        builderEntityId={building} origin={origin} onShowOnDesk={onShowOnDesk ? () => onShowOnDesk(id) : undefined} onOpenBoard={onOpenBoard && boards?.has(id) ? () => onOpenBoard(id) : undefined} />) : undefined,
      overlayChildren: visits.map(id => <EntityBuilderVisit key={id} worldId={worldId} objectId={id} active={building === id} onClose={closeBuilder} onFollow={id => open(id)}
        onAsk={onAsk ? passage => onAsk(`About this passage: “${passage.length > 600 ? `${passage.slice(0, 600)}…` : passage}”\n\n`) : undefined} />)
    }
  };
}
