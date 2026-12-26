"use client";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Glyph } from "@/components/ui/glyph";
import { prefersReducedMotion } from "@/lib/motion/shared-element";
import type { EntityKind } from "@/lib/story/model";
import { fanSeats, orbitSeats, springEasing, type Orbiter, type Seat } from "@/lib/story/orbit";
import { Picture } from "./picture";
import type { DwellPhase } from "./use-dwell";
import styles from "./orbit.module.css";

/** Settled on by feel; change them here once the GM has tuned the sliders. */
export const ORBIT_TUNING = { wait: 1000, stagger: 24, travel: 680, distance: 50, bounce: 0.22 };
export type OrbitTuning = typeof ORBIT_TUNING;

const GLYPHS: Record<EntityKind, React.ReactNode> = {
  person: <><circle cx="10" cy="7" r="3" /><path d="M4.5 16.5c.7-3.2 2.8-4.5 5.5-4.5s4.8 1.3 5.5 4.5" /></>,
  place: <path d="M3.5 16.5h13M5.5 16.5V8l4.5-4 4.5 4v8.5M8.5 16.5v-4h3v4" />,
  faction: <path d="M5 17V3.5h10l-2.5 3.5 2.5 3.5H5" />,
  thing: <><path d="M10 3.5l5.5 4-2 8.5h-7l-2-8.5z" /><path d="M4.5 7.5h11" /></>,
  clue: <><circle cx="9" cy="9" r="4.5" /><path d="M12.5 12.5l4 4" /></>
};
export const KindGlyph = ({ kind }: { kind: EntityKind }) =>
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{GLYPHS[kind]}</svg>;

/** When one grows, the ones beside it give it room. */
const easeAside = (seat: Seat, pointed: Seat | undefined) => {
  if (!pointed || pointed === seat) return { x: 0, y: 0 };
  const dx = seat.x - pointed.x, dy = seat.y - pointed.y, gap = Math.hypot(dx, dy);
  return gap > 150 ? { x: 0, y: 0 } : { x: (dx / gap) * 8, y: (dy / gap) * 8 };
};

/**
 * Linked entities springing out from behind a card into an even orbit. No lines:
 * they belong because they came from it. Render it just beneath the card, inside
 * a box whose centre is the card's centre.
 *
 * Each one makes a single movement, from behind the card to its seat. Growing
 * under the pointer and making room are separate movements on the layers inside
 * it, so neither can interrupt the journey.
 */
