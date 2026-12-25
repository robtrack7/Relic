"use client";
import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Point, Rect, Size, Viewport } from "@/lib/desk/viewport";
import { stateWord, paint, type Scene, type StoryDoc } from "@/lib/story/model";
import { linkThread } from "@/lib/story/actions";
import type { Box } from "@/lib/story/view";
import { curveBetween } from "./links";
import styles from "./story.module.css";


/** How far a turning point's name reaches across the story when seen from far out. */
const NAME = 900;
/** How much clear room a scene needs, on screen, for its beats to be drawn at full size. */
const ROOM = 56;
/**
 * A scene's beats as a small constellation that sets out from it and curls
 * round: above or below, to either side, loosely or tightly. One shape each,
 * so a long campaign costs no more than its scenes.
 */
const TRAILS = Array.from({ length: 16 }, (_, look) => Array.from({ length: 8 }, (_, beats) => {
  const down = look & 1 ? -1 : 1, across = look & 2 ? -1 : 1, loose = look & 4 ? 1 : 0, lean = look & 8 ? 1 : 0;
  let x = 0, y = 0, heading = (loose ? 118 : 84) - lean * 22, d = "";
  for (let i = 0; i < beats; i++) {
    const step = i ? 8.6 + ((i + lean) % 3) * 1.5 : 10.5, a = (heading * Math.PI) / 180, nx = x + Math.cos(a) * step, ny = y + Math.sin(a) * step, r = 1.6;
    const at = (px: number, py: number) => `${(px * across).toFixed(2)} ${(py * down).toFixed(2)}`, from = i ? r : 0;
    d += `M${at(x + Math.cos(a) * from, y + Math.sin(a) * from)}L${at(nx - Math.cos(a) * r, ny - Math.sin(a) * r)}M${at(nx - r, ny)}a${r} ${r} 0 1 0 ${2 * r * across} 0a${r} ${r} 0 1 0 ${-2 * r * across} 0`;
    x = nx; y = ny; heading -= (loose ? 44 : 36) + ((i + lean) % 2 ? 14 : -8);
  }
  return d;
}));
const lookOf = (id: string) => { let h = 7; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0; return (h ^ (h >>> 9)) & 15; };

/** How large each scene's beats may be drawn, so that they never reach the scenes around it. */
function roomFor(boxes: ReadonlyMap<string, Box>): Map<string, number> {
  const all = [...boxes];
  return new Map(all.map(([id, b]) => {
    let near = Infinity;
    for (const [other, o] of all) if (other !== id) { const d = (o.x - b.x) ** 2 + (o.y - b.y) ** 2; if (d < near) near = d; }
    return [id, Math.sqrt(near) / ROOM] as const;
  }));
}

/**
 * The campaign from a distance. Each scene is a point on its thread's line:
 * filled when it happened, a ring when planned, dotted when only possible, and
 * larger where threads meet, with its name when there is room for it. Its beats trail from it, drawing in as scenes crowd
 * together. Each is drawn once at its
 * size on screen, and `--unzoom` on what holds it keeps it that size.
 */
