"use client";

import { useMemo, useState, type KeyboardEvent, type MouseEvent } from "react";

import type { Saga } from "@/lib/narrative/model";
import { layoutWeave, type WeaveNode } from "@/lib/narrative/weave-layout";
import { HeaderSpan, NarrativeTitle, ReadingKey, StemLabel } from "./narrative-chrome";
import { BeatEntry, useStageSize } from "./narrative-shared";
import type { NarrativeTarget } from "./quick-add";
import styles from "./narrative.module.css";

/**
 * The Weave: how Threads braid and meet (Figma page 04 §A–E). Each Thread
 * rests on its lane; it bends only to meet others at a shared Event.
 */
function laneLabel(name: string) { return name.length > 22 ? name.slice(0,21) + "…" : name; }

type Point = { x: number; y: number };
export function WeaveView({ saga, onPick, onEdit, editable, onMenu, onCreate }: {
  saga: Saga; onPick?: (id: string) => void; onEdit?: (id: string) => void; editable?: (id: string) => boolean;
  onMenu?: (point: Point, target: NarrativeTarget) => void;
  /** Double-click on open space: a beat at that position, on the lane under the pointer. */
  onCreate?: (point: Point, at: { order?: number; threadId?: string }) => void;
}) {
  const [stage, size] = useStageSize();
  const [thread, setThread] = useState<string | null>(null);
  const [node, setNode] = useState<string | null>(null);
  const box = { left: 104, right: Math.max(640, size.width - 80), top: 220, bottom: Math.max(420, size.height - 210) };
  const layout = useMemo(() => layoutWeave(saga, box), [saga, box.left, box.right, box.top, box.bottom]);
  const selectedNode = node ? layout.nodes.find(candidate => candidate.id === node) ?? null : null;
  const beat = selectedNode ? saga.beats.find(candidate => candidate.id === selectedNode.beatIds[0]) ?? null : null;
  const focusThreads = new Set(thread ? [thread] : selectedNode ? selectedNode.threadIds : []);
  const focused = focusThreads.size > 0;
  const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") { setThread(null); setNode(null); } };
  const clipRight = Math.max(layout.plotRight, size.width) + 80;
  // Story position and lane under a point, for right-click and double-click on open space.
  const columns = useMemo(() => [...new Map(layout.nodes.map(n => {
    const beat = saga.beats.find(b => b.id === n.beatIds[0]);
    const order = beat?.order ?? Number(n.id.split("@")[1] ?? 0);
    return [n.x, order] as const;
  })).entries()].sort((a, b) => a[0] - b[0]), [layout, saga]);
  const locate = (event: MouseEvent): { order?: number; threadId?: string } => {
    const host = stage.current?.getBoundingClientRect();
    if (!host) return {};
    const x = event.clientX - host.left + (stage.current?.scrollLeft ?? 0), y = event.clientY - host.top + (stage.current?.scrollTop ?? 0);
    const lane = layout.threads.reduce<{ id: string; d: number } | null>((best, t) => {
      const d = Math.abs(t.laneY - y);
      return d < 26 && (!best || d < best.d) ? { id: t.id, d } : best;
    }, null);
    const last = columns[columns.length - 1];
    const nearest = columns.reduce<readonly [number, number] | null>((best, c) => !best || Math.abs(c[0] - x) < Math.abs(best[0] - x) ? c : best, null);
    const order = !nearest ? undefined : last && x > last[0] + 30 ? last[1] + 1 : nearest[1];
    return { order, threadId: lane && lane.id !== "unassigned" && lane.id !== "session-log" ? lane.id : undefined };
  };
  const targetOf = (event: MouseEvent): NarrativeTarget => {
    const hit = (event.target as Element).closest<HTMLElement | SVGElement>("[data-beat-id],[data-thread-id]");
    if (hit?.dataset.beatId) return { kind: "beat", id: hit.dataset.beatId };
    const at = locate(event);
    if (hit?.dataset.threadId) return { kind: "thread", id: hit.dataset.threadId, order: at.order };
    return { kind: "space", ...at };
  };
  const onContextMenu = (event: MouseEvent) => {
    if (!onMenu || (event.target as Element).closest("input,textarea,select,[contenteditable]")) return;
    event.preventDefault();
    const target = targetOf(event);
    if (target.kind === "beat") { const n = layout.nodes.find(c => c.beatIds[0] === target.id); if (n) setNode(n.id); }
    onMenu({ x: event.clientX, y: event.clientY }, target);
  };
  const onDoubleClick = (event: MouseEvent) => {
    if (!onCreate || (event.target as Element).closest("[data-beat-id],button,a,[role=button]")) return;
    onCreate({ x: event.clientX, y: event.clientY }, locate(event));
  };

  return <div ref={stage} className={styles.stage} onKeyDown={onKeyDown} onContextMenu={onContextMenu} onDoubleClick={onDoubleClick} data-view="weave">
    <NarrativeTitle title="The Weave" context={`${saga.worldName} · Threads in story order`} />
    {layout.arcs.map(arc => <HeaderSpan key={arc.id} x={arc.x} width={arc.width} ahead={arc.ahead} heading={<><b>{arc.numeral}</b>{arc.name}</>} meta={arc.span} />)}
    {layout.nowX - layout.plotLeft > 130 ? <span className={styles.regionLabel} style={{ left: layout.nowX - 110, top: 168 }}>Established</span> : null}
    <span className={styles.regionLabel} style={{ left: layout.nowX + 16, top: 168 }}>Planned · Possible</span>

    <svg className={styles.plot} role="group" aria-label={`Weave of ${saga.worldName}`}>
      <defs>
        <clipPath id="weave-past"><rect x={0} y={0} width={layout.nowX} height={size.height} /></clipPath>
        <clipPath id="weave-future"><rect x={layout.nowX} y={0} width={clipRight} height={size.height} /></clipPath>
      </defs>
      {layout.threads.map(lane => <g key={lane.id} data-thread-id={lane.id}><title>{lane.name}</title>
        <line className={styles.guide} x1={layout.plotLeft} x2={layout.plotRight} y1={lane.laneY} y2={lane.laneY} />
        <line className={styles.rowTick} x1={layout.plotLeft - 22} x2={layout.plotLeft - 8} y1={lane.laneY} y2={lane.laneY} />
        <text className={styles.rowName} data-quiet={lane.dormant || undefined} data-selected={focusThreads.has(lane.id) || undefined}
          x={layout.plotLeft - 30} y={lane.laneY} textAnchor="end" dominantBaseline="central" role="button" tabIndex={0}
          aria-pressed={thread === lane.id} aria-label={`Thread: ${laneLabel(lane.name)}`} aria-description={lane.name} style={{ cursor: "pointer" }}
          onClick={() => { setNode(null); setThread(current => current === lane.id ? null : lane.id); }}
          onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setNode(null); setThread(current => current === lane.id ? null : lane.id); } }}>{laneLabel(lane.name)}</text>
      </g>)}
      {/* Upper Threads carry a paper casing where they cross another without an Event. */}
      {layout.threads.filter(lane => lane.path).map(lane => {
        const receded = focused && !focusThreads.has(lane.id);
        const selected = focusThreads.has(lane.id);
        return <g key={lane.id} data-thread-id={lane.id} className={receded ? styles.receded : undefined} onClick={() => { setNode(null); setThread(current => current === lane.id ? null : lane.id); }} style={{ cursor: "pointer" }}>
          <path d={lane.path} fill="none" stroke="var(--paper)" strokeWidth={6} clipPath="url(#weave-past)" />
          <path className={styles.line} data-tone={lane.dormant ? "dormant" : "settled"} data-selected={selected || undefined} d={lane.path} clipPath="url(#weave-past)" />
          {lane.future ? <path className={styles.line} data-tone={lane.future} data-selected={selected || undefined} d={lane.path} clipPath="url(#weave-future)" /> : null}
          <path d={lane.path} fill="none" stroke="transparent" strokeWidth={12} aria-hidden="true" />
        </g>;
      })}
      {layout.nodes.map(candidate => <WeaveNodeMark key={candidate.id} node={candidate} selected={node === candidate.id} receded={focused && !candidate.threadIds.some(id => focusThreads.has(id))}
        onSelect={() => { if(candidate.beatIds[0])onPick?.(candidate.beatIds[0]); setThread(null); setNode(current => current === candidate.id ? null : candidate.id); }}
        onOpen={onEdit && candidate.beatIds[0] && editable?.(candidate.beatIds[0]) ? () => onEdit(candidate.beatIds[0]!) : undefined} />)}
      {layout.labels.map(label => {
        const owner = layout.nodes.find(candidate => candidate.id === label.id);
        const receded = focused && !owner?.threadIds.some(id => focusThreads.has(id));
        return <g key={label.id} className={receded ? styles.receded : undefined} aria-hidden="true">
          <line className={styles.stem} x1={label.stemX} x2={label.stemX} y1={label.stem[0]} y2={label.stem[1]} />
          {label.major ? <g className={styles.stemLabel} transform={`translate(${label.x} ${label.y})`}>
            <rect x={-label.width / 2} y={-14} width={label.width} height={28} rx={14} />
            <text x={-label.width / 2 + 12} dominantBaseline="central" style={{ font: "500 17px var(--font-editorial)", fill: "var(--ink)" }}>{label.text}</text>
            <text x={label.width / 2 - 12} textAnchor="end" dominantBaseline="central" style={{ font: "600 11px var(--font-ui)", letterSpacing: ".08em", fill: "var(--workflow-ink)" }}>{`${owner?.threadIds.length ?? 0} THREADS · SHARED EVENT`}</text>
          </g> : <StemLabel x={label.x} y={label.y} width={label.width} text={label.text} tone={label.tone} selected={node === label.id} />}
        </g>;
      })}
      <line className={styles.frontier} x1={layout.nowX} x2={layout.nowX} y1={layout.top - 8} y2={layout.bottom + 10} />
    </svg>
    <span className={styles.nowPill} style={{ left: layout.nowX, top: layout.top - 34 }}>{saga.now.label==="Now"?"Now":"Now · "+saga.now.label}</span>

    <ReadingKey items={WEAVE_KEY} top={Math.min(size.height - 144, layout.bottom + 50)} />
    {beat ? <BeatEntry saga={saga} beat={{ ...beat, title: selectedNode!.title }} onClose={() => setNode(null)} onEdit={onEdit && editable?.(beat.id) ? onEdit : undefined} /> : null}
  </div>;
}

