"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { CanvasTool, PersistentCanvasTool } from "@/components/canvas/canvas-controls";
import { useSnapping } from "@/components/canvas/guides";
import { useSpatialCamera } from "@/components/canvas/use-spatial-camera";
import type { Guide } from "@/lib/canvas/snap";
import { APPROACH_EDGE, heavier, howFar, wayOut } from "@/lib/desk/crossing";
import { materiallyContained } from "@/lib/desk/manipulation";
import { gridStep } from "@/lib/desk/selection";
import { boundsOf, fitToBounds, panBy, rectFromCorners, rectsIntersect, screenToWorld, wheelNavigationIntent, zoomAboutCentre, zoomAt, type Point, type Rect, type Size, type Viewport } from "@/lib/desk/viewport";
import { wheelZoom } from "@/lib/desk/wheel-zoom";
import { INSIDE } from "@/lib/story/view";

type Mouse = { clientX: number; clientY: number };
type Held =
  | { kind: "pan" }
  | { kind: "pinch"; apart: number }
  /** Everything chosen moves together. `chosen` is set when the one pressed was already among them. */
  | { kind: "move"; ids: ReadonlySet<string>; pressed: string; adds: boolean; chosen: boolean }
  | { kind: "band"; from: Point; keep: ReadonlySet<string> }
  | { kind: "wire"; from: string; branch: boolean };
export type Beyond = Readonly<{ name: string; go: () => void }>;
/** The canvas passes on what is typed. True when the board had a use for it. */
export type BoardKeys = { current: ((event: KeyboardEvent) => boolean) | null };

const MOVED = 5, NONE: ReadonlySet<string> = new Set();

/**
 * What every board inside the story has in common: look about, zoom, go in, come out, choose, and move what is chosen.
 * Anything marked `data-item` can be chosen, and `data-dot` starts a line. What it means to let go is up to the board.
 */