export const FarView = memo(function FarView({ scenes, boxes, colours, meeting, selection, faded, onRest }: {
  scenes: readonly Scene[]; boxes: ReadonlyMap<string, Box>; colours: ReadonlyMap<string, string>;
  meeting: ReadonlySet<string>; selection: ReadonlySet<string>; faded: ReadonlySet<string>; onRest: (id: string | null) => void;
}) {
  const room = useMemo(() => roomFor(boxes), [boxes]);
  /** The scenes come first and their beats a frame later, so arriving here never holds up the zoom. */
  const [settled, setSettled] = useState(false);
  useEffect(() => { const frame = requestAnimationFrame(() => setSettled(true)); return () => cancelAnimationFrame(frame); }, []);
  /** Where a thread's name stands to the left, so the beats there curl away from it. */
  const leading = useMemo(() => { const first = new Map<string, string>(); for (const s of scenes) { const at = boxes.get(s.id), so = boxes.get(first.get(s.thread ?? "") ?? ""); if (s.thread && at && (!so || at.x < so.x)) first.set(s.thread, s.id); } return new Set(first.values()); }, [boxes, scenes]);
  /** Turning points close behind one another on one line would write their names over the next, so those take turns below and above it. */
  const aside = useMemo(() => {
    const anchors = scenes.flatMap(s => { const at = boxes.get(s.id); return s.kind === "anchor" && at ? [{ id: s.id, ...at }] : []; }).sort((a, b) => a.x - b.x), sides = new Map<string, "above" | "below">();
    let turn = 0;
    for (const [i, a] of anchors.entries()) if (anchors.slice(i + 1).some(b => b.x > a.x && b.x - a.x < NAME && Math.abs(b.y - a.y) < 90)) sides.set(a.id, turn++ % 2 ? "above" : "below");
    // Any other scene in the way: the name stands above its own point.
    for (const a of anchors) if (!sides.has(a.id) && [...boxes].some(([id, b]) => id !== a.id && b.x > a.x && b.x - a.x < NAME && Math.abs(b.y - a.y) < 90)) sides.set(a.id, "above");
    return sides;
  }, [boxes, scenes]);
  return (
    <svg className={styles.far} width="1" height="1" role="group" aria-label="Scenes">
      {scenes.map(s => {
        const at = boxes.get(s.id);
        if (!at) return null;
        const r = meeting.has(s.id) ? 6.5 : 4.5, beats = Math.min(7, s.beats.length), named = meeting.has(s.id) && !leading.has(s.id) && s.kind !== "anchor" && !!s.title, side = aside.get(s.id), look = named || side === "below" ? lookOf(s.id) | 1 : side === "above" ? lookOf(s.id) & 14 : leading.has(s.id) ? lookOf(s.id) & 9 : lookOf(s.id);
        return (
          <g key={s.id} data-scene={s.id} data-state={s.state} data-selected={selection.has(s.id) || undefined} data-faded={faded.has(s.id) || undefined} transform={`translate(${at.x} ${at.y})`} style={{ color: colours.get(s.thread ?? "") ?? "var(--ink-quiet)" }}
            role="button" tabIndex={0} aria-label={`${s.title}. ${stateWord(s)}`} aria-pressed={selection.has(s.id)}
            onPointerEnter={() => onRest(s.id)} onPointerLeave={() => onRest(null)} onFocus={event => { if (event.currentTarget.matches(":focus-visible")) onRest(s.id); }} onBlur={() => onRest(null)}>
            {beats && settled ? <path className={styles.beatTrail} d={TRAILS[look]![beats]} style={{ "--room": Math.min(99, room.get(s.id) ?? 99).toFixed(2) } as CSSProperties} /> : null}
            <g className={styles.spot}>
            <circle className={styles.hit} r={13} />
            {selection.has(s.id) ? <circle className={styles.ring} r={r + 4} /> : null}
            {s.kind === "choice" ? <path className={styles.mark} d={`M0 ${-r * 1.2}L${r * 1.2} 0L0 ${r * 1.2}L${-r * 1.2} 0Z`} /> : <circle className={styles.mark} r={r} strokeDasharray={s.state === "possible" ? `0 ${3.2}` : undefined} />}
            {s.kind === "anchor" ? <text x={side ? 0 : 12} y={side === "above" ? -14 : side ? 26 : 5} fontSize={16} textAnchor={side ? "middle" : undefined}>{s.title.length > 34 ? `${s.title.slice(0, 32)}…` : s.title}</text> : null}
            {named ? <text className={styles.crossing} y={23} fontSize={14} textAnchor="middle" style={{ "--room": Math.min(99, room.get(s.id) ?? 99).toFixed(2) } as CSSProperties}>{s.title.length > 26 ? `${s.title.slice(0, 24)}…` : s.title}</text> : null}
            </g>
          </g>
        );
      })}
    </svg>
  );
});

/** The colour each line takes from its thread. */
export function linkTints({ story }: Pick<StoryDoc, "story">): Map<string, string> {
  const byId = new Map(story.scenes.map(s => [s.id, s])), colours = new Map(story.threads.map(t => [t.id, paint(t.colour)])), into = new Map<string, typeof story.links[number][]>();
  for (const l of story.links) { const all = into.get(l.to); if (all) all.push(l); else into.set(l.to, [l]); }
  return new Map(story.links.flatMap(l => { const tint = colours.get(linkThread({ scenes: story.scenes, links: into.get(l.to) ?? [] }, l, byId) ?? ""); return tint ? [[l.id, tint] as const] : []; }));
}

const W = 284, H = 82, PAD = 12;

/** The story's own lines and scenes, which stay put while the frame travels over them. */
const MapStory = memo(function MapStory({ doc, spots, X, Y }: { doc: StoryDoc; spots: ReadonlyMap<string, Point>; X: (x: number) => number; Y: (y: number) => number }) {
  const tints = linkTints(doc), states = new Map(doc.story.scenes.map(s => [s.id, s.state])), colour = new Map(doc.story.threads.map(t => [t.id, paint(t.colour)]));
  return <>
    <g fill="none" strokeWidth="1.2">
      {doc.story.links.map(l => {
        const a = spots.get(l.from), b = spots.get(l.to);
        if (!a || !b) return null;
        const [p, q, r, s] = curveBetween({ x: X(a.x), y: Y(a.y) }, { x: X(b.x), y: Y(b.y) }), pull = Math.abs(s.x - p.x) / 2;
        return <path key={l.id} d={`M${p.x} ${p.y}C${p.x + pull} ${q.y} ${s.x - pull} ${r.y} ${s.x} ${s.y}`} stroke={tints.get(l.id) ?? "var(--ink-faint)"} strokeWidth={l.standing === "essential" || states.get(l.from) === "happened" && states.get(l.to) === "happened" ? 2 : undefined} />;
      })}
    </g>
    {spots.size < 400 ? doc.story.scenes.map(s => { const p = spots.get(s.id); return p ? <circle key={s.id} cx={X(p.x)} cy={Y(p.y)} r="1.6" fill={colour.get(s.thread ?? "") ?? "var(--ink-quiet)"} /> : null; }) : null}
  </>;
});

