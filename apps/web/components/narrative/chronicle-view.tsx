"use client";

import { useEffect, useMemo, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";

import { layoutChronicle, type ChronicleClock } from "@/lib/narrative/chronicle-layout";
import type { Saga, StoryBeat } from "@/lib/narrative/model";
import { HeaderSpan, NarrativeTitle, ReadingKey, Segmented, StemLabel } from "./narrative-chrome";
import { BeatEntry, useStageSize } from "./narrative-shared";
import type { NarrativeTarget } from "./quick-add";
import styles from "./narrative.module.css";

const CLOCKS = [{ id: "story", label: "Story order" }, { id: "played", label: "As played" }] as const;

/**
 * The Chronicle: the record (Figma page 04 §F–I). Read-first; it answers
 * "when did it happen, and what was true then?" on two clocks, and lets the
 * GM stand at any past position. Threads and Beats are made in the Weave.
 */
export function ChronicleView({ saga, onOpenInWeave, onPick, onEdit, editable, onMenu }: {
  saga: Saga; onPick?: (id: string) => void; onOpenInWeave?: (beatId: string) => void;
  onEdit?: (id: string) => void; editable?: (id: string) => boolean;
  onMenu?: (point: { x: number; y: number }, target: NarrativeTarget) => void;
}) {
  const [stage, size] = useStageSize();
  const [clock, setClock] = useState<ChronicleClock>("story");
  const [asOf, setAsOf] = useState<number | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const box = { left: 104, right: Math.max(640, size.width - 80), top: 226, bottom: Math.max(420, size.height - 200) };
  const layout = useMemo(() => layoutChronicle(saga, box, { clock, asOf }), [saga, clock, asOf, box.left, box.right, box.top, box.bottom]);
  // History and plans can cover the same slots. Only align headings to the
  // plot when every interval has room for its own label.
  const arcs = [...layout.arcs].sort((a, b) => a.x - b.x);
  const compact = arcs.some((arc, i) => arc.x < 330 || arc.width < 130 ||
    arc.x + arc.width > size.width - 16 ||
    (i > 0 && arcs[i - 1]!.x + arcs[i - 1]!.width > arc.x));
  const beat = selected ? saga.beats.find(candidate => candidate.id === selected) ?? null : null;
  const slots = layout.slots.filter(slot => slot.order <= saga.now.order);

  useEffect(() => { if (selected && !layout.marks.some(mark => mark.beatId === selected)) setSelected(null); }, [layout, selected]);

  const stepAsOf = (direction: -1 | 1) => {
    const current = asOf ?? saga.now.order;
    const index = slots.findIndex(slot => slot.order === current);
    const next = slots[Math.max(0, Math.min(slots.length - 1, (index === -1 ? slots.length - 1 : index) + direction))];
    if (!next) return;
    setAsOf(next.order >= saga.now.order ? null : next.order);
  };
  const dragCursor = (event: PointerEvent<HTMLButtonElement>) => {
    const host = stage.current;
    if (!host) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const move = (clientX: number) => {
      const x = clientX - host.getBoundingClientRect().left;
      const nearest = slots.reduce((best, slot) => Math.abs(slot.x - x) < Math.abs(best.x - x) ? slot : best, slots[slots.length - 1]!);
      setAsOf(nearest.order >= saga.now.order ? null : nearest.order);
    };
    const onMove = (moveEvent: globalThis.PointerEvent) => move(moveEvent.clientX);
    const onUp = () => { window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp); };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") { if (selected) setSelected(null); else setAsOf(null); }
  };

  const members = new Set(beat ? clock === "story" ? beat.threadIds : [`S${beat.session}`] : []);
  const byBeat = new Map<string, typeof layout.marks[number][]>();
  for (const mark of layout.marks) byBeat.set(mark.beatId, [...(byBeat.get(mark.beatId) ?? []), mark]);
  const veil = asOf !== null ? layout.now.x : null;
  const onContextMenu = (event: MouseEvent) => {
    if (!onMenu) return;
    event.preventDefault();
    const hit = (event.target as Element).closest<HTMLElement | SVGElement>("[data-beat-id],[data-thread-id]");
    if (hit?.dataset.beatId) { setSelected(hit.dataset.beatId); onMenu({ x: event.clientX, y: event.clientY }, { kind: "beat", id: hit.dataset.beatId }); return; }
    const host = stage.current?.getBoundingClientRect();
    const x = event.clientX - (host?.left ?? 0) + (stage.current?.scrollLeft ?? 0);
    const nearest = layout.slots.reduce<typeof layout.slots[number] | null>((best, slot) => !best || Math.abs(slot.x - x) < Math.abs(best.x - x) ? slot : best, null);
    const order = nearest ? nearest.order + (x > nearest.x + 20 ? 1 : 0) : undefined;
    const threadId = clock === "story" ? hit?.dataset.threadId : undefined;
    onMenu({ x: event.clientX, y: event.clientY }, threadId ? { kind: "thread", id: threadId, order } : { kind: "space", order });
  };

  return <div ref={stage} className={styles.stage} onKeyDown={onKeyDown} onContextMenu={onContextMenu} data-view="chronicle">
    <NarrativeTitle title="The Chronicle" context={`${saga.worldName} · ${clock === "story" ? "in story order" : "as played"}`} />
    <div role="group" aria-label="Story arcs" className={compact ? styles.arcStrip : undefined} tabIndex={compact ? 0 : undefined}>
      {arcs.map(arc => <HeaderSpan key={arc.id} x={arc.x} width={arc.width} ahead={arc.ahead}
      heading={arc.numeral ? <><b>{arc.numeral}</b>{arc.name}</> : arc.name} meta={arc.span} />)}
    </div>
    <div className={styles.controls}>
      <Segmented label="Chronicle clock" value={clock} options={CLOCKS} onChange={value => { setClock(value); setSelected(null); }} />
      <span className={styles.controlsNote}>{clock === "story" ? "One slot per story anchor · ordinal, not calendar time" : "Sessions in rows on the same axis · a beat told late sits left of where the table had reached"}</span>
    </div>
    <span className={styles.regionLabel} style={{ left: layout.now.x - 70, top: 214 }}>Settled</span>
    <span className={styles.regionLabel} style={{ left: layout.now.x + 14, top: 214 }}>Planned · Possible</span>

    <svg className={styles.plot} role="group" aria-label={`Chronicle of ${saga.worldName}`}>
      <defs>
        <mask id="chronicle-gaps" maskUnits="userSpaceOnUse" x={0} y={0} width={size.width} height={size.height}>
          <rect x={0} y={0} width={size.width} height={size.height} fill="white" />
          {layout.ties.flatMap(tie => tie.gaps.map(y => <rect key={`${tie.beatId}-${y}`} x={tie.x - 3} y={y - 2.5} width={6} height={5} fill="black" />))}
        </mask>
      </defs>
      <g mask="url(#chronicle-gaps)">
        {layout.rows.map(row => <g key={row.id} data-thread-id={row.id} className={beat && !members.has(row.id) ? styles.receded : undefined}>
          <text className={styles.rowName} data-quiet={row.quiet || undefined} data-selected={members.has(row.id) || undefined} x={layout.plotLeft - 40} y={row.y} textAnchor="end" dominantBaseline="central"><title>{row.name}</title>{row.name.length > 22 ? row.name.slice(0,21) + "…" : row.name}</text>
          <line className={styles.rowTick} x1={layout.plotLeft - 32} x2={layout.plotLeft - 18} y1={row.y} y2={row.y} />
          {layout.breakX !== null ? <line className={styles.guide} x1={layout.plotLeft} x2={layout.breakX - 18} y1={row.y} y2={row.y} /> : null}
          <line className={styles.guide} x1={(layout.breakX ?? layout.plotLeft) + 8} x2={layout.plotRight} y1={row.y} y2={row.y} />
          {layout.breakX !== null ? <path className={styles.breakMark} d={`M${layout.breakX - 11} ${row.y + 5}l4 -10M${layout.breakX - 3} ${row.y + 5}l4 -10`} /> : null}
          {row.segments.map(segment => <line key={segment.tone} className={styles.line} data-tone={segment.tone} x1={segment.x1} x2={segment.x2} y1={row.y} y2={row.y} />)}
          {row.endX !== null ? <line className={styles.endTick} x1={row.endX} x2={row.endX} y1={row.y - 5} y2={row.y + 5} /> : null}
        </g>)}
      </g>

      {layout.toldLate.map(late => <g key={late.beatId} aria-hidden="true">
        <line className={styles.toldLate} x1={late.from} x2={late.to + 10} y1={late.y - 12} y2={late.y - 12} />
        <path className={styles.toldLateHead} d={`M${late.to + 16} ${late.y - 16}l-5 4 5 4`} />
      </g>)}

      {[...byBeat.entries()].map(([beatId, marks]) => {
        const tie = layout.ties.find(candidate => candidate.beatId === beatId);
        const story = saga.beats.find(candidate => candidate.id === beatId)!;
        const isSelected = selected === beatId;
        return <g key={beatId} className={`${styles.mark} ${beat && !isSelected ? styles.receded : ""}`} data-tone={marks[0]!.tone} data-told-late={marks[0]!.toldLate || undefined} data-selected={isSelected || undefined}
          role="button" tabIndex={0} aria-pressed={isSelected} aria-label={beatAccessibleName(story, saga)} data-beat-id={beatId}
          onDoubleClick={onEdit && editable?.(beatId) ? () => onEdit(beatId) : undefined}
          onClick={() => {setSelected(isSelected ? null : beatId);onPick?.(beatId);}}
          onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onPick?.(beatId); setSelected(isSelected ? null : beatId); } }}>
          {tie ? <line className={styles.tie} data-tone={tie.tone} data-selected={isSelected || undefined} x1={tie.x + 0.5} x2={tie.x + 0.5} y1={tie.y1} y2={tie.y2} /> : null}
          {marks.map(mark => <g key={mark.rowId}>
            <circle className={styles.hitArea} cx={mark.x} cy={mark.y} r={12} />
            <circle cx={mark.x} cy={mark.y} r={mark.size / 2 - (mark.tone === "settled" ? 0 : 0.75)} />
            {mark.tone === "pending" ? <circle cx={mark.x} cy={mark.y} r={mark.size / 8} /> : null}
          </g>)}
        </g>;
      })}

      {layout.labels.map(label => <g key={label.beatId} className={beat && selected !== label.beatId ? styles.receded : undefined} aria-hidden="true">
        <line className={styles.stem} x1={byBeat.get(label.beatId)?.[0]?.x ?? label.x} x2={byBeat.get(label.beatId)?.[0]?.x ?? label.x} y1={label.stem[0]} y2={label.stem[1]} />
        <StemLabel x={label.x} y={label.y} width={label.width} text={label.text} tone={label.tone} selected={selected === label.beatId} />
      </g>)}

      {veil !== null ? <rect className={styles.veil} x={veil} y={layout.top} width={Math.max(0, layout.plotRight - veil + 40)} height={layout.bottom - layout.top} /> : null}
      <line className={styles.frontier} x1={layout.now.x} x2={layout.now.x} y1={layout.top - 6} y2={layout.bottom + 8} />
    </svg>

    <button type="button" className={styles.nowPill} data-as-of={asOf !== null || undefined} style={{ left: layout.now.x, top: layout.bottom + 10 }}
      aria-label={`${layout.now.label}. Drag or use the arrow keys to stand at another position.`}
      onPointerDown={dragCursor}
      onKeyDown={event => { if (event.key === "ArrowLeft") { event.preventDefault(); stepAsOf(-1); } else if (event.key === "ArrowRight") { event.preventDefault(); stepAsOf(1); } }}>
      {layout.now.label}
    </button>
    {asOf !== null ? <button type="button" className={styles.returnNow} style={{ left: layout.now.x, top: layout.bottom + 40 }} onClick={() => setAsOf(null)}>Return to Now</button> : null}

    <ReadingKey items={CHRONICLE_KEY} top={Math.min(size.height - 144, layout.bottom + 74)} />
    {saga.source === "world" && size.height - layout.bottom > 275 && <section className={styles.eventIndex}
      aria-label="Story events" style={{top: layout.bottom + 145}}>
      {saga.beats.filter(item => item.state !== "set-aside" && (asOf === null || item.order <= asOf))
        .sort((a,b) => (clock === "played" ? (b.session ?? 0) - (a.session ?? 0) : 0) || b.order - a.order)
        .map(item => <button type="button" key={item.id} data-beat-id={item.id} onClick={() => {setSelected(item.id);onPick?.(item.id);}}>
          <small>{item.state} · {item.session ? "Session " + item.session + " · " : ""}Position {item.order}</small>
          <span>{item.title}</span>
        </button>)}
    </section>}
    {beat ? <BeatEntry saga={saga} beat={beat} onClose={() => setSelected(null)} onOpenInWeave={onOpenInWeave} onEdit={onEdit && editable?.(beat.id) ? onEdit : undefined} /> : null}
  </div>;
}

