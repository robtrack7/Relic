"use client";
/**
 * Lab prototype: the Braided Current (Phase 5). An interaction and visual-validation experiment,
 * not production code. Reuses the Desk camera helpers read-only; everything else lives in stories/lab.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type KeyboardEvent as RKeyboardEvent, type ReactElement } from "react";
import { useSpatialCamera } from "@/components/canvas/use-spatial-camera";
import { clampScale, panBy, wheelNavigationIntent, zoomAt, type Viewport } from "@/lib/desk/viewport";
import { hull } from "./engine";
import { computeLayout, fitConfig, sequencePositions, type Layout, type Node, type SagaData } from "./model";
import s from "./braided-current.module.css";

const WORLD = 10; // world units per composition unit: 100% zoom is ten times the distant composition
type Rung = "constellation" | "threads" | "cluster" | "card";
type Lens = "current" | "sequence" | "horizon";
const EDGES: [Rung, number][] = [["constellation", 0.15], ["threads", 0.6], ["cluster", 0.85]];
function rungFor(scale: number, prev: Rung): Rung {
  const order: Rung[] = ["constellation", "threads", "cluster", "card"];
  const raw = order[EDGES.findIndex(([, e]) => scale < e)] ?? "card";
  // 5% hysteresis: only switch when clearly past the edge
  const pi = order.indexOf(prev), ri = order.indexOf(raw);
  if (ri === pi) return prev;
  const edge = EDGES[Math.min(pi, ri)]?.[1] ?? 0.85;
  return Math.abs(scale - edge) / edge < 0.05 ? prev : raw;
}
const R: Record<number, number> = { 1: 3.1, 2: 4.4, 3: 6.2 };
const WASH: Record<string, string> = { warm: "#D8A574", cool: "#93A9B8", green: "#A6B184", rose: "#D29A8E" };
const ease = (t: number) => 1 - Math.pow(1 - t, 4);
const reducedMotion = () => typeof window !== "undefined" && (document.documentElement.dataset.relicMotion === "reduced" || window.matchMedia("(prefers-reduced-motion: reduce)").matches);

export type BraidedCurrentProps = {
  data: SagaData;
  width?: number; height?: number;
  initial?: { scale?: number; focus?: string };
  follow?: string; presence?: string; lens?: Lens; consequences?: boolean; fanned?: boolean;
  density?: { keep: number };
  title?: string;
};

export function BraidedCurrent({ data, width = 1440, height = 900, initial, follow: follow0, presence: presence0, lens: lens0 = "current", consequences: cons0 = false, fanned: fan0 = false, density, title = "Ironshore" }: BraidedCurrentProps) {
  const cfg = useMemo(() => fitConfig(data), [data]);
  const [pins, setPins] = useState<Record<string, [number, number]>>({});
  const [history, setHistory] = useState<Record<string, [number, number]>[]>([]);
  const [relaxPreview, setRelaxPreview] = useState<Record<string, [number, number]> | null>(null);
  const { viewport: vp, setViewport, navigate } = useSpatialCamera();
  const [rung, setRung] = useState<Rung>("constellation");
  const K = vp.scale * WORLD; // composition units → screen px
  const cardPorts = rung === "cluster" || rung === "card" ? ([(24 + 16) / K, (240 + 22) / K] as [number, number]) : null;
  const portsKey = cardPorts ? Math.round(K * 20) : 0;
  const L: Layout = useMemo(() => computeLayout(data, cfg, { pins, cardPorts }), [data, cfg, pins, portsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const [selected, setSelected] = useState<string | null>(initial?.focus ?? null);
  const [follow, setFollow] = useState<string | null>(follow0 ?? null);
  const [presence, setPresence] = useState<string | null>(presence0 ?? null);
  const [lens, setLens] = useState<Lens>(lens0);
  const [lensT, setLensT] = useState(lens0 === "sequence" ? 1 : 0);
  const [consequences, setConsequences] = useState(cons0);
  const [fanned, setFanned] = useState(fan0);
  const [announce, setAnnounce] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  // first frame: fit the whole Saga, or centre a beat at the requested zoom
  useEffect(() => {
    const n = initial?.focus ? L.node[initial.focus] : null;
    const scale = initial?.scale ?? Math.min((width - 140) / 1440, height / 900) / WORLD;
    const cx = n ? n.x : 776, cy = n ? n.y : 470;
    if (lens0 === "horizon" && L.nowX != null) { setViewport({ scale: 0.22, x: width * 0.32 - L.nowX * WORLD * 0.22, y: height / 2 - 470 * WORLD * 0.22 }); return; }
    setViewport({ scale, x: width / 2 - cx * WORLD * scale + (n ? 0 : 60), y: height / 2 - cy * WORLD * scale });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setRung(r => rungFor(vp.scale, r)), [vp.scale]);
  useEffect(() => { (window as unknown as { __braid?: unknown }).__braid = { nodes: L.nodes.map(n => ({ id: n.id, x: n.x, y: n.y, state: n.state, pinned: !!n.pinned })), strands: L.strands, diag: L.diag, ms: L.ms }; }, [L]);

  // lens transition: nodes travel between the Current and Story-order rows (spatial 320ms; reduced motion is a cross-fade)
  useEffect(() => {
    const target = lens === "sequence" ? 1 : 0;
    if (reducedMotion()) { setLensT(target); return; }
    const from = lensT; let start: number | null = null; let raf = 0;
    const tick = (now: number) => { start ??= now; const p = Math.min(1, (now - start) / 360); setLensT(from + (target - from) * ease(p)); if (p < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [lens]); // eslint-disable-line react-hooks/exhaustive-deps
  const firstLens = useRef(true);
  useEffect(() => { if (firstLens.current) { firstLens.current = false; return; } if (lens === "horizon" && L.nowX != null) navigate({ scale: 0.22, x: width * 0.32 - L.nowX * WORLD * 0.22, y: height / 2 - 470 * WORLD * 0.22 }); }, [lens]); // eslint-disable-line react-hooks/exhaustive-deps

  const seq = useMemo(() => sequencePositions(L, 1440), [L]);
  const pos = useCallback((n: Node) => {
    const q = seq[n.id]; if (!q || lensT === 0) return { x: n.x, y: n.y };
    return { x: n.x + (q.x - n.x) * lensT, y: n.y + (q.y - n.y) * lensT };
  }, [seq, lensT]);
  const toScreen = useCallback((x: number, y: number) => ({ x: x * K + vp.x, y: y * K + vp.y }), [K, vp.x, vp.y]);

  // emphasis: follow, presence, consequences, horizon, density whisper (attention only, never state)
  const focusObj = presence ? L.objects.find(o => o.id === presence) : null;
  const focusBeats = useMemo(() => new Set(focusObj?.beats ?? []), [focusObj]);
  const s11 = useMemo(() => new Set(L.nodes.filter(n => n.session === 11 || n.state === "revised").map(n => n.id)), [L]);
  const whisper = useMemo(() => {
    if (!density) return new Set<string>();
    const act: Record<string, number> = {};
    L.nodes.filter(n => n.told && n.so > L.nowSo - 150).forEach(n => n.t.forEach(t => (act[t] = (act[t] ?? 0) + (n.count ?? 1))));
    const keep = new Set(Object.entries(act).sort((a, b) => b[1] - a[1]).slice(0, density.keep).map(([t]) => t));
    return new Set(L.threads.filter(t => !t.spine && !keep.has(t.id)).map(t => t.id));
  }, [L, density]);
  const readiness = useCallback((n: Node): "next" | "reach" | "far" | null => {
    if (n.so < L.nowSo) return null;
    if (n.session === 12 || n.state === "planned") return "next";
    const near = n.t.some(t => (L.thread[t]?.route ?? []).some(id => { const m = L.node[id]; return !!m && m.so < n.so && n.so - m.so <= 3 && (m.told || m.state === "planned" || m.state === "revised"); }));
    return near ? "reach" : "far";
  }, [L]);
  const strandOpacity = (tid: string) => {
    if (lensT >= 1) return 0;
    let o = 1;
    if (follow && tid !== follow) o = 0.14;
    else if (focusObj && !(L.thread[tid]?.route ?? []).some(id => focusBeats.has(id))) o = 0.3;
    else if (whisper.has(tid)) o = 0.12;
    if (consequences) o = Math.min(o, 0.5);
    return o * (1 - lensT * 1.6 > 0 ? 1 - lensT * 1.6 : 0);
  };
  const nodeOpacity = (n: Node) => {
    if (follow && !n.t.includes(follow)) return 0.16;
    if (focusObj && !focusBeats.has(n.id)) return 0.25;
    if (consequences && !s11.has(n.id)) return 0.22;
    if (lens === "horizon" && n.so < L.nowSo) return 0.3;
    if (lens === "horizon" && readiness(n) === "far") return 0.55;
    if (n.t.every(t => whisper.has(t))) return 0.12;
    return 1;
  };

  // input: wheel zoom and pan, drag the background to pan, drag a beat to pin
  const onWheel = useCallback((e: WheelEvent) => {
    e.preventDefault();
    const r = rootRef.current!.getBoundingClientRect(); const p = { x: e.clientX - r.left, y: e.clientY - r.top };
    if (wheelNavigationIntent(e) === "pan") setViewport(v => panBy(v, -e.deltaX, -e.deltaY));
    else setViewport(v => zoomAt(v, p, clampScale(v.scale * Math.exp(-e.deltaY * 0.0016))));
  }, [setViewport]);
  useEffect(() => { const el = rootRef.current; if (!el) return; el.addEventListener("wheel", onWheel, { passive: false }); return () => el.removeEventListener("wheel", onWheel); }, [onWheel]);
  const drag = useRef<{ kind: "pan" | "beat"; id?: string; sx: number; sy: number; vp: Viewport; pin: [number, number]; moved: boolean } | null>(null);
  const onPointerDown = (e: RPointerEvent, id?: string) => {
    e.stopPropagation(); (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = { kind: id ? "beat" : "pan", id, sx: e.clientX, sy: e.clientY, vp, pin: (id && pins[id]) || [0, 0], moved: false };
  };
  const onPointerMove = (e: RPointerEvent) => {
    const d = drag.current; if (!d) return;
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (Math.hypot(dx, dy) > 3) d.moved = true;
    if (!d.moved) return;
    if (d.kind === "pan") setViewport({ ...d.vp, x: d.vp.x + dx, y: d.vp.y + dy });
    else if (d.id && rung !== "constellation" && lens === "current") setPins(p => ({ ...p, [d.id!]: [d.pin[0] + dx / K, d.pin[1] + dy / K] }));
  };
  const onPointerUp = () => {
    const d = drag.current; drag.current = null; if (!d) return;
    if (d.kind === "beat" && d.id) {
      if (d.moved && rung !== "constellation") { setHistory(h => [...h, { ...pins, [d.id!]: d.pin }].slice(-30)); setAnnounce(`${L.node[d.id]?.title} pinned. Story order unchanged.`); }
      else select(d.id);
    }
  };
  const select = (id: string | null) => { setSelected(id); if (id) setAnnounce(`${L.node[id]?.title ?? ""}`); };
  const undo = () => setHistory(h => { const prev = h[h.length - 1]; if (prev) setPins(prev); return h.slice(0, -1); });

  // Relax: unpinned beats crowding a pinned beat move clear; preview first, apply or cancel; undoable
  const computeRelax = () => {
    const out: Record<string, [number, number]> = {};
    const pinned = L.nodes.filter(n => pins[n.id]);
    for (const n of L.nodes) {
      if (pins[n.id] || n.isStack) continue;
      for (const p of pinned) { const dx = n.x - p.x, dy = n.y - p.y, d = Math.hypot(dx, dy); if (d < 34 && d > 0.01) { const k = (34 - d) / d; out[n.id] = [dx * k, dy * k]; } }
    }
    return out;
  };
  const applyRelax = () => { if (!relaxPreview) return; setHistory(h => [...h, pins]); setPins(p => ({ ...p, ...Object.fromEntries(Object.entries(relaxPreview).map(([id, d]) => [id, [(p[id]?.[0] ?? 0) + d[0], (p[id]?.[1] ?? 0) + d[1]] as [number, number]])) })); setRelaxPreview(null); setAnnounce("Relaxed around pinned beats. Undo restores the previous arrangement."); };
  const relaxAll = () => { setHistory(h => [...h, pins]); setPins({}); setAnnounce("All beats returned to proposed positions. Undo restores pins."); };

  // keyboard: story-order traversal, follow, zoom, escape
  const ordered = useMemo(() => [...L.nodes].sort((a, b) => a.so - b.so), [L]);
  const centreOn = (n: Node, scale = vp.scale) => navigate({ scale, x: width / 2 - n.x * WORLD * scale, y: height / 2 - n.y * WORLD * scale });
  const onKeyDown = (e: RKeyboardEvent) => {
    const i = ordered.findIndex(n => n.id === selected);
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") { const n = ordered[Math.max(0, Math.min(ordered.length - 1, i + (e.key === "ArrowRight" ? 1 : -1)))]; if (n) { select(n.id); const p = toScreen(n.x, n.y); if (p.x < 80 || p.x > width - 80 || p.y < 80 || p.y > height - 80) centreOn(n); } e.preventDefault(); }
    else if (e.key === "Enter" && selected) { const n = L.node[selected]; if (n) centreOn(n, 1); }
    else if ((e.key === "f" || e.key === "F") && selected) { const t = L.node[selected]?.t[0]; setFollow(f => (f === t ? null : t ?? null)); }
    else if (e.key === "Escape") { setFollow(null); setPresence(null); setConsequences(false); setLens("current"); setRelaxPreview(null); }
    else if (e.key === "+" || e.key === "=") setViewport(v => zoomAt(v, { x: width / 2, y: height / 2 }, clampScale(v.scale * 1.25)));
    else if (e.key === "-") setViewport(v => zoomAt(v, { x: width / 2, y: height / 2 }, clampScale(v.scale / 1.25)));
    else if (e.key === "0") navigate({ scale: Math.min(width / 1440, height / 900) / WORLD, x: width / 2 - 776 * WORLD * Math.min(width / 1440, height / 900) / WORLD, y: height / 2 - 470 * Math.min(width / 1440, height / 900) });
    else if ((e.key === "z" || e.key === "Z") && (e.metaKey || e.ctrlKey)) undo();
  };

  // geometry in screen space
  const k = Math.pow(Math.max(0.01, vp.scale / 0.1), 0.4);
  const markScale = Math.min(1.6, Math.sqrt(Math.max(1, vp.scale / 0.1)));
  const kd = Math.pow(Math.max(0.01, vp.scale / 0.1), 0.2); // dotted futures grow more gently than ink
  const strandW = (sp: boolean, kind: string) => (kind.startsWith("quiet") ? 0.75 * k : kind === "future" ? (sp ? 2.2 : 1.5) * kd : (sp ? 3.3 : 1.2) * k);
  const strandStyle = (kind: string, sp: boolean): CSSProperties => ({ stroke: kind.startsWith("quiet") ? "var(--ink-faint)" : sp ? "var(--ink)" : "var(--ink-quiet)", strokeOpacity: kind.startsWith("quiet") ? 0.55 : 1, strokeDasharray: kind === "future" || kind === "quiet-future" ? (sp ? "0.1 4.6" : "0.1 3.8") : kind === "dawn" ? "7 3" : undefined });
  const arcs = useMemo(() => data.arcs.map(a => ({ ...a, pts: L.nodes.filter(n => n.arc === a.id).map(n => [n.x, n.y] as [number, number]) })).filter(a => a.pts.length), [data, L]);
  const moments = rung === "cluster" || rung === "card" ? [] : L.moments;
  const arcHulls = useMemo(() => arcs.map(a => ({ id: a.id, state: a.state, d: hull(a.pts, 36) })), [arcs]);
  const momentHulls = useMemo(() => L.moments.map(m => ({ key: m.key, d: hull(m.nodes.map(id => [L.node[id]!.x, L.node[id]!.y]), 20) })), [L]);
  const showChips = rung === "threads"; const showCards = rung === "cluster" || rung === "card";
  const inView = (x: number, y: number, m = 40) => x > -m && x < width + m && y > -m && y < height + m;
  const stack = L.nodes.find(n => n.isStack);
  const nowS = L.nowX != null ? toScreen(L.nowX, 0) : null;

  // chips: greedy, priority by consequence; a chip that would collide stays a mark (it returns at the next rung)
  const chips = useMemo(() => {
    if (!showChips || lensT > 0.5) return [];
    const placed: { x: number; y: number; w: number; h: number }[] = []; const out: { n: Node; x: number; y: number; w: number }[] = [];
    for (const n of [...L.nodes].sort((a, b) => b.w - a.w || (b.told ? 1 : 0) - (a.told ? 1 : 0))) {
      if (n.isStack || nodeOpacity(n) < 0.5) continue;
      const p = toScreen(pos(n).x, pos(n).y); if (!inView(p.x, p.y)) continue;
      const w = Math.min(260, 36 + n.title.length * 6.6), r = { x: p.x - 13, y: p.y - 13, w, h: 26 };
      if (placed.some(q => r.x < q.x + q.w + 6 && q.x < r.x + r.w + 6 && r.y < q.y + q.h + 4 && q.y < r.y + r.h + 4)) continue;
      placed.push(r); out.push({ n, x: r.x, y: r.y, w });
    }
    return out;
  }, [showChips, L, vp, lensT, follow, presence, consequences]); // eslint-disable-line react-hooks/exhaustive-deps

  const card = (n: Node) => {
    const p = toScreen(n.x, n.y); const full = rung === "card";
    const status = n.state === "established" ? `Told${n.session ? ` · Session ${n.session}` : ""}${n.unplanned ? " · unplanned" : ""}` : n.state === "planned" ? `Planned · Session ${n.session ?? ""}` : n.state === "revised" ? "Revised after Session 11" : "Possible";
    return (
      <div key={n.id} className={s.card} data-state={n.state} data-selected={selected === n.id || undefined} style={{ left: p.x - 24 * vp.scale, top: p.y - 25 * vp.scale, transform: `scale(${vp.scale})`, opacity: nodeOpacity(n) }}
        onPointerDown={e => onPointerDown(e, n.id)} role="button" tabIndex={-1} aria-label={n.title}>
        <span className={s.mark} data-state={n.state} />
        {full && <span className={s.status}>{status}</span>}
        <span className={s.cardTitle}>{n.title}</span>
        {full && n.was && <span className={s.was}>was: {n.was}</span>}
        {full && <span className={s.footer}><span className={s.refs}>{n.o.slice(0, 3).map(o => <span key={o} className={s.ref}>{o}</span>)}</span><span>{n.t.length} Thread{n.t.length > 1 ? "s" : ""}</span></span>}
        {pins[n.id] && <span className={s.pin} aria-hidden />}
      </div>
    );
  };

  const principal = useMemo(() => [...L.objects].sort((a, b) => b.beats.length - a.beats.length).slice(0, 6), [L]);

  return (
    <div ref={rootRef} className={s.root} style={{ width, height }} tabIndex={0} onKeyDown={onKeyDown}
      onPointerDown={e => onPointerDown(e)} onPointerMove={onPointerMove} onPointerUp={onPointerUp} aria-label={`${title} Saga, the Braided Current. Arrow keys move through Story order; F follows a Thread; Enter opens a beat to cards; Escape returns.`}>
      <svg className={s.svg} width={width} height={height} role="img" aria-label="Threads and Story Beats">
        <g transform={`translate(${vp.x},${vp.y}) scale(${K})`}>
          {lensT < 1 && arcHulls.map(a => <path key={a.id} d={a.d} className={s.territory} data-state={a.state} style={{ opacity: 1 - lensT }} />)}
          {lensT < 1 && moments.length > 0 && momentHulls.map(m => <path key={m.key} d={m.d} className={s.moment} />)}
          {L.nowX != null && lensT < 1 && <rect x={L.nowX} y={-2000} width={4000} height={6000} className={s.beyond} />}
          {focusObj && focusObj.beats.map(id => { const n = L.node[id]; return n ? <circle key={id} cx={n.x} cy={n.y} r={(15 + n.w * 3) * Math.min(1, 1.6 / markScale)} fill={WASH[focusObj.tint]} className={s.wash} /> : null; })}
          {L.strands.map((st, i) => <path key={i} d={st.d} fill="none" vectorEffect="non-scaling-stroke" strokeWidth={strandW(st.spine, st.kind) * (follow === st.tid ? 1.35 : 1)} strokeLinecap="round" style={{ ...strandStyle(st.kind, st.spine), opacity: strandOpacity(st.tid) }} />)}
          {lensT > 0 && L.threads.map((t, i) => { const ns = t.route.map(id => L.node[id]).filter((n): n is Node => !!n); const y = seq[ns[0]?.id ?? ""]?.y; if (y == null || !ns.length) return null; const rowY = 260 + i * 46; const x0 = seq[ns[0]!.id]!.x, x1 = seq[ns[ns.length - 1]!.id]!.x; return <line key={t.id} x1={x0} x2={x1} y1={rowY} y2={rowY} vectorEffect="non-scaling-stroke" strokeWidth={t.spine ? 2.4 : 1} className={s.row} style={{ opacity: Math.max(0, lensT * 2 - 1) }} />; })}
        </g>
        {stack && fanned && showCards && (() => { const p = toScreen(stack.x, stack.y); return (stack.stack ?? []).map((id, i) => { const tx = p.x + 60 + i * 0, ty = p.y - 150 + i * 150 * vp.scale; return <path key={id} d={`M ${p.x + 14} ${p.y} C ${p.x + 50} ${p.y}, ${tx - 20} ${ty}, ${tx} ${ty}`} className={s.tine} />; }); })()}
        {lensT < 1 && <g>
          {L.nodes.map(n => { const q = pos(n); const p = toScreen(q.x, q.y); if (!inView(p.x, p.y) || n.isStack) return null; const r = (n.count && n.count > 1 ? 2.6 + 2.1 * Math.sqrt(n.count) : R[n.w] ?? 4) * markScale; return (
            <g key={n.id} style={{ opacity: nodeOpacity(n) }} onPointerDown={e => onPointerDown(e, n.id)} className={s.beat} data-state={n.state}>
              <circle cx={p.x} cy={p.y} r={Math.max(r, 9)} className={s.hit} />
              <circle cx={p.x} cy={p.y} r={r} className={s.dot} data-state={n.state} />
              {n.state === "planned" && <circle cx={p.x} cy={p.y} r={r * 0.42} className={s.core} />}
              {n.unplanned && <circle cx={p.x} cy={p.y} r={r + 2.6} className={s.halo} />}
              {selected === n.id && <circle cx={p.x} cy={p.y} r={r + 6} className={s.selected} />}
              {pins[n.id] && <circle cx={p.x + r + 5} cy={p.y - r - 6} r={3} className={s.pinDot} />}
              {relaxPreview?.[n.id] && <circle cx={p.x + relaxPreview[n.id]![0] * K} cy={p.y + relaxPreview[n.id]![1] * K} r={r} className={s.ghost} />}
            </g>); })}
          {L.ghosts.length > 0 && (() => { const piles: Record<string, number> = {}; L.ghosts.forEach(g => (piles[g.anchor] = (piles[g.anchor] ?? 0) + 1)); return Object.entries(piles).map(([a, c]) => { const n = L.node[a]; if (!n) return null; const p = toScreen(n.x, n.y); return <g key={a} style={{ opacity: consequences ? 1 : 0.8 }}><path d={`M ${p.x} ${p.y} q 6 12 16 22`} className={s.ghostTine} />{[0, 1, 2].slice(0, Math.min(3, c)).map(k => <circle key={k} cx={p.x + 16 + k * 2.2} cy={p.y + 22 - k * 2.2} r={4} className={s.ghost} />)}{(consequences || rung !== "constellation") && <text x={p.x + 26} y={p.y + 30} className={s.meta}>{c} set aside</text>}</g>; }); })()}
          {stack && !fanned && (() => { const p = toScreen(stack.x, stack.y); return <g className={s.stackGlyph} onPointerDown={e => { e.stopPropagation(); setFanned(true); }}>{[2, 1, 0].map(k => <rect key={k} x={p.x - 8 + k * 2.2} y={p.y - 6 - k * 2.2} width={16} height={12} rx={2.5} className={s.stackEdge} data-top={k === 0 || undefined} />)}<text x={p.x} y={p.y + 4} textAnchor="middle" className={s.count}>{stack.stack?.length}</text></g>; })()}
          {nowS && lensT < 0.5 && (() => { const sp = L.strands.find(x => x.spine); return <g className={s.now} style={{ transform: `translate(${nowS.x}px, 0)` }}><rect x={-74} y={rung === "constellation" ? 160 : 70} width={148} height={24} rx={12} /><text x={-60} y={(rung === "constellation" ? 160 : 70) + 16}>● Now · after Session 11</text>{sp && null}</g>; })()}
        </g>}
        {lensT > 0 && L.nodes.map(n => { const q = seq[n.id]; if (!q) return null; return (q.rows.length > 1 ? <line key={"c" + n.id} x1={toScreen(q.x, 0).x} x2={toScreen(q.x, 0).x} y1={toScreen(0, Math.min(...q.rows)).y} y2={toScreen(0, Math.max(...q.rows)).y} className={s.connector} style={{ opacity: Math.max(0, lensT * 2 - 1) }} /> : null); })}
        {lensT > 0 && L.nodes.map(n => { const q = seq[n.id]; if (!q) return null; return q.rows.map((ry, j) => { const p = toScreen(n.x + (q.x - n.x) * lensT, n.y + (ry - n.y) * lensT); return <circle key={n.id + j} cx={p.x} cy={p.y} r={(R[n.w] ?? 4) * markScale} className={s.dot} data-state={n.state} />; }); })}
      </svg>

      {/* Thread names where strands enter the view; Arc chapter band */}
      <div className={s.layer} aria-hidden>
        {lensT < 0.5 && rung === "constellation" && arcs.map(a => { if (!a.numeral) return null; const x = Math.min(...a.pts.map(p => p[0])) - 18; const p = toScreen(x, 0); return <div key={a.id} className={s.arc} data-state={a.state} style={{ left: p.x, top: 120 }}><span>{a.numeral}  {a.name}</span><small>{a.span}</small></div>; })}
        {lensT < 0.5 && (() => { const used: { x: number; y: number }[] = []; return L.threads.map(t => { if (whisper.has(t.id) || (follow && follow !== t.id && !t.spine)) return null; const n = L.node[t.route[0] ?? ""]; if (!n) return null; let p = toScreen(n.x, n.y); let side: "left" | "entry" = "left"; if (p.x < 30) { side = "entry"; p = { x: 24, y: p.y }; } if (!inView(p.x, p.y, 0)) return null; while (used.some(u => Math.abs(u.x - p.x) < 60 && Math.abs(u.y - p.y) < 16)) p = { x: p.x, y: p.y + 17 }; used.push(p); return <div key={t.id} className={s.threadName} data-spine={t.spine || undefined} data-side={side} style={{ left: p.x, top: p.y }}>{t.name}</div>; }); })()}
        {lensT > 0.5 && L.threads.map((t, i) => <div key={t.id} className={s.rowName} style={{ left: toScreen(236, 0).x - 12, top: toScreen(0, 260 + i * 46).y }}>{t.name}</div>)}
        {lensT === 0 && moments.map(m => { const ns = m.nodes.map(id => L.node[id]!).filter(Boolean); const cx = ns.reduce((a, n) => a + n.x, 0) / ns.length, by = Math.max(...ns.map(n => n.y)) + 30 / K; const p = toScreen(cx, by); const counts: Record<string, number> = {}; ns.forEach(n => n.o.forEach(o => (counts[o] = (counts[o] ?? 0) + 1))); const cast = Object.entries(counts).filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).slice(0, 4); return <div key={m.key} className={s.cast} style={{ left: p.x, top: p.y }}>{cast.map(([o]) => <button key={o} type="button" className={s.ref} onPointerEnter={() => setPresence(o)} onPointerLeave={() => setPresence(presence0 ?? null)}>{o}</button>)}<small>{m.label}</small></div>; })}
        {chips.map(({ n, x, y, w }) => <div key={n.id} className={s.chip} data-state={n.state} data-selected={selected === n.id || undefined} style={{ left: x, top: y, width: w }} onPointerDown={e => onPointerDown(e, n.id)} role="button" tabIndex={-1}><span className={s.mark} data-state={n.state} />{n.title}{lens === "horizon" && readiness(n) && <em className={s.ready}>{readiness(n) === "next" ? "Next session" : readiness(n) === "reach" ? "Within reach" : "Further out"}</em>}</div>)}
        {showCards && lensT === 0 && (() => { const placed: { x: number; y: number; w: number; h: number }[] = []; const h = (rung === "card" ? 150 : 52) * vp.scale, w = 264 * vp.scale; const out: ReactElement[] = [];
          for (const n of [...L.nodes].filter(n => !n.isStack).sort((a, b) => b.w - a.w || (b.told ? 1 : 0) - (a.told ? 1 : 0))) { const p = toScreen(n.x, n.y); if (!inView(p.x, p.y, 300)) continue; const r = { x: p.x - 24 * vp.scale, y: p.y - 25 * vp.scale, w, h };
            if (placed.some(q => r.x < q.x + q.w + 8 && q.x < r.x + r.w + 8 && r.y < q.y + q.h + 8 && q.y < r.y + r.h + 8)) { const tw = Math.min(260, 36 + n.title.length * 6.6); out.push(<div key={n.id} className={s.chip} data-state={n.state} style={{ left: p.x - 13, top: p.y - 13, width: tw, opacity: nodeOpacity(n) }} onPointerDown={e => onPointerDown(e, n.id)}><span className={s.mark} data-state={n.state} />{n.title}</div>); continue; }
            placed.push(r); out.push(card(n)); }
          return out; })()}
        {stack && fanned && (showCards || showChips) && (() => { const p = toScreen(stack.x, stack.y); return <div className={s.fan} style={{ left: p.x, top: p.y }}>
          <span className={s.question}>Who reaches the Spire first?</span>
          {(stack.stack ?? []).map((id, i) => { const b = data.beats.find(x => x.id === id); return <div key={id} className={s.fanCard} style={{ transform: `translate(${60}px, ${(i - 1) * 74}px) rotate(${(i - 1) * 3}deg)` }}><span className={s.mark} data-state="possible" />{b?.title}<small>Possible · {b?.t.length} Threads</small></div>; })}
          <button type="button" className={s.gather} onPointerDown={e => { e.stopPropagation(); setFanned(false); }}>Gather</button></div>; })()}
      </div>

      {/* Instruments: legend, cast, lens bar, actions, readout */}
      <aside className={s.legend} onPointerDown={e => e.stopPropagation()}>
        <strong>{title}</strong>
        <ul>{L.threads.filter(t => !whisper.has(t.id)).slice(0, 12).map(t => <li key={t.id}><button type="button" data-active={follow === t.id || undefined} onClick={() => setFollow(f => (f === t.id ? null : t.id))}><i data-spine={t.spine || undefined} />{t.name}</button></li>)}</ul>
        <span className={s.label}>Taking part</span>
        <div className={s.castList}>{principal.map(o => <button key={o.id} type="button" className={s.ref} data-active={presence === o.id || undefined} title={o.name} onPointerEnter={() => setPresence(o.id)} onPointerLeave={() => setPresence(presence0 ?? null)} onClick={() => setPresence(p => (p === o.id ? null : o.id))}>{o.id}</button>)}</div>
      </aside>
      <div className={s.actions} onPointerDown={e => e.stopPropagation()}>
        {relaxPreview ? <><button type="button" onClick={applyRelax}>Apply Relax</button><button type="button" onClick={() => setRelaxPreview(null)}>Cancel</button></> : <button type="button" onClick={() => setRelaxPreview(computeRelax())} disabled={!Object.keys(pins).length}>Relax</button>}
        <button type="button" onClick={relaxAll} disabled={!Object.keys(pins).length}>Relax · include pinned</button>
        <button type="button" onClick={undo} disabled={!history.length}>Undo</button>
        <button type="button" data-active={consequences || undefined} onClick={() => setConsequences(c => !c)}>Session 11 · what changed</button>
      </div>
      <nav className={s.lensBar} aria-label="Lens" onPointerDown={e => e.stopPropagation()}>
        {(["current", "sequence", "horizon"] as Lens[]).map(l => <button key={l} type="button" aria-pressed={lens === l} onClick={() => setLens(l)}>{l === "current" ? "Current" : l === "sequence" ? "Sequence" : "Horizon"}</button>)}
      </nav>
      <div className={s.readout} aria-live="polite">
        <span>{rung === "constellation" ? "Constellation" : rung === "threads" ? "Threads" : rung === "cluster" ? "Cluster" : "Card"} · {Math.round(vp.scale * 100)}%</span>
        <span>{L.nodes.length} beats · {L.threads.length} Threads · layout {L.ms.toFixed(0)}ms · {L.diag.crossings} crossings</span>
        <span className={s.announce}>{announce}</span>
      </div>
    </div>
  );
}
