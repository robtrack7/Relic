"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CanvasToolCluster, CanvasViewControls } from "@/components/canvas/canvas-controls";
import { Guides } from "@/components/canvas/guides";
import type { DeskMenuGroup } from "@/components/desk/desk-context-menu";
import { UpMark } from "@/components/desk/board-mark";
import { CrossingCue } from "@/components/desk/crossing-cue";
import { BoardMark } from "@/components/desk/board-mark";
import { align, changed, distribute, tidy, type Places } from "@/lib/canvas/tidy";
import { cubicAt } from "@/lib/desk/tie-layout";
import { boundsOf, screenToWorld, worldToScreen, type Point, type Rect } from "@/lib/desk/viewport";
import { addBeat, editBeat, editWords, linkEntity, removeBeat, setStanding, type Outcome } from "@/lib/story/actions";
import { BEAT, beatLines, lineKey, withBeat, type BeatPlace } from "@/lib/story/beats";
import { lineState, type Beat, type Entity, type LinkStanding, type Scene, type StoryDoc, type StorySession } from "@/lib/story/model";
import { arrangeRoom, beatRect, cardSize, clearFromRoom, describeBeatLine, DOOR, doorRect, joinBeats, leaveBy, leavesBy, partBeats, paysOffIn, PICTURE, planRoom, putInRoom, slotBeat, stepBeat, stopLeaving, tidyRoom, WORDS, type RoomCard } from "@/lib/story/room";
import { nextSession, preparedFor } from "@/lib/story/view";
import { curveBetween, type Curve } from "./links";
import { neverPlayed, restoreBeat, setAsideBeats, throwAwayAsideBeat } from "@/lib/story/aside";
import { asideBeat, SetAside } from "./aside";
import { beneath } from "./around";
import { Line } from "./beats";
import { KindGlyph } from "./orbit";
import { Keep } from "./open-card";
import { Picture } from "./picture";
import { linkedTo } from "./scene-card";
import { passedBy, waysOn, type Here } from "@/lib/story/route";
import { useBoard, type Beyond, type BoardKeys, type BoardTool } from "./use-board";
import canvas from "./story.module.css";
import styles from "./scene-room.module.css";
import threads from "./threads.module.css";

/** A beat being written: after one, as another way on from one, or on a spot of its own. */
type Adding = BeatPlace & Readonly<{ at?: Point }>;
/** The session being played: where the table is, and what it has got to. */
export type LivePlay = Readonly<{
  session: number; here: Here | null; reached: ReadonlySet<string>;
  /** It has just ended, and can still be taken back. */
  over?: boolean;
  onPlay: (here: Here) => void;
  /** The table never got to this beat after all. */
  onUnplay: (here: Here) => void;
}>;
/** What the pointer is over while something is carried. */
type Over = { beat?: string; door?: string; line?: string };

const NEW = "new";
const d = ([a, b, c, e]: Curve) => `M${a.x} ${a.y}C${b.x} ${b.y} ${c.x} ${c.y} ${e.x} ${e.y}`;
/** `carried` is what the pointer is holding, which is never what it is over. */
const under = (event: { clientX: number; clientY: number }, carried?: string): Over => {
  const all = document.elementsFromPoint(event.clientX, event.clientY), of = (name: string, key: string) => all.flatMap(e => e.closest<HTMLElement>(`[${name}]`)?.dataset[key] ?? []).find(found => !carried || !found.split(">").includes(carried));
  return { beat: of("data-room-beat", "roomBeat"), door: of("data-door", "door"), line: of("data-beat-line", "beatLine") };
};

/**
 * Inside a scene. It is a board like any other: move about, zoom, put things where they help, and zoom out to leave.
 * Its beats also run left to right, because their order is what gets played.
 */
