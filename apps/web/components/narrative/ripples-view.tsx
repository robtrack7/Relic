"use client";

import { useMemo, useState, type KeyboardEvent, type MouseEvent } from "react";

import type { Saga } from "@/lib/narrative/model";
import { layoutRipples, pillWidth, wakeOf } from "@/lib/narrative/ripples-layout";
import { HeaderSpan, NarrativeTitle, ReadingKey } from "./narrative-chrome";
import { useStageSize } from "./narrative-shared";
import type { NarrativeTarget } from "./quick-add";
import styles from "./narrative.module.css";
import ripple from "./ripples.module.css";

/**
 * Ripples: what could follow, and why (Figma page 04 §J–L, "Wake & Field").
 * Only Now is solid; every implication is dotted. Refocusing is a camera move
 * along the edge; the wake always leads back to Now.
 */
export function RipplesView({ saga, onCarry, onMenu, onAddFrom }: {
  saga: Saga; onCarry?: (possibilityId: string) => void;
  /** Opens quick-add for a consequence that follows this one. */
  onAddFrom?: (possibilityId: string, point: { x: number; y: number }) => void;
  onMenu?: (point: { x: number; y: number }, target: NarrativeTarget) => void;
}) {
  const [stage, size] = useStageSize();
  const [focus, setFocus] = useState("now");
  const [pressure, setPressure] = useState<string | null>(null);
  // Now sits at the field's mid-height with its label to the left. Where that would
  // fall beside the navigation rail (top 158, 296 tall), the field steps right of it.
  const fieldHeight = Math.max(360, size.height - 236 - 200);
  const besideRail = 236 + fieldHeight / 2 < RAIL_BOTTOM + 12;
  const field = { left: besideRail ? 200 : 120, top: 236, width: Math.max(700, size.width - (besideRail ? 300 : 220)), height: fieldHeight };
  const layout = useMemo(() => layoutRipples(saga, field, { focus }), [saga, focus, field.left, field.top, field.width, field.height]);
  const focused = focus === "now" ? null : saga.possibilities.find(possibility => possibility.id === focus) ?? null;
  const driven = pressure ? new Set(saga.possibilities.filter(possibility => possibility.pressureIds?.includes(pressure)).map(possibility => possibility.id)) : null;
  const stepBack = () => { const route = wakeOf(saga, focus); setFocus(route.length > 1 ? route[route.length - 2]! : "now"); };
  const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape" && focus !== "now") { event.preventDefault(); stepBack(); } };
  const onContextMenu = (event: MouseEvent) => {
    if (!onMenu) return;
    event.preventDefault();
    const hit = (event.target as Element).closest<HTMLElement>("[data-possibility-id],[data-pressure-id]");
    const point = { x: event.clientX, y: event.clientY };
    if (hit?.dataset.possibilityId) onMenu(point, { kind: "possibility", id: hit.dataset.possibilityId });
    else if (hit?.dataset.pressureId) onMenu(point, { kind: "pressure", id: hit.dataset.pressureId });
    else onMenu(point, { kind: "space" });
  };
  const pressureWidth = Math.min(240, (size.width - 400) / Math.max(1, saga.pressures.length) - 20);

  return <div ref={stage} className={styles.stage} onKeyDown={onKeyDown} onContextMenu={onContextMenu} data-view="ripples">
    <NarrativeTitle title="Ripples" context={`${saga.worldName} · what could follow`} />
    <span className={styles.regionLabel} style={{ left: 320, top: 70 }}>Pressures</span>
    {saga.pressures.map((front, index) => {
      const count = saga.possibilities.filter(possibility => possibility.pressureIds?.includes(front.id)).length;
      return <HeaderSpan key={front.id} x={320 + index * (pressureWidth + 20)} width={pressureWidth} accent={pressure === front.id}
        heading={<button type="button" data-pressure-id={front.id} className={ripple.pressureButton} aria-pressed={pressure === front.id}
          onMouseEnter={() => setPressure(front.id)} onMouseLeave={() => setPressure(null)} onFocus={() => setPressure(front.id)} onBlur={() => setPressure(null)}>{front.name}</button>}
        meta={<span className={styles.spanMeta} data-plain><Pips progress={front.progress} of={front.of} accent={pressure === front.id} />{front.aim}</span>}>
        {pressure === front.id ? <span className={ripple.drives}>Hover · drives {count} {count === 1 ? "possibility" : "possibilities"} below</span> : null}
      </HeaderSpan>;
    })}
    <div className={styles.controls}>
      {focused ? <button type="button" className={ripple.back} onClick={stepBack}>← {wakeOf(saga, focus).length > 1 ? "Back" : "Now"}</button> : <span className={ripple.fromNow}>From Now</span>}
      <span className={styles.controlsNote}>Orders are steps of implication — not time, likelihood or certainty</span>
    </div>

    <svg className={`${styles.plot} ${ripple.plot}`} aria-hidden="true">
      {layout.contours.filter(contour => layout.nodes.some(node => node.order === contour.order)).map(contour => <path key={contour.order} className={ripple.contour} d={contour.d} />)}
      {layout.wakePath ? <path className={ripple.wake} d={layout.wakePath} /> : null}
      {layout.edges.map(edge => <path key={`${edge.from}-${edge.to}`} className={ripple.edge}
        data-receded={driven && !(driven.has(edge.to)) || undefined} d={edge.d} />)}
      {layout.exclusions.map(exclusion => <g key={`${exclusion.a}-${exclusion.b}`}>
        <path className={ripple.excludes} d={exclusion.d} />
        <text className={ripple.excludesLabel} x={exclusion.label.x} y={exclusion.label.y} dominantBaseline="central">EXCLUDES</text>
      </g>)}
      {layout.edges.filter(edge => edge.assumption).map(edge => <text key={`if-${edge.from}-${edge.to}`} className={ripple.assumption} x={edge.mid.x} y={edge.mid.y - 10} textAnchor="middle">{edge.assumption}</text>)}
    </svg>

    {layout.contours.filter(contour => layout.nodes.some(node => node.order === contour.order)).map((contour, index) => <span key={contour.order} className={ripple.orderLabel} style={{ left: contour.label.x, top: contour.label.y }}>
      <b>{ordinal(contour.order)}</b>{index === 0 ? (focused ? "what this would set off" : "direct responses") : "and what those would set off"}
    </span>)}

    {layout.wake.map(stone => <button key={stone.id} type="button" className={ripple.stone} data-now={stone.now || undefined} style={{ left: stone.x, top: stone.y }}
      onClick={() => setFocus(stone.id)} aria-label={`Step back to ${stone.title}`}><span aria-hidden="true" /><em>{stone.title}</em></button>)}

    <div className={ripple.origin} data-now={!focused || undefined} style={{ left: layout.origin.x, top: layout.origin.y }}>
      <span className={ripple.originStone} aria-hidden="true" />
      <span className={ripple.originTitle}>{focused ? focused.title : "Now"}</span>
      {focused ? <span className={ripple.originMeta}>{ordinal(focused.order)} order</span>
        : saga.now.label && saga.now.label !== "Now" ? <span className={ripple.originMeta}>{saga.now.label}</span> : null}
      {focused ? focused.carried
        ? <span className={ripple.carried}>Carried into the Weave</span>
        : <button type="button" className={ripple.carry} onClick={() => onCarry?.(focused.id)}>Carry into the Weave</button> : null}
    </div>

    {focused && !layout.nodes.length ? <div className={ripple.emptyFocus} style={{ left: layout.origin.x + 32, top: layout.origin.y }}>
      <p>Nothing follows from this yet.</p>
      {onAddFrom && focused.id.includes("/") ? <button type="button" className={ripple.addFrom}
        onClick={event => { const box = event.currentTarget.getBoundingClientRect(); onAddFrom(focused.id, { x: box.left, y: box.bottom + 6 }); }}>
        <svg aria-hidden="true" viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M6 2v8M2 6h8" /></svg>
        Add what follows
      </button> : null}
    </div> : null}

    {layout.nodes.map(node => {
      const receded = driven && !driven.has(node.id);
      const front = node.pressureIds.map(id => saga.pressures.find(candidate => candidate.id === id)).find(candidate => candidate && candidate.id === pressure);
      return <div key={node.id} data-possibility-id={node.id} className={ripple.node} data-receded={receded || undefined} data-depth={node.depth} style={{ left: node.x - 9, top: node.y, width: pillWidth(node.title) }}>
        {front ? <span className={ripple.driver}>↳ {front.name}</span> : null}
        <button type="button" className={ripple.pill} data-question={node.question || undefined} data-carried={node.carried || undefined} data-driven={Boolean(front) || undefined}
          onClick={() => setFocus(node.id)} aria-description={`${ordinal(node.order)} order${node.reachedTwoWays ? ", reached two ways" : ""}${node.folded ? `, ${node.folded} deeper` : ""}. Focus to see what it sets off.`}>
          <span className={ripple.ring} data-two-ways={node.reachedTwoWays || undefined} aria-hidden="true" />
          <span>{node.title}</span>
          {node.reachedTwoWays ? <span className={ripple.routes}>2 routes</span> : null}
        </button>
        {node.folded ? <span className={ripple.folded} aria-hidden="true">+{node.folded}</span> : null}
      </div>;
    })}

    <ReadingKey items={RIPPLES_KEY} top={Math.min(size.height - 144, field.top + field.height + 40)} />
  </div>;
}

