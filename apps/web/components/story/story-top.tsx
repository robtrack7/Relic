"use client";
import { useCallback, useMemo } from "react";
import { CanvasToolCluster, CanvasViewControls } from "@/components/canvas/canvas-controls";
import { Guides } from "@/components/canvas/guides";
import { BoardMark } from "@/components/desk/board-mark";
import { CrossingCue } from "@/components/desk/crossing-cue";
import type { DeskMenuGroup } from "@/components/desk/desk-context-menu";
import { align, changed, distribute, tidy, type Places } from "@/lib/canvas/tidy";
import { boundsOf, worldToScreen, type Point, type Rect } from "@/lib/desk/viewport";
import type { Outcome } from "@/lib/story/actions";
import { linkState, paint, TOP, type Entity, type StoryDoc } from "@/lib/story/model";
import { tidyRoom } from "@/lib/story/room";
import { castOf, type ThreadTies } from "@/lib/story/threads";
import { arrangeTop, gatherThreads, LOOSE, partSaga, planTop, REST, SAGA, type ThreadLine } from "@/lib/story/top";
import { beneath } from "./around";
import { KindGlyph } from "./orbit";
import { Picture } from "./picture";
import { useBoard, type BoardKeys, type BoardTool } from "./use-board";
import canvas from "./story.module.css";
import styles from "./story-top.module.css";

const scenesIn = (n: number) => `${n} ${n === 1 ? "scene" : "scenes"}`, threadsIn = (n: number) => `${n} ${n === 1 ? "thread" : "threads"}`;
const FACES = 6;