export function Orbit({ label, entities, card, phase, tuning = ORBIT_TUNING, arrangement = "orbit", takeFocus = false, owner, held = false, onEnter, onLeave, onClose, onPick, onMore, onAdd }: {
  label: string;
  entities: readonly Orbiter[];
  card: { width: number; height: number };
  phase: DwellPhase;
  tuning?: OrbitTuning;
  arrangement?: "orbit" | "fan";
  /** Opened from the keyboard: move focus to the first entity. */
  takeFocus?: boolean;
  /** The beat these belong to, when it is a beat's fan rather than a scene's orbit. */
  owner?: string;
  /** The menu of one of them is open: that one stays grown, and nothing here lets go. */
  held?: boolean;
  onEnter: () => void;
  onLeave: () => void;
  onClose: (restoreFocus: boolean) => void;
  /** Chosen with a click or Enter. A drag is the canvas's to handle. */
  onPick?: (entity: Orbiter, at: HTMLElement) => void;
  /** What else can be done with them: the small button beside each, or a right-click. */
  onMore?: (entity: Orbiter, at: HTMLElement) => void;
  onAdd?: (at: HTMLElement) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [pointed, setPointed] = useState<number | null>(null);
  const [reduced, setReduced] = useState(false);
  const count = entities.length + (onAdd ? 1 : 0);
  const seats = useMemo(() => arrangement === "fan" ? fanSeats(count) : orbitSeats(count, card, tuning.distance), [arrangement, card, count, tuning.distance]);
  const spring = useMemo(() => springEasing(tuning.bounce), [tuning.bounce]);
  const open = phase === "open";

  useEffect(() => { setReduced(prefersReducedMotion()); if (!open) setPointed(null); }, [open]);
  useEffect(() => { if (open && takeFocus) root.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true }); }, [open, takeFocus]);

  if (phase === "rest" || count === 0) return null;

  const focusBy = (step: number) => {
    const all = [...(root.current?.querySelectorAll<HTMLButtonElement>("button[data-star]") ?? [])];
    all[(all.indexOf(document.activeElement as HTMLButtonElement) + step + all.length) % all.length]?.focus({ preventScroll: true });
  };
  const reach = tuning.distance + 34;
  const common = (seat: Seat, i: number): CSSProperties => {
    const to = open || reduced ? seat : seat.hidden, aside = easeAside(seat, pointed === null ? undefined : seats[pointed]);
    return { "--x": `${to.x}px`, "--y": `${to.y}px`, "--ax": `${aside.x}px`, "--ay": `${aside.y}px`, "--delay": `${i * tuning.stagger}ms` } as CSSProperties;
  };

  return (
    <div ref={root} className={styles.orbit} data-orbit data-phase={phase} data-arrangement={arrangement} data-reduced={reduced || undefined}
      role="group" aria-label={label} aria-hidden={!open || undefined} style={{ "--spring": spring, "--travel": `${tuning.travel}ms` } as CSSProperties}
      onPointerEnter={onEnter} onPointerLeave={onLeave}
      onKeyDown={event => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (step) { event.preventDefault(); event.stopPropagation(); focusBy(step); }
        else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(true); }
      }}
      onBlur={event => { if (!held && !event.currentTarget.contains(event.relatedTarget)) setPointed(null); }}>
      {/* One sheet of paper over everything else, so a busy canvas costs no more to quieten than an empty one. */}
      <div className={styles.veil} aria-hidden="true" />
      {/* Keeps the way from the card to an entity unbroken. */}
      <div className={styles.reach} aria-hidden="true" onPointerDown={event => { event.stopPropagation(); onClose(false); }}
        style={arrangement === "fan" ? { width: 260, height: 150, transform: "translate(-50%, 0)" } : { width: card.width + 2 * reach, height: card.height + 2 * reach }} />
      {entities.map((entity, i) => {
        const seat = seats[i];
        if (!seat) return null;
        const on = pointed === i;
        return (
          <div key={entity.id} className={styles.star} style={common(seat, i)} data-side={seat.side} data-on={on || undefined} data-receded={(pointed !== null && !on) || undefined}
            onPointerEnter={() => open && !held && setPointed(i)} onPointerLeave={() => { if (!held) setPointed(now => now === i ? null : now); }} onFocus={() => setPointed(i)}
            onContextMenu={onMore ? event => { event.preventDefault(); event.stopPropagation(); onMore(entity, event.currentTarget); } : undefined}>
            <div className={styles.seat}>
              <button type="button" className={styles.who} data-star data-entity={entity.members ? undefined : entity.id} data-beat-owner={owner}
                tabIndex={open ? 0 : -1} aria-label={entity.part ? `${entity.name}. ${entity.part}` : entity.name}
                onClick={event => { setPointed(i); onPick?.(entity, event.currentTarget); }}>
                <span className={styles.disc} data-person={entity.kind === "person" || undefined}>
                  {entity.image ? <Picture src={entity.image} width={64} /> : entity.mark ? <b className={styles.mark}>{entity.mark}</b> : entity.glyph ? <Glyph name={entity.glyph} size={28} /> : <KindGlyph kind={entity.kind} />}
                </span>
                <span className={styles.words} aria-hidden="true">
                  <span className={styles.name}>{entity.name}</span>{" "}
                  {entity.part ? <span className={styles.part}>{entity.part}</span> : null}
                </span>
              </button>
              {onMore && on && !entity.members ? <button type="button" className={styles.more} aria-label={`More about ${entity.name}`} title="More" tabIndex={open ? 0 : -1}
                onPointerDown={event => event.stopPropagation()} onClick={event => onMore(entity, event.currentTarget)}>
                <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><circle cx="4.5" cy="10" r="1.5" /><circle cx="10" cy="10" r="1.5" /><circle cx="15.5" cy="10" r="1.5" /></svg>
              </button> : null}
            </div>
          </div>
        );
      })}
      {onAdd && seats[count - 1] ? (
        <button type="button" data-star className={`${styles.star} ${styles.add}`} style={common(seats[count - 1] as Seat, count - 1)} tabIndex={open ? 0 : -1} aria-label="Link a card"
          onPointerDown={event => event.stopPropagation()} onClick={event => onAdd(event.currentTarget)} onFocus={() => setPointed(null)}>
          <span className={styles.seat}><span className={styles.disc}><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true"><path d="M10 5v10M5 10h10" /></svg></span></span>
        </button>
      ) : null}
    </div>
  );
}