export function useBoard<Over extends object>(board: {
  ids: readonly string[];
  /** Where something stands and about how big it is. Its real size is read from the screen. */
  rectOf: (id: string) => Rect;
  /** Grows from its middle, not from its top. */
  centred?: (id: string) => boolean;
  /** Everything worth seeing. */
  bounds: () => Rect | null;
  out?: Beyond; into: (target: Element) => Beyond | null;
  space?: boolean; keys: BoardKeys;
  wires?: (id: string) => boolean;
  /** What is beneath the pointer that matters to what is held. Anything at all holds it still. */
  overMove: (event: Mouse, ids: ReadonlySet<string>) => Over;
  overWire?: (event: Mouse) => Over;
  onMove: (places: readonly (readonly [string, Point])[], over: Over, ids: ReadonlySet<string>) => void;
  onWire?: (from: string, branch: boolean, to: { at: Point; over: Over } | null) => void;
  onNudge: (by: Point, ids: ReadonlySet<string>) => void;
  onRemove: (ids: ReadonlySet<string>) => void;
  onFloor?: (at: Point) => void;
  /** Escape, before it lets go of what is chosen. True when there was something to put away. */
  cancel?: () => boolean;
  /** Keys that mean something only here. */
  typed?: Readonly<Record<string, () => void>>;
}) {
  const now = useRef(board);
  now.current = board;
  const root = useRef<HTMLDivElement>(null);
  const { viewport, setViewport, navigate, glide, stop } = useSpatialCamera(), view = useRef<Viewport>(viewport);
  view.current = viewport;
  const [size, setSize] = useState<Size & { left: number; top: number; right: number; bottom: number }>({ width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 });
  const [held, setHeld] = useState<(Held & { dx: number; dy: number; at: Point; over: Partial<Over>; guides: readonly Guide[] }) | null>(null);
  const [selection, setSelection] = useState(NONE), [tool, setTool] = useState<PersistentCanvasTool>("select");
  const [cue, setCue] = useState<{ way: "in" | "out"; name: string; amount: number } | null>(null);
  const snapping = useSnapping();
  const start = useRef<{ x: number; y: number; moved: boolean; field: HTMLTextAreaElement | null; near?: { base: Rect; others: readonly Rect[] } } | null>(null), fingers = useRef(new Map<number, Point>());
  const touched = useRef(false), arrived = useRef(0), gone = useRef(false);

  const { ids } = board, moving = held?.kind === "move" && start.current?.moved ? held : null;
  const realRect = (id: string): Rect => {
    const about = now.current.rectOf(id), node = root.current?.querySelector<HTMLElement>(`[data-item="${CSS.escape(id)}"]`);
    if (!node) return about;
    const width = node.offsetWidth, height = node.offsetHeight;
    return { x: about.x, y: now.current.centred?.(id) ? about.y + (about.height - height) / 2 : about.y, width, height };
  };
  /** How far something is being carried this moment. */
  const carried = (id: string): Point => moving?.ids.has(id) ? { x: moving.dx, y: moving.dy } : { x: 0, y: 0 };

  /* ——— Looking ——— */
  const bounds = board.bounds;
  const fitted = useCallback((of?: Rect | null) => {
    const clear = { width: Math.max(200, size.width - size.left - size.right), height: Math.max(160, size.height - size.top - size.bottom) }, v = fitToBounds(of ?? bounds(), clear, 6);
    return { ...v, x: v.x + size.left, y: v.y + size.top };
  }, [bounds, size]);
  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    const measure = () => { const css = getComputedStyle(node), px = (v: string) => parseFloat(v) || 0; setSize({ width: node.clientWidth, height: node.clientHeight, left: px(css.paddingLeft), top: px(css.paddingTop), right: px(css.paddingRight), bottom: px(css.paddingBottom) }); };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(node);
    // A panel opening beside the board changes how much of it is clear, not how big it is.
    node.addEventListener("transitionend", measure);
    return () => { watch.disconnect(); node.removeEventListener("transitionend", measure); };
  }, []);
  // The whole board, until the GM looks somewhere themselves.
  const whole = useRef(fitted);
  whole.current = fitted;
  useLayoutEffect(() => { if (size.width && !touched.current) setViewport(whole.current()); }, [setViewport, size]);
  useEffect(() => { arrived.current = performance.now(); if (!root.current?.contains(document.activeElement)) root.current?.focus({ preventScroll: true }); }, []);
  const local = (event: Mouse): Point => { const box = root.current!.getBoundingClientRect(); return { x: event.clientX - box.left, y: event.clientY - box.top }; };
  const world = (event: Mouse) => screenToWorld(view.current, local(event));
  /** Moves the view only as far as it takes to see something. */
  const reveal = (r: Rect) => {
    const v = view.current, left = v.x + r.x * v.scale, top = v.y + r.y * v.scale, right = left + r.width * v.scale, bottom = top + r.height * v.scale;
    const dx = Math.max(0, size.left - left) - Math.max(0, right - (size.width - size.right)), dy = Math.max(0, size.top - top) - Math.max(0, bottom - (size.height - size.bottom));
    if (dx || dy) { touched.current = true; navigate(panBy(v, dx, dy), 200); }
  };

  /* ——— Going through ——— */
  const go = (how: () => void) => { if (gone.current) return; gone.current = true; stop(); how(); setTimeout(() => { gone.current = false; }, 1500); };
  const leaving = (to: number): boolean => {
    const { out } = now.current;
    if (!out) return false;
    const { start: begins, leave } = wayOut(fitted().scale);
    if (to > begins) { setCue(was => was?.way === "out" ? null : was); return false; }
    const amount = howFar(to, begins, leave);
    if (to < view.current.scale && amount >= 1) { go(out.go); return true; }
    setCue({ way: "out", name: out.name, amount });
    return false;
  };
  const wheel = useRef<(event: WheelEvent) => void>(() => {});
  wheel.current = event => {
    event.preventDefault(); event.stopPropagation();
    if (gone.current || start.current?.moved) return;
    // What is left of the turn that came in here isn't meant for the board.
    if (performance.now() - arrived.current < 450) { arrived.current = Math.max(arrived.current, performance.now() - 300); return; }
    touched.current = true;
    if (wheelNavigationIntent(event) !== "zoom") { const unit = event.deltaMode === 1 ? 16 : 1; setViewport(v => panBy(v, -event.deltaX * unit, -event.deltaY * unit)); return; }
    const { factor, notch } = wheelZoom(event, size.height), next = event.target instanceof Element ? now.current.into(event.target) : null;
    glide(local(event), factor, notch, to => {
      if (next && to.scale >= INSIDE) { go(next.go); return true; }
      if (next && to.scale > APPROACH_EDGE) setCue({ way: "in", name: next.name, amount: howFar(to.scale, APPROACH_EDGE, INSIDE) }); else setCue(was => was?.way === "in" ? null : was);
      return leaving(to.scale);
    }, (from, to) => {
      if (to > from) return next ? heavier(from, to, APPROACH_EDGE, INSIDE) : to;
      if (!now.current.out) return to;
      const { start: begins, leave } = wayOut(fitted().scale);
      return heavier(from, to, begins, leave);
    });
  };
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const on = (event: WheelEvent) => wheel.current(event);
    node.addEventListener("wheel", on, { passive: false });
    return () => node.removeEventListener("wheel", on);
  }, []);
  // The way in is offered while the GM is heading there, and forgotten when they stop short of it.
  useEffect(() => { if (cue?.way !== "in") return; const timer = setTimeout(() => setCue(null), 900); return () => clearTimeout(timer); }, [cue]);
  const zoomTo = (factor: number) => { touched.current = true; const next = zoomAboutCentre(view.current, size, factor); if (!leaving(next.scale)) navigate(next); };
  const fit = () => { touched.current = false; setCue(null); navigate(whole.current()); };
  const actual = () => { touched.current = true; navigate(zoomAt(view.current, { x: size.width / 2, y: size.height / 2 }, 1)); };
  const fitChosen = () => { const some = boundsOf([...selection].map(realRect)); if (some) { touched.current = true; navigate(fitted(some)); } };

  /* ——— Choosing and moving ——— */
  const rest = () => root.current?.focus({ preventScroll: true });
  const drop = () => { start.current = null; setHeld(null); };
  const onPointerDown = (event: React.PointerEvent) => {
    if (event.button !== 0 && event.button !== 1) return;
    const target = event.target as Element, field = target.closest("textarea"), dot = target.closest<HTMLElement>("[data-dot]"), id = target.closest<HTMLElement>("[data-item]")?.dataset.item;
    if (target.closest("button:not([data-dot], [data-part]), a, input, [data-new], [data-writing], [data-chrome]") || field && document.activeElement === field) return;
    event.stopPropagation();
    if (document.activeElement instanceof HTMLElement && root.current?.contains(document.activeElement)) document.activeElement.blur();
    stop();
    fingers.current.set(event.pointerId, local(event));
    const both = [...fingers.current.values()], at = world(event), adds = event.shiftKey || event.ctrlKey || event.metaKey;
    const what: Held = both.length === 2 ? { kind: "pinch", apart: Math.hypot(both[0]!.x - both[1]!.x, both[0]!.y - both[1]!.y) }
      : event.button === 1 || tool === "hand" || board.space || event.pointerType === "touch" && !id ? { kind: "pan" }
      : id && board.wires?.(id) && (dot || tool === "connect") ? { kind: "wire", from: id, branch: dot?.dataset.dot === "branch" }
      : id ? { kind: "move", ids: selection.has(id) ? selection : adds ? new Set([...selection, id]) : new Set([id]), pressed: id, adds, chosen: selection.has(id) }
      : { kind: "band", from: at, keep: adds ? selection : NONE };
    if (what.kind === "move" && !what.chosen) setSelection(what.ids);
    else if (what.kind === "band") setSelection(what.keep);
    else if (what.kind === "pan" && !id) setSelection(NONE);
    start.current = { x: event.clientX, y: event.clientY, moved: both.length > 1, field };
    setHeld({ ...what, dx: 0, dy: 0, at, over: {}, guides: [] });
  };
  /** Where something carried comes to rest: level with its neighbours when it is nearly there already. */
  const landing = (event: Mouse & { altKey: boolean }, carrying: ReadonlySet<string>) => {
    const from = start.current!, v = view.current, dx = (event.clientX - from.x) / v.scale, dy = (event.clientY - from.y) / v.scale, over = now.current.overMove(event, carrying);
    const seen = { x: -v.x / v.scale, y: -v.y / v.scale, width: size.width / v.scale, height: size.height / v.scale };
    from.near ??= { base: boundsOf([...carrying].map(realRect))!, others: now.current.ids.filter(id => !carrying.has(id)).map(realRect).filter(r => rectsIntersect(r, seen)) };
    const { base, others } = from.near, snap = snapping.snap({ ...base, x: base.x + dx, y: base.y + dy }, others, v.scale, gridStep(v.scale), event.altKey || Object.values(over).some(Boolean));
    return { dx: dx + snap.dx, dy: dy + snap.dy, guides: snap.guides, over };
  };
  const onPointerMove = (event: React.PointerEvent) => {
    const from = start.current, was = fingers.current.get(event.pointerId);
    if (!from || !held || !was) return;
    const here = local(event);
    if (!from.moved && Math.hypot(event.clientX - from.x, event.clientY - from.y) < MOVED) return;
    if (!from.moved) { from.moved = true; root.current!.setPointerCapture(event.pointerId); }
    fingers.current.set(event.pointerId, here);
    if (held.kind === "pinch") {
      const [a, b] = [...fingers.current.values()];
      if (!a || !b) return;
      const apart = Math.hypot(a.x - b.x, a.y - b.y), next = zoomAt(view.current, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, view.current.scale * apart / Math.max(1, held.apart));
      touched.current = true;
      if (!leaving(next.scale)) setViewport(next);
      setHeld({ ...held, apart });
      return;
    }
    if (held.kind === "pan") { touched.current = true; setViewport(v => panBy(v, here.x - was.x, here.y - was.y)); return; }
    const at = world(event);
    if (held.kind === "band") { const band = rectFromCorners(held.from, at); setSelection(new Set([...held.keep, ...ids.filter(id => materiallyContained(realRect(id), band))])); setHeld({ ...held, at }); return; }
    if (held.kind === "move") setHeld({ ...held, at, ...landing(event, held.ids) });
    else setHeld({ ...held, at, over: board.overWire?.(event) ?? {} });
  };
  const letGo = (event: React.PointerEvent) => { fingers.current.delete(event.pointerId); drop(); };
  const onPointerUp = (event: React.PointerEvent) => {
    const from = start.current, was = held, landed = from?.moved && was?.kind === "move" ? landing(event, was.ids) : null;
    letGo(event);
    if (!from || !was) return;
    if (!from.moved) {
      if (was.kind === "wire") { if (tool === "connect") setSelection(new Set([was.from])); else board.onWire?.(was.from, was.branch, null); return; }
      if (was.kind === "move" && was.adds) { if (was.chosen) setSelection(chosen => new Set([...chosen].filter(id => id !== was.pressed))); rest(); return; }
      if (was.kind === "move") setSelection(new Set([was.pressed]));
      if (from.field && was.kind !== "pan") { from.field.focus({ preventScroll: true }); from.field.setSelectionRange(from.field.value.length, from.field.value.length); } else rest();
      return;
    }
    if (was.kind === "wire") { touched.current = true; board.onWire?.(was.from, was.branch, { at: world(event), over: board.overWire?.(event) ?? {} as Over }); setTool("select"); return; }
    rest();
    if (!landed || was.kind !== "move") return;
    touched.current = true;
    board.onMove([...was.ids].map(id => { const r = board.rectOf(id); return [id, { x: r.x + landed.dx, y: r.y + (board.centred?.(id) ? r.height / 2 : 0) + landed.dy }] as const; }), landed.over, was.ids);
  };
  /** Words are for writing in when clicked, and part of the card when dragged, so nothing is chosen until the pointer lets go. */
  const onMouseDown = (event: React.MouseEvent) => { const target = event.target as Element, field = target.closest("textarea"); if (!target.closest("button:not([data-part]), a, input, [data-new], [data-writing]") && (!field || document.activeElement !== field)) event.preventDefault(); };
  const onDoubleClick = (event: React.MouseEvent) => {
    if (!board.onFloor || tool === "hand" || (event.target as Element).closest("[data-item], [data-words], [data-chrome], [data-new]")) return;
    event.stopPropagation();
    board.onFloor(world(event));
  };
  /** Whatever the keyboard reaches is chosen, and brought into view. */
  const onFocus = (event: React.FocusEvent) => {
    if (!event.target.matches(":focus-visible") || (event.target as Element).closest("[data-chrome]") || event.target === event.currentTarget || start.current || !size.width) return;
    const reached = event.target.closest<HTMLElement>("[data-item]")?.dataset.item;
    if (reached && !selection.has(reached)) setSelection(new Set([reached]));
    const box = event.currentTarget.getBoundingClientRect(), r = event.target.getBoundingClientRect(), dx = Math.max(0, box.left + size.left - r.left) - Math.max(0, r.right - (box.right - size.right)), dy = Math.max(0, box.top + size.top - r.top) - Math.max(0, r.bottom - (box.bottom - size.bottom));
    if (dx || dy) { touched.current = true; navigate(panBy(view.current, dx, dy), 200); }
  };
  const onKeyDown = (event: React.KeyboardEvent) => { if (event.key === "Escape" && event.target instanceof HTMLTextAreaElement) { event.preventDefault(); event.stopPropagation(); rest(); } };
  const { keys } = board;
  useEffect(() => { keys.current = event => {
    const target = event.target instanceof Element ? event.target : null, key = event.key.toLowerCase();
    const act = (how: () => void) => { event.preventDefault(); how(); return true; };
    if ((event.ctrlKey || event.metaKey) && key === "a") return act(() => setSelection(new Set(ids)));
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    if (key === "escape") {
      if (held) return act(drop);
      if (board.cancel?.()) return act(rest);
      return selection.size || tool !== "select" ? act(() => { setSelection(NONE); setTool("select"); rest(); }) : false;
    }
    // A button says for itself what Enter and Space do.
    if (target?.closest("button, a") && (key === "enter" || key === " " || !target.closest("[data-item]"))) return false;
    if (key === "delete" || key === "backspace") return act(() => { if (selection.size) board.onRemove(selection); });
    const nudge = { arrowleft: { x: -1, y: 0 }, arrowright: { x: 1, y: 0 }, arrowup: { x: 0, y: -1 }, arrowdown: { x: 0, y: 1 } }[key];
    if (nudge) return act(() => {
      const by = event.shiftKey ? 40 : 8;
      if (selection.size) board.onNudge({ x: nudge.x * by, y: nudge.y * by }, selection);
      else { touched.current = true; setViewport(v => panBy(v, -nudge.x * 60, -nudge.y * 60)); }
    });
    if (event.repeat) return false;
    const does: Record<string, () => void> = {
      0: fit, 1: actual, f: () => selection.size ? fitChosen() : fit(), "+": () => zoomTo(1.25), "=": () => zoomTo(1.25), "-": () => zoomTo(1 / 1.25),
      v: () => setTool("select"), h: () => setTool("hand"), ...board.typed
    };
    return does[key] ? act(does[key]) : false;
  }; return () => { keys.current = null; }; });
  // What is gone can't stay chosen.
  const here = ids.join();
  useEffect(() => { const all = new Set(here.split(",")); setSelection(was => [...was].every(id => all.has(id)) ? was : new Set([...was].filter(id => all.has(id)))); }, [here]);

  const dots = gridStep(viewport.scale) * viewport.scale;
  return {
    root, viewport, view, size, touched, held: held as (Held & { at: Point; over: Partial<Over>; guides: readonly Guide[] }) | null, moving, moved: !!held && !!start.current?.moved, carried, realRect,
    selection, setSelection, tool, setTool, snapping, cue, go, world, reveal, rest, zoomTo, fit, actual, fitChosen,
    /** Lays everything out again, and shows it. */
    settle: () => requestAnimationFrame(() => { touched.current = false; navigate(whole.current()); }),
    band: held?.kind === "band" && start.current?.moved ? rectFromCorners(held.from, held.at) : null,
    dotted: { backgroundImage: "radial-gradient(circle, var(--rule-strong) 1px, transparent 1.2px)", backgroundSize: `${dots}px ${dots}px`, backgroundPosition: `${viewport.x}px ${viewport.y}px` } as CSSProperties,
    floor: { transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})` } as CSSProperties,
    shared: {
      ref: root, tabIndex: -1, "data-tool": board.space ? "hand" : tool, "data-panning": held?.kind === "pan" && start.current?.moved || undefined,
      onScroll: (event: React.UIEvent) => { event.currentTarget.scrollTop = 0; event.currentTarget.scrollLeft = 0; },
      onFocus, onKeyDown, onDoubleClick, onMouseDown, onPointerDown, onPointerMove, onPointerUp, onPointerCancel: letGo
    }
  };
}
export type BoardTool = (next: CanvasTool, trigger: HTMLButtonElement) => void;