function WeaveNodeMark({ node, selected, receded, onSelect, onOpen }: { node: WeaveNode; selected: boolean; receded: boolean; onSelect: () => void; onOpen?: () => void }) {
  const tone = node.tone === "established" ? "settled" : node.tone;
  return <g className={`${styles.mark} ${receded ? styles.receded : ""}`} data-tone={tone} data-selected={selected || undefined}
    role="button" tabIndex={0} aria-pressed={selected} data-beat-id={node.beatIds[0]}
    onDoubleClick={onOpen ? event => { event.stopPropagation(); onOpen(); } : undefined}
    aria-label={`${node.kind === "event" ? "Shared Event" : node.kind === "fork" ? "Fork" : "Story Beat"}: ${node.title}`}
    onClick={event => { event.stopPropagation(); onSelect(); }}
    onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(); } }}>
    <circle className={styles.hitArea} cx={node.x} cy={node.y} r={13} />
    {node.kind === "beat" ? <circle cx={node.x} cy={node.y} r={4.5} />
      : node.kind === "fork" ? <circle cx={node.x} cy={node.y} r={7.5} style={{ fill: "var(--paper)", stroke: "var(--workflow-accent)", strokeWidth: 1.25, strokeDasharray: "2 2.5" }} />
      : <><circle cx={node.x} cy={node.y} r={8} style={{ fill: "var(--paper)", stroke: tone === "possible" ? "var(--workflow-accent)" : "var(--ink)", strokeWidth: 1.5 }} />
        <circle cx={node.x} cy={node.y} r={2.75} style={{ fill: tone === "possible" ? "var(--workflow-accent)" : "var(--ink)", stroke: "none" }} /></>}
  </g>;
}