export function beatAccessibleName(beat: StoryBeat, saga: Saga) {
  const threads = beat.threadIds.map(id => saga.threads.find(thread => thread.id === id)?.name).filter(Boolean);
  const state = beat.state === "established" ? "settled" : beat.state;
  return `${beat.title} · ${state}${threads.length > 1 ? ` · shared by ${threads.join(", ")}` : threads[0] ? ` · ${threads[0]}` : ""}`;
}

const dot = (r: number, tone: "settled" | "planned" | "possible" | "pending") => <svg width="16" height="16" viewBox="0 0 16 16">
  <circle cx="8" cy="8" r={r} fill={tone === "settled" ? "var(--ink)" : "var(--paper)"} stroke={tone === "settled" ? "none" : tone === "possible" ? "var(--workflow-accent)" : tone === "pending" ? "var(--ink-quiet)" : "var(--ink)"} strokeWidth="1.5" strokeDasharray={tone === "pending" ? "2 2" : undefined} />
</svg>;

const CHRONICLE_KEY = [
  { key: "minor", glyph: dot(4, "settled"), label: "Minor" },
  { key: "turning", glyph: dot(6, "settled"), label: "Turning" },
  { key: "pivotal", glyph: dot(8, "settled"), label: "Pivotal" },
  { key: "planned", glyph: dot(5.25, "planned"), label: "Planned" },
  { key: "possible", glyph: dot(5.25, "possible"), label: "Possible" },
  { key: "pending", glyph: dot(5.25, "pending"), label: "Pending" },
  { key: "shared", glyph: <svg width="12" height="26" viewBox="0 0 12 26"><line x1="6" x2="6" y1="4" y2="22" stroke="var(--ink)" /><circle cx="6" cy="4" r="4" fill="var(--ink)" /><circle cx="6" cy="22" r="4" fill="var(--ink)" /></svg>, label: "Shared Event" },
  { key: "break", glyph: <svg width="16" height="12" viewBox="0 0 16 12"><path d="M3 11l4-10M9 11l4-10" stroke="var(--ink-quiet)" strokeWidth="1.25" fill="none" /></svg>, label: "Unplayed history, compressed" }
] as const;