/** The story from above. Sagas with their threads showing faintly inside, and the threads that belong to none beside them. */
export function StoryTop({ doc, entities, ties, space, grid, onGrid, keys, apply, say, menu, onSaga, onThread, onEverything, onNameSaga, onNewSaga, onNewThread, threadMenu }: {
  doc: StoryDoc; entities: ReadonlyMap<string, Entity>; ties?: ThreadTies;
  space?: boolean; grid?: boolean; onGrid: (on: boolean) => void; keys: BoardKeys;
  apply: (how: (doc: StoryDoc) => StoryDoc | Outcome, tag?: string) => unknown;
  say: (text: string) => void;
  menu: (point: Point, label: string, groups: readonly DeskMenuGroup[]) => void;
  onSaga: (id: string) => void; onThread: (id: string) => void; /** Every scene on one canvas. */ onEverything: () => void;
  onNameSaga: (id: string, point: Point) => void;
  /** Asks what to call a saga made of these threads. */
  onNewSaga: (threads: readonly string[], point: Point) => void;
  onNewThread: (point: Point, saga?: string) => void;
  /** What can be done with a thread, wherever it is shown. */
  threadMenu: (id: string, point: Point) => void;
}) {
  const cards = useMemo(() => planTop(doc), [doc]), byId = useMemo(() => new Map(cards.map(c => [c.id, c])), [cards]);
  const isSaga = (id: string) => byId.get(id)?.kind === "saga", isThread = (id: string) => byId.get(id)?.kind === "thread";
  const sagaAt = (event: { clientX: number; clientY: number }, ids: ReadonlySet<string>) => ids.size && [...ids].every(isThread) ? document.elementsFromPoint(event.clientX, event.clientY).map(e => e.closest<HTMLElement>("[data-saga]")?.dataset.saga).find(Boolean) : undefined;
  const bounds = useCallback(() => boundsOf(cards.map(c => c.rect)), [cards]);
  const open = (id: string) => { if (isSaga(id)) onSaga(id); else if (id === REST) onEverything(); else onThread(id); };
  const nameOf = (id: string) => { const c = byId.get(id); return c?.kind === "saga" ? c.saga.name : c?.kind === "thread" ? c.line.thread.name : "every scene"; };
  const part = (id: string) => { apply(d => partSaga(d, id)); say("Saga removed. Its threads stay. Ctrl+Z to undo."); };
  const board = useBoard<{ saga?: string }>({
    ids: cards.map(c => c.id), rectOf: id => byId.get(id)?.rect ?? { x: 0, y: 0, width: 0, height: 0 }, bounds, space, keys,
    into: target => { const id = target.closest<HTMLElement>("[data-item]")?.dataset.item; return id ? { name: nameOf(id), go: () => open(id) } : null; },
    overMove: (event, ids) => ({ saga: sagaAt(event, ids) }),
    onMove: (places, over, ids) => {
      const saga = over.saga && doc.layout.sagas?.find(s => s.id === over.saga);
      if (!saga) { apply(d => arrangeTop(d, places)); return; }
      apply(d => gatherThreads(d, ids, saga));
      say(`${ids.size === 1 ? `“${nameOf([...ids][0]!)}” is` : `${threadsIn(ids.size)} are`} added to “${saga.name}”.`);
    },
    onNudge: (by, ids) => apply(d => arrangeTop(d, [...ids].map(id => { const r = byId.get(id)!.rect; return [id, { x: r.x + by.x, y: r.y + by.y }] as const; })), `nudge:${[...ids].join()}`),
    onRemove: ids => { const [id] = ids; if (id && ids.size === 1 && isSaga(id)) part(id); else say("Remove its scenes first."); },
    typed: { enter: () => { const [id] = board.selection; if (id && board.selection.size === 1) board.go(() => open(id)); }, n: () => onNewThread(middle()) }
  });
  const { selection, setSelection, viewport, size, held, moving, realRect } = board, joining = moving?.over.saga;
  const middle = (): Point => { const box = board.root.current!.getBoundingClientRect(); return { x: box.x + size.width / 2, y: box.y + size.height / 2 }; };

  const chosenThreads = [...selection].filter(isThread), [onlySaga, ...otherSagas] = [...selection].filter(isSaga), into = onlySaga && !otherSagas.length ? doc.layout.sagas?.find(s => s.id === onlySaga) : undefined;
  const canGather = chosenThreads.length > 0 && chosenThreads.length + (into ? 1 : 0) === selection.size;
  const gather = (point: Point) => { if (into) { apply(d => gatherThreads(d, chosenThreads, into)); setSelection(new Set([into.id])); } else onNewSaga(chosenThreads, point); };
  const inOrder = (how: (items: { id: string; rect: Rect }[]) => Places) => { const items = [...selection].map(id => ({ id, rect: realRect(id) })), places = changed(items, how(items)); if (places.size) apply(d => arrangeTop(d, places)); };
  const arrange = (point: Point) => menu(point, "Arrange", [
    { actions: [{ label: "Tidy up", onSelect: () => inOrder(items => tidy(items)) }] },
    { label: "Line up", actions: ([["Left edges", "left"], ["Tops", "top"], ["Middles", "middle"]] as const).map(([label, edge]) => ({ label, onSelect: () => inOrder(items => align(items, edge)) })) },
    ...(selection.size > 2 ? [{ label: "Space evenly", actions: [{ label: "Across", onSelect: () => inOrder(items => distribute(items, "across")) }, { label: "Down", onSelect: () => inOrder(items => distribute(items, "down")) }] }] : [])
  ]);
  const cardMenu = (event: React.MouseEvent, id: string) => {
    event.preventDefault(); event.stopPropagation();
    const point = { x: event.clientX, y: event.clientY }, inside = (event.target as Element).closest<HTMLElement>("[data-thread]")?.dataset.thread;
    if (selection.has(id) && selection.size > 1) { menu(point, `${selection.size} chosen`, [{ actions: [...(canGather ? [{ label: into ? `Add to “${into.name}”` : "Make a saga…", onSelect: () => gather(point) }] : []), { label: "Arrange…", keepOpen: true, onSelect: () => arrange(point) }] }]); return; }
    setSelection(new Set([id]));
    if (inside || isThread(id)) threadMenu(inside ?? id, point);
    else if (id === REST) menu(point, "No thread", [{ actions: [{ label: "Show every scene", shortcut: "Double-click", onSelect: onEverything }] }]);
    else menu(point, nameOf(id), [
      { actions: [{ label: "Open", shortcut: "Double-click", onSelect: () => onSaga(id) }, { label: "Rename…", onSelect: () => onNameSaga(id, point) }, { label: "New thread…", onSelect: () => onNewThread(point, id) }] },
      { actions: [{ label: "Remove saga", shortcut: "Del", destructive: true, onSelect: () => part(id) }] }
    ]);
  };
  const adding = (point: Point) => [{ label: "Thread…", shortcut: "N", onSelect: () => onNewThread(point) }, { label: "Saga…", disabled: !chosenThreads.length, onSelect: () => onNewSaga(chosenThreads, point) }];
  const floorMenu = (event: React.MouseEvent) => {
    event.preventDefault(); event.stopPropagation();
    const point = { x: event.clientX, y: event.clientY };
    menu(point, "Story", [
      { label: "Add", actions: adding(point) },
      { actions: [{ label: "Show every scene", onSelect: onEverything }, { label: "Fit story", shortcut: "0", onSelect: board.fit }, { label: "Select everything", shortcut: "Ctrl A", onSelect: () => setSelection(new Set(cards.map(c => c.id))) }, ...(doc.layout.rooms?.[TOP] ? [{ label: "Tidy up", onSelect: () => { apply(d => tidyRoom(d, TOP)); board.settle(); } }] : [])] }
    ]);
  };
  const onTool: BoardTool = (next, trigger) => {
    if (next === "select") board.setTool(board.tool === "select" ? "hand" : "select");
    else if (next === "create") menu(beneath(trigger), "Add to the story", [{ actions: adding(beneath(trigger)) }]);
    else { const [id] = selection; if (id && isSaga(id)) onNameSaga(id, beneath(trigger)); else say("Open a thread to write in it"); }
  };
  const group = selection.size > 1 && !held ? boundsOf([...selection].flatMap(id => byId.get(id)?.rect ?? [])) : null;

  return (
    <div {...board.shared} className={styles.top} role="group" aria-label={`Sagas and threads of ${doc.story.name}`} data-story-top data-editing style={grid ? board.dotted : undefined} onContextMenu={floorMenu}>
      <div className={styles.floor} style={board.floor}>
        {cards.map(card => {
          const by = board.carried(card.id), id = card.id, lifted = !!moving?.ids.has(id), at = { transform: `translate(${card.rect.x + by.x}px, ${card.rect.y + by.y}px)`, width: card.rect.width };
          const shared = { "data-item": id, "data-selected": selection.has(id) || undefined, "data-lifted": lifted || undefined, style: at, onDoubleClick: (event: React.MouseEvent) => { event.stopPropagation(); const inside = (event.target as Element).closest<HTMLElement>("[data-thread]")?.dataset.thread; board.go(() => inside ? onThread(inside) : open(id)); }, onContextMenu: (event: React.MouseEvent) => cardMenu(event, id) };
          const go = <button type="button" className={styles.enter} aria-label={`Open ${id === REST ? "every scene" : nameOf(id)}`} title="Open" onClick={() => board.go(() => open(id))}><BoardMark size={15} /></button>;
          if (card.kind === "rest") return <article key={id} {...shared} className={styles.thread} data-rest>{go}<h3>No thread</h3><small>{scenesIn(card.scenes)}</small></article>;
          if (card.kind === "thread") return <article key={id} {...shared} className={styles.thread} data-near={lifted && !!joining || undefined}>{go}<h3 style={{ color: paint(card.line.thread.colour) }}>{card.line.thread.name}</h3><Run line={card.line} width={LOOSE.width - LOOSE.pad * 2} /><small>{card.line.stops.length ? scenesIn(card.line.stops.length) : "No scenes yet"}</small></article>;
          const cast = castOf(doc, card.saga.threads, entities, ties).map(m => m.entity).sort((a, b) => Number(b.kind === "person") - Number(a.kind === "person")), over = cast.length > FACES ? cast.length - FACES + 1 : 0;
          return <article key={id} {...shared} className={styles.saga} data-saga={lifted ? undefined : id} data-target={joining === id || undefined}>
            {go}
            <h2>{card.saga.name}</h2><small>{threadsIn(card.threads.length)}, {scenesIn(card.scenes)}</small>
            <ul>{card.threads.map(line => <li key={line.thread.id}><button type="button" data-part data-thread={line.thread.id} style={{ color: paint(line.thread.colour) }} title="Double-click to open" onClick={event => { if (event.detail === 0) board.go(() => onThread(line.thread.id)); }}>
              <span>{line.thread.name}</span><Run line={line} width={SAGA.width - SAGA.pad * 2} />
            </button></li>)}</ul>
            {cast.length ? <div className={styles.cast}>{cast.slice(0, over ? FACES - 1 : FACES).map(e => <span key={e.id} title={e.name}>{e.image ? <Picture src={e.image} width={64} /> : <KindGlyph kind={e.kind} />}<span className={canvas.unseen}>{e.name}</span></span>)}{over ? <em>+{over}</em> : null}</div> : null}
          </article>;
        })}
        {held?.guides.length ? <Guides guides={held.guides} scale={viewport.scale} /> : null}
        {board.band ? <div className={canvas.band} style={{ transform: `translate(${board.band.x}px, ${board.band.y}px)`, width: board.band.width, height: board.band.height, borderWidth: 1 / viewport.scale }} /> : null}
      </div>
      {group ? (p => <div className={canvas.bar} data-chrome style={{ transform: `translate(${p.x}px, ${Math.max(size.top + 8, p.y - 56)}px) translateX(-50%)` }}><div className={canvas.pill} role="toolbar" aria-label={`${selection.size} chosen`}>
        {canGather ? <button type="button" onClick={event => gather(beneath(event.currentTarget))}>{into ? `Add to “${into.name}”` : "Make a saga"}</button> : null}
        <button type="button" aria-haspopup="menu" onClick={event => arrange(beneath(event.currentTarget))}>Arrange</button>
      </div></div>)(worldToScreen(viewport, { x: group.x + group.width / 2, y: group.y })) : null}
      <div className={canvas.dock} data-chrome data-tool-area><CanvasToolCluster activeTool={board.tool} openMenu={null} onToolPress={onTool} connectAvailable={false} /></div>
      <div className={canvas.corner} data-chrome>
        <CanvasViewControls scale={viewport.scale} hasSelection={selection.size > 0} gridVisible={grid} onGridVisibleChange={onGrid} extraOptions={[board.snapping.options]} onZoomOut={() => board.zoomTo(1 / 1.25)} onZoomIn={() => board.zoomTo(1.25)} onResetZoom={board.actual} onFitBoard={board.fit} onFitSelection={board.fitChosen} />
      </div>
      {board.cue ? <CrossingCue {...board.cue} /> : null}
    </div>
  );
}

/** A thread in miniature: a stop for each scene, and between them a line as certain as the story is. */
function Run({ line, width }: { line: ThreadLine; width: number }) {
  const inner = width - 12, x = (at: number) => 6 + at * inner, { stops } = line;
  return <svg className={styles.run} width={width} height="16" aria-hidden="true" style={{ color: paint(line.thread.colour) }}>
    {stops.length ? null : <path data-state="possible" d={`M6 8H${width - 6}`} />}
    {stops.slice(1).map((s, i) => <path key={s.id} data-state={linkState(stops[i]!.state, s.state)} d={`M${x(stops[i]!.at)} 8H${x(s.at)}`} />)}
    {stops.map(s => <circle key={s.id} data-state={s.state} cx={x(s.at)} cy="8" r="4"><title>{s.title}</title></circle>)}
  </svg>;
}