/** The whole story in miniature. Drag the frame to travel along it. */
export const StoryMap = memo(function StoryMap({ doc, spots, view, now, onTravel }: { doc: StoryDoc; spots: ReadonlyMap<string, Point>; view: Rect; now?: number; onTravel: (to: Point) => void }) {
  const grip = useRef<{ dx: number; dy: number } | null>(null);
  const { left, top, right, kx, ky, X, Y } = useMemo(() => {
    const xs = [...spots.values()].map(p => p.x), ys = [...spots.values()].map(p => p.y);
    const span = (all: number[], least: number): [number, number] => { const a = Math.min(...all), b = Math.max(...all), more = Math.max(0, least - (b - a)) / 2; return [a - more, b + more]; };
    const [left, right] = span(xs, 1200), [top, bottom] = span(ys, 600), kx = (W - PAD * 2) / (right - left), ky = (H - PAD * 2) / (bottom - top);
    return { left, top, right, kx, ky, X: (x: number) => PAD + (x - left) * kx, Y: (y: number) => PAD + (y - top) * ky };
  }, [spots]);
  if (!spots.size) return null;
  const within = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
  const x0 = within(X(view.x), 2, W - 12), x1 = within(X(view.x + view.width), x0 + 10, W - 2), y0 = within(Y(view.y), 2, H - 12), y1 = within(Y(view.y + view.height), y0 + 10, H - 2);
  const world = (event: React.PointerEvent<SVGSVGElement>): Point => { const r = event.currentTarget.getBoundingClientRect(); return { x: left + (((event.clientX - r.left) / r.width) * W - PAD) / kx, y: top + (((event.clientY - r.top) / r.height) * H - PAD) / ky }; };
  const middle = { x: view.x + view.width / 2, y: view.y + view.height / 2 };
  return (
    <div className={styles.map}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="slider" tabIndex={0} aria-label="Story map" aria-valuemin={0} aria-valuemax={100} aria-valuenow={within(Math.round((100 * (middle.x - left)) / (right - left)), 0, 100)}
        onPointerDown={event => {
          const at = world(event), inside = Math.abs(at.x - middle.x) < view.width / 2 && Math.abs(at.y - middle.y) < view.height / 2;
          grip.current = inside ? { dx: middle.x - at.x, dy: middle.y - at.y } : { dx: 0, dy: 0 };
          event.currentTarget.setPointerCapture(event.pointerId);
          if (!inside) onTravel(at);
        }}
        onPointerMove={event => { if (grip.current) { const at = world(event); onTravel({ x: at.x + grip.current.dx, y: at.y + grip.current.dy }); } }}
        onPointerUp={() => { grip.current = null; }} onPointerCancel={() => { grip.current = null; }}
        onKeyDown={event => {
          const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
          if (step) { event.preventDefault(); event.stopPropagation(); onTravel({ x: middle.x + step[0]! * view.width * 0.25, y: middle.y + step[1]! * view.height * 0.25 }); }
        }}>
        <MapStory doc={doc} spots={spots} X={X} Y={Y} />
        {now !== undefined ? <path d={`M${X(now)} 6V${H - 6}`} stroke="var(--ink)" strokeWidth="1" strokeDasharray="1.5 3" /> : null}
        <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} rx="6" fill="color-mix(in srgb, var(--ink) 4%, transparent)" stroke="var(--ink)" strokeWidth="1.1" />
      </svg>
    </div>
  );
});

/** Resting on a point for a moment brings its card up to read. */
export function useRest(wait = 320) {
  const [resting, setResting] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [rest] = useState(() => (id: string | null) => { clearTimeout(timer.current); if (id) timer.current = setTimeout(() => setResting(id), wait); else setResting(null); });
  return [resting, rest] as const;
}

export const viewRect = (v: Viewport, size: Size, margin = 0): Rect => ({ x: (-v.x - margin) / v.scale, y: (-v.y - margin) / v.scale, width: (size.width + 2 * margin) / v.scale, height: (size.height + 2 * margin) / v.scale });