function Pips({ progress, of, accent }: { progress: number; of: number; accent: boolean }) {
  return <span className={ripple.pips} data-accent={accent || undefined} role="img" aria-label={`${progress} of ${of}`}>
    {Array.from({ length: of }, (_, index) => <i key={index} data-on={index < progress || undefined} />)}
  </span>;
}

const RAIL_BOTTOM = 158 + 296;

const ordinal = (order: number) => `${order}${order === 1 ? "st" : order === 2 ? "nd" : order === 3 ? "rd" : "th"}`;

const RIPPLES_KEY = [
  { key: "now", glyph: <svg width="10" height="10" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4.5" fill="var(--ink)" /></svg>, label: "Now · established" },
  { key: "implies", glyph: <svg width="24" height="8" viewBox="0 0 24 8"><line x1="1" x2="23" y1="4" y2="4" stroke="var(--ink-quiet)" strokeDasharray="1.5 3" strokeLinecap="round" /></svg>, label: "Implies · speculative" },
  { key: "possibility", glyph: <svg width="12" height="12" viewBox="0 0 12 12"><circle cx="6" cy="6" r="4.5" fill="none" stroke="var(--ink-quiet)" strokeDasharray="1.5 2" /></svg>, label: "Possibility" },
  { key: "two", glyph: <svg width="12" height="12" viewBox="0 0 12 12"><circle cx="6" cy="6" r="4.5" fill="none" stroke="var(--ink)" /></svg>, label: "Reached two ways" },
  { key: "if", glyph: <em style={{ fontFamily: "var(--font-reading)" }}>if …</em>, label: "Assumption" },
  { key: "excludes", glyph: <svg width="24" height="8" viewBox="0 0 24 8"><line x1="1" x2="23" y1="4" y2="4" stroke="var(--destructive)" strokeDasharray="5 3" /></svg>, label: "Cannot both happen" },
  { key: "folded", glyph: <span>+3</span>, label: "Deeper orders, folded" }
] as const;