const line = (dash?: string, stroke = "var(--ink)") => <svg width="24" height="8" viewBox="0 0 24 8"><line x1="1" x2="23" y1="4" y2="4" stroke={stroke} strokeWidth="1.5" strokeDasharray={dash} strokeLinecap={dash ? "butt" : "round"} /></svg>;
const WEAVE_KEY = [
  { key: "established", glyph: line(), label: "Established" },
  { key: "planned", glyph: line("5 4"), label: "Planned" },
  { key: "possible", glyph: line("1.5 4", "var(--workflow-accent)"), label: "Possible" },
  { key: "dormant", glyph: line(undefined, "var(--rule-strong)"), label: "Dormant" },
  { key: "beat", glyph: <svg width="10" height="10" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4.5" fill="var(--ink)" /></svg>, label: "Story Beat" },
  { key: "event", glyph: <svg width="18" height="18" viewBox="0 0 18 18"><circle cx="9" cy="9" r="7.5" fill="var(--paper)" stroke="var(--ink)" strokeWidth="1.5" /><circle cx="9" cy="9" r="2.5" fill="var(--ink)" /></svg>, label: "Shared Event" },
  { key: "crossing", glyph: <svg width="24" height="14" viewBox="0 0 24 14"><line x1="1" x2="9" y1="7" y2="7" stroke="var(--ink)" /><line x1="15" x2="23" y1="7" y2="7" stroke="var(--ink)" /><line x1="12" x2="12" y1="1" y2="13" stroke="var(--ink)" /></svg>, label: "Crossing · no Event" }
] as const;