export function SceneRoom({ doc, scene, entities, sessions, preparing, boards, outName, space, grid, keys, apply, say, menu, onGrid, onBack, onGo, onEnter, onLink, onPick, onMore, onPicture, onLift, onLead, onReuse, coming, onPrepare, live }: {
  doc: StoryDoc; scene: Scene; entities: ReadonlyMap<string, Entity>; sessions: readonly StorySession[]; preparing?: boolean;
  /** Who and what has a board of its own, so zooming in on them goes there. */
  boards?: ReadonlySet<string>;
  /** The board this scene was opened from. */
  /** What the scene is part of, as the way out names it. */
  outName: string;
  /** Space is held, so a drag moves the board. */
  space?: boolean;
  grid?: boolean; onGrid: (on: boolean) => void;
  /** The canvas passes on what is typed. True when the scene had a use for it. */
  keys: BoardKeys;
  say: (text: string) => void;
  apply: (how: (doc: StoryDoc) => StoryDoc | Outcome, tag?: string) => unknown;
  menu: (point: Point, label: string, groups: readonly DeskMenuGroup[]) => void;
  onBack: () => void; onGo: (id: string) => void; onEnter?: (entityId: string) => void;
  onLink: (at: HTMLElement | Point, beatId?: string) => void;
  onPick: (entity: RoomCard, at: HTMLElement, beatId?: string) => void;
  onMore: (entity: RoomCard, at: HTMLElement, beatId?: string) => void;
  onPicture: (at: HTMLElement | Point) => void;
  onLift: (beatId: string) => void;
  /** Offers the scenes a beat could lead to that don't follow this one yet. */
  onLead: (beatId: string, point: Point) => void;
  /** Offers somewhere else for a beat that was set aside. */
  onReuse: (beatId: string, point: Point) => void;
  /** Puts this scene in the next session, or makes that session start here. */
  onPrepare?: (spot?: { first?: boolean }) => void;
  coming?: Readonly<{ session: number; starts?: string; scenes: ReadonlySet<string> }>;
  live?: LivePlay;
}) {
  const words = useRef<HTMLDivElement>(null);
  const [adding, setAdding] = useState<Adding | null>(null), [writing, setWriting] = useState<string | null>(null);
  const locked = !!scene.record, put = doc.layout.rooms?.[scene.id];

  const linked = useMemo(() => linkedTo(scene, entities), [scene, entities]);
  const cards = useMemo<RoomCard[]>(() => [...linked, ...(scene.image ? [{ id: PICTURE, name: "", kind: "place" as const, image: scene.image }] : [])], [linked, scene.image]);
  const byId = useMemo(() => new Map(doc.story.scenes.map(s => [s.id, s])), [doc.story.scenes]);
  const into = doc.story.links.filter(l => l.to === scene.id && byId.has(l.from)), out = doc.story.links.filter(l => l.from === scene.id && byId.has(l.to));

  const nextDoor = `${into.map(l => l.from).join()}|${out.map(l => l.to).join()}`;

  /* ——— What stands where ——— */
  const fresh = adding ?? (scene.beats.length || locked ? null : {});
  const plan = useMemo(() => {
    const beats = fresh ? withBeat(scene.beats, { id: NEW, title: "" }, fresh) : scene.beats;
    return { lines: beatLines(beats), ...planRoom(beats, cards, fresh?.at ? { ...put, [NEW]: fresh.at } : put, { into: into.map(l => l.from), out: out.map(l => l.to) }) };
  // `fresh` and the scenes next door are made anew each time, so what they say is what counts.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards, put, scene.beats, fresh?.after, fresh?.from, fresh?.alone, fresh?.at, !!fresh, nextDoor]);
  const isBeat = (id: string) => scene.beats.some(b => b.id === id), isDoor = (id: string) => plan.doors.has(id), all = [...scene.beats.map(b => b.id), ...cards.map(c => c.id), ...plan.doors.keys()];
  const home = (id: string): Point => plan.beats.get(id) ?? plan.cards.get(id) ?? plan.doors.get(id) ?? { x: 0, y: 0 };
  const roughly = (id: string): Rect => { const c = cards.find(c => c.id === id); return c ? { ...home(id), ...cardSize(c) } : isDoor(id) ? doorRect(home(id)) : beatRect(home(id)); };
  const lines = plan.lines, ends = plan.stands.filter(s => !lines.some(l => l.from === s.beat.id)).map(s => s.beat.id);
  /** A way out leaves by the beats the GM chose. Otherwise it leaves from wherever the scene ends. */
  const claimed = new Set(out.flatMap(l => leavesBy(scene, l.beats))), open = ends.filter(id => !claimed.has(id)), loose = open.length ? open : ends;

  /* ——— Playing ——— */
  const here = live?.here, playing = here?.scene === scene.id, reached = live?.reached;
  const inPlay = !!live && !live.over && !locked;
  const ways = useMemo(() => new Set(here && playing && inPlay ? waysOn({ scenes: doc.story.scenes, links: doc.story.links }, here).map(w => w.beat ?? w.scene) : []), [doc.story, here, inPlay, playing]);
  const passed = useMemo(() => reached && playing ? passedBy(scene.beats, here?.beat, reached) : new Set<string>(), [here?.beat, playing, reached, scene.beats]);
  /** Still written here, though the session that played the scene never got to them. */
  const unplayed = useMemo(() => neverPlayed(scene, sessions), [scene, sessions]);
  /** How a scene stands for a line that touches a beat nobody played. */
  const stands = (state: Scene["state"], ...beats: string[]) => beats.some(id => unplayed.has(id)) ? "planned" as const : state;
  const ran = (from: string, to: string) => !!reached?.has(from) && reached.has(to);
  const playBeat = (id: string) => live!.onPlay({ scene: scene.id, beat: id });

  /* ——— Looking ——— */
  const bounds = useCallback((): Rect => {
    const rects: Rect[] = [...[...plan.beats.values()].map(beatRect), ...cards.map(c => ({ ...plan.cards.get(c.id)!, ...cardSize(c) }))];
    const tall = words.current?.offsetHeight ?? 160;
    rects.push({ x: plan.words.x, y: plan.words.y - tall, width: WORDS.width, height: tall });
    rects.push(...[...plan.doors.values()].map(doorRect));
    return boundsOf(rects)!;
  }, [cards, plan]);
  const ahead = (target: Element): Beyond | null => {
    const node = target.closest<HTMLElement>("[data-door], [data-enter]"), door = node?.dataset.door, who = node?.dataset.enter;
    return door ? { name: byId.get(door)?.title ?? "", go: () => onGo(door) } : who && onEnter ? { name: entities.get(who)?.name ?? "", go: () => onEnter(who) } : null;
  };
  const board = useBoard<Over>({
    ids: all, rectOf: roughly, centred: id => !plan.cards.has(id), bounds, space, keys, out: { name: outName, go: onBack }, into: ahead,
    wires: id => !locked && isBeat(id),
    // Only one thing at a time slots into a line or joins a beat.
    overMove: (event, ids) => { const [id] = ids.size === 1 ? ids : []; if (!id || locked || id === PICTURE || isDoor(id)) return {}; const found = under(event, id); return isBeat(id) ? { line: found.line } : { beat: found.beat }; },
    overWire: event => { const { beat, door } = under(event); return { beat, door }; },
    onMove: (places, over, ids) => {
      const [id] = ids, [a, b] = over.line?.split(">") ?? [];
      if (over.beat && id) apply(d => linkEntity(d, scene.id, { entityId: id }, over.beat));
      else if (id && a && b && a !== id && b !== id) apply(d => { const slotted = slotBeat(d, scene.id, id, a, b); return slotted.doc && put?.[id] ? arrangeRoom(slotted.doc, scene.id, places) : slotted; });
      else apply(d => arrangeRoom(d, scene.id, places));
    },
    onWire: (from, to) => {
      if (!to) setAdding(lines.some(l => l.from === from) ? { from } : { after: from });
      else if (to.over.beat) { if (to.over.beat !== from) apply(d => joinBeats(d, scene.id, from, to.over.beat!)); }
      else if (to.over.door && out.some(l => l.to === to.over.door)) apply(d => leaveBy(d, scene.id, from, to.over.door!));
      else if (to.over.door) say("That scene already comes before this one.");
      else setAdding({ from, at: to.at });
    },
    onNudge: (by, ids) => apply(d => arrangeRoom(d, scene.id, [...ids].map(id => { const p = home(id); return [id, { x: p.x + by.x, y: p.y + by.y }] as const; })), `nudge:${[...ids].join()}`),
    onRemove: ids => remove(ids),
    onFloor: locked ? undefined : at => setAdding({ alone: true, at: { x: at.x - BEAT.width / 2, y: at.y } }),
    cancel: () => { if (!adding) return false; setAdding(null); return true; },
    typed: {
      ...(locked ? {} : { n: () => addHere(), l: () => { if (!joinPicked()) setTool("connect"); }, b: () => writeIn(one) }),
      enter: () => { if (!one) return; if (isDoor(one)) onGo(one); else if (isBeat(one)) writeIn(one); else if (boards?.has(one) && onEnter) go(() => onEnter(one)); }
    }
  });
  const { root, viewport, view, size, held, moving, selection, setSelection, tool, setTool, go, world, fit, fitChosen, zoomTo, actual, realRect } = board;
  const [one] = selection.size === 1 ? selection : [], [lone] = moving?.ids.size === 1 ? moving.ids : [];
  /** Where something is this moment, whether or not it is being carried. */
  const spot = (id: string): Point => { const p = home(id), by = board.carried(id); return { x: p.x + by.x, y: p.y + by.y }; };
  /** A beat being written is brought into view, wherever it starts. */
  const blank = fresh && plan.beats.get(NEW);
  useEffect(() => {
    if (blank && adding) board.reveal(beatRect(blank));
  // Once for each beat begun.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adding]);

  /* ——— Changing it ——— */
  const write = (title: string, where: Adding, more: boolean) => {
    setAdding(null);
    if (!title.trim()) return;
    const id = crypto.randomUUID() as string, { at, ...place } = where;
    apply(doc => { const made = addBeat(doc, scene.id, { id, title: title.trim() }, place); return at ? putInRoom(made, scene.id, id, at) : made; });
    if (more) setAdding({ after: id });
  };
  const lineMenu = (from: string, to: string, point: Point) => {
    const line = lines.find(l => l.from === from && l.to === to), title = (id: string) => scene.beats.find(b => b.id === id)?.title ?? "";
    if (!line || locked) return;
    const now = lineState(line, scene.state, scene.state), plain = scene.state;
    menu(point, `${title(from)} to ${title(to)}`, [
      ...(now === "happened" ? [] : [{ label: "This step is", actions: ([["essential", "Essential"], ["planned", "Planned"], ["possible", "Possible"]] as const).map(([as, label]) => ({ label, checked: now === as, onSelect: () => apply(d => describeBeatLine(d, scene.id, from, to, { standing: as === plain ? undefined : as as LinkStanding })) })) }]),
      { actions: [{ label: "Add a beat here", onSelect: () => setAdding({ after: from }) }, { label: line.condition ? "Change condition" : "Only if…", onSelect: () => setWriting(lineKey(from, to)) }, { label: "Remove this line", destructive: true, onSelect: () => apply(d => partBeats(d, scene.id, from, to)) }] }
    ]);
  };
  const outMenu = (beatId: string | null, to: string, point: Point) => {
    const link = out.find(l => l.to === to), next = byId.get(to);
    if (!link || !next || locked) return;
    const now = lineState(link, scene.state, next.state);
    menu(point, `To ${next.title}`, [
      ...(now === "happened" ? [] : [{ label: "This step is", actions: ([["essential", "Essential"], ["planned", "Planned"], ["possible", "Possible"]] as const).map(([as, label]) => ({ label, checked: now === as, onSelect: () => apply(d => setStanding(d, link.id, as)) })) }]),
      { actions: [{ label: "Open scene", onSelect: () => onGo(to) }, ...(beatId ? [{ label: "Remove this line", destructive: true, onSelect: () => apply(d => stopLeaving(d, scene.id, beatId, to)) }] : [])] }
    ]);
  };
  /** One more beat after this. Where something already follows, it is another way on, and nothing that was there moves. */
  const following = (id: string) => lines.some(l => l.from === id) ? { from: id } : { after: id }, grow = (id: string) => setAdding(following(id));
  const beatMenu = (beat: Beat, point: Point) => {
    const later = lines.filter(l => l.from === beat.id), leaves = out.filter(l => leavesBy(scene, l.beats).includes(beat.id)), others = out.filter(l => !leaves.includes(l));
    const step = (way: "sooner" | "later", label: string) => stepBeat(doc, scene.id, beat.id, way) ? [{ label, onSelect: () => apply(d => stepBeat(d, scene.id, beat.id, way) ?? d) }] : [];
    menu(point, beat.title, [
      ...(inPlay ? [{ actions: [...(playing && here?.beat === beat.id ? [] : [{ label: "Play this beat", onSelect: () => playBeat(beat.id) }]), ...(reached?.has(beat.id) ? [{ label: "Mark not played", onSelect: () => live!.onUnplay({ scene: scene.id, beat: beat.id }) }] : [])] }] : []),
      { actions: [{ label: "Add beat", onSelect: () => grow(beat.id) }, { label: "Link a card…", onSelect: () => onLink(point, beat.id) }] },
      { label: "Leads to", actions: [
        ...later.map(l => ({ label: scene.beats.find(b => b.id === l.to)?.title ?? "", keepOpen: true, onSelect: () => lineMenu(beat.id, l.to, point) })),
        ...leaves.map(l => ({ label: `${byId.get(l.to)!.title} (scene)`, checked: true, keepOpen: true, onSelect: () => outMenu(beat.id, l.to, point) })),
        ...others.map(l => ({ label: `${byId.get(l.to)!.title} (scene)`, checked: false, onSelect: () => apply(d => leaveBy(d, scene.id, beat.id, l.to)) })),
        { label: "Another scene…", keepOpen: true, onSelect: () => onLead(beat.id, point) }
      ] },
      { actions: [...step("sooner", "Move earlier"), ...step("later", "Move later"), { label: "Turn into a scene", onSelect: () => onLift(beat.id) }, { label: "Set aside", onSelect: () => putAside([beat.id]) }, { label: "Remove", destructive: true, onSelect: () => apply(d => removeBeat(d, scene.id, beat.id)) }] }
    ]);
  };
  const doorMenu = (id: string, point: Point) => {
    const next = byId.get(id), ahead = out.find(l => l.to === id), now = ahead && next ? lineState(ahead, scene.state, next.state) : "happened";
    if (next) menu(point, next.title, [
      { actions: [{ label: "Open scene", shortcut: "Double-click", onSelect: () => onGo(id) }, ...(inPlay && next.state !== "happened" ? [{ label: "Play this scene", onSelect: () => live!.onPlay({ scene: id }) }] : [])] },
      ...(locked || !ahead || now === "happened" ? [] : [{ label: "This step is", actions: ([["essential", "Essential"], ["planned", "Planned"], ["possible", "Possible"]] as const).map(([as, label]) => ({ label, checked: now === as, onSelect: () => apply(d => setStanding(d, ahead.id, as)) })) }]),
      ...(locked ? [] : [{ actions: [{ label: ahead ? "Remove line" : "Remove line", destructive: true, onSelect: () => remove(new Set([id])) }] }])
    ]);
  };
  const putAside = (ids: readonly string[]) => { apply(d => setAsideBeats(d, scene.id, ids)); board.rest(); say(`Set aside. Ctrl+Z to undo.`); };
  const remove = (ids: ReadonlySet<string>) => {
    if (!ids.size) return;
    if (locked) { say("Already played. Edit the event to change it."); return; }
    apply(d => clearFromRoom(d, scene.id, ids));
    say([...ids].every(isDoor) ? "Line removed. Ctrl+Z to undo." : "Removed. Ctrl+Z to undo.");
    board.rest();
  };
  /** One Undo puts everything back. */
  const inOrder = (how: (items: { id: string; rect: Rect }[]) => Places) => {
    const items = [...selection].map(id => ({ id, rect: realRect(id) })), places = changed(items, how(items));
    if (places.size) apply(d => arrangeRoom(d, scene.id, [...places].map(([id, p]) => [id, plan.cards.has(id) ? p : { x: p.x, y: p.y + realRect(id).height / 2 }] as const)));
  };
  const arrangeMenu = (point: Point) => menu(point, "Arrange", [
    { actions: [{ label: "Tidy up", onSelect: () => inOrder(items => tidy(items)) }] },
    { label: "Line up", actions: ([["Left edges", "left"], ["Tops", "top"], ["Middles", "middle"]] as const).map(([label, edge]) => ({ label, onSelect: () => inOrder(items => align(items, edge)) })) },
    ...(selection.size > 2 ? [{ label: "Space evenly", actions: [{ label: "Across", onSelect: () => inOrder(items => distribute(items, "across")) }, { label: "Down", onSelect: () => inOrder(items => distribute(items, "down")) }] }] : [])
  ]);
  /** Joins two chosen beats left to right, or a beat to the scene it leads to, without needing to drag. */
  const canJoin = !locked && selection.size === 2 && [...selection].some(isBeat) && [...selection].every(id => isBeat(id) || out.some(l => l.to === id));
  const joinPicked = () => {
    if (!canJoin) return false;
    const [a, b] = [...selection].sort((p, q) => Number(isDoor(p)) - Number(isDoor(q)) || home(p).x - home(q).x) as [string, string];
    apply(d => isDoor(b) ? leaveBy(d, scene.id, a, b) : joinBeats(d, scene.id, a, b));
    return true;
  };
  /** A menu for one thing, or for everything chosen when it is one of them. */
  const itemMenu = (event: React.MouseEvent, id: string, one: (point: Point) => void) => {
    event.preventDefault(); event.stopPropagation();
    const point = { x: event.clientX, y: event.clientY };
    if (!selection.has(id) || selection.size < 2) { setSelection(new Set([id])); one(point); return; }
    menu(point, `${selection.size} things`, [{ actions: [...(canJoin ? [{ label: "Join", onSelect: joinPicked }] : []), { label: "Arrange…", keepOpen: true, onSelect: () => arrangeMenu(point) }] }, ...(locked ? [] : [{ actions: [...([...selection].every(isBeat) ? [{ label: "Set aside", onSelect: () => putAside([...selection]) }] : []), { label: "Remove", shortcut: "Del", destructive: true, onSelect: () => remove(selection) }] }])]);
  };
  const addMenu = (at: HTMLElement) => { const point = beneath(at); menu(point, "Add to this scene", [{ actions: [
    { label: "Beat", shortcut: "N", onSelect: addHere }, { label: "Someone or something…", onSelect: () => onLink(point) }, { label: scene.image ? "Change the picture…" : "Picture…", onSelect: () => onPicture(point) }
  ] }]); };
  /** After the beat that is chosen, or in the middle of what the GM is looking at. */
  const addHere = () => {
    const at = screenToWorld(view.current, { x: size.width / 2, y: size.height / 2 });
    setAdding(one && isBeat(one) ? following(one) : ends.length === 1 ? { after: ends[0]! } : { alone: true, at: { x: at.x - BEAT.width / 2, y: at.y } });
  };
  const floorMenu = (event: React.MouseEvent) => {
    event.preventDefault(); event.stopPropagation();
    const point = { x: event.clientX, y: event.clientY }, at = world(event);
    menu(point, scene.title, [
      ...(locked ? [] : [{ actions: [
        { label: "Add a beat here", shortcut: "Double-click", onSelect: () => setAdding({ alone: true, at: { x: at.x - BEAT.width / 2, y: at.y } }) },
        { label: "Link a card…", onSelect: () => onLink(point) },
        { label: scene.image ? "Change the picture…" : "Add a picture…", onSelect: () => onPicture(point) }
      ] }]),
      { actions: [{ label: "Show the whole scene", shortcut: "0", onSelect: fit }, { label: "Select everything", shortcut: "Ctrl A", onSelect: () => setSelection(new Set(all)) }, ...(put && !locked ? [{ label: "Tidy up", onSelect: () => { apply(d => tidyRoom(d, scene.id)); board.settle(); } }] : [])] }
    ]);
  };

  const writeIn = (id: string | undefined) => root.current?.querySelector<HTMLTextAreaElement>(id ? `[data-item="${CSS.escape(id)}"] textarea` : "[data-words] textarea:last-of-type")?.focus();
  const onTool: BoardTool = (next, trigger) => {
    if (next === "select") setTool(tool === "select" ? "hand" : "select");
    else if (locked) say("Already played. Edit the event to change it.");
    else if (next === "create") addMenu(trigger);
    else if (next === "compose") writeIn(one);
    else if (!joinPicked()) setTool(tool === "connect" ? "select" : "connect");
  };

  /* ——— Drawing ——— */
  const leaves = (id: string): Point => { const p = spot(id); return { x: p.x + BEAT.width, y: p.y }; };
  const wired = held?.kind === "wire" && board.moved ? curveBetween(leaves(held.from), held.over.beat ? spot(held.over.beat) : held.over.door && out.some(l => l.to === held.over.door) ? spot(held.over.door) : held.at) : null;
  const { band } = board, group = selection.size > 1 && !held && !locked ? boundsOf([...selection].map(roughly)) : null;
  const ready = preparedFor(sessions, scene.id), next = coming?.session ?? nextSession(sessions);
  const line = (key: string, curve: Curve, state: string, extra: { name?: string; on?: (point: Point) => void; lit?: boolean } = {}): ReactNode => <g key={key} data-lit={extra.lit || undefined}>
    {extra.on ? <path className={styles.grab} data-beat-line={extra.name} d={d(curve)} onClick={event => extra.on!({ x: event.clientX, y: event.clientY })} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); extra.on!({ x: event.clientX, y: event.clientY }); }} /> : null}
    <path data-state={state} d={d(curve)} />
  </g>;
  const label = (at: Point) => ({ transform: `translate(${at.x}px, ${at.y}px)` });

  return (
    <div {...board.shared} className={styles.room} role="group" aria-label={`Inside ${scene.title}`} data-scene-room data-editing style={grid ? board.dotted : undefined} onContextMenu={floorMenu}>
      <div className={styles.floor} style={board.floor}>
        <svg width="1" height="1">
          {lines.map(l => line(lineKey(l.from, l.to), curveBetween(leaves(l.from), spot(l.to)), ran(l.from, l.to) ? "happened" : lineState(l, stands(scene.state, l.from, l.to), stands(scene.state, l.from, l.to)), l.from === NEW || l.to === NEW || locked ? {} : { name: lineKey(l.from, l.to), on: point => lineMenu(l.from, l.to, point), lit: !!lone && moving?.over.line === lineKey(l.from, l.to) && lone !== l.from && lone !== l.to }))}
          {into.map(l => plan.stands.filter(s => !s.from.length && (s.column === 0)).slice(0, 1).map(s => line(`in-${l.id}`, curveBetween({ x: spot(l.from).x + DOOR.width, y: spot(l.from).y }, spot(s.beat.id)), lineState(l, byId.get(l.from)!.state, stands(scene.state, s.beat.id)))))}
          {out.map(l => { const by = leavesBy(scene, l.beats); return (by.length ? by : loose).map(id => line(`out-${l.id}-${id}`, curveBetween(leaves(id), spot(l.to)), lineState(l, stands(scene.state, id), byId.get(l.to)!.state), id === NEW || locked ? {} : { on: point => outMenu(by.length ? id : null, l.to, point) })); })}
          {linked.map(e => { const beat = cardSize(e).width === BEAT.width && scene.beats.find(b => b.entities?.some(l => l.entityId === e.id)); if (!beat) return null; const a = spot(beat.id), b = spot(e.id); return <path key={e.id} data-clue d={`M${a.x + 70} ${a.y + 20}C${a.x + 70} ${a.y + 80} ${b.x + 70} ${b.y - 60} ${b.x + 70} ${b.y}`} />; })}
          {wired ? <path data-wire d={d(wired)} /> : null}
        </svg>
        <div ref={words} className={styles.words} data-words style={{ transform: `translate(${plan.words.x}px, ${plan.words.y}px) translateY(-100%)`, width: WORDS.width }}>
          {locked ? <h2 className={styles.title}>{scene.title}</h2> : <Keep multiline className={styles.title} label="Scene title" value={scene.title} onKeep={title => title && apply(d => editWords(d, scene.id, { title, text: scene.text }))} />}
          {locked ? <p className={styles.prose}>{scene.text}</p> : <Keep multiline className={styles.prose} label="What happens in this scene" placeholder="What happens here?" value={scene.text} onKeep={text => apply(d => editWords(d, scene.id, { title: scene.title, text }))} />}
          {locked ? null : <div className={styles.adds}>
            <button type="button" onClick={event => onLink(event.currentTarget)}>Link a card</button>
            {scene.image ? null : <button type="button" onClick={event => onPicture(event.currentTarget)}>Add a picture</button>}
          </div>}
        </div>
        {cards.map(e => {
          const at = spot(e.id), lifted = !!moving?.ids.has(e.id), shape = e.id === PICTURE ? "picture" : e.kind === "person" || e.kind === "faction" ? "person" : e.kind === "place" ? "place" : "note";
          const inBeat = shape === "note" ? scene.beats.find(b => b.entities?.some(l => l.entityId === e.id)) : undefined, pays = shape === "note" ? paysOffIn(doc.story, scene, e.id) : undefined, door = boards?.has(e.id) && onEnter;
          return <figure key={e.id} className={styles.card} data-item={e.id} data-selected={selection.has(e.id) || undefined} data-card={e.id} data-shape={shape} data-enter={door ? e.id : undefined} data-lifted={lifted || undefined} data-near={(lifted && moving?.over.beat) || undefined} style={{ transform: `translate(${at.x}px, ${at.y}px)`, width: cardSize(e).width }}
            onDoubleClick={event => { event.stopPropagation(); if (door) go(() => onEnter(e.id)); }}
            onContextMenu={event => { const card = event.currentTarget; itemMenu(event, e.id, point => { if (e.id !== PICTURE) onMore(e, card, inBeat?.id); else if (!locked) menu(point, "Picture", [{ actions: [{ label: "Change the picture…", onSelect: () => onPicture(point) }] }, { actions: [{ label: "Remove", shortcut: "Del", destructive: true, onSelect: () => remove(new Set([PICTURE])) }] }]); }); }}>
            {e.image || shape !== "note" ? <span data-plain={!e.image || undefined}>{e.image ? <Picture src={e.image} width={shape === "person" ? 248 : 460} height={shape === "person" ? 284 : 280} /> : <KindGlyph kind={e.kind} />}</span> : null}
            {door ? <button type="button" className={styles.enter} aria-label={`Open ${e.name}’s board`} title={`Open ${e.name}’s board`} onClick={() => go(() => onEnter(e.id))}><BoardMark size={15} /></button> : null}
            {e.id === PICTURE ? null : <figcaption><button type="button" onClick={event => onPick(e, event.currentTarget, inBeat?.id)}>{e.name}</button>
              {pays ? <small>Pays off in <button type="button" onClick={() => onGo(pays.id)}>{pays.title}</button></small> : e.part ? <small>{e.part}</small> : null}</figcaption>}
          </figure>;
        })}
        {[...into.map(l => [l.from, "Before this"] as const), ...out.map(l => [l.to, "After this"] as const)].map(([id, when]) => {
          const next = byId.get(id)!, at = spot(id);
          return <div key={id} className={styles.door} data-item={id} data-door={id} data-next={ways.has(id) || undefined} data-state={next.state} data-selected={selection.has(id) || undefined} data-lifted={!!moving?.ids.has(id) || undefined} data-lit={held?.kind === "wire" && held.over.door === id || undefined} style={{ transform: `translate(${at.x}px, ${at.y}px) translateY(-50%)`, width: DOOR.width }}
            onDoubleClick={event => { event.stopPropagation(); go(() => onGo(id)); }} onContextMenu={event => itemMenu(event, id, point => doorMenu(id, point))}>
            <button type="button" className={styles.enter} aria-label={`Open ${next.title}`} title="Open scene" onClick={() => go(() => onGo(id))}><BoardMark size={15} /></button>
            {ways.has(id) ? <button type="button" className={styles.play} aria-label={`Play ${next.title}`} onClick={() => live!.onPlay({ scene: id })}>Play</button> : null}
            <strong>{next.title || "Untitled"}</strong><small>{when}</small>
          </div>;
        })}
        {plan.stands.map(({ beat }) => {
          const at = spot(beat.id), lifted = !!moving?.ids.has(beat.id), place = { transform: `translate(${at.x}px, ${at.y}px) translateY(-50%)` };
          if (beat.id === NEW) return <div key={`${NEW}-${fresh?.after}-${fresh?.from}`} className={styles.beat} data-new style={place}>
            <Line label={fresh?.from && lines.some(l => l.from === fresh.from && l.to !== NEW) ? "Or this happens" : "What happens?"} stays={!adding} onDone={(title, more) => write(title, fresh ?? {}, more)} />
          </div>;
          const who = (beat.entities ?? []).flatMap(l => { const e = entities.get(l.entityId); return e && e.kind !== "clue" ? [{ ...e, part: l.part }] : []; });
          return <div key={beat.id} className={styles.beat} data-item={beat.id} data-selected={selection.has(beat.id) || undefined} data-room-beat={beat.id} data-now={(playing && here?.beat === beat.id) || undefined} data-reached={reached?.has(beat.id) || undefined} data-next={ways.has(beat.id) || undefined} data-passed={passed.has(beat.id) || undefined} data-unplayed={unplayed.has(beat.id) || undefined} data-lifted={lifted || undefined} data-target={((!!lone || held?.kind === "wire" && held.from !== beat.id) && held?.over.beat === beat.id) || undefined} style={place}
            onContextMenu={event => { if (!locked) itemMenu(event, beat.id, point => beatMenu(beat, point)); }}>
            {locked ? <strong className={styles.beatTitle}>{beat.title}</strong> : <Keep multiline className={styles.beatTitle} label="Beat" value={beat.title} onKeep={title => title && apply(d => editBeat(d, scene.id, beat.id, { title }))} />}
            {locked ? <span className={styles.beatText}>{beat.text}</span> : <Keep multiline className={styles.beatText} label={`More about ${beat.title}`} placeholder="Anything more" value={beat.text ?? ""} onKeep={text => apply(d => editBeat(d, scene.id, beat.id, { text }))} />}
            {playing && here?.beat === beat.id ? <span className={styles.now} aria-current="step">Now</span>
              : inPlay ? <button type="button" className={styles.play} aria-label={`Play ${beat.title}`} onClick={() => playBeat(beat.id)}>Play</button> : null}
            {unplayed.has(beat.id) ? <small className={styles.unplayed}>Not played</small> : null}
            {who.length ? <div className={styles.who}>{who.map(e => <button key={e.id} type="button" className={canvas.portrait} title={e.part ? `${e.name}. ${e.part}` : e.name} aria-label={e.name} onClick={event => onPick(e, event.currentTarget, beat.id)} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); onMore(e, event.currentTarget, beat.id); }}>{e.image ? <Picture src={e.image} width={52} /> : <KindGlyph kind={e.kind} />}</button>)}</div> : null}
            {locked ? null : <>
              <button type="button" data-dot="next" className={styles.next} aria-label={`Add beat after ${beat.title}`} title="Add beat. Drag to link one that’s already here." onClick={event => { if (event.detail === 0) grow(beat.id); }} />
              <button type="button" className={styles.person} aria-label={`Link someone to ${beat.title}`} title="Who or what is here?" onClick={event => onLink(event.currentTarget, beat.id)}>
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true"><path d="M6 2.5v7M2.5 6h7" /></svg>
              </button>
            </>}
          </div>;
        })}
        {locked && !scene.beats.length ? <p className={styles.nothing} >Nothing recorded</p> : null}
        {lines.map(l => { const key = lineKey(l.from, l.to); if (!l.condition && writing !== key) return null; const at = cubicAt(curveBetween(leaves(l.from), spot(l.to)), .5); return <div key={key} className={styles.when} style={label({ x: at.x, y: at.y - 8 })}>
          {writing === key ? <div className={canvas.condition} data-writing onPointerDown={event => event.stopPropagation()}><Line initial={l.condition} label="Only if…" onDone={text => { setWriting(null); if (text.trim() !== (l.condition ?? "")) apply(d => describeBeatLine(d, scene.id, l.from, l.to, { condition: text })); }} /></div>
            : <button type="button" className={canvas.condition} disabled={locked} onClick={() => setWriting(key)}>{l.condition}</button>}
        </div>; })}
        {held?.guides.length ? <Guides guides={held.guides} scale={viewport.scale} /> : null}
        {band ? <div className={canvas.band} style={{ transform: `translate(${band.x}px, ${band.y}px)`, width: band.width, height: band.height, borderWidth: 1 / viewport.scale }} /> : null}
      </div>
      {group ? (p => <div className={canvas.bar} data-chrome style={{ transform: `translate(${p.x}px, ${Math.max(size.top + 8, p.y - 56)}px) translateX(-50%)` }}><div className={canvas.pill} role="toolbar" aria-label={`${selection.size} chosen`}>
        {canJoin ? <button type="button" onClick={joinPicked}>Join</button> : null}
        <button type="button" aria-haspopup="menu" onClick={event => arrangeMenu(beneath(event.currentTarget))}>Arrange</button>
        <button type="button" onClick={() => remove(selection)}>Remove</button>
      </div></div>)(worldToScreen(viewport, { x: group.x + group.width / 2, y: group.y })) : null}

      <div className={styles.ways} data-chrome>
        <button type="button" className={`${canvas.planned} ${canvas.up}`} title={`Up to ${outName}`} onClick={onBack}><UpMark />{outName}</button>
        <div className={`${canvas.pill} ${styles.foot}`}>
          {live && !locked && scene.state !== "happened" ? <><span>{live.over ? `Session ${live.session} has ended` : playing ? `Playing · Session ${live.session}` : "Not in play"}</span>{playing || live.over ? null : <button type="button" className={canvas.primary} onClick={() => live.onPlay({ scene: scene.id })}>Play this scene</button>}</>
            : scene.state === "happened" ? <span>{scene.session ? `Played · Session ${scene.session}` : "Happened before play"}</span>
            : ready?.state === "in_play" ? <><span>In Session {ready.number}</span><a className={canvas.primary} href={`/session/${ready.id}`}>Return to Stage</a></>
            : coming?.starts === scene.id ? <><span>Session {next} starts here</span>{ready ? <a className={canvas.plain} data-plain href={`/session/${ready.id}`}>Open Prepare</a> : null}</>
            : coming?.scenes.has(scene.id) ? <><span>In Session {next}</span><button type="button" className={canvas.primary} disabled={!onPrepare || preparing} onClick={() => onPrepare?.({ first: true })}>Start Session {next} here</button></>
            : <><span>Not in a session</span>{onPrepare ? <button type="button" className={canvas.plain} data-plain disabled={preparing} onClick={() => onPrepare()}>Add to Session {next}</button> : null}<button type="button" className={canvas.primary} disabled={!onPrepare || preparing} onClick={() => onPrepare?.({ first: true })}>{preparing ? "Preparing…" : `Start Session ${next} here`}</button></>}
        </div>
      </div>
      <div className={canvas.dock} data-chrome data-tool-area><CanvasToolCluster activeTool={tool} openMenu={null} onToolPress={onTool} connectAvailable={scene.beats.length > 1 || !!out.length} /></div>
      <div className={canvas.corner} data-chrome>
        <CanvasViewControls scale={viewport.scale} hasSelection={selection.size > 0} gridVisible={grid} onGridVisibleChange={onGrid} extraOptions={[board.snapping.options]} onZoomOut={() => zoomTo(1 / 1.25)} onZoomIn={() => zoomTo(1.25)} onResetZoom={actual} onFitBoard={fit} onFitSelection={fitChosen} />
      </div>
      {scene.aside && !locked ? <div className={threads.side} data-chrome><SetAside items={scene.aside.map(a => asideBeat(a, entities))} onReuse={onReuse}
        onRestore={id => { apply(d => restoreBeat(d, scene.id, id)); setSelection(new Set([id])); say("Restored."); }} onThrow={id => { apply(d => throwAwayAsideBeat(d, scene.id, id)); say("Deleted. Ctrl+Z to undo."); }} /></div> : null}
      {board.cue ? <CrossingCue {...board.cue} /> : null}
    </div>
  );
}

