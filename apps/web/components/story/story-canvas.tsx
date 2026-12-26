"use client";
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { CanvasToolCluster, CanvasViewControls, shouldShowMinimap, type CanvasTool, type MinimapMode, type PersistentCanvasTool } from "@/components/canvas/canvas-controls";
import { useSpatialCamera } from "@/components/canvas/use-spatial-camera";
import { DeskContextMenu, type DeskMenuGroup } from "@/components/desk/desk-context-menu";
import { FloatingSurface } from "@/components/ui/floating-surface";
import { materiallyContained } from "@/lib/desk/manipulation";
import { gridStep } from "@/lib/desk/selection";
import { cubicAt, curveCrosses } from "@/lib/desk/tie-layout";
import { boundsOf, clampScale, fitToBounds, panBy, rectContainsPoint, rectFromCorners, rectsIntersect, screenToWorld, wheelNavigationIntent, worldToScreen, zoomAboutCentre, zoomAt, zoomBy, type Point, type Rect, type Size, type Viewport } from "@/lib/desk/viewport";
import { prefersReducedMotion } from "@/lib/motion/shared-element";
import { leaveBy } from "@/lib/story/room";
import { wheelZoom } from "@/lib/desk/wheel-zoom";
import { APPROACH_EDGE, heavier, howFar, wayOut } from "@/lib/desk/crossing";
import { CrossingCue } from "@/components/desk/crossing-cue";
import {
  addBeat, addPiece, addToStack, answered, askWhatIf, bridgeTo, clearBelow, connect, disconnect, downstream, editBeat, editWords, fillGap, foldPast, foldScenes, fromShelf, GAP_X, insertOnLink, keepSheet, takeUp, liftOut, linkEntity, moveScenes, resizeScene,
  nameThread, onThread, pathThrough, placeBeside, putPressure, reconnect, removeBeat, removePressure, renameStory, sceneOf, sceneRect, setCards, setColour, setCondition, setPicture, setStanding, setState as setSceneState, setThread, setWays, settleScene,
  takeWay, threadOf, throwAwaySheet, toShelf, unfold, unfoldPast, unlinkEntity, type Outcome, gatherThread, nameSaga, renameFold, sagaOf, joinToThread, takeOffThread } from "@/lib/story/actions";
import { anchorRole, CARD_HEIGHT, CARD_WIDTH, GAP_WORDS, isLoose, isOn, lineState, paint, threadsOf, stateWord, textAfter, THREAD_COLOURS, type CardFace, type Entity, type Link, type PieceKind, type Scene, type SceneState, type StoryDoc } from "@/lib/story/model";
import type { Orbiter } from "@/lib/story/orbit";
import { sketchInto, type SketchPlan } from "@/lib/story/sketch";
import type { OpenStory } from "@/lib/story/store";
import { canPrepare } from "@/lib/story/start";
import type { SceneSpot } from "@/app/prepare/actions";
import { spotAt } from "@/components/prep/session-scenes";
import { offerTies, type OfferedTie } from "@/lib/story/ties";
import { beatDots, boxFor, crowdedBelow, FOLD_HEIGHT, heightsOf, INSIDE, levelOf, makeWay, nextSession, nowLine, pathOf, preparedFor, sessionAt, stacksOf, toSettle, wayMid, type Box, type Stack } from "@/lib/story/view";
import { Guides, useSnapping } from "@/components/canvas/guides";
import type { Guide } from "@/lib/canvas/snap";
import { align, distribute } from "@/lib/canvas/tidy";
import { beginning, describeArc, dropArc, moveArc, nextToPlan, planSession, redrawn, standing, stretches, type Stretch } from "@/lib/story/arcs";
import { reorder, tidyStory } from "@/lib/story/tidy";
import { CAST, castOf, joinThread, openThreads, startSpot, threadAlone, tiedTo } from "@/lib/story/threads";
import { ArcEditor, ArcLines } from "./arcs";
import { overNode, Shelf, useShelfOpen } from "@/components/shelf/shelf";
import { shelfItems } from "@/lib/story/shelf";
import { AfterSession, beneath, Following, HowItWent, Pin, SettleFirst, SheetFrame, StoryHeading, type Answer } from "./around";
import { Line } from "./beats";
import { ColourPicker, ColourRow } from "./colour";
import { FarView, linkTints, StoryMap, useRest, viewRect } from "./far";
import { isTyping, useHands, type After, type Growing, type Words } from "./hands";
import { asideOn, canSetAside, deleteAside, deleteScenes, keptWhenDeleted, restoreScene, reuseBeat, reuseBeatAlone, reuseScene, saysAnything, setAside, setAsideBeats, throwAwayAside } from "@/lib/story/aside";
import { Confirm } from "@/components/ui/confirm";
import { beatLines } from "@/lib/story/beats";
import { asideScene, missedRows, SetAside } from "./aside";
import { along, curveBetween, LinkLine } from "./links";
import { Ask, CreateMenu, EntityFinder, Newcomer, PressureEditor, type Made } from "./menus";
import { OPEN_WIDTH, OpenCard } from "./open-card";
import { KindGlyph } from "./orbit";
import { Picture } from "./picture";
import { PicturePicker } from "./picture-picker";
import { SceneCard, TitleCard } from "./scene-card";
import { SceneRoom, type LivePlay } from "./scene-room";
import { StoryTop } from "./story-top";
import { arrangeTop, gatherThreads, hasSagas, planTop } from "@/lib/story/top";
import styles from "./story.module.css";
import { castRows, OpenThreads, PartHeading, ThreadCast, useThreadsOpen } from "./threads";
import threadStyles from "./threads.module.css";
import { useNear } from "./use-near";
import { useStory, type StoryWorld } from "./use-story";

type Side = "before" | "after";
/** A piece being written. It joins the story, with its line, only once it says something. */
type Draft = { id: string; at: Point; kind: PieceKind; state: SceneState; seed?: string; ask?: string; colour?: string; /** Its first scene, or another. */ thread?: string; sheet?: boolean; beside?: { id: string; side: Side; way?: string }; into?: string; offer?: number };
type Gesture =
  | { kind: "pan"; last: Point }
  | { kind: "band"; from: Point; keep: ReadonlySet<string> }
  | { kind: "move"; from: Point; ids: ReadonlySet<string>; pressed?: string; additive?: boolean; whole?: boolean; /** What it can line up with. */ near?: { base: Rect; others: readonly Rect[] } }
  | { kind: "arc"; session: number; off: number }
  | { kind: "wire"; id: string; side: Side; way?: string }
  | { kind: "end"; link: string; end: "from" | "to"; anchor: string }
  | { kind: "carry"; entity: Entity; part?: string; /** Off the shelf, so linking it takes it up. */ kept?: boolean }
  | { kind: "beat"; sceneId: string; beatId: string; from: Point }
  | { kind: "unshelve"; id: string }
  /** An open thread, on its way to where it begins. */
  | { kind: "thread"; id: string }
  | { kind: "now"; from: number }
  | { kind: "resize"; id: string; from: Point; original: Size };
type BeatDrop = { to: "next" } | { to: "branch" } | { to: "own" } | { to: "scene"; id: string };
type Live = {
  band?: Rect; move?: { ids: ReadonlySet<string>; dx: number; dy: number }; resize?: { id: string; width: number; height: number }; into?: string;
  wire?: { from: Point; to: Point }; target?: string; held?: string; shelf?: boolean;
  carry?: { entity: Entity; at: Point; says: string }; says?: { text: string; at: Point }; now?: number; arc?: { session: number; x: number }; guides?: readonly Guide[];
};
type Overlay =
  | { kind: "menu"; point: Point; label: string; groups: readonly DeskMenuGroup[]; /** The orbit or fan it was opened from, which stays out under it. */ from?: { sceneId: string; beatId?: string } }
  | { kind: "create" }
  | { kind: "arc"; point: Point; session: number }
  | { kind: "delete"; point: Point; ids: readonly string[] }
  | { kind: "colour"; point: Point; ids: readonly string[]; thread: string }
  | { kind: "mix"; point: Point }
  | { kind: "find"; point: Point; sceneId: string; beatId?: string }
  | { kind: "newcomer"; point: Point; made: Entity; ties: readonly OfferedTie[] }
  | { kind: "part"; point: Point; sceneId: string; beatId?: string; entityId: string }
  | { kind: "lead"; point: Point; sceneId: string; beatId: string }
  | { kind: "pressure"; point: Point; id: string }
  | { kind: "saga"; point: Point; id: string; threads?: readonly string[] }
  | { kind: "stack"; point: Point; id: string }
  | { kind: "thread"; point: Point; id: string; /** It does not exist until it has a name. */ fresh?: { saga?: string } }
  | { kind: "picture"; point: Point; sceneId?: string };
/** Scenes the Librarian has proposed, standing where they would go until the GM says yes. */
export type Sketch = Readonly<{ id: string; plan: SketchPlan; busy?: boolean; onBuild: () => void; onChange?: () => void; onDrop: () => void }>;
/** What the Librarian has just added, while it can still be taken back whole. */
export type JustBuilt = Readonly<{ ids: readonly string[]; /** Scenes already there were changed, rather than new ones added. */ changed?: boolean; busy?: boolean; onUndo: () => void; onAgain?: () => void; onKeep: () => void }>;

export type StoryPlace = Readonly<{ /** What it is called. */ name: string; /** A scene, from the inside. */ inside?: string; thread?: string; saga?: string; everything?: boolean }>;
/** What a surface beside the canvas may ask of it. */
export type CanvasHold = { /** Saves everything, so the server reads the story as it looks here. A scene about to be played is no longer just possible. */ ready: (scene?: string) => Promise<unknown>; /** Goes inside a scene. */ enter: (scene: string) => void; /** Shows one part of the story again, as it was last looked at. */ show: (place: Omit<StoryPlace, "name">) => void };

export type StoryCanvasProps = {
  /** The session being played, when this is where it is played from. */
  live?: LivePlay;
  hold?: React.RefObject<CanvasHold | null>;
  /** Hears of the story each time it changes. */
  onStory?: (doc: StoryDoc) => void;
  open: OpenStory; world?: StoryWorld;
  /** Where to look first. */
  focus?: string;
  /** One thread or one saga, seen on its own from the start. */
  thread?: string;
  saga?: string;
  /** Every scene on one canvas from the start, instead of the sagas. */
  everything?: boolean;
  /** Goes up by one each time the GM asks for the top of the story. */
  home?: number;
  /** A scene to open on, from the inside. */
  inside?: string;
  /** Who and what in the world has a board of its own. */
  boards?: ReadonlySet<string>;
  /** Goes to someone's or something's own board, from a scene. */
  onEnterEntity?: (entityId: string, sceneId: string) => void;
  /** Tells whoever holds the canvas how much of the story is being looked at. Nothing said means the top. */
  onPlace?: (place: StoryPlace) => void;
  /** Remembers where this GM was standing in this world. */
  viewKey?: string;
  /** Puts a scene in the next session, or makes it the one that session starts at. */
  onPrepare?: (sceneId: string, spot?: SceneSpot) => Promise<string | null>;
  /** The session being prepared beside this, as it stands there: its scenes, and the one it starts at. */
  coming?: Readonly<{ session: number; starts?: string; scenes: ReadonlySet<string> }>;
  /** The GM is looking for a scene, and a click on one here is the answer. */
  picking?: Readonly<{ says: string; pick: (scene: { id: string; title: string }) => void; cancel: () => void }>;
  /** The scenes of the session being prepared. The rest step back. */
  tonight?: ReadonlySet<string>;
  /** Opened beside a session being prepared, with its scenes in view. */
  preparing?: readonly string[];
  /** Puts everything planned for one session into it. */
  onPrepareSession?: (session: number) => Promise<string | null>;
  /** Takes scenes into a session being prepared, and others out, after its end has moved. */
  onFitSession?: (session: number, add: readonly string[], out: readonly string[]) => Promise<string | null>;
  onOpenEntity?: (id: string) => void;
  /** A settled record is corrected with its consequences shown. */
  onCorrect?: (scene: Scene) => void;
  /** The plan behind the story, opened beside it. */
  plan?: { open: boolean; toggle: () => void };
  onAttend?: (about: { sceneId?: string; threadId?: string }) => void;
  /** Opens the Librarian with these words begun. */
  onAsk?: (opening: string) => void;
  sketch?: Sketch;
  built?: JustBuilt;
  /** Scenes that have just arrived some other way, such as a campaign's next session. They come into view. */
  show?: readonly string[];
  /** Something to tell the GM once. */
  message?: Readonly<{ text: string }> | null;
};

const NONE: ReadonlySet<string> = new Set();
const IDLE: Live = {};
const SKETCH_HEIGHT = 124;
const MOVED = 4;
const OFFERS = ["Someone answers", "It costs something", "It gets worse"];
const newId = () => crypto.randomUUID() as string;
const leaving = (b: Box): Point => ({ x: b.x + b.width, y: b.mid });
const arriving = (b: Box): Point => ({ x: b.x, y: b.mid });
/** People around a thread keep their size on screen from further out than cards can be read. */
const castScale = (scale: number) => Math.max(1, 0.75 / scale);
const said = (n: number) => `${n} ${n === 1 ? "scene" : "scenes"}`;

const NO_SCENES: readonly Scene[] = [];
/** Many cards coming into view at once are finished a few at a time, so a fast zoom never waits for them. Opening the canvas draws them all. */
function useGently(all: readonly Scene[], each = 6): ReadonlySet<string> {
  const done = useRef<ReadonlySet<string>>(new Set()), [, more] = useState(0), [settled, setSettled] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setSettled(true), 500); return () => clearTimeout(timer); }, []);
  let left = each;
  const was = done.current, ready = new Set(all.filter(s => !settled || was.has(s.id) || left-- > 0).map(s => s.id)), waiting = ready.size < all.length;
  useLayoutEffect(() => { done.current = ready; });
  useEffect(() => { if (!waiting || !each) return; const frame = requestAnimationFrame(() => more(n => n + 1)); return () => cancelAnimationFrame(frame); });
  return ready;
}

/** Whether linked people come out when the pointer rests. A matter of taste, so it belongs to this browser and not to the world. */
const CALM = "relic.story.calm";
function useCalm() {
  const [calm, set] = useState(false);
  useEffect(() => { try { set(localStorage.getItem(CALM) === "1"); } catch { /* a private window remembers nothing */ } }, []);
  return [calm, useCallback((to: boolean) => { set(to); try { localStorage.setItem(CALM, to ? "1" : "0"); } catch { /* the same */ } }, [])] as const;
}

export function StoryCanvas({ open, world, focus, thread: opensOn, saga: opensSaga, everything, home, onPlace, inside: startsInside, boards, onEnterEntity, viewKey, tonight, preparing: beside, coming: beingPrepared, picking, onPrepare, onPrepareSession, onFitSession, onOpenEntity, onCorrect, onAttend, onAsk, sketch, built, show, message, plan, live: play, hold: holder, onStory }: StoryCanvasProps) {
  const story = useStory(open, world);
  const { doc, entities, sessions, ties, current, say, notice, apply: change } = story;
  /** The one thread being looked at. The rest of the story is still there, out of sight. */
  const [asked, setAlone] = useState<string | null>(opensOn ?? null), alone = threadOf(doc, asked ?? undefined) ? asked : null;
  /** The saga being looked at. One of its threads can be open inside it. */
  const [gathered, setWithin] = useState<string | null>(() => opensSaga ?? sagaOf(open.doc, opensOn ?? open.doc.story.scenes.find(s => s.id === startsInside)?.thread ?? "")?.id ?? null), within = doc.layout.sagas?.find(s => s.id === gathered);
  /** Every scene at once. With sagas, that is one step down from the top, which shows them instead. */
  const [all, setAll] = useState(() => !!everything || !hasSagas(open.doc) || !!beside || !!sketch || !!built || !!show || !!focus && !startsInside), sagas = !beside && hasSagas(doc);
  /** Less than the whole story is in sight. */
  const part = alone ?? within?.id ?? null, partThreads = useMemo(() => alone ? [alone] : within?.threads ?? [], [alone, within]);
  const apply = useCallback<typeof change>((how, tag) => change(partThreads.length ? d => joinThread(d, how(d), partThreads) : how, tag), [partThreads, change]);
  const [threadsOpen, setThreadsOpen] = useThreadsOpen(), [met, setMet] = useState<string | null>(null), [letting, setLetting] = useState<number | null>(null);
  /** The scene the zoom is heading into, and how far along it is. */
  const [nearing, setNearing] = useState<{ name: string; amount: number } | null>(null);
  const threadList = useRef<HTMLElement>(null), beforeThread = useRef<Viewport | null>(null), hush = useRef(0);
  const { viewport, setViewport, navigate, glide } = useSpatialCamera();
  const view = useRef(viewport);
  view.current = viewport;
  const stage = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const shelf = useRef<HTMLDivElement>(null);
  const createButton = useRef<HTMLElement | null>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [tool, setTool] = useState<PersistentCanvasTool>("select");
  const [selection, setSelection] = useState(NONE);
  const [pickedLink, setPickedLink] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [growing, setGrowing] = useState<Growing | null>(null);
  const [offers, setOffers] = useState<{ from: string; way?: string; at: readonly Point[]; done: readonly number[] } | null>(null);
  const [inside, setInside] = useState<string | null>(() => startsInside && open.doc.story.scenes.some(s => s.id === startsInside) ? startsInside : null);
  const [live, setLive] = useState<Live>(IDLE);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const [writing, setWriting] = useState<string | null>(null);
  const [following, setFollowing] = useState<string | null>(null);
  /** The saga whose name the pointer is on: its threads stay lit while the rest recede. */
  const [lit, setLit] = useState<string | null>(null);
  const [back, setBack] = useState<{ x: number; session: number } | null>(null);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  /** Plans the session never reached that the GM is setting aside. The rest stay planned. */
  const [dropping, setDropping] = useState(NONE);
  const [colour, setNextColour] = useState<string | undefined>();
  const [shelfOpen, setShelfOpen] = useShelfOpen(!!world);
  const [preparing, setPreparing] = useState(false);
  const [travelling, setTravelling] = useState<"pan" | "zoom" | null>(null);
  const [space, setSpace] = useState(false);
  const [minimap, setMinimap] = useState<MinimapMode>("auto");
  const [grid, setGrid] = useState(false);
  const [calm, setCalm] = useCalm();
  const [resting, rest] = useRest();
  const snapping = useSnapping();
  const heights = useRef<Record<string, number>>({});
  const [measured, remeasured] = useState(0);
  const gesture = useRef<{ start: Point; moved: boolean; pointer: number; what: Gesture } | null>(null);
  const touches = useRef(new Map<number, Point>());
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useLayoutEffect(() => {
    const node = stage.current;
    if (!node) return;
    const measure = () => setSize({ width: node.clientWidth, height: node.clientHeight });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(node);
    return () => watch.disconnect();
  }, []);

  /** The Librarian's proposal, drawn into the story exactly as it would be built, with room already made for it. */
  const sketched = useMemo(() => {
    const drawn = !part && sketch && sketchInto(doc, sketch.plan);
    if (!drawn || "refused" in drawn || !drawn.added.length) return null;
    const ids = new Set(drawn.added), at = drawn.doc.layout.at;
    return {
      at, scenes: drawn.doc.story.scenes.filter(s => ids.has(s.id)), links: drawn.doc.story.links.filter(l => ids.has(l.from) || ids.has(l.to)),
      gone: new Set([...drawn.closed, ...drawn.cut.map(l => l.id)]), boxes: new Map(drawn.added.map(id => [id, boxFor("cards", 1, at[id]!, SKETCH_HEIGHT)]))
    };
  }, [doc, part, sketch]);

  /* ——— What stands where ——— */
  const level = levelOf(viewport.scale);
  const near = useNear(viewport.scale), unzoom = level === "titles" ? near : 1;
  const opening = useOpening();
  const folds = useMemo(() => level === "points" || part ? [] : stacksOf(doc), [doc, level, part]);
  const away = useMemo(() => { const m = new Map<string, string>(); for (const s of folds) for (const x of s.scenes) m.set(x.id, s.fold.id); return m; }, [folds]);
  /** A thread put away: each scene is a point where it stands, on the thread's own line. */
  const points = useMemo(() => folds.flatMap(f => f.thread ? f.scenes : []), [folds]);
  const shelved = useMemo(() => new Set(doc.layout.shelf), [doc.layout.shelf]);
  const only = useMemo(() => partThreads.length ? threadAlone(doc, partThreads) : null, [doc, partThreads]);
  const scenes = useMemo(() => doc.story.scenes.filter(s => (!only || only.on.has(s.id) || only.through.has(s.id)) && !shelved.has(s.id) && !away.has(s.id) && !sketched?.gone.has(s.id)), [away, doc.story.scenes, only, shelved, sketched]);
  const opened = opening.id ? sceneOf(doc, opening.id) : undefined;
  const boxes = useMemo(() => {
    const map = new Map<string, Box>(), scale = 1 / unzoom;
    for (const s of scenes) {
      const at = (sketched ?? doc.layout).at[s.id] ?? { x: 0, y: 0 }, moved = live.move?.ids.has(s.id), custom = live.resize?.id === s.id ? live.resize : doc.layout.sizes?.[s.id], width = custom?.width ?? CARD_WIDTH, height = custom?.height ?? heightsOf(heights.current, s.id);
      map.set(s.id, boxFor(level, scale, moved ? { x: at.x + live.move!.dx, y: at.y + live.move!.dy } : at, height, width));
    }
    for (const s of points) {
      const at = doc.layout.at[s.id] ?? { x: 0, y: 0 }, moved = live.move?.ids.has(s.id), custom = doc.layout.sizes?.[s.id], width = custom?.width ?? CARD_WIDTH, height = custom?.height ?? heightsOf(heights.current, s.id);
      map.set(s.id, boxFor("points", scale, moved ? { x: at.x + live.move!.dx, y: at.y + live.move!.dy } : at, height, width));
    }
    for (const s of folds) {
      const first = s.thread && map.get(s.scenes[0]!.id);
      map.set(s.fold.id, first ? { x: first.x - 8, y: first.mid - 12, width: 16, height: 24, mid: first.mid } : stackBox(s, level, scale, live.move?.ids.has(s.scenes[0]!.id) ? live.move : undefined));
    }
    const base = opening.id && map.get(opening.id);
    if (opening.id && base && level === "cards") {
      const grown = { width: base.width + (OPEN_WIDTH - base.width) * opening.t, height: base.height + (opening.height - base.height) * opening.t };
      for (const [id, by] of makeWay(base, grown, [...map].filter(([id]) => id !== opening.id))) { const b = map.get(id)!; map.set(id, { ...b, x: b.x + by.x, y: b.y + by.y, mid: b.mid + by.y }); }
      map.set(opening.id, { ...base, ...grown });
    }
    return map;
    // `measured` stands for the heights, which live in a ref.
  }, [doc.layout.at, doc.layout.sizes, folds, level, live.move, live.resize, measured, opening.height, opening.id, opening.t, points, scenes, sketched, unzoom]);
  /** Where each scene is, whatever the zoom: what the story map draws. */
  const spots = useMemo(() => new Map(scenes.map(s => { const at = (sketched ?? doc.layout).at[s.id] ?? { x: 0, y: 0 }, custom = doc.layout.sizes?.[s.id], b = boxFor("points", 1, at, custom?.height ?? heightsOf(heights.current, s.id), custom?.width ?? CARD_WIDTH); return [s.id, { x: b.x, y: b.y }] as const; })), [doc.layout, measured, scenes, sketched]);
  const boxOf = (id: string): Box => draft?.id === id ? boxFor("cards", 1, draft.at, heightsOf(heights.current, id)) : boxes.get(id) ?? boxFor(level, viewport.scale, doc.layout.at[id] ?? { x: 0, y: 0 });

  const byId = useMemo(() => new Map(doc.story.scenes.map(s => [s.id, s])), [doc.story.scenes]);
  const tints = useMemo(() => linkTints(doc), [doc]);
  const colours = useMemo(() => new Map(doc.story.threads.map(t => [t.id, paint(t.colour)])), [doc.story.threads]);
  /** The scenes several threads run through, and which. */
  const runs = useMemo(() => new Map(scenes.flatMap(s => s.also?.length ? [[s.id, threadsOf(s).flatMap(id => threadOf(doc, id) ?? [])] as const] : [])), [doc, scenes]);
  const wired = useMemo(() => ({ in: new Set(doc.story.links.map(l => l.to)), out: new Set(doc.story.links.map(l => l.from)) }), [doc.story.links]);
  /** Lines to a scene in a stack run to the stack, once. */
  const lines = useMemo(() => {
    const seen = new Set<string>(), alone = new Set(points.map(s => s.id)), shownAs = (id: string) => alone.has(id) ? id : away.get(id) ?? id;
    return doc.story.links.flatMap(link => {
      const a = shownAs(link.from), b = shownAs(link.to), key = `${a}>${b}>${a === link.from ? link.way ?? "" : ""}`;
      if (only && ![link.from, link.to].every(id => only.on.has(id) || only.through.has(id))) return [];
      if (a === b || shelved.has(link.from) || shelved.has(link.to) || seen.has(key) || [link.id, a, b].some(id => sketched?.gone.has(id))) return [];
      seen.add(key);
      return [{ link, a, b }];
    });
  }, [away, doc.story.links, only, points, shelved, sketched]);
  const ends = (a: string, b: string, way?: string) => {
    const from = boxOf(a), to = boxOf(b), p = leaving(from), q = arriving(to), ways = level === "cards" && way && from.width ? byId.get(a)?.ways : undefined, i = ways?.findIndex(w => w.id === way) ?? -1;
    return { x1: p.x, y1: ways && i >= 0 ? wayMid(from, ways.length, i) : p.y, x2: q.x, y2: q.y };
  };
  const meeting = useMemo(() => { const m = new Map<string, Set<string>>(); for (const l of doc.story.links) { const t = tints.get(l.id) ?? ""; for (const id of [l.from, l.to]) { const s = m.get(id) ?? new Set(); s.add(t); m.set(id, s); } } return new Set([...m].filter(([, s]) => s.size > 1).map(([id]) => id)); }, [doc.story.links, tints]);
  const crowded = useMemo(() => level === "cards" ? crowdedBelow(boxes, new Set(scenes.filter(s => s.beats.length).map(s => s.id))) : NONE, [boxes, level, scenes]);

  /* Following someone, or looking back, quiets everything else. */
  const followed = following ? entities.get(following) : undefined;
  const trail = useMemo(() => following ? pathOf([...scenes, ...points].filter(s => s.entities.some(e => e.entityId === following)), boxes) : [], [boxes, following, points, scenes]);
  /** Folded scenes still count in story time, where their stack stands. */
  const [timed, stands] = useMemo(() => [[...scenes, ...folds.flatMap(f => f.scenes)], folds.length ? new Map([...boxes, ...folds.flatMap(f => f.scenes.flatMap(x => { const own = f.thread && boxes.get(x.id), b = own ? { ...own, x: own.x - CARD_WIDTH / 2, width: CARD_WIDTH } : boxes.get(f.fold.id); return b ? [[x.id, b] as const] : []; }))]) : boxes] as const, [boxes, folds, scenes]);
  /** Now belongs to the whole story, so it stays where it is however little of the story is in sight. */
  const now = useMemo(() => { if (!part) return nowLine(timed, stands, sessions); const all = standing(doc, heights.current); return nowLine(doc.story.scenes.filter(s => all.has(s.id)), all, sessions); }, [doc, measured, part, sessions, stands, timed]);
  /** Threads the world already has a card for. One named a moment ago gets its card with the next save. */
  const saidBefore = useMemo(() => new Set(open.doc.story.threads.filter(t => t.name).map(t => t.id)), [open]);
  const cast = useMemo(() => partThreads.length ? castOf(doc, partThreads, entities, ties) : [], [doc, entities, partThreads, ties]);
  const waiting = useMemo(() => openThreads(doc).filter(t => !within || within.threads.includes(t.id)), [doc, within]);
  /** The sessions marked out ahead of Now. */
  const planned = useMemo(() => stretches(live.arc ? moveArc(doc, sessions, live.arc.session, live.arc.x, heights.current) : doc, sessions, standing(doc, heights.current)), [doc, live.arc, measured, sessions]);
  /** How the sessions stood before the GM began moving their ends, until they say whether the sessions should follow. */
  const [stood, setStood] = useState<readonly Stretch[] | null>(null);
  const [asks] = useMemo(() => stood && onFitSession && !live.arc ? redrawn(doc, stood, planned) : [], [doc, live.arc, onFitSession, planned, stood]);
  const dragged = live.arc?.session;
  const looking = live.now !== undefined ? sessionAt(timed, stands, live.now) : back?.session;
  const isBack = looking !== undefined && !!now && (live.now ?? back!.x) < now.x - 24;
  const faded = useMemo(() => {
    // While its end is dragged, a session shows what it would hold.
    if (dragged) { const held = new Set(planned.find(s => s.session === dragged)?.scenes); return new Set([...scenes, ...points].filter(s => !held.has(s.id)).map(s => s.id)); }
    if (following) { const keep = new Set(trail); return new Set([...scenes, ...points].filter(s => !keep.has(s.id)).map(s => s.id)); }
    if (isBack) { const ahead = (s: Scene) => s.state !== "happened" || (s.session ?? 0) > looking!; return new Set([...[...scenes, ...points].filter(ahead).map(s => s.id), ...folds.filter(f => f.scenes.every(ahead)).map(f => f.fold.id)]); }
    if (only) { const theirs = met && cast.find(m => m.entity.id === met)?.scenes; return theirs?.length ? new Set(scenes.filter(s => !theirs.includes(s.id)).map(s => s.id)) : only.through; }
    const saga = lit && doc.layout.sagas?.find(s => s.id === lit);
    if (saga) return new Set([...scenes, ...points].filter(s => !saga.threads.some(id => isOn(s, id))).map(s => s.id));
    if (tonight) return new Set([...[...scenes, ...points].filter(s => !tonight.has(s.id)).map(s => s.id), ...folds.filter(f => !f.scenes.some(s => tonight.has(s.id))).map(f => f.fold.id)]);
    return NONE;
  }, [cast, doc.layout.sagas, folds, following, isBack, lit, looking, met, only, points, scenes, tonight, trail]);

  /* What if, and what is waiting to be settled. */
  const sheetScenes = scenes.filter(s => s.sheet);
  const sheetRects = [...sheetScenes.map(s => boxOf(s.id)), ...(draft?.sheet ? [boxOf(draft.id)] : [])], sheetBounds = level !== "points" ? boundsOf(sheetRects) : null;
  const sheet = sheetBounds && { x: sheetBounds.x - 30, y: sheetBounds.y - 72, width: Math.max(470, sheetBounds.width + 60), height: sheetBounds.height + 72 + 108 };
  const played = useMemo(() => new Set(sessions.flatMap(s => s.state === "played" ? s.reached ?? [] : [])), [sessions]);
  const [later, setLater] = useState(false);
  /** The session the GM is going through. Nothing on the cards asks about it until they say so. */
  const [reviewing, setReviewing] = useState<string | null>(null);
  const unsettled = useMemo(() => later || part ? null : toSettle(doc, sessions), [doc, later, part, sessions]);
  /** A scene the table never got to is “not yet” until the GM says otherwise, and one they say it of is a plan to keep or set aside. */
  const outcome = useMemo(() => {
    if (!unsettled) return null;
    const reached = new Set(unsettled.session.reached), missed = new Set([...unsettled.unplayed.scenes, ...unsettled.scenes.filter(s => reached.size && !reached.has(s.id))].map(s => s.id)), given = Object.fromEntries(unsettled.scenes.flatMap(s => { const a = answers[s.id] ?? (missed.has(s.id) ? { how: "not yet" as const } : undefined); return a ? [[s.id, a]] : []; })) as Record<string, Answer>;
    const extra = unsettled.scenes.filter(s => !missed.has(s.id) && given[s.id]?.how === "not yet" && canSetAside(doc, s));
    const rows = missedRows({ scenes: [...unsettled.unplayed.scenes.filter(s => !given[s.id] || given[s.id]!.how === "not yet"), ...extra], beats: unsettled.unplayed.beats }), here = new Set(rows.map(r => r.key));
    return { given, rows, missed, aside: new Set([...dropping].filter(k => here.has(k))) };
  }, [answers, doc, dropping, unsettled]);

  /* ——— Where the GM is standing ——— */
  /** Room for the open threads, when they are listed. */
  const listed = waiting.length && threadsOpen ? 276 : 0;
  const inset = () => { const css = stage.current && getComputedStyle(stage.current), px = (name: string) => parseFloat(css?.getPropertyValue(name) || "") || 0; return { left: px("--workspace-left-inset") + 92, right: px("--workspace-right-inset") + px("--workspace-focus-inset") + 24 + (alone ? 0 : listed), top: 168 + (beside ? 54 : 0), bottom: (sketch || built ? 168 : 96) + (shelfOpen ? 96 : 0) }; };
  const gutter = () => Math.min(260, Math.max(96, ...doc.story.threads.map(t => t.name.length * 6.6))) + (doc.layout.sagas?.length ? 150 + doc.layout.sagas.length * 8 : 0);
  const frame = (rects: readonly Rect[], more: { top?: number; bottom?: number; right?: number } = {}) => {
    const room = inset(), bounds = boundsOf(rects);
    room.top += more.top ?? 0; room.bottom += more.bottom ?? 0; room.right += more.right ?? 0;
    // Far enough out, a thread's name stands to its left. Once scenes are only dots, the last one's name stands to its right.
    const reaches = () => bounds ? levelOf(Math.min((size.width - room.left - room.right) / bounds.width, (size.height - room.top - room.bottom) / bounds.height)) : "cards";
    // Scenes that can be read come before a clear view of the list beside them, which can be shut.
    const list = more.right ?? (alone ? 0 : listed);
    if (list && reaches() !== "cards") { room.right -= list; if (reaches() !== "cards") room.right += list; }
    if (reaches() !== "cards") { room.left += gutter(); if (reaches() === "points") room.right += 176; }
    const clear = { width: Math.max(200, size.width - room.left - room.right), height: Math.max(160, size.height - room.top - room.bottom) };
    const v = fitToBounds(bounds, clear, 16);
    return { ...v, x: v.x + room.left, y: v.y + room.top };
  };
  const rectsFor = (ids?: Iterable<string>): Rect[] => {
    if (ids) { const at = current(), off = new Set(at.layout.shelf); return [...ids].filter(id => !off.has(id)).map(id => sceneRect(at, id, heights.current)); }
    if (part) return threadRects(partThreads);
    return fullRects();
  };
  /** The whole story includes where Now stands, and room for its name. */
  const fullRects = (): Rect[] => {
    const at = current(), off = new Set(at.layout.shelf), found = at.story.scenes.filter(s => !off.has(s.id)).map(s => sceneRect(at, s.id, heights.current)), top = Math.min(...found.map(r => r.y));
    return [...found, ...(sheet ? [sheet] : []), ...(now && found.length ? [{ x: now.x - 80, y: top, width: 160, height: 0 }] : [])];
  };
  /** The scenes of these threads, or the spot the first one will take. */
  const threadRects = (ids: readonly string[]): Rect[] => { const at = current(), off = new Set(at.layout.shelf), on = [...threadAlone(at, ids).on].filter(s => !off.has(s)); return on.length ? on.map(s => sceneRect(at, s, heights.current)) : [{ ...startSpot(at, now?.x, heights.current), width: CARD_WIDTH, height: CARD_HEIGHT }]; };
  /** All of it, with the people and places around it. They keep their size from far off, so they need the same room at any zoom. */
  const framePart = (ids: readonly string[] = partThreads) => {
    const rects = threadRects(ids), width = boundsOf(rects)!.width, who = castOf(current(), ids, entities, ties), near = frame(rects), rows = castRows(who, width, castScale(near.scale)), deep = (n: number) => n ? CAST.off + (n - 1) * CAST.row : 0;
    return frame(rects, { top: deep(rows.above) + (rows.above ? 26 : 0), bottom: deep(rows.below) + (rows.below ? 14 : 0) });
  };
  const fit = (ids?: Iterable<string>) => navigate(!ids && part ? framePart() : frame(rectsFor(ids)));
  const showNow = (rect: Rect, scale = view.current.scale, smooth = true) => {
    const room = inset(), next = { scale, x: room.left + (size.width - room.left - room.right) / 2 - (rect.x + rect.width / 2) * scale, y: room.top + (size.height - room.top - room.bottom) / 2 - (rect.y + rect.height / 2) * scale };
    if (smooth) navigate(next); else setViewport(next);
  };
  /** Nudge the view only as far as it takes to see something. */
  const reveal = (r: Rect) => {
    const room = inset(), a = worldToScreen(view.current, r), b = worldToScreen(view.current, { x: r.x + r.width, y: r.y + r.height });
    const dx = a.x < room.left ? room.left - a.x : b.x > size.width - room.right ? size.width - room.right - b.x : 0, dy = a.y < room.top - 20 ? room.top - 20 - a.y : b.y > size.height - room.bottom ? size.height - room.bottom - b.y : 0;
    if (dx || dy) navigate(panBy(view.current, dx, dy));
  };

  /** The scenes being asked about, clear of the panel that asks and with room for the answers below them. */
  const askView = () => frame(rectsFor(new Set([...unsettled!.scenes, ...unsettled!.unplayed.scenes, ...unsettled!.unplayed.beats.map(b => b.scene)].map(s => s.id))), { bottom: 170 + (outcome?.rows.length ? 34 + Math.min(220, outcome.rows.length * 46) : 0) });
  /** Open where the GM left off, or on the whole story if it can be read, or around Now if it is longer than that. */
  const framed = useRef(false), kept = viewKey ? `relic.story.view.${viewKey}` : null;
  useEffect(() => {
    if (!size.width || framed.current) return;
    framed.current = true;
    if (part) { setViewport(framePart()); return; }
    const aim = focus && current().story.scenes.find(s => s.id === focus || s.id === focus.split("/")[1] || isOn(s, focus.split("/")[0]!));
    if (aim) { const ids = aim.id === focus ? [aim.id] : focus.includes("/") ? [aim.id] : onThread(current(), focus); if (ids instanceof Set) setViewport(frame(rectsFor(ids))); else { showNow(sceneRect(current(), aim.id), 1, false); pick(ids); } return; }
    const theirs = beside?.filter(id => byId.has(id) && current().layout.at[id]);
    if (theirs?.length) { setViewport(frame(rectsFor(theirs))); return; }
    if (unsettled && !inside) { setViewport(askView()); return; }
    try { const was = kept && JSON.parse(localStorage.getItem(kept) ?? "null"); if (was && [was.x, was.y, was.scale].every(Number.isFinite)) { const v = { x: was.x, y: was.y, scale: clampScale(was.scale) }; if (rectsFor().some(r => rectsIntersect(r, viewRect(v, size)))) { setViewport(v); return; } } } catch { /* a private window remembers nothing */ }
    const whole = frame(rectsFor());
    if (whole.scale >= 0.55 || !now) setViewport(whole);
    else showNow({ x: now.x, y: boundsOf(scenes.filter(s => s.state !== "possible").slice(-6).map(s => sceneRect(doc, s.id)))?.y ?? 0, width: 0, height: 260 }, 0.8, false);
  // Once, when there is first somewhere to stand.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.width]);
  useEffect(() => {
    if (!kept || !framed.current || inside || part || !all) return;
    const timer = setTimeout(() => { try { localStorage.setItem(kept, JSON.stringify(viewport)); } catch { /* the same */ } }, 600);
    return () => clearTimeout(timer);
  }, [all, inside, kept, part, viewport]);

  useEffect(() => { if (message) say(message.text); }, [message, say]);
  /** Show work whole and clear of the panels, unless it already is. */
  const bring = (rects: readonly Rect[]) => {
    const room = inset(), whole = boundsOf(rects);
    if (!whole) return;
    const a = worldToScreen(view.current, whole), b = worldToScreen(view.current, { x: whole.x + whole.width, y: whole.y + whole.height });
    // From far out, names stand to the left of their thread. They need to clear the buttons too.
    if (levelOf(view.current.scale) !== "cards") room.left += gutter();
    if (view.current.scale < 0.5 || a.x < room.left || a.y < room.top - 40 || b.x > size.width - room.right || b.y > size.height - room.bottom) navigate(frame(rects));
  };
  /** What the Librarian brings belongs to the whole story, so that is where the GM sees it. */
  const news = `${sketch?.id ?? ""}/${(built?.ids ?? show)?.join() ?? ""}`, heard = useRef(news);
  useEffect(() => { if (heard.current === news) return; heard.current = news; if (news !== "/") { setAlone(null); setWithin(null); setAll(true); beforeThread.current = null; } }, [news]);
  const whole = all && sagas, saga = within?.id;
  const named = inside ? byId.get(inside)?.title || "Untitled scene" : alone ? threadOf(doc, alone)?.name || "Unnamed thread" : within ? within.name : whole ? "Full story" : "Story";
  useEffect(() => { onPlace?.({ name: named, inside: inside ?? undefined, thread: alone ?? undefined, saga, everything: !alone && !saga && whole || undefined }); }, [alone, inside, named, onPlace, saga, whole]);
  /** How each part was last looked at, for coming back to it. */
  const lookedAt = useRef(new Map<string, Viewport>()), part_ = alone ?? saga ?? "";
  useEffect(() => { if (size.width && !inside) lookedAt.current.set(part_, viewport); }, [inside, part_, size.width, viewport]);
  /** So does what the Librarian has just built or changed. */
  const builtKey = (built?.ids ?? show)?.filter(id => byId.has(id)).join();
  useEffect(() => {
    if (builtKey && size.width && !inside) bring(rectsFor(builtKey.split(",")));
  // Only when the work itself is new.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [builtKey, size.width]);
  /** A new sketch comes into view with what it joins. */
  const sketchSeen = useRef<string | null>(null);
  useEffect(() => {
    if (!sketch || !sketched || !size.width || sketchSeen.current === sketch.id) return;
    const first = sketchSeen.current === null && !framed.current;
    sketchSeen.current = sketch.id;
    if (inside || first) return;
    const near = new Set(sketched.links.flatMap(l => [l.from, l.to])), rects = [...sketched.boxes.values(), ...[...near].flatMap(id => sketched.boxes.has(id) ? [] : sketched.at[id] ? [{ ...sketched.at[id]!, width: CARD_WIDTH, height: CARD_HEIGHT }] : [])];
    bring(rects);
  // Only when the sketch itself is new, or there is first somewhere to show it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sketch?.id, !!sketched, size.width]);

  const local = useCallback((event: { clientX: number; clientY: number }): Point => {
    const box = surface.current?.getBoundingClientRect();
    return { x: event.clientX - (box?.left ?? 0), y: event.clientY - (box?.top ?? 0) };
  }, []);
  const toClient = (p: Point): Point => { const box = surface.current?.getBoundingClientRect(), s = worldToScreen(view.current, p); return { x: s.x + (box?.left ?? 0), y: s.y + (box?.top ?? 0) }; };
  const goInside = (id: string) => { setNearing(null); setDraft(null); setEditing(null); opening.close(); setOffers(null); setInside(id); pick([id]); };
  useEffect(() => { onStory?.(doc); }, [doc, onStory]);
  useImperativeHandle(holder, () => ({ ready: scene => { if (scene && sceneOf(current(), scene)?.state === "possible") apply(d => setSceneState(d, [scene], "planned")); return story.flush(); }, enter: goInside, show: to => {
    const thread = to.thread && threadOf(current(), to.thread) ? to.thread : null, group = current().layout.sagas?.find(s => s.id === to.saga), scene = to.inside && sceneOf(current(), to.inside) ? to.inside : null;
    clearUp(); beforeThread.current = null;
    setAlone(thread); setWithin(group?.id ?? null); setAll(!sagas || !!to.everything);
    const was = lookedAt.current.get(thread ?? group?.id ?? "");
    if (was) setViewport(was); else if (thread || group) setViewport(framePart(thread ? [thread] : group!.threads)); else if (!sagas || to.everything) setViewport(frame(fullRects(), { right: listed }));
    if (scene) { setInside(scene); pick([scene]); }
  } }));
  /* The board follows play, unless the GM is looking at something else. */
  const playedAt = play?.here?.scene, tableWas = useRef(playedAt);
  useEffect(() => {
    const was = tableWas.current; tableWas.current = playedAt;
    if (playedAt && playedAt !== was && (inside ? inside === was : !was) && sceneOf(current(), playedAt)) goInside(playedAt);
  // Only when play moves to another scene.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playedAt]);
  const comeOut = () => {
    const id = inside;
    setInside(null); hush.current = performance.now() + 450;
    if (!id || !sceneOf(current(), id)) return;
    // Going from room to room can lead off the thread or out of the saga. The scene then stands in its own.
    if (only ? !only.on.has(id) && !only.through.has(id) : sagas && !all) {
      const own = threadsOf(sceneOf(current(), id)).find(t => threadOf(current(), t)?.name), home = own && sagaOf(current(), own);
      setAlone(home || !sagas || all || !own ? null : own); setWithin(home && !all ? home.id : null); beforeThread.current = null;
      if (!own) setAll(true);
    }
    showNow(sceneRect(current(), id, heights.current), 1, false);
    focusCard(id);
  };
  /** Whatever was half done is let go before the GM looks at more or less of the story. */
  const clearUp = () => { stop(); setDraft(null); setEditing(null); opening.close(); setOffers(null); setGrowing(null); setOverlay(null); setInside(null); setFollowing(null); setBack(null); setNaming(null); setLit(null); setMet(null); setLetting(null); setTool("select"); pick([]); hush.current = performance.now() + 450; };
  // Nothing is left to look down on once the last saga goes, so every scene is.
  useEffect(() => { if (!sagas && !all) setAll(true); }, [all, sagas]);
  const atTop = sagas && !all && !part && !inside;
  /** One thread and what surrounds it. Everything else steps out of sight, and keeps its place. */
  const openThread = (id: string) => {
    if (!threadOf(current(), id)) return;
    clearUp();
    if (atTop) { beforeThread.current = null; setWithin(sagaOf(current(), id)?.id ?? null); } else if (!alone) beforeThread.current = view.current;
    setAlone(id); if (atTop) setViewport(framePart([id])); else navigate(framePart([id]));
    requestAnimationFrame(() => surface.current?.focus({ preventScroll: true }));
  };
  /** A saga's threads, and nothing else. */
  const openSaga = (id: string) => {
    const theirs = current().layout.sagas?.find(s => s.id === id);
    if (!theirs) return;
    clearUp(); beforeThread.current = null; setAlone(null); setWithin(id); setAll(false); setViewport(framePart(theirs.threads));
    requestAnimationFrame(() => surface.current?.focus({ preventScroll: true }));
  };
  /** Every scene there is, on one canvas. */
  const showAll = () => { clearUp(); beforeThread.current = null; setAlone(null); setWithin(null); setAll(true); setViewport(frame(fullRects(), { right: listed })); requestAnimationFrame(() => surface.current?.focus({ preventScroll: true })); };
  /** The top of the story: its sagas, or every scene when nothing has been gathered yet. */
  const goTop = () => { clearUp(); beforeThread.current = null; setAlone(null); setWithin(null); setAll(!sagas); if (!sagas) navigate(frame(fullRects(), { right: listed })); };
  const asksHome = useRef(home);
  useEffect(() => { if (asksHome.current === home) return; asksHome.current = home; goTop(); });
  const leaveThread = () => {
    setDraft(null); setEditing(null); opening.close(); setOffers(null); setGrowing(null); setAlone(null); setMet(null); setLetting(null); pick([]);
    if (beforeThread.current) navigate(beforeThread.current); else if (within) navigate(framePart(within.threads)); else if (all) navigate(frame(fullRects(), { right: listed }));
    beforeThread.current = null;
    // What is left of the same turn of the wheel isn't meant for the story.
    hush.current = performance.now() + 450;
    surface.current?.focus({ preventScroll: true });
  };
  /** What is around the part of the story in sight. Nothing is around the top. */
  const around = alone ? { name: within?.name ?? (all ? "the full story" : doc.story.name), leave: leaveThread } : within || sagas && all ? { name: doc.story.name, leave: goTop } : null;
  /** Zooming out past a thread or a saga is the way back to the story around it. */
  const lettingGo = (to: number): boolean => {
    if (!around) return false;
    const { start, leave } = wayOut((part ? framePart() : frame(fullRects())).scale), closer = to > view.current.scale;
    if (to > start) { setLetting(null); return false; }
    const amount = howFar(to, start, leave);
    if (!closer && amount >= 1) { around.leave(); return true; }
    setLetting(amount);
    return false;
  };
  const wheel = useRef<(event: WheelEvent) => void>(() => {});
  wheel.current = event => {
    if (event.ctrlKey || event.metaKey) event.preventDefault();
    // A scene is a board of its own, and does its own zooming.
    if (inside || atTop) return;
    if (!(event.target instanceof Node) || !surface.current?.contains(event.target)) return;
    event.preventDefault();
    if (gesture.current?.moved && gesture.current.what.kind !== "pan") return;
    const zooming = wheelNavigationIntent(event) === "zoom";
    setTravelling(zooming ? "zoom" : "pan");
    clearTimeout(settle.current);
    settle.current = setTimeout(() => setTravelling(null), 220);
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? size.height : 1, at = local(event);
    if (!zooming) { setViewport(v => panBy(v, -event.deltaX * unit, -event.deltaY * unit)); return; }
    const { factor, notch } = wheelZoom(event, size.height);
    if (factor < 1 && performance.now() < hush.current) return;
    glide(at, factor, notch, next => {
      const into = next.scale >= INSIDE && view.current.scale < INSIDE ? sceneAt(screenToWorld(view.current, at)) : undefined;
      if (into) { goInside(into); return true; }
      const ahead = next.scale > APPROACH_EDGE ? byId.get(sceneAt(screenToWorld(view.current, at)) ?? "") : undefined;
      setNearing(ahead && next.scale < INSIDE ? { name: ahead.title || "this scene", amount: howFar(next.scale, APPROACH_EDGE, INSIDE) } : null);
      return lettingGo(next.scale);
    }, (from, to) => {
      if (to > from) return to > APPROACH_EDGE && from < INSIDE && sceneAt(screenToWorld(view.current, at)) ? heavier(from, to, APPROACH_EDGE, INSIDE) : to;
      if (!around) return to;
      const { start, leave } = wayOut((part ? framePart() : frame(fullRects())).scale);
      return heavier(from, to, start, leave);
    });
  };
  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    const on = (event: WheelEvent) => wheel.current(event);
    node.addEventListener("wheel", on, { passive: false });
    return () => { node.removeEventListener("wheel", on); clearTimeout(settle.current); };
  }, []);

  /* ——— Choosing ——— */
  const pick = useCallback((ids: Iterable<string>) => { setSelection(new Set(ids)); setPickedLink(null); }, []);
  const focusCard = (id: string) => requestAnimationFrame(() => stage.current?.querySelector<HTMLElement>(`[data-scene="${id}"]`)?.focus({ preventScroll: true }));
  const [sole] = selection.size === 1 ? selection : [];
  /** The next session: the one being prepared beside this, or whichever is waiting. */
  const waitingFor = sessions.find(s => s.state === "planned" || s.state === "ready"), nextUp = beingPrepared ?? { session: waitingFor?.number ?? nextSession(sessions), starts: waitingFor?.starts, scenes: new Set(waitingFor?.scenes) };
  /** What can be said about a scene and that session. */
  const startable = (id: string | undefined) => { const scene = id ? byId.get(id) : undefined; return !!onPrepare && !play && canPrepare(doc, scene) && scene.kind !== "anchor"; };
  useEffect(() => {
    const here = new Set(doc.story.scenes.map(s => s.id));
    setSelection(was => [...was].every(id => here.has(id)) ? was : new Set([...was].filter(id => here.has(id))));
    setPickedLink(was => was && doc.story.links.some(l => l.id === was) ? was : null);
    setInside(was => was && here.has(was) ? was : null);
    setOffers(was => was && here.has(was.from) ? was : null);
  }, [doc]);
  const picked = inside ?? sole, pickedThread = byId.get(picked ?? "")?.thread ?? doc.story.links.filter(l => l.id === pickedLink).map(l => byId.get(l.to)?.thread)[0];
  useEffect(() => { onAttend?.({ sceneId: picked, threadId: pickedThread ?? alone ?? undefined }); }, [alone, onAttend, picked, pickedThread]);

  /* ——— Writing ——— */
  const begin = (next: Partial<Draft> & { at: Point }) => {
    const beside = next.beside && sceneOf(current(), next.beside.id);
    setEditing(null); opening.close(); setGrowing(null); setOverlay(null);
    if (next.offer === undefined) setOffers(null);
    const full: Draft = { id: newId(), kind: "scene", state: beside?.state === "possible" || beside?.sheet || next.sheet ? "possible" : "planned", ...(beside?.sheet ? { sheet: true } : {}), ...next };
    setDraft(full);
    pick([]);
    if (view.current.scale < 0.55) showNow({ ...full.at, width: CARD_WIDTH, height: CARD_HEIGHT }, 1); else reveal({ ...full.at, width: CARD_WIDTH, height: CARD_HEIGHT + 20 });
  };
  const beginBeside = (id: string, side: Side = "after", extra: Partial<Draft> = {}) => begin({ ...extra, at: placeBeside(current(), id, side, heights.current), beside: { id, side, ...(extra.beside?.way ? { way: extra.beside.way } : {}) } });
  const beginAt = (point: Point, extra: Partial<Draft> = {}) => begin({ ...extra, at: { x: point.x - CARD_WIDTH / 2, y: point.y - 30 } });
  const middle = () => { const room = inset(); return screenToWorld(view.current, { x: room.left + (size.width - room.left - room.right) / 2, y: room.top + (size.height - room.top - room.bottom) / 2 }); };

  const make = (kind: Made, seed?: string) => {
    setOverlay(null);
    const tint = colour ? { colour } : {};
    if (kind === "pressure") {
      const id = newId();
      apply(d => putPressure(d, { id, name: "", next: "", filled: 0, steps: 6 }));
      requestAnimationFrame(() => { const at = stage.current?.querySelector(`[data-pressure="${id}"]`); setOverlay({ kind: "pressure", id, point: at ? beneath(at) : { x: size.width - 400, y: 120 } }); });
      return;
    }
    if (kind === "gap") {
      const id = newId();
      apply((d): StoryDoc | Outcome => {
        const at = sole ? placeBeside(d, sole, "after", heights.current) : clearBelow(d, { x: middle().x - CARD_WIDTH / 2, y: middle().y - 42 }, heights.current);
        const put = addPiece(d, { id, kind: "gap", title: GAP_WORDS, ...(sole && sceneOf(d, sole)?.sheet ? { sheet: true } : {}) }, at);
        return sole ? connect(put, sole, id) : put;
      });
      pick([id]); focusCard(id);
      return;
    }
    setNextColour(undefined);
    if (sole && kind === "anchor") { const r = sceneRect(current(), sole); begin({ kind, ...tint, at: clearBelow(current(), { x: r.x + 2 * (CARD_WIDTH + GAP_X), y: r.y }, heights.current), beside: { id: sole, side: "after" } }); }
    else if (sole) beginBeside(sole, "after", { kind, ...tint, seed });
    else beginAt(middle(), { kind, ...tint, seed });
  };

  /** Three nudges to start from. They are questions, not content, and work without the Librarian. */
  const offerFrom = (from: string, way?: string) => {
    const d = current(), base = sceneRect(d, from, heights.current), x = base.x + base.width + GAP_X, step = 92;
    const column = { x, y: base.y - step, width: CARD_WIDTH, height: step * 3 }, clear = !rectsFor(d.story.scenes.map(s => s.id)).some(r => rectsIntersect(r, column));
    const top = clear ? base.y + base.height / 2 - step * 1.5 + 8 : clearBelow(d, { x, y: base.y }, heights.current).y;
    setOffers({ from, way, at: OFFERS.map((_, i) => ({ x, y: top + i * step })), done: [] });
    pick([from]);
    reveal({ x, y: top, width: CARD_WIDTH, height: step * 3 });
  };
  const takeOffer = (i: number) => { if (offers) begin({ at: offers.at[i]!, offer: i, ask: OFFERS[i], state: offers.done.length || sceneOf(current(), offers.from)?.state === "possible" ? "possible" : "planned", beside: { id: offers.from, side: "after", way: offers.way } }); };

  const done = (id: string, words: Words | null, after: After) => {
    if (answers[id]?.how === "different") {
      if (words?.title) setAnswers({ ...answers, [id]: { how: "different", words: { title: words.title, text: words.text } } });
      setEditing(null);
      return;
    }
    const making = draft?.id === id ? draft : null, kept = words && (words.title || words.text || words.ways?.length) ? words : null;
    if (making) {
      setDraft(null);
      if (!kept) { if (after !== "away") surface.current?.focus({ preventScroll: true }); if (making.offer !== undefined) setOffers(null); return; }
      apply((d): StoryDoc | Outcome => {
        const known = threadOf(d, making.thread ?? alone ?? undefined)?.id, thread = known ?? (making.colour ? newId() : undefined);
        const base = thread && !known ? nameThread(d, { id: thread, name: "", colour: making.colour! }) : d;
        const added = addPiece(base, { id, title: kept.title, text: kept.text, kind: making.kind, state: making.state, ...(kept.ways?.length ? { ways: kept.ways } : {}), ...(thread ? { thread } : {}), ...(making.sheet ? { sheet: true } : {}) }, { x: Math.round(making.at.x), y: Math.round(making.at.y) });
        const joined: Outcome = making.into ? insertOnLink(added, making.into, id)
          : !making.beside ? { doc: added }
          : making.beside.side === "before" ? connect(added, id, making.beside.id)
          : making.kind === "anchor" ? bridgeTo(added, id, newId(), making.beside.id)
          : connect(added, making.beside.id, id, making.beside.way ? { way: making.beside.way } : {});
        return joined.doc ? joined : added; // whatever it was joining has gone: keep the words
      });
    } else {
      setEditing(null);
      if (kept) apply(d => { const worded = editWords(d, id, { title: kept.title, text: kept.text }); return kept.ways ? setWays(worded, id, kept.ways) : worded; });
    }
    if (making?.offer !== undefined && offers) {
      const spent = [...offers.done, making.offer], next = OFFERS.findIndex((_, i) => !spent.includes(i));
      setOffers(next < 0 ? null : { ...offers, done: spent });
      if (after === "next" && next >= 0) { begin({ at: offers.at[next]!, offer: next, ask: OFFERS[next], state: "possible", beside: { id: offers.from, side: "after", way: offers.way } }); return; }
    }
    if (after === "next") beginBeside(id);
    else if (after === "stay") { pick([id]); focusCard(id); }
  };
  /** Scenes open where they stand. Shorter things are written straight onto the card. */
  const edit = (id: string) => {
    const scene = sceneOf(current(), id);
    if (!scene) return;
    setDraft(null); setOffers(null); pick([id]);
    if (scene.record) { if (scene.record === "review" && onCorrect) correct(scene); else goInside(id); return; }
    if (view.current.scale < 0.55) showNow(sceneRect(current(), id, heights.current), 1);
    if (scene.kind === "scene") { const r = sceneRect(current(), id, heights.current); opening.open(id, r.height); reveal({ ...r, width: OPEN_WIDTH, height: 380 }); }
    else setEditing(id);
  };

  const deleteNow = (ids: readonly string[], stays?: boolean) => {
    if (apply(d => deleteScenes(d, ids))) say(`${ids.length === 1 ? "Deleted" : `${said(ids.length)} deleted`}.${stays ? " Played scenes stay." : ""} Ctrl+Z to undo.`);
    pick([]); surface.current?.focus({ preventScroll: true });
  };
  /** Asks first, unless there is nothing written to lose. */
  const askDelete = (ids: Iterable<string>, at?: Point) => {
    const all = [...ids], going = all.filter(id => { const s = sceneOf(current(), id); return s && !s.record; });
    if (!going.length) { if (all.length) say("Already played. Open it to edit or remove it."); return; }
    if (!going.some(id => saysAnything(sceneOf(current(), id)!))) { deleteNow(going, going.length < all.length); return; }
    const card = stage.current?.querySelector(`[data-scene="${going[0]}"]`);
    setOverlay({ kind: "delete", point: at ?? (card ? beneath(card) : { x: innerWidth / 2, y: innerHeight / 2 }), ids: going });
  };
  const remove = (at?: Point) => { if (pickedLink) apply(d => disconnect(d, pickedLink)); else askDelete(selection, at); };
  /** Join two chosen scenes left to right, without needing to drag. */
  const joinPicked = () => {
    const [a, b] = selection;
    if (!a || !b || selection.size !== 2) return false;
    const [from, to] = boxOf(a).x <= boxOf(b).x ? [a, b] : [b, a];
    apply(d => connect(d, from, to));
    return true;
  };
  const gather = (ids: ReadonlySet<string>) => { const id = newId(); apply(d => foldScenes(d, { id, name: said(ids.size), members: [...ids] })); pick([]); };
  const shelve = (ids: ReadonlySet<string>) => { const ok = [...ids].filter(id => { const s = byId.get(id); return s && (s.record ? isLoose(s) : s.state !== "happened"); }); if (ok.length) { apply(d => toShelf(d, new Set(ok))); setShelfOpen(true); pick([]); } if (ok.length < ids.size) say("Played scenes stay."); };
  /** Plans the story has moved past. A session that already has one keeps its copy. */
  const putAside = (ids: ReadonlySet<string>) => {
    const ok = [...ids].filter(id => canSetAside(current(), sceneOf(current(), id))), ready = ok.flatMap(id => preparedFor(sessions, id)?.number ?? [])[0];
    if (!ok.length) return;
    apply(d => setAside(d, ok)); pick([]); surface.current?.focus({ preventScroll: true });
    say(`${ok.length === 1 ? "Set aside" : `${said(ok.length)} set aside`}.${ready ? ` Session ${ready} still has it prepared.` : ""}${ok.length < ids.size ? " Played scenes stay." : ""} Ctrl+Z to undo.`);
  };
  const restorePlan = (id: string) => {
    if (!apply(d => restoreScene(d, id, heights.current))) return;
    const at = current().layout.at[id]!; pick([id]); reveal({ ...at, width: CARD_WIDTH, height: CARD_HEIGHT }); say("Restored.");
  };
  /** A copy goes to the end of another thread, or to the next session. The first stays set aside. */
  const reuse = (id: string, thread?: string) => {
    const made = newId(), d = current(), on = d.story.scenes.filter(s => thread && isOn(s, thread) && !d.layout.shelf.includes(s.id) && !s.sheet).sort((a, b) => sceneRect(d, a.id).x - sceneRect(d, b.id).x).at(-1);
    apply(d => reuseScene(d, id, { id: made, newId }, on ? placeBeside(d, on.id, "after", heights.current) : startSpot(d, now?.x, heights.current), thread));
    if (!part || partThreads.some(t => isOn(sceneOf(current(), made)!, t))) { pick([made]); reveal({ ...current().layout.at[made]!, width: CARD_WIDTH, height: CARD_HEIGHT }); }
    return made;
  };
  const reuseMenu = (id: string, point: Point) => {
    const from = current().story.aside?.find(a => a.id === id)?.scene, next = sessions.find(s => s.state === "planned" || s.state === "ready");
    if (!from) return;
    const others = current().story.threads.filter(t => t.name.trim() && !isOn(from, t.id));
    openMenu(point, "Reuse", [
      { actions: [...(onPrepare ? [{ label: next ? `In Session ${next.number}` : "In the next session", onSelect: () => void prepare(reuse(id)) }] : []), { label: "As a new scene", onSelect: () => { reuse(id); say("Copied."); } }] },
      ...(others.length ? [{ label: "On another thread", actions: others.map(t => ({ label: t.name, swatch: paint(t.colour), onSelect: () => { reuse(id, t.id); say(`Copied to “${t.name}”.`); } })) }] : [])
    ]);
  };
  /** Another scene for a beat that was set aside, or one of its own. */
  const reuseBeatMenu = (sceneId: string, beatId: string, point: Point) => {
    const d = current(), others = d.story.scenes.filter(s => s.id !== sceneId && s.title.trim() && s.kind === "scene" && s.state !== "happened" && !s.record && !s.sheet && !d.layout.shelf.includes(s.id)).sort((a, b) => sceneRect(d, a.id).x - sceneRect(d, b.id).x).slice(0, 12);
    openMenu(point, "Reuse", [
      { actions: [{ label: "As a new scene", onSelect: () => { apply(d => reuseBeatAlone(d, sceneId, beatId, newId(), placeBeside(d, sceneId, "after", heights.current))); say("Copied to a new scene."); } }] },
      ...(others.length ? [{ label: "In another scene", actions: others.map(s => ({ label: s.title, onSelect: () => { apply(d => reuseBeat(d, sceneId, beatId, s.id, newId())); say(`Copied to “${s.title}”.`); } })) }] : [])
    ]);
  };
  const place = (id: string) => { const m = middle(); apply(d => fromShelf(d, id, clearBelow(d, { x: Math.round(m.x - CARD_WIDTH / 2), y: Math.round(m.y - 40) }, heights.current))); pick([id]); focusCard(id); };
  /** A card on the shelf joins the scene that is chosen. */
  const linkKept = (id: string) => {
    const [to] = selection, name = entities.get(id)?.name ?? "It";
    if (!to || selection.size > 1 || !byId.has(to) || byId.get(to)?.record) { say(`Choose a scene first.`); return; }
    if (apply(d => takeUp(linkEntity(d, to, { entityId: id }), id))) say(`${name} added.`);
  };
  const shelfMenu = (id: string, point: Point) => {
    const scene = byId.get(id), name = scene?.title || entities.get(id)?.name || "Picture";
    openMenu(point, name, [{ actions: scene
      ? [{ label: "Add to Story", onSelect: () => place(id) }, ...(scene.record ? [] : [{ label: "Delete", destructive: true, onSelect: () => askDelete([id], point) }])]
      : [{ label: "Add to selected scene", disabled: selection.size !== 1, onSelect: () => linkKept(id) }, ...(onOpenEntity ? [{ label: "Open", onSelect: () => onOpenEntity(id) }] : []), { label: "Remove from Shelf", onSelect: () => apply(d => takeUp(d, id)) }] }]);
  };
  const spare = () => THREAD_COLOURS.find(c => !doc.story.threads.some(t => t.colour === c)) ?? "blue";
  const nameLine = (sceneId: string) => {
    const known = sceneOf(current(), sceneId)?.thread;
    if (known && threadOf(current(), known)) { setNaming(known); return; }
    const id = newId();
    apply(d => setColour(d, sceneId, spare(), id), `thread:${id}`);
    setNaming(id);
  };
  const whatIf = (id: string) => {
    const r = sceneRect(current(), id, heights.current), low = Math.max(...fullRects().filter(o => o.x < r.x + 3 * (CARD_WIDTH + GAP_X) && o.x + o.width > r.x).map(o => o.y + o.height));
    begin({ sheet: true, ask: "What if…", at: sheetScenes.length ? placeBeside(current(), id, "after", heights.current) : { x: r.x + CARD_WIDTH + GAP_X, y: low + 150 }, beside: { id, side: "after" } });
  };

  /* ——— Menus ——— */
  const openMenu = (point: Point, label: string, groups: readonly DeskMenuGroup[], from?: { sceneId: string; beatId?: string }) => setOverlay({ kind: "menu", point, label, groups, from });
  /** Something in an orbit's menu was chosen, so the orbit goes in. */
  const [chosen, setChosen] = useState(false);
  useEffect(() => { if (chosen) setChosen(false); }, [chosen]);
  /** Which saga a thread belongs to. Only a named thread can be gathered. */
  const sagaActions = (id: string, point: Point): DeskMenuGroup[] => {
    const all = current().layout.sagas ?? [], mine = sagaOf(current(), id);
    return threadOf(current(), id)?.name ? [{ label: "Saga", actions: [
      ...all.map(s => ({ label: s.name, checked: s === mine, onSelect: () => apply(d => gatherThread(d, id, s)) })),
      { label: all.length ? "New saga…" : "New saga with this…", onSelect: () => setOverlay({ kind: "saga", point, id: newId(), threads: [id] }) },
      ...(mine ? [{ label: "Remove from saga", onSelect: () => apply(d => gatherThread(d, id, undefined)) }] : [])
    ] }] : [];
  };
  const sagaMenu = (id: string, point: Point): DeskMenuGroup[] => [{ actions: [{ label: "Open saga", onSelect: () => openSaga(id) }, { label: "Rename…", onSelect: () => setOverlay({ kind: "saga", point, id }) }] }];
  const threadActions = (id: string): DeskMenuGroup => {
    const thread = threadOf(current(), id), whole = new Set(current().story.scenes.flatMap(s => s.thread === id ? [s.id] : []));
    return { label: thread?.name || "This thread", actions: [
      { label: thread?.name ? "Rename" : "Name this thread", onSelect: () => setNaming(id) },
      ...(alone === id ? [] : [{ label: "Open thread", onSelect: () => openThread(id) }]),
      ...(onAsk && thread?.name ? [{ label: "Ask the Librarian…", onSelect: () => onAsk(`About the thread “${thread.name}”: `) }] : []),
      { label: "Fold thread", disabled: whole.size < 2, onSelect: () => { const fold = newId(); apply(d => foldScenes(d, { id: fold, name: thread?.name || "Thread", members: [...whole] })); if (alone) leaveThread(); } }
    ] };
  };
  /** A thread the story hasn't reached. */
  const beginThread = (id: string) => begin({ at: startSpot(current(), now?.x, heights.current), thread: id });
  const waitingMenu = (id: string, point: Point) => {
    const thread = threadOf(current(), id);
    if (thread) openMenu(point, thread.name, [{ actions: [
      { label: "Open thread", onSelect: () => openThread(id) }, ...(atTop ? [] : [{ label: "Add a scene", onSelect: () => beginThread(id) }]), ...(onOpenEntity && saidBefore.has(id) ? [{ label: "Open card", onSelect: () => onOpenEntity(id) }] : []),
      { label: "Rename…", onSelect: () => setOverlay({ kind: "thread", point, id }) }, ...(onAsk ? [{ label: "Ask the Librarian…", onSelect: () => onAsk(`About the thread “${thread.name}”: `) }] : [])
    ] }, ...sagaActions(id, point)]);
  };
  /** Every thread that has a name, whether or not the story has reached it. A scene can be on several. */
  const threadMenu = (ids: ReadonlySet<string>, point: Point, about: DeskMenuGroup["actions"] = []) => {
    const at = current(), has = (thread: string) => [...ids].every(id => { const s = sceneOf(at, id); return !!s && isOn(s, thread); });
    openMenu(point, about.length ? "Thread" : "Add to thread", [...(about.length ? [{ actions: about }] : []), { label: "Threads", actions: at.story.threads.filter(t => t.name.trim()).map(t => { const on = has(t.id); return { label: t.name, swatch: paint(t.colour), checked: on, many: true, keepOpen: true, onSelect: () => { apply(d => on ? takeOffThread(d, ids, t.id) : joinToThread(d, ids, t.id)); threadMenu(ids, point, about); if (on && partThreads.includes(t.id)) say(`Removed from “${t.name}”.`); else if (part && !partThreads.includes(t.id)) say(`Added to “${t.name}”.`); } }; }) }]);
  };
  const sceneMenu = (id: string, point: Point) => {
    const scene = sceneOf(current(), id);
    if (!scene) return;
    if (!selection.has(id)) pick([id]);
    const many = selection.has(id) && selection.size > 1 ? selection : new Set([id]), locked = !!scene.record, next = sessions.find(s => s.state === "planned" || s.state === "ready"), played = sessions.filter(s => s.state === "played").at(-1)?.number;
    const state = (to: SceneState, label: string) => ({ label, checked: scene.state === to, disabled: locked, onSelect: () => apply(d => setSceneState(d, many, to, to === "happened" ? played : undefined)) });
    const colours = { label: scene.thread ? "Colour…" : "Colour…", swatch: scene.thread ? paint(threadOf(current(), scene.thread)?.colour) : undefined, onSelect: () => setOverlay({ kind: "colour", point, ids: [...many], thread: scene.thread ?? newId() }) };
    const onto = current().story.threads.some(t => t.name.trim() && t.id !== (many.size === 1 ? scene.thread : undefined)) ? [{ label: "Add to thread…", keepOpen: true, onSelect: () => threadMenu(many, point) }] : [];
    if (many.size > 1) { openMenu(point, said(many.size), [{ actions: [...(part ? [] : [{ label: "Fold into a stack", shortcut: "G", onSelect: () => gather(many) }]), ...onto, colours, { label: "Arrange…", keepOpen: true, onSelect: () => arrangeMenu(point) }, { label: "Move to Shelf", onSelect: () => shelve(many) }, ...([...many].some(id => canSetAside(current(), sceneOf(current(), id))) ? [{ label: "Set aside", onSelect: () => putAside(many) }] : []), ...(onAsk ? [{ label: "Make scenes…", onSelect: () => workIn(many) }] : [])] }, { label: "These are", actions: [state("happened", played ? "Played" : "Happened"), state("planned", "Planned"), state("possible", "Possible")] }, { actions: [{ label: "Delete…", shortcut: "Del", destructive: true, onSelect: () => askDelete(many, point) }] }]); return; }
    openMenu(point, scene.title || "Scene", [
      { actions: [
        ...(scene.record === "review" && onCorrect ? [{ label: "Edit event…", onSelect: () => correct(scene) }] : locked ? [] : [{ label: scene.kind === "gap" ? "Edit scene" : "Open", shortcut: "Enter", onSelect: () => edit(id) }]),
        { label: "Open board", shortcut: "Double-click", onSelect: () => goInside(id) },
        ...(play && !play.over && scene.state !== "happened" && !scene.sheet && play.here?.scene !== id ? [{ label: "Play this scene", onSelect: () => play.onPlay({ scene: id }) }] : []),
        ...(startable(id) ? [...(nextUp.starts === id ? [] : [{ label: `Start Session ${nextUp.session} here`, onSelect: () => void prepare(id, { first: true }) }]), ...(nextUp.scenes.has(id) ? [] : [{ label: `Add to Session ${nextUp.session}`, onSelect: () => void prepare(id) }])] : []),
        ...(onAsk && scene.title ? [{ label: "Ask the Librarian…", onSelect: () => onAsk(`About “${scene.title}”: `) }] : [])
      ] },
      { label: "Add", actions: [{ label: "Scene after", shortcut: "Tab", onSelect: () => beginBeside(id) }, { label: "Scene before", onSelect: () => beginBeside(id, "before") }, { label: "Three choices", onSelect: () => offerFrom(id) }, { label: "What if…", onSelect: () => whatIf(id) }] },
      ...(locked ? [] : [{ label: "Here", actions: [{ label: "Link a card…", onSelect: () => setOverlay({ kind: "find", point, sceneId: id }) }, { label: "Add a beat", onSelect: () => setGrowing({ sceneId: id }) }, { label: scene.image ? "Change the picture…" : "Add a picture…", onSelect: () => setOverlay({ kind: "picture", point, sceneId: id }) }] }]),
      { actions: [{ label: "Thread…", swatch: colours.swatch, keepOpen: true, onSelect: () => threadMenu(many, point, [...threadsOf(scene).filter(t => t !== alone).map((t, _, all) => ({ label: all.length > 1 ? `Open “${threadOf(current(), t)?.name || "Unnamed thread"}”` : "Open thread", onSelect: () => openThread(t) })), colours, ...(threadOf(current(), scene.thread)?.name ? [] : [{ label: "Name thread", onSelect: () => nameLine(id) }]), ...(scene.thread && !threadOf(current(), scene.thread)?.name ? [{ label: "Remove from thread", onSelect: () => { apply(d => takeOffThread(d, [id], scene.thread!)); } }] : [])]) }] },
      ...(locked ? [] : [{ label: "This is", actions: [state("happened", stateWord({ state: "happened", session: scene.state === "happened" ? scene.session : played })), state("planned", "Planned"), state("possible", "Possible")] }]),
      ...(isLoose(scene) ? [{ actions: [{ label: "Move back to Shelf", onSelect: () => shelve(new Set([id])) }] }] : []),
      ...(locked ? [] : [{ actions: [...(scene.state === "happened" ? [] : [{ label: "Move to Shelf", onSelect: () => shelve(new Set([id])) }]), ...(canSetAside(current(), scene) ? [{ label: "Set aside", onSelect: () => putAside(new Set([id])) }] : []), { label: "Delete…", shortcut: "Del", destructive: true, onSelect: () => askDelete([id], point) }] }])
    ]);
  };
  /** What a line still ahead is to the story. Once both its scenes are played there is nothing left to say. */
  const standingMenu = (link: Link): DeskMenuGroup[] => {
    const from = byId.get(link.from), to = byId.get(link.to), now = from && to ? lineState(link, from.state, to.state) : "happened";
    return now === "happened" ? [] : [{ label: "This step is", actions: ([["essential", "Essential"], ["planned", "Planned"], ["possible", "Possible"]] as const).map(([as, label]) => ({ label, checked: now === as, onSelect: () => apply(d => setStanding(d, link.id, as)) })) }];
  };
  /** Where a beat could lead besides what follows it here: another scene, or one that doesn't exist yet. Those closest in the story come first. */
  const leadMenu = (sceneId: string, beatId: string, point: Point) => {
    const d = current(), here = sceneRect(d, sceneId), from = sceneOf(d, sceneId), far = (id: string) => { const r = sceneRect(d, id); return Math.hypot(r.x - here.x, r.y - here.y); };
    const others = d.story.scenes.filter(s => s.id !== sceneId && s.title.trim() && s.kind !== "gap" && s.kind !== "idea" && s.state !== "happened" && !s.sheet === !from?.sheet && !d.layout.shelf.includes(s.id) && !d.story.links.some(l => l.from === sceneId && l.to === s.id)).sort((a, b) => far(a.id) - far(b.id)).slice(0, 8);
    openMenu(point, "Link to scene", [
      { actions: [{ label: "New scene…", keepOpen: true, onSelect: () => setOverlay({ kind: "lead", point, sceneId, beatId }) }] },
      { label: "Nearby", actions: others.map(s => ({ label: s.title, onSelect: () => apply(d => leaveBy(d, sceneId, beatId, s.id)) })) }
    ]);
  };
  const leadToNew = (sceneId: string, beatId: string, title: string) => {
    const id = newId();
    apply(d => { const from = sceneOf(d, sceneId)!; return leaveBy(addPiece(d, { id, title, state: from.state === "possible" ? "possible" : "planned", ...(from.thread ? { thread: from.thread } : {}), ...(from.sheet ? { sheet: true } : {}) }, placeBeside(d, sceneId, "after", heights.current)), sceneId, beatId, id); });
  };
  const beatMenu = (sceneId: string, beatId: string, point: Point) => {
    const scene = sceneOf(current(), sceneId), beat = scene?.beats.find(b => b.id === beatId);
    if (!scene || !beat) return;
    openMenu(point, beat.title, [
      { actions: [{ label: "Add beat", onSelect: () => setGrowing(beatLines(scene.beats).some(l => l.from === beatId) ? { sceneId, from: beatId } : { sceneId, after: beatId }) }, { label: "Link a card…", onSelect: () => setOverlay({ kind: "find", point, sceneId, beatId }) }, { label: "Turn into a scene", onSelect: () => { const id = newId(); apply(d => liftOut(d, sceneId, beatId, id, placeBeside(d, sceneId, "after", heights.current))); pick([id]); } }] },
      { actions: [{ label: "Set aside", onSelect: () => { apply(d => setAsideBeats(d, sceneId, [beatId])); say("Set aside."); } }, { label: "Remove", destructive: true, onSelect: () => apply(d => removeBeat(d, sceneId, beatId)) }] }
    ]);
  };
  const entityMenu = (sceneId: string, beatId: string | undefined, who: Orbiter, at: Element) => {
    const point = beneath(at), scene = sceneOf(current(), sceneId), from = { sceneId, beatId };
    const chooses = (groups: readonly DeskMenuGroup[]) => groups.map(g => ({ ...g, actions: g.actions.map(a => ({ ...a, onSelect: () => { setChosen(true); a.onSelect(); } })) }));
    if (who.members) { openMenu(point, who.name, [{ actions: who.members.flatMap(id => { const e = entities.get(id); return e ? [{ label: e.name, keepOpen: true, onSelect: () => entityMenu(sceneId, beatId, e, at) }] : []; }) }], from); return; }
    openMenu(point, who.name, chooses([
      { label: who.part, actions: [...(onOpenEntity ? [{ label: "Open", onSelect: () => onOpenEntity(who.id) }] : []), ...(onEnterEntity ? [{ label: "Open board", onSelect: () => enterBoard(who.id, sceneId) }] : []), { label: "Show scenes", onSelect: () => { setInside(null); follow(who.id); } }, ...(scene?.record ? [] : [{ label: who.part ? "Edit role…" : "Role…", onSelect: () => setOverlay({ kind: "part", point, sceneId, beatId, entityId: who.id }) }])] },
      ...(scene?.record ? [] : [{ actions: [{ label: beatId ? "Remove from beat" : "Remove from scene", destructive: true, onSelect: () => apply(d => unlinkEntity(d, sceneId, who.id, beatId)) }] }])
    ]), from);
  };
  /** A picture or a name takes the GM to who or what it is, beside the story. Everything else is in their menu. */
  const pressed = useRef({ id: "", at: 0 });
  const openWho = (sceneId: string, beatId: string | undefined, who: Orbiter, at: Element) => {
    // Pressed twice, whoever has a board of their own opens it, as they do everywhere else.
    const again = pressed.current.id === who.id && performance.now() - pressed.current.at < 450;
    pressed.current = { id: who.id, at: performance.now() };
    if (again && onEnterEntity && boards?.has(who.id)) return enterBoard(who.id, sceneId);
    if (who.members || !onOpenEntity) return entityMenu(sceneId, beatId, who, at);
    void story.present(who.id).then(() => onOpenEntity(who.id));
    // The panel opens beside the canvas, so the scene they came from stays in sight.
    if (!inside) setTimeout(() => reveal(boxOf(sceneId)), 420);
  };
  const enterBoard = (id: string, sceneId: string) => { void story.present(id).then(() => onEnterEntity?.(id, sceneId)); };
  const follow = (id: string) => { if (part) { setAlone(null); setWithin(null); beforeThread.current = null; } setAll(true); setBack(null); setFollowing(id); pick([]); const on = current().story.scenes.filter(s => s.entities.some(e => e.entityId === id)).map(s => s.id); if (on.length) fit(on); };
  const onContextMenu = (event: React.MouseEvent) => {
    // Holding a finger on a scene brings out what is linked to it instead.
    if ((event.nativeEvent as PointerEvent).pointerType === "touch" && (event.target as Element).closest("[data-scene]")) { event.preventDefault(); return; }
    const target = event.target as Element;
    if (target.closest("[data-editing]") && !target.closest("[data-scene]")) return;
    event.preventDefault();
    if (gesture.current?.moved) return;
    stop();
    const point = { x: event.clientX, y: event.clientY }, id = target.closest<Element>("[data-scene]")?.getAttribute("data-scene"), link = doc.story.links.find(l => l.id === target.closest("[data-link]")?.getAttribute("data-link")), fold = doc.layout.folds.find(f => f.id === target.closest("[data-fold]")?.getAttribute("data-fold"));
    if (id) sceneMenu(id, point);
    else if (fold) openMenu(point, fold.name, [{ actions: [{ label: "Open stack", onSelect: () => apply(d => unfold(d, fold.id)) }, ...(own => own ? [{ label: "Open thread", onSelect: () => openThread(own) }] : [])(folds.find(f => f.fold.id === fold.id)?.thread), ...(fold.session === undefined && !folds.find(f => f.fold.id === fold.id)?.thread ? [{ label: "Name stack…", onSelect: () => setOverlay({ kind: "stack", point, id: fold.id }) }] : [])] }]);
    else if (link) { const thread = byId.get(link.to)?.thread ?? byId.get(link.from)?.thread, at = screenToWorld(view.current, local(event)); setPickedLink(link.id); setSelection(NONE); openMenu(point, "Line", [{ actions: [{ label: "Add a scene here", onSelect: () => beginAt(at, { into: link.id }) }, { label: link.condition ? "Change condition" : "Only if…", onSelect: () => setWriting(link.id) }, ...(thread ? [] : [{ label: "Name this thread", onSelect: () => nameLine(link.to) }])] }, ...standingMenu(link), ...(thread ? [threadActions(thread), ...sagaActions(thread, point)] : []), { actions: [{ label: "Remove line", shortcut: "Del", destructive: true, onSelect: () => apply(d => disconnect(d, link.id)) }] }]); }
    else { const at = screenToWorld(view.current, local(event)), past = doc.layout.folds.some(f => f.session !== undefined), canFold = !part && doc.story.scenes.some(s => s.state === "happened" && s.session !== undefined);
      openMenu(point, "Story", [{ label: "Add here", actions: [{ label: "Scene", shortcut: "Double-click", onSelect: () => beginAt(at) }, { label: "Anchor", onSelect: () => beginAt(at, { kind: "anchor" }) }, { label: "Choice", onSelect: () => beginAt(at, { kind: "choice" }) }, { label: "Gap", onSelect: () => { const g = newId(); apply(d => addPiece(d, { id: g, kind: "gap", title: GAP_WORDS }, { x: at.x - CARD_WIDTH / 2, y: at.y - 42 })); pick([g]); } }, { label: "Idea", onSelect: () => beginAt(at, { kind: "idea" }) }] },
        { actions: [...(part || planned.length && at.x <= planned.at(-1)!.to + 60 || at.x <= (now?.x ?? -Infinity) ? [] : [{ label: `End Session ${nextArc} here`, onSelect: () => planNext(at.x) }]), { label: selection.size > 1 ? "Tidy up what’s selected" : "Tidy up", shortcut: "Shift T", disabled: scenes.length < 2 || !!part && selection.size < 2, onSelect: straighten }] },
        { actions: [...(around ? [{ label: `Up to ${around.name}`, shortcut: "Esc", onSelect: around.leave }] : []), { label: alone ? "Fit thread" : within ? "Fit saga" : "Fit story", shortcut: "F", disabled: !doc.story.scenes.length, onSelect: () => fit() }, { label: "Select everything", shortcut: "Ctrl A", disabled: !doc.story.scenes.length, onSelect: () => pick(scenes.map(s => s.id)) }, ...(canFold ? [{ label: past ? "Unfold past sessions" : "Fold past sessions", onSelect: () => apply(d => past ? unfoldPast(d) : foldPast(d, newId)) }] : [])] }]); }
  };

  /** The correction opens beside the canvas, so the scene it is about comes clear of it. */
  const correct = (scene: Scene) => { onCorrect?.(scene); setTimeout(() => reveal(boxOf(scene.id)), 420); };

  const titled = (ids: readonly string[]) => ids.length > 2 ? said(ids.length) : ids.map(id => `“${byId.get(id)?.title || "Untitled"}”`).join(" and ");
  const planNext = (at?: number) => {
    const before = current(), after = planSession(before, sessions, heights.current, at), made = stretches(after, sessions).at(-1);
    apply(() => after);
    if (!made) return;
    reveal({ x: made.to - 20, y: middle().y, width: 160, height: 0 });
    say(`Session ${made.session} added.`);
  };
  const moveEnd = (session: number, x: number, key?: string) => { const was = planned; setStood(now => now ?? (live.arc ? stretches(doc, sessions, standing(doc, heights.current)) : was)); apply(d => moveArc(d, sessions, session, x, heights.current), key); };
  /** The session takes in what now stands before its end, and lets go of what doesn't. */
  const refill = async ({ session, add, out }: NonNullable<typeof asks>) => {
    if (!onFitSession) return;
    setPreparing(true);
    await story.flush();
    const problem = await onFitSession(session, add, out).catch(() => "Couldn’t connect. Try again.");
    if (!problem) { await story.refresh(); setStood(null); }
    setPreparing(false);
    say(problem ?? `Session ${session} updated.`);
  };
  const prepareAll = async (session: number) => {
    if (!onPrepareSession) return;
    setPreparing(true);
    await story.flush();
    const problem = await onPrepareSession(session).catch(() => "Couldn’t connect. Try again.");
    setPreparing(false);
    if (problem) say(problem); else { await story.refresh(); say(`Session ${session} is ready to prepare.`); }
  };
  /** One Undo puts everything back. */
  const inOrder = (how: Parameters<typeof reorder>[2]) => apply(d => reorder(d, sessions, how, heights.current, selection));
  const straighten = () => { if (part && selection.size < 2) { say("Choose scenes to tidy."); return; } const some = selection.size > 1 ? selection : undefined, was = current(), tidied = tidyStory(was, sessions, heights.current, some); if (tidied === was) { say("Already in order."); return; } apply(() => tidied); say("Tidied. Ctrl+Z to undo."); };
  const arrangeMenu = (point: Point) => openMenu(point, "Arrange", [
    { actions: [{ label: "Tidy up", shortcut: "Shift T", onSelect: straighten }] },
    { label: "Line up", actions: ([["Left edges", "left"], ["Tops", "top"], ["Middles", "middle"]] as const).map(([label, edge]) => ({ label, onSelect: () => inOrder(items => align(items, edge)) })) },
    ...(selection.size > 2 ? [{ label: "Space evenly", actions: [{ label: "Across", onSelect: () => inOrder(items => distribute(items, "across")) }, { label: "Down", onSelect: () => inOrder(items => distribute(items, "down")) }] }] : [])
  ]);
  /** Loose thoughts go to the Librarian, who sketches them as scenes for the GM to accept. */
  const workIn = (ids: Iterable<string>) => { const words = [...ids].flatMap(id => { const s = sceneOf(current(), id); return s?.title ? [`“${s.title}”`] : []; }); if (words.length) onAsk?.(`Work ${words.length === 1 ? "this" : "these"} into the story as scenes: ${words.join(", ")}. `); };

  const prepare = async (id: string, spot?: SceneSpot) => {
    if (!onPrepare) return;
    const held = beingPrepared?.scenes.has(id);
    setPreparing(true);
    // Getting it ready for the table is deciding to play it.
    if (sceneOf(current(), id)?.state === "possible") apply(d => setSceneState(d, [id], "planned"));
    await story.flush();
    const problem = await onPrepare(id, spot).catch(() => "Couldn’t connect. Try again.");
    setPreparing(false);
    if (problem) { say(problem); return; }
    await story.refresh();
    const title = `“${sceneOf(current(), id)?.title || "That scene"}”`;
    say(spot?.first ? `Session ${nextUp.session} starts at ${title}.` : `${title} ${held ? "moved in" : "added to"} Session ${nextUp.session}.`);
  };
  /** A click answers whoever was looking for a scene. */
  const choose = (id: string) => { const scene = sceneOf(current(), id), played = scene?.state === "happened"; if (canPrepare(current(), scene)) picking?.pick({ id, title: scene.title || "Untitled" }); else say(played ? "Already played. Choose a scene still ahead." : "Choose a scene."); };
  /** Prepare, beside the canvas, takes scenes dropped on it. */
  const overSession = (ids: ReadonlySet<string>, event: { clientX: number; clientY: number }) => {
    const spot = beingPrepared && onPrepare && ids.size && [...ids].every(startable) ? spotAt(event) : null, body = document.querySelector("[data-takes-scenes]");
    body?.toggleAttribute("data-scene-over", !!spot);
    return spot;
  };

  /* ——— The pointer ——— */
  const sceneAt = (point: Point, except?: string) => {
    const reach = 14 / Math.min(1, view.current.scale), near = scenes.filter(s => { const r = boxOf(s.id); return s.id !== except && rectContainsPoint({ x: r.x - reach, y: r.y - reach, width: r.width + reach * 2, height: r.height + reach * 2 }, point); });
    return (near.find(s => rectContainsPoint(boxOf(s.id), point)) ?? near.find(s => s.sheet) ?? near[0])?.id;
  };
  /** Only a card with no lines of its own slots into one, so moving a connected scene never rewires the story. */
  /** The stack under the pointer, when what is held could go into it. Sessions and threads put away keep their own scenes. */
  const stackAt = (ids: ReadonlySet<string>, at: Point) => [...ids].some(id => away.has(id)) ? undefined : folds.find(f => !f.thread && f.fold.session === undefined && rectContainsPoint(boxOf(f.fold.id), at))?.fold;
  const slotFor = (ids: ReadonlySet<string>, dx: number, dy: number): { link?: string; gap?: string } | undefined => {
    const [only] = ids, scene = only && byId.get(only);
    if (!only || !scene || ids.size !== 1 || wired.in.has(only) || wired.out.has(only) || level === "points") return undefined;
    const base = sceneRect(doc, only, heights.current), centre = { x: base.x + dx + 20, y: base.y + dy + 8, width: base.width - 40, height: base.height - 16 };
    const gap = scenes.find(s => s.kind === "gap" && s.id !== only && scene.kind !== "gap" && rectsIntersect(sceneRect(doc, s.id, heights.current), centre));
    if (gap) return { gap: gap.id };
    const hit = lines.find(({ link, a, b }) => { const e = ends(a, b, link.way); return link.from === a && link.to === b && curveCrosses(curveBetween({ x: e.x1, y: e.y1 }, { x: e.x2, y: e.y2 }), centre); });
    return hit ? { link: hit.link.id } : undefined;
  };
  const overShelf = (event: { clientX: number; clientY: number }) => overNode(shelf.current, event);
  const beatDrop = (what: Extract<Gesture, { kind: "beat" }>, at: Point): BeatDrop => {
    const dx = (at.x - what.from.x) * view.current.scale, dy = (at.y - what.from.y) * view.current.scale;
    if (Math.hypot(dx, dy) < 84) return { to: Math.abs(dy) > dx ? "branch" : "next" };
    const id = sceneAt(at, what.sceneId), over = id && byId.get(id);
    return over && !over.record ? { to: "scene", id } : { to: "own" };
  };
  const dropSays = (drop: BeatDrop) => drop.to === "next" ? "Next beat" : drop.to === "branch" ? "Another way" : drop.to === "own" ? "New scene" : `Move to “${byId.get(drop.id)?.title}”`;
  const stop = () => { gesture.current = null; setLive(IDLE); document.querySelector("[data-scene-over]")?.removeAttribute("data-scene-over"); };
  const beginResize = (scene: Scene, event: React.PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || gesture.current || editing || level !== "cards") return;
    event.preventDefault(); event.stopPropagation();
    const box = boxOf(scene.id), original = doc.layout.sizes?.[scene.id] ?? { width: box.width, height: box.height };
    surface.current?.setPointerCapture(event.pointerId);
    gesture.current = { start: local(event), moved: false, pointer: event.pointerId, what: { kind: "resize", id: scene.id, from: screenToWorld(view.current, local(event)), original } };
    setSelection(new Set([scene.id]));
    setLive({ resize: { id: scene.id, width: original.width, height: original.height } });
  };
  const hold = (event: { pointerId: number; clientX: number; clientY: number }, what: Gesture) => { gesture.current = { start: local(event), moved: false, pointer: event.pointerId, what }; };
  /** Some things are picked up from outside the canvas and carried onto it. */
  const take = (what: Gesture, event: React.PointerEvent) => { if (event.button !== 0) return; event.preventDefault(); event.stopPropagation(); hold(event, what); surface.current?.setPointerCapture(event.pointerId); };

  /** Tabbing to a card chooses it. A press moves focus too, but has its own say over what is chosen. */
  const pressing = useRef(false);
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const target = event.target as Element;
    if (event.button !== 0 && event.button !== 1) return;
    const start = local(event), at = screenToWorld(view.current, start), touch = event.pointerType === "touch";
    if (touch) { touches.current.set(event.pointerId, start); if (touches.current.size === 2) { stop(); return; } }
    if (gesture.current || target.closest("[data-editing]")) return;
    const star = target.closest("[data-entity]"), who = entities.get(star?.getAttribute("data-entity") ?? "");
    if (star && who) { hold(event, { kind: "carry", entity: who }); return; }
    const beat = target.closest("[data-beat]")?.getAttribute("data-beat");
    if (beat) { const owner = doc.story.scenes.find(s => s.beats.some(b => b.id === beat)); if (owner) hold(event, { kind: "beat", sceneId: owner.id, beatId: beat, from: at }); return; }
    const arc = target.closest("[data-arc]")?.getAttribute("data-arc"), line = arc && planned.find(s => s.session === Number(arc));
    if (line) { event.preventDefault(); hold(event, { kind: "arc", session: line.session, off: at.x - line.to }); return; }
    if (target.closest("button, a") && !target.closest("[data-scene], [data-fold]")) return;
    event.preventDefault();
    const card = target.closest("[data-scene]"), id = card?.getAttribute("data-scene") ?? undefined, fold = folds.find(f => f.fold.id === target.closest("[data-fold]")?.getAttribute("data-fold"));
    const port = target.closest("[data-port]"), side = port?.getAttribute("data-port") as Side | null, link = doc.story.links.find(l => l.id === target.closest("[data-link]")?.getAttribute("data-link"));
    const wasWriting = !!(editing || draft || opening.id || growing || offers || naming || writing);
    // Moving focus is what saves something being written.
    pressing.current = true;
    ((card ?? surface.current) as HTMLElement | null)?.focus({ preventScroll: true });
    pressing.current = false;
    if (opening.id) opening.close();
    if (offers && !draft) setOffers(null);

    if (event.button === 1 || tool === "hand" || space || (touch && !id && !link && !fold)) { hold(event, { kind: "pan", last: start }); if (!id) pick([]); return; }
    if (id && level !== "points" && (side || tool === "connect")) { hold(event, { kind: "wire", id, side: side ?? "after", way: port?.getAttribute("data-way") ?? undefined }); return; }
    if (id) {
      const additive = event.shiftKey || event.ctrlKey || event.metaKey, ids = selection.has(id) ? selection : additive ? new Set([...selection, id]) : new Set([id]);
      if (!selection.has(id)) pick(ids);
      hold(event, { kind: "move", from: at, ids, pressed: id, additive: additive && selection.has(id) });
      return;
    }
    if (fold) { pick([]); hold(event, { kind: "move", from: at, ids: new Set(fold.scenes.map(s => s.id)), pressed: fold.fold.id }); return; }
    if (link) {
      const line = lines.find(l => l.link.id === link.id)!, e = ends(line.a, line.b, link.way), where = along(curveBetween({ x: e.x1, y: e.y1 }, { x: e.x2, y: e.y2 }), at);
      setSelection(NONE); setPickedLink(link.id);
      if (where > 0.26 && where < 0.74) {
        const thread = byId.get(link.to)?.thread ?? byId.get(link.from)?.thread, back = new Set([link.from]);
        for (let grew = true; grew;) { grew = false; for (const l of doc.story.links) if (back.has(l.to) !== back.has(l.from)) { back.add(l.from).add(l.to); grew = true; } }
        hold(event, { kind: "move", from: at, ids: thread ? onThread(doc, thread) : back, whole: true });
      } else { const end = where <= 0.5 ? "from" : "to"; hold(event, { kind: "end", link: link.id, end, anchor: end === "to" ? link.from : link.to }); }
      return;
    }
    const keep = event.shiftKey ? selection : NONE;
    pick(keep);
    if (!wasWriting) hold(event, { kind: "band", from: at, keep });
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const here = local(event), [a, b] = [...touches.current.values()];
    if (touches.current.has(event.pointerId)) touches.current.set(event.pointerId, here);
    const [c, d] = [...touches.current.values()];
    if (a && b && c && d) {
      const apart = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y) || 1, centre = { x: (c.x + d.x) / 2, y: (c.y + d.y) / 2 };
      setViewport(v => zoomBy(panBy(v, centre.x - (a.x + b.x) / 2, centre.y - (a.y + b.y) / 2), centre, apart(c, d) / apart(a, b)));
      return;
    }
    const held = gesture.current;
    if (!held || held.pointer !== event.pointerId) return;
    if (!held.moved) {
      if (Math.hypot(here.x - held.start.x, here.y - held.start.y) < MOVED) return;
      held.moved = true;
      surface.current?.setPointerCapture(event.pointerId);
    }
    const { what } = held, at = screenToWorld(view.current, here);
    switch (what.kind) {
      case "pan": { const { last } = what; what.last = here; setViewport(v => panBy(v, here.x - last.x, here.y - last.y)); return; }
      case "band": {
        const band = rectFromCorners(what.from, at);
        setLive({ band });
        setSelection(new Set([...what.keep, ...scenes.filter(s => { const r = boxOf(s.id); return r.width ? materiallyContained(r, band) : rectContainsPoint(band, r); }).map(s => s.id)]));
        return;
      }
      case "move": {
        const dx = at.x - what.from.x, dy = at.y - what.from.y, into = what.whole ? null : overSession(what.ids, event), over = !what.whole && overShelf(event), stack = over || what.whole ? undefined : stackAt(what.ids, at), slot = over || stack ? undefined : slotFor(what.ids, dx, dy);
        const put = landing(what, dx, dy, event.altKey || over || !!stack || !!slot);
        setLive({ move: { ids: what.ids, dx: put.dx, dy: put.dy }, guides: put.guides, into: slot?.link, target: stack?.id ?? slot?.gap, shelf: over, says: stack ? { text: `Add to “${stack.name}”`, at: here } : into ? { text: `Add to Session ${nextUp.session}`, at: here } : undefined });
        return;
      }
      case "resize": {
        const width = Math.max(140, Math.min(900, what.original.width + (at.x - what.from.x))), height = Math.max(72, Math.min(900, what.original.height + (at.y - what.from.y)));
        setLive({ resize: { id: what.id, width, height } });
        return;
      }
      case "carry": {
        const target = sceneAt(at), scene = target ? byId.get(target) : undefined, beat = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-beat]")?.getAttribute("data-beat"), title = scene?.beats.find(b => b.id === beat)?.title;
        const name = what.entity.name.split(" ")[0];
        setLive({ target: scene && !scene.record ? target : undefined, carry: { entity: what.entity, at: here, says: !scene ? `Drop on a scene` : scene.record ? "Already played" : title ? `${name} is in “${title}”` : scene.entities.some(e => e.entityId === what.entity.id) ? `${name} is already here` : `Add ${name}` } });
        return;
      }
      case "beat": { const drop = beatDrop(what, at); setLive({ wire: { from: what.from, to: at }, target: drop.to === "scene" ? drop.id : undefined, says: { text: dropSays(drop), at: here } }); return; }
      case "unshelve": { const over = overShelf(event); setLive({ shelf: over, carry: undefined, says: { text: over ? "Move back to Shelf" : sceneOf(current(), what.id)?.title || "Place here", at: here } }); return; }
      case "thread": {
        const thread = threadOf(current(), what.id), over = overNode(threadList.current, event), target = over ? undefined : sceneAt(at), scene = target ? byId.get(target) : undefined;
        setLive({ target, says: { text: over ? "No link" : scene ? `“${scene.title || "This scene"}” joins ${thread?.name}` : `${thread?.name} begins here`, at: here } });
        return;
      }
      case "now": setLive({ now: Math.min(now?.x ?? Infinity, at.x) }); return;
      case "arc": setLive({ arc: { session: what.session, x: at.x - what.off } }); return;
      default: {
        const anchor = what.kind === "wire" ? what.id : what.anchor, forward = what.kind === "wire" ? what.side === "after" : what.end === "to", target = sceneAt(at, anchor);
        const fixed = forward ? ends(anchor, target ?? anchor, what.kind === "wire" ? what.way : byWay(what.link)) : ends(target ?? anchor, anchor);
        setLive({ target, held: what.kind === "end" ? what.link : undefined, wire: forward ? { from: { x: fixed.x1, y: fixed.y1 }, to: target ? { x: fixed.x2, y: fixed.y2 } : at } : { from: target ? { x: fixed.x1, y: fixed.y1 } : at, to: { x: fixed.x2, y: fixed.y2 } } });
      }
    }
  };
  /** Where something held comes to rest: level with its neighbours when it is nearly there already. */
  const landing = (what: Extract<Gesture, { kind: "move" }>, dx: number, dy: number, free: boolean) => {
    if (level === "points") return { dx, dy, guides: [] };
    if (!what.near) {
      const rect = (id: string) => sceneRect(doc, id, heights.current), stacked = folds.filter(f => !f.thread).map(f => ({ ids: f.scenes.map(s => s.id), rect: { ...rect(f.scenes[0]!.id), height: FOLD_HEIGHT } })), own = stacked.find(f => f.ids.every(id => what.ids.has(id)) && f.ids.length === what.ids.size);
      const base = own?.rect ?? boundsOf([...what.ids].map(rect)), v = view.current, seen = { x: -v.x / v.scale, y: -v.y / v.scale, width: size.width / v.scale, height: size.height / v.scale };
      if (!base) return { dx, dy, guides: [] };
      what.near = { base, others: [...scenes.filter(s => !what.ids.has(s.id) && !s.sheet && s.kind !== "idea").map(s => rect(s.id)), ...stacked.filter(f => f !== own).map(f => f.rect)].filter(r => rectsIntersect(r, seen)) };
    }
    const { base, others } = what.near, scale = view.current.scale, snap = snapping.snap({ ...base, x: base.x + dx, y: base.y + dy }, others, scale, gridStep(scale), free);
    return { dx: dx + snap.dx, dy: dy + snap.dy, guides: snap.guides };
  };
  const byWay = (link: string) => doc.story.links.find(l => l.id === link)?.way;

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    touches.current.delete(event.pointerId);
    const held = gesture.current;
    if (!held || held.pointer !== event.pointerId) return;
    const { what, moved } = held, at = screenToWorld(view.current, local(event));
    stop();
    switch (what.kind) {
      case "resize": {
        if (moved && live.resize?.id === what.id) apply(d => resizeScene(d, what.id, live.resize!.width, live.resize!.height), `resize:${what.id}`);
        return;
      }
      case "move": {
        if (!moved) {
          if (picking && what.pressed && byId.has(what.pressed)) { choose(what.pressed); return; }
          if (what.additive) setSelection(was => new Set([...was].filter(id => id !== what.pressed)));
          else if (what.pressed && byId.has(what.pressed) && !event.shiftKey && !event.ctrlKey && !event.metaKey) pick([what.pressed]);
          return;
        }
        if (!what.whole && overShelf(event)) { shelve(what.ids); return; }
        const spot = what.whole ? null : overSession(what.ids, event);
        document.querySelector("[data-scene-over]")?.removeAttribute("data-scene-over");
        if (spot) { const ids = [...what.ids].sort((a, b) => boxOf(a).x - boxOf(b).x); void (async () => { for (const id of ids) await prepare(id, ids.length > 1 ? undefined : spot); })(); return; }
        const stack = what.whole ? undefined : stackAt(what.ids, at);
        if (stack) { apply(d => addToStack(d, stack.id, what.ids)); pick([]); return; }
        const slot = slotFor(what.ids, at.x - what.from.x, at.y - what.from.y), [only] = what.ids, put = landing(what, at.x - what.from.x, at.y - what.from.y, event.altKey || !!slot), dx = Math.round(put.dx), dy = Math.round(put.dy);
        apply((d): StoryDoc | Outcome => { const put = moveScenes(d, what.ids, dx, dy); return !slot || !only ? put : slot.link ? insertOnLink(put, slot.link, only) : slot.gap ? fillGap(put, slot.gap, only) : put; });
        return;
      }
      case "wire": {
        if (!moved) { if (tool === "connect") pick([what.id]); else if (what.side === "before") beginBeside(what.id, "before"); else offerFrom(what.id, what.way); return; }
        const target = sceneAt(at, what.id);
        if (target) apply(d => what.side === "after" ? connect(d, what.id, target, what.way ? { way: what.way } : {}) : connect(d, target, what.id));
        else if (!rectContainsPoint(boxOf(what.id), at)) begin({ at: { x: what.side === "after" ? at.x : at.x - CARD_WIDTH, y: at.y - 24 }, beside: { id: what.id, side: what.side, way: what.way } });
        setTool("select");
        return;
      }
      case "end": {
        if (!moved) return;
        const target = sceneAt(at, what.anchor);
        if (target) apply(d => reconnect(d, what.link, what.end, target));
        else { apply(d => disconnect(d, what.link)); say("Line removed. Ctrl+Z to undo."); }
        return;
      }
      case "carry": {
        if (!moved) return;
        const target = sceneAt(at), beat = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-beat]")?.getAttribute("data-beat") ?? undefined;
        if (target && !byId.get(target)?.record) apply(d => { const put = linkEntity(d, target, { entityId: what.entity.id }, sceneOf(d, target)?.beats.some(b => b.id === beat) ? beat : undefined); return what.kept ? takeUp(put, what.entity.id) : put; });
        return;
      }
      case "beat": {
        if (!moved) return;
        const drop = beatDrop(what, at), { sceneId, beatId } = what;
        if (drop.to === "next") setGrowing({ sceneId, after: beatId });
        else if (drop.to === "branch") setGrowing({ sceneId, from: beatId });
        else if (drop.to === "own") { const id = newId(); apply(d => liftOut(d, sceneId, beatId, id, { x: Math.round(at.x - 20), y: Math.round(at.y - 24) })); pick([id]); }
        else apply(d => { const beat = sceneOf(d, sceneId)?.beats.find(b => b.id === beatId); if (!beat) return d; const { from: _, ...free } = beat; return addBeat(removeBeat(d, sceneId, beatId), drop.id, free); });
        return;
      }
      case "unshelve": {
        if (moved && overShelf(event)) return;
        const point = moved ? { x: at.x - CARD_WIDTH / 2, y: at.y - 30 } : clearBelow(current(), { x: middle().x - CARD_WIDTH / 2, y: middle().y - 40 }, heights.current);
        apply(d => fromShelf(d, what.id, { x: Math.round(point.x), y: Math.round(point.y) }));
        pick([what.id]);
        return;
      }
      case "thread": {
        if (!moved) { openThread(what.id); return; }
        if (overNode(threadList.current, event)) return;
        const target = sceneAt(at);
        if (target) apply(d => setThread(d, [target], threadOf(d, what.id))); else beginAt(at, { thread: what.id });
        return;
      }
      case "now": {
        if (!moved || !now) { setBack(null); return; }
        const x = Math.min(now.x, at.x), session = sessionAt(timed, stands, x);
        setFollowing(null);
        setBack(x < now.x - 24 ? { x, session } : null);
        return;
      }
      case "arc": if (moved) moveEnd(what.session, at.x - what.off); else setOverlay({ kind: "arc", point: { x: event.clientX, y: event.clientY + 14 }, session: what.session });
    }
  };
  const onPointerCancel = (event: React.PointerEvent<HTMLDivElement>) => { touches.current.delete(event.pointerId); if (gesture.current?.pointer === event.pointerId) stop(); };
  const onDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as Element;
    if (target.closest("[data-editing], [data-beats], [data-entity]") || tool === "hand") return;
    if (target.closest("button, a") && !target.closest("[data-scene], [data-fold]")) return;
    const id = target.closest("[data-scene]")?.getAttribute("data-scene"), into = target.closest("[data-link]")?.getAttribute("data-link"), fold = target.closest("[data-fold]")?.getAttribute("data-fold"), scene = id ? byId.get(id) : undefined;
    if (fold) apply(d => unfold(d, fold));
    else if (scene && level === "points") showNow(sceneRect(doc, scene.id), 1);
    else if (scene?.kind === "scene") goInside(scene.id);
    else if (scene) edit(scene.id);
    else if (level !== "points" || !scenes.length) beginAt(screenToWorld(view.current, local(event)), into ? { into } : {});
    else navigate(zoomAt(view.current, local(event), 1));
  };

  /* ——— Keys ——— */
  const roomKeys = useRef<((event: KeyboardEvent) => boolean) | null>(null);
  const keys = useRef<(event: KeyboardEvent) => void>(() => {});
  keys.current = event => {
    if (event.defaultPrevented || isTyping(event.target) || overlay) return;
    const key = event.key.toLowerCase(), command = event.ctrlKey || event.metaKey, target = event.target instanceof Element ? event.target : null;
    if (target && target !== document.body && !stage.current?.contains(target)) return;
    const onControl = !!target?.closest("button, a, [role='slider']") && !target.closest("[data-fold]"), run = (act: () => void) => { event.preventDefault(); act(); };
    if (command && key === "z") return run(event.shiftKey ? story.redo : story.undo);
    if (command && key === "y") return run(story.redo);
    if (inside) { if (!roomKeys.current?.(event) && event.key === "Escape") run(comeOut); return; }
    if (atTop) { roomKeys.current?.(event); return; }
    if (command && key === "a") return run(() => pick(scenes.map(s => s.id)));
    if (event.key === "Escape") return run(() => {
      if (gesture.current) stop();
      else if (picking) picking.cancel();
      else if (opening.id) { const id = opening.id; opening.close(); focusCard(id); }
      else if (offers || growing) { setOffers(null); setGrowing(null); }
      else if (following) setFollowing(null);
      else if (back) setBack(null);
      else if (around && !selection.size && tool === "select") around.leave();
      else { pick([]); setTool("select"); surface.current?.focus({ preventScroll: true }); }
    });
    if (command || event.altKey) return;
    if (event.shiftKey && key === "t" && !onControl) return run(straighten);
    if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) { if (sole) { const b = boxOf(sole); run(() => sceneMenu(sole, toClient({ x: b.x + 20, y: b.y + b.height }))); } return; }
    const fold = target?.closest("[data-fold]")?.getAttribute("data-fold");
    if (fold && (event.key === "Enter" || event.key === " ")) return run(() => apply(d => unfold(d, fold)));
    if (onControl) return;
    if (event.key === "Delete" || event.key === "Backspace") return run(() => remove());
    if (event.key === "Enter" && sole) return run(() => picking ? choose(sole) : edit(sole));
    if (event.key === "Tab" && sole && !event.shiftKey && target?.getAttribute("data-scene") === sole && !doc.story.links.some(l => l.from === sole)) return run(() => beginBeside(sole));
    const nudge = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } }[event.key];
    if (nudge && selection.size) { const by = event.shiftKey ? 40 : 8; return run(() => apply(d => moveScenes(d, selection, nudge.x * by, nudge.y * by), `nudge:${[...selection].join()}`)); }
    if (nudge) return run(() => setViewport(v => panBy(v, -nudge.x * 60, -nudge.y * 60)));
    if (event.repeat) return;
    // With nothing on the canvas yet, the first thing typed is the first scene.
    if ((empty || part && !scenes.length && !draft) && event.key.length === 1 && event.key !== " ") return run(() => make("scene", event.key));
    const act: Record<string, () => void> = {
      n: () => make("scene"), c: () => setOverlay({ kind: "create" }), v: () => setTool("select"), h: () => setTool("hand"), l: () => { if (!joinPicked()) setTool("connect"); }, f: () => fit(selection.size ? selection : undefined), 0: () => fit(), 1: () => navigate(zoomAt(view.current, { x: size.width / 2, y: size.height / 2 }, 1)),
      g: () => { if (selection.size > 1 && !part) gather(selection); }, b: () => { if (sole && !byId.get(sole)?.record) setGrowing({ sceneId: sole }); }
    };
    const chosen = act[key];
    if (chosen) run(chosen);
  };
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.code === "Space" && !isTyping(event.target) && !(event.target instanceof Element && event.target.closest("button, a, [data-fold]"))) { event.preventDefault(); setSpace(true); } else keys.current(event);
    };
    const up = (event: KeyboardEvent) => { if (event.code === "Space") setSpace(false); };
    const blur = () => setSpace(false);
    window.addEventListener("keydown", down); window.addEventListener("keyup", up); window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
  }, []);

  const onTool = (next: CanvasTool, trigger: HTMLButtonElement) => {
    if (next === "select") setTool(tool === "select" ? "hand" : "select");
    else if (next === "create") { createButton.current = trigger; setOverlay(was => was?.kind === "create" ? null : { kind: "create" }); }
    else if (next === "compose") { if (sole) edit(sole); else say("Choose a scene to write in"); }
    else if (!joinPicked()) setTool(tool === "connect" ? "select" : "connect");
  };
  /** Back to whichever board is in front: the scene's own when the GM is inside one. */
  const refocus = () => (stage.current?.querySelector<HTMLElement>("[data-scene-room], [data-story-top]") ?? surface.current)?.focus({ preventScroll: true });
  const closeOverlay = useCallback((restore: boolean) => { setOverlay(null); if (restore) refocus(); }, []);
  /** Mixing a colour takes over from the menu it was opened from, which then closes after it. */
  const closeCreate = useCallback((restore: boolean) => { setOverlay(was => was?.kind === "create" ? null : was); if (restore) refocus(); }, []);

  const hands = useHands({
    done, beatMenu, pick: openWho, more: entityMenu,
    focus: (id: string) => { if (!pressing.current) pick([id]); },
    measure: (id: string, height: number) => { if (heights.current[id] !== height) { heights.current[id] = height; remeasured(n => n + 1); } },
    link: (sceneId: string, beatId: string | undefined, at: HTMLElement) => setOverlay({ kind: "find", point: beneath(at), sceneId, beatId }),
    beat: (sceneId: string, title: string, where: { after?: string; from?: string }, more: boolean) => { const id = newId(); apply(d => addBeat(d, sceneId, { id, title, ...(where.from ? { from: where.from } : {}) }, where.after ?? where.from)); if (more) setGrowing(where.from ? { sceneId, from: id } : { sceneId, after: id }); },
    retitle: (sceneId: string, beatId: string, title: string) => { apply(d => editBeat(d, sceneId, beatId, { title })); },
    growing: (where: Growing | null) => setGrowing(where)
  });

  /* ——— Drawing ——— */
  const { scale } = viewport, visible = viewRect(viewport, size, 260);
  const seen = level === "points" ? [] : scenes.filter(s => rectsIntersect(boxOf(s.id), visible) || editing === s.id);
  const ready = useGently(level === "cards" ? seen : NO_SCENES, travelling === "zoom" ? 0 : 6);
  const busy = !!travelling || live !== IDLE || tool !== "select" || space || !!editing || !!draft || !!overlay || chosen || !!growing || !!offers || !!opening.id || selection.size > 1 || !!naming || !!writing;
  const ghost: Scene | null = useMemo(() => draft ? { id: draft.id, kind: draft.kind, title: draft.seed ?? "", text: "", state: draft.state, beats: [], entities: [], ...(draft.sheet ? { sheet: true } : {}) } : null, [draft]);
  const drawLink = ({ link, a, b }: (typeof lines)[number]) => {
    const e = ends(a, b, link.way), from = byId.get(link.from)!, to = byId.get(link.to)!;
    if (link.id === live.held || level !== "points" && !rectsIntersect(rectFromCorners({ x: e.x1 - 40, y: e.y1 - 2 }, { x: e.x2 + 40, y: e.y2 + 2 }), visible)) return null;
    return <LinkLine key={link.id} id={link.id} {...e} state={lineState(link, from.state, to.state)} colour={tints.get(link.id)} selected={pickedLink === link.id} inviting={live.into === link.id || draft?.into === link.id} faded={faded.has(a) || faded.has(b)} still={level === "points"} />;
  };
  const onSheet = (l: (typeof lines)[number]) => !!byId.get(l.link.to)?.sheet || !!byId.get(l.link.from)?.sheet;
  /* From far out every line is in view, and none of them changes as the GM zooms. `drawLink` reads only what is listed here. */
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const farLines = useMemo(() => level === "points" ? lines.filter(l => !onSheet(l)).map(drawLink) : null, [boxes, byId, draft, faded, level, lines, live.held, live.into, pickedLink, tints]);
  const middleOf = (l: (typeof lines)[number]) => { const e = ends(l.a, l.b, l.link.way); return cubicAt(curveBetween({ x: e.x1, y: e.y1 }, { x: e.x2, y: e.y2 }), 0.5); };
  /** A caption clear of the top of the scene it guards, at any zoom. Several stack upwards, and so does whatever stands on them. */
  const captionAt = (id: string, above: number) => { const b = boxOf(id); return { x: b.x, y: b.y - (level === "cards" && crowded.has(id) ? 30 : 0) - (b.width ? 7 + above * 24 : 14) / scale }; };
  const conditionsOn = (id: string) => level === "cards" ? lines.filter(o => o.b === id && (o.link.condition || writing === o.link.id)) : [];
  /** Where the last of them ends, for a thread's name to stand on. */
  const roofOf = (id: string) => { const n = conditionsOn(id).length + (nextUp.starts === id && !play ? 1 : 0); return n || crowded.has(id) ? captionAt(id, n).y : boxOf(id).y; };
  const conditionAt = (l: (typeof lines)[number]) => captionAt(l.b, Math.max(0, conditionsOn(l.b).indexOf(l)));
  const label = (p: Point): CSSProperties => ({ transform: `translate(${p.x}px, ${p.y}px) scale(${1 / scale})` });
  // On its own, a thread's name is already at the top.
  const firsts = doc.story.threads.filter(t => t.id !== alone || naming === t.id).flatMap(t => { const all = scenes.filter(s => isOn(s, t.id) && !s.sheet && s.kind !== "idea"), own = all.filter(s => s.thread === t.id), on = own.length ? own : all, first = on.reduce<Scene | undefined>((a, s) => !a || boxOf(s.id).x < boxOf(a.id).x ? s : a, undefined), row = folds.find(f => f.thread === t.id); return first ? [{ thread: t, first: first.id, box: boxOf(first.id), beside: level !== "cards", faded: faded.has(first.id) }] : row ? [{ thread: t, first: "", box: boxOf(row.fold.id), beside: true, faded: row.scenes.every(s => faded.has(s.id)) }] : []; })
    // Two threads that begin at the same scene say so one above the other.
    .map((f, i, all) => ({ ...f, above: all.slice(0, i).filter(o => o.box.x === f.box.x && o.box.y === f.box.y).length }));
  /* Far enough out to see threads whole, a saga stands to the left of their names, level with its highest, and a bracket reaches each one. Measured in pixels on screen. */
  const sagaNames = level === "cards" || part ? [] : (doc.layout.sagas ?? []).flatMap((saga, lane) => {
    const on = firsts.filter(f => saga.threads.includes(f.thread.id)).map(f => ({ x: f.box.x * scale - f.thread.name.length * 7 - 18, y: (f.box.y + f.box.height / 2) * scale })).sort((a, b) => a.y - b.y);
    const x = Math.min(...on.map(p => p.x)) - 10 - lane * 8;
    return on.length ? [{ saga, at: { x: x / scale, y: on[0]!.y / scale }, bracket: `M0 0V${on.at(-1)!.y - on[0]!.y}${on.map(p => `M0 ${p.y - on[0]!.y}H${p.x - x}`).join("")}` }] : [];
  });
  /** What the thread's people and places stand around. */
  const middleRect: Rect = !part ? { x: 0, y: 0, width: 0, height: 0 } : boundsOf([...scenes.filter(s => only!.on.has(s.id)).map(s => boxOf(s.id)), ...(draft ? [boxOf(draft.id)] : [])]) ?? threadRects(partThreads)[0]!;
  const castMenu = (who: Entity, point: Point) => openMenu(point, who.name, [{ actions: [...(onOpenEntity ? [{ label: "Open", onSelect: () => onOpenEntity(who.id) }] : []), { label: "Show scenes", onSelect: () => follow(who.id) }] }]);
  const pickedLine = lines.find(l => l.link.id === pickedLink), groupBounds = selection.size > 1 && live === IDLE ? boundsOf([...selection].flatMap(id => boxes.get(id) ?? [])) : null;
  const peek = level === "points" && resting ? byId.get(resting) : undefined;
  const nowX = live.now ?? (isBack ? back!.x : now?.x), room = inside ? byId.get(inside) : undefined;
  const shown = (s: Scene): Scene => { const a = answers[s.id]; return a?.how === "different" && a.words ? { ...s, ...a.words } : s; };
  const nextArc = nextToPlan(sessions, doc.story.scenes, planned), arcStart = nowX ?? beginning(doc, sessions, standing(doc, heights.current));
  const heading = <StoryHeading plan={plan} name={doc.story.name} pressures={doc.story.pressures} away={atTop ? { label: "Show every scene", go: showAll } : sagas ? { label: "Sagas", go: goTop, out: true } : undefined} onRename={name => apply(d => renameStory(d, name))} onPressure={p => apply(d => putPressure(d, p))} onEditPressure={(id, at) => setOverlay({ kind: "pressure", id, point: beneath(at) })} />;
  const empty = !part && !scenes.length && !folds.length && !draft && !sketched;
  const step = gridStep(scale) * scale, hint = tool === "connect" ? "Drag from one scene to another. Esc to finish." : picking ? picking.says : "";
  const begins = nextUp.starts && !play && boxes.has(nextUp.starts) && byId.has(nextUp.starts) ? captionAt(nextUp.starts, conditionsOn(nextUp.starts).length) : null;
  const onShelf = shelfItems(doc, entities), past = doc.layout.folds.some(f => f.session !== undefined);
  const sessionsFolded = folds.filter(f => f.fold.session !== undefined).map(f => boxOf(f.fold.id)), firstFold = sessionsFolded.reduce<Box | undefined>((a, b) => !a || b.x < a.x ? b : a, undefined);
  const unfoldAt = firstFold && live === IDLE ? { x: firstFold.x, y: firstFold.y + firstFold.height + 22 / scale } : undefined;
  const faces: readonly { face: CardFace; label: string }[] = [{ face: "mixed", label: "Words and pictures" }, { face: "prose", label: "Words only" }, { face: "picture", label: "Pictures first" }];
  const places = scenes.map(s => ({ id: s.id, ...boxOf(s.id) }));
  const onTravel = (to: Point) => setViewport(v => ({ ...v, x: size.width / 2 - to.x * v.scale, y: size.height / 2 - to.y * v.scale }));

  return (
    <div ref={stage} className={styles.stage} data-shelf-open={shelfOpen || undefined} data-preparing={beside ? "" : undefined} data-canvas-chrome>
      <div ref={surface} className={styles.surface} tabIndex={-1} role="group" aria-label={`Story canvas, ${doc.story.name}`} inert={!!room || atTop} data-under={atTop || undefined}
        data-tool={space ? "hand" : tool} data-holding={gesture.current?.moved ? gesture.current.what.kind : undefined} data-dim={overlay?.kind === "create" || overlay?.kind === "mix" || undefined} data-shelving={live.shelf || undefined} data-level={level}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel} onDoubleClick={onDoubleClick} onContextMenu={onContextMenu}
        style={grid ? { backgroundImage: "radial-gradient(circle, var(--rule-strong) 1px, transparent 1.2px)", backgroundSize: `${step}px ${step}px`, backgroundPosition: `${viewport.x}px ${viewport.y}px` } : undefined}>
        {now && nowX !== undefined && !empty ? <span className={styles.nowLine} data-back={isBack || undefined} aria-hidden="true" style={{ height: Math.max(0, size.height - 300), transform: `translate(${Math.round(nowX * scale + viewport.x)}px, calc(var(--workspace-top) + 108px))` }} /> : null}
        {now && isBack && !empty ? <span className={styles.nowLine} data-was aria-hidden="true" style={{ height: Math.max(0, size.height - 300), transform: `translate(${Math.round(now.x * scale + viewport.x)}px, calc(var(--workspace-top) + 108px))` }} /> : null}
        {!empty && !atTop && !isBack && !sketched && !followed ? <ArcLines stretches={planned} next={!part && (level !== "points" || !planned.length) ? nextArc : undefined} start={arcStart} hasNow={!!now} viewport={viewport} height={size.height}
          onMove={(session, by) => { const line = planned.find(s => s.session === session); if (line) moveEnd(session, line.to + by, `arc:${session}`); }}
          onEdit={(session, at) => setOverlay({ kind: "arc", point: beneath(at), session })} onPlan={() => planNext()} /> : null}
        <div className={styles.world} style={{ transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${scale})` }}>
          <svg className={styles.links} width="1" height="1" aria-hidden="true" style={{ "--unzoom": near } as CSSProperties}>
            {farLines ?? lines.filter(l => !onSheet(l)).map(drawLink)}
            {live.wire ? <LinkLine held state="planned" x1={live.wire.from.x} y1={live.wire.from.y} x2={live.wire.to.x} y2={live.wire.to.y} /> : null}
            {draft?.beside && !draft.sheet ? <LinkLine held state="planned" {...(draft.beside.side === "after" ? ends(draft.beside.id, draft.id, draft.beside.way) : ends(draft.id, draft.beside.id))} /> : null}
            {offers?.at.map((p, i) => offers.done.includes(i) || draft?.offer === i ? null : <LinkLine key={i} state="possible" {...(e => ({ x1: e.x1, y1: e.y1, x2: p.x, y2: p.y + 38 }))(ends(offers.from, offers.from, offers.way))} held={false} />)}
            {sketched?.links.map(l => { const a = sketched.boxes.get(l.from) ?? boxOf(l.from), b = sketched.boxes.get(l.to) ?? boxOf(l.to), p = leaving(a), q = arriving(b); return <LinkLine key={l.id} state="possible" x1={p.x} y1={p.y} x2={q.x} y2={q.y} />; })}
            {trail.slice(1).map((id, i) => { const a = boxOf(trail[i]!), b = boxOf(id), [p, q, r, s] = a.x + a.width <= b.x ? curveBetween(leaving(a), arriving(b)) : stepBetween(a, b); return <path key={id} className={styles.trail} d={`M${p.x} ${p.y}C${q.x} ${q.y} ${r.x} ${r.y} ${s.x} ${s.y}`} />; })}
          </svg>

          <div className={styles.held} style={{ "--unzoom": level === "cards" ? 1 : near, "--canvas-scale": viewport.scale } as CSSProperties}>{level === "points" ? <FarView scenes={scenes} boxes={boxes} colours={colours} meeting={meeting} selection={selection} faded={faded} played={played} onRest={rest} />
            : seen.map(s => {
              if (s.id === opening.id) return null;
              const b = boxOf(s.id), scene = shown(s), asking = !!unsettled && reviewing === unsettled.session.id && unsettled.scenes.some(u => u.id === s.id);
              if (editing !== s.id && (level === "titles" || !ready.has(s.id))) return <TitleCard key={s.id} scene={scene} x={b.x} mid={b.mid} width={b.width} hands={hands} role={s.kind === "anchor" ? anchorRole(doc.story.links, s.id) : undefined}
                selected={selection.has(s.id)} dragging={!!live.move?.ids.has(s.id)} faded={faded.has(s.id)} target={live.target === s.id} />;
              return <SceneCard key={s.id} scene={scene} threads={runs.get(s.id)} x={b.x} y={b.y} entities={entities} hands={hands} face={doc.layout.cards} level={level} role={s.kind === "anchor" ? anchorRole(doc.story.links, s.id) : undefined}
                selected={selection.has(s.id)} editing={editing === s.id} dragging={!!live.move?.ids.has(s.id)} faded={faded.has(s.id)} target={live.target === s.id} busy={busy || faded.has(s.id)} held={overlay?.kind === "menu" && overlay.from?.sceneId === s.id ? overlay.from.beatId ?? "scene" : undefined} calm={calm} size={live.resize?.id === s.id ? live.resize : doc.layout.sizes?.[s.id]}
                onResizeStart={event => beginResize(s, event)}
                onResizeBy={(dx, dy) => {
                  const box = boxOf(s.id);
                  apply(d => resizeScene(d, s.id, box.width + dx, box.height + dy), `resize:${s.id}`);
                }}
                wiredIn={wired.in.has(s.id)} wiredOut={wired.out.has(s.id)} beatsAbove={crowded.has(s.id)} growing={growing?.sceneId === s.id ? growing : null}>
                {asking && level === "cards" ? <HowItWent scene={s} answer={outcome?.given[s.id]} onAnswer={a => { setAnswers(was => { const { [s.id]: _, ...rest } = was; return a ? { ...rest, [s.id]: was[s.id]?.how === "different" && a.how === "different" ? was[s.id]! : a } : rest; }); if (a?.how === "different") setEditing(s.id); }} /> : undefined}
              </SceneCard>;
            })}</div>

          {begins && !isBack ? <div className={styles.label} style={{ ...label(begins), zIndex: 4 }}><span className={styles.begins}>Session {nextUp.session} starts here</span></div> : null}
          {unfoldAt ? <button type="button" className={`${styles.secondary} ${styles.unfold}`} style={label(unfoldAt)} onClick={() => apply(unfoldPast)}>Unfold past sessions</button> : null}
          {folds.map(f => {
            const b = boxOf(f.fold.id), tint = colours.get(f.thread ?? "") ?? "var(--ink-quiet)", name = f.fold.name, count = said(f.scenes.length), own = f.fold.session === undefined && name !== said(f.fold.members.length);
            if (f.thread) return (
              <div key={f.fold.id} style={{ color: tint }}>
                {f.scenes.map(s => { const at = boxOf(s.id); return <i key={s.id} className={styles.point} data-fold={f.fold.id} data-point={s.id} data-state={s.state} data-faded={faded.has(s.id) || undefined} style={label({ x: at.x, y: at.mid })} title={s.title} />; })}
                <button type="button" className={`${styles.secondary} ${styles.openRow}`} data-faded={f.scenes.every(s => faded.has(s.id)) || undefined} style={label({ x: b.x, y: b.mid })} data-fold={f.fold.id} aria-label={`${threadOf(doc, f.thread)?.name || "Thread"}, ${said(f.scenes.length)} put away. Open it`} onClick={event => { if (event.detail === 0) return; apply(d => unfold(d, f.fold.id)); }}>Open {said(f.scenes.length)}</button>
              </div>
            );
            return (
              <div key={f.fold.id} className={`${styles.slot} ${styles.stackSlot}`} data-faded={faded.has(f.fold.id) || undefined} style={{ transform: `translate(${b.x}px, ${b.y}px) scale(${b.width / CARD_WIDTH})`, transformOrigin: "0 0" }}>
                <div className={styles.stack} data-named={own || undefined} data-fold={f.fold.id} data-target={live.target === f.fold.id || undefined} data-single={f.scenes.length === 1 || undefined} role="button" tabIndex={0} title="Double-click to open">
                  <strong>{name}</strong>{own ? null : <small>{f.scenes.map(s => s.title).filter(Boolean).join(", ")}</small>}{name === count ? null : <small>{count}</small>}<span className={styles.unseen}>Open stack</span>
                </div>
              </div>
            );
          })}

          {sheet ? <SheetFrame {...sheet} question={doc.layout.whatIf} path={!!sole && !!byId.get(sole)?.sheet && pathThrough(doc, sole).size < sheetScenes.length} onAsk={text => apply(d => askWhatIf(d, text))}
            onKeep={() => { apply(d => keepSheet(d)); say("Added to the story. Ctrl+Z to undo."); }} onPath={() => { if (sole) apply(d => keepSheet(d, pathThrough(d, sole))); }} onDrop={() => { apply(d => throwAwaySheet(d)); say("Deleted. Ctrl+Z to undo."); }} /> : null}
          {sheet ? <svg className={styles.links} data-sheet width="1" height="1" aria-hidden="true" style={{ "--unzoom": near } as CSSProperties}>
            {lines.filter(onSheet).map(drawLink)}{draft?.beside && draft.sheet ? <LinkLine held state="possible" {...ends(draft.beside.id, draft.id)} /> : null}
          </svg> : null}

          {opened && opening.id ? (b => <OpenCard scene={opened} x={b.x} y={b.y} width={b.width} height={b.height} entities={entities} onGrown={opening.measure} onClose={() => { opening.close(); focusCard(opened.id); }}
            onWords={words => apply(d => editWords(d, opened.id, words))} onBeat={(title, from) => apply(d => addBeat(d, opened.id, { id: newId(), title, ...(from ? { from } : {}) }, from))} onRetitle={(beat, title) => apply(d => editBeat(d, opened.id, beat, { title }))} onDrop={beat => apply(d => removeBeat(d, opened.id, beat))}
            onLink={at => setOverlay({ kind: "find", point: beneath(at), sceneId: opened.id })} onPick={(who, at) => openWho(opened.id, undefined, who, at)} onMore={(who, at) => entityMenu(opened.id, undefined, who, at)} onInside={() => goInside(opened.id)} />)(boxOf(opening.id)) : null}

          {part && !draft && !scenes.length ? <button type="button" className={threadStyles.first} style={{ color: colours.get(partThreads[0]!), transform: `translate(${middleRect.x}px, ${middleRect.y}px)` }} onClick={() => beginThread(partThreads[0]!)}><strong>Add a scene</strong><span>Planned</span></button> : null}
          {part && cast.length ? <ThreadCast of={alone ? "thread" : "saga"} cast={cast} middle={middleRect} k={castScale(scale)} still={!!draft || !!editing} held={live.carry?.entity.id} onPoint={setMet}
            onOpen={(who, at) => { if (onOpenEntity) void story.present(who.id).then(() => onOpenEntity(who.id)); else castMenu(who, beneath(at)); }} onMenu={castMenu}
            onRest={(rest, at) => openMenu(beneath(at), alone ? "Also in this thread" : "Also in this saga", [{ actions: rest.map(({ entity: e }) => ({ label: e.name, keepOpen: true, onSelect: () => castMenu(e, beneath(at)) })) }])} /> : null}
          {ghost && draft ? <SceneCard key={ghost.id} scene={ghost} x={draft.at.x} y={draft.at.y} entities={entities} hands={hands} ask={draft.ask} role="Anchor" editing busy /> : null}
          {offers?.at.map((p, i) => offers.done.includes(i) || draft?.offer === i ? null : <button key={OFFERS[i]} type="button" className={styles.offer} style={{ transform: `translate(${p.x}px, ${p.y}px)`, animationDelay: `${i * 45}ms` }} onClick={() => takeOffer(i)}>{OFFERS[i]}…</button>)}
          {sketched?.scenes.map(s => { const b = sketched.boxes.get(s.id)!; return <div key={s.id} className={styles.sketched} style={{ transform: `translate(${b.x}px, ${b.y}px)` }}><strong>{s.title}</strong>{s.text ? <span>{s.text}</span> : null}</div>; })}

          {firsts.map(({ thread, first, box, beside, above, faded: quiet }) => naming === thread.id ? (
            <div key={thread.id} className={styles.label} style={{ ...label(box), zIndex: 9 }}><div className={styles.naming} data-editing>
              <Line initial={thread.name} label="Name this thread" onDone={name => { setNaming(null); if (name.trim() !== thread.name) apply(d => nameThread(d, { ...thread, name: name.trim(), colour: threadOf(d, thread.id)?.colour ?? thread.colour }), `thread:${thread.id}`); }} />
              <div onPointerDown={event => event.preventDefault()}><div className={styles.pill}><ColourRow value={thread.colour} onPick={c => apply(d => nameThread(d, { ...(threadOf(d, thread.id) ?? thread), colour: c }), `thread:${thread.id}`)} onMix={at => setOverlay({ kind: "colour", point: beneath(at), ids: [scenes.find(s => s.thread === thread.id)?.id ?? ""], thread: thread.id })} /></div></div>
            </div></div>
          ) : thread.name ? (
            <div key={thread.id} className={styles.label} data-faded={quiet || undefined} style={label({ x: box.x, y: (beside ? box.y + box.height / 2 : first ? roofOf(first) : box.y) - above * 24 / scale })}>
              <button type="button" className={styles.threadName} data-far={beside || undefined} style={level === "points" ? { color: colours.get(thread.id) } : undefined} onClick={() => setNaming(thread.id)} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); openMenu({ x: event.clientX, y: event.clientY }, thread.name, [threadActions(thread.id), ...sagaActions(thread.id, { x: event.clientX, y: event.clientY })]); }}>{thread.name}</button>
            </div>
          ) : null)}
          {sagaNames.map(({ saga, at, bracket }) => (
            <div key={saga.id} className={styles.label} style={label(at)}>
              <svg className={styles.bracket} width="1" height="1" aria-hidden="true"><path d={bracket} /></svg>
              <button type="button" className={styles.sagaName} aria-label={`${saga.name}, a saga of ${saga.threads.length} ${saga.threads.length === 1 ? "thread" : "threads"}`} aria-haspopup="menu" title={saga.name}
                onPointerEnter={() => setLit(saga.id)} onPointerLeave={() => setLit(null)} onFocus={event => { if (event.currentTarget.matches(":focus-visible")) setLit(saga.id); }} onBlur={() => setLit(null)}
                onClick={event => { setLit(null); if (event.detail === 0) openSaga(saga.id); else setOverlay({ kind: "menu", point: beneath(event.currentTarget), label: saga.name, groups: sagaMenu(saga.id, beneath(event.currentTarget)) }); }}>{saga.name}</button>
            </div>
          ))}
          {level === "cards" ? lines.map(l => {
            const { link } = l;
            if (writing !== link.id && !link.condition) return null;
            return <div key={link.id} className={styles.label} data-faded={faded.has(l.a) || faded.has(l.b) || undefined} style={{ ...label(conditionAt(l)), "--wide": `${Math.round(Math.max(120, boxOf(l.b).width * scale))}px`, zIndex: writing === link.id ? 9 : onSheet(l) ? 5 : 3 } as CSSProperties}>
              {writing === link.id ? <div className={styles.condition} data-writing data-editing><Line initial={link.condition} label="Only if…" onDone={text => { setWriting(null); if (text.trim() !== (link.condition ?? "")) apply(d => setCondition(d, link.id, text)); }} /></div>
                : <button type="button" className={styles.condition} onClick={() => setWriting(link.id)}>{link.condition}</button>}
            </div>;
          }) : null}
          {peek ? (b => <div className={styles.peek} style={{ transform: `translate(${b.x + 16 / scale}px, ${b.y + 16 / scale}px) scale(${1 / scale})` }}><div className={styles.card} data-state={peek.state} data-kind={peek.kind === "choice" ? "choice" : "scene"}><span className={styles.title}>{peek.title}</span>{peek.text ? <span className={styles.text}>{textAfter(peek)}</span> : null}</div></div>)(boxOf(peek.id)) : null}
          {live.guides ? <Guides guides={live.guides} scale={scale} /> : null}
          {live.band ? <div className={styles.band} style={{ transform: `translate(${live.band.x}px, ${live.band.y}px)`, width: live.band.width, height: live.band.height, borderWidth: 1 / scale }} /> : null}
        </div>

        {now && nowX !== undefined && !empty && !atTop ? (
          <div className={styles.now} style={{ transform: `translate(${Math.round(nowX * scale + viewport.x)}px, calc(var(--workspace-top) + var(--story-lead, 0px) + max(74px, var(--story-heading, 0px) + 12px)))` }}>
            {isBack ? <span className={styles.nowWas} aria-hidden="true" style={{ left: Math.round((now!.x - nowX) * scale) }}>Present</span> : null}
            <button type="button" className={styles.nowPill} data-back={isBack || undefined} title={isBack ? undefined : "Drag to look back"} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); openMenu({ x: event.clientX, y: event.clientY }, "The past", [{ actions: [{ label: past ? "Unfold past sessions" : "Fold past sessions", disabled: !!part || !past && !scenes.some(s => s.state === "happened" && s.session !== undefined), onSelect: () => apply(d => past ? unfoldPast(d) : foldPast(d, newId)) }] }]); }} onPointerDown={event => take({ kind: "now", from: nowX }, event)}
              onKeyDown={event => { const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]; if (!step) return; event.preventDefault(); event.stopPropagation(); const marks = [...new Set(timed.flatMap(s => s.state === "happened" && s.session ? [s.session] : []))].sort((a, b) => a - b), at = isBack ? looking! : marks.at(-1) ?? 0, to = marks[marks.indexOf(at) + step]; if (to === undefined || to === marks.at(-1)) { setBack(null); return; } setBack({ session: to, x: Math.max(...timed.flatMap(s => { const b = stands.get(s.id); return b && (s.session ?? 0) <= to && s.state === "happened" ? [b.x + b.width] : []; })) + 20 }); }}>
              {isBack ? looking ? `After Session ${looking}` : "Before the first session" : now.session ? `Present · Session ${now.session}` : "Present"}
            </button>
          </div>
        ) : null}
        {empty ? <p className={styles.empty}><strong>Start writing</strong>Type, or double-click anywhere.{!shelfOpen && onShelf.some(i => i.is === "event") ? <button type="button" className={styles.secondary} onClick={() => setShelfOpen(true)}>Use {(n => n === 1 ? "the event" : `the ${n} events`)(onShelf.filter(i => i.is === "event").length)} already in this world</button> : null}</p> : null}
        {live.carry ? <div className={styles.carried} style={{ transform: `translate(${live.carry.at.x}px, ${live.carry.at.y}px)` }}><span>{live.carry.entity.image ? <Picture src={live.carry.entity.image} width={104} /> : <KindGlyph kind={live.carry.entity.kind} />}</span><em>{live.carry.says}</em></div> : null}
        {live.says ? <div className={styles.carried} style={{ transform: `translate(${live.says.at.x + 14}px, ${live.says.at.y + 36}px)` }}><em>{live.says.text}</em></div> : null}
        {groupBounds && !draft && !editing && level !== "points" ? (p => <div className={styles.bar} data-editing style={{ transform: `translate(${p.x}px, ${p.y - 56 < 186 ? 186 : p.y - 56}px) translateX(-50%)` }}><div className={styles.pill} role="toolbar" aria-label={`${said(selection.size)} chosen`}>
          {part ? null : <button type="button" onClick={() => gather(selection)}>Fold</button>}{selection.size === 2 ? <button type="button" onClick={joinPicked}>Join</button> : null}
          <button type="button" onClick={event => setOverlay({ kind: "colour", point: beneath(event.currentTarget), ids: [...selection], thread: byId.get([...selection][0]!)?.thread ?? newId() })}>Colour</button>
          <button type="button" aria-haspopup="menu" onClick={event => arrangeMenu(beneath(event.currentTarget))}>Arrange</button>
          <button type="button" onClick={() => shelve(selection)}>Move to Shelf</button><button type="button" aria-haspopup="dialog" onClick={event => remove(beneath(event.currentTarget))}>Delete</button>
        </div></div>)(worldToScreen(viewport, { x: groupBounds.x + groupBounds.width / 2, y: groupBounds.y })) : null}
        {pickedLine && live === IDLE && !writing && !naming && !draft && level === "cards" ? (p => <div className={styles.bar} data-editing style={{ transform: `translate(${p.x}px, ${p.y + 16}px) translateX(-50%)` }}><div className={styles.pill} role="toolbar" aria-label="Line">
          <button type="button" onClick={() => setWriting(pickedLine.link.id)}>{pickedLine.link.condition ? "Change condition" : "Only if…"}</button>
          {(menu => menu.length ? <button type="button" aria-haspopup="menu" onClick={event => openMenu(beneath(event.currentTarget), "Line", menu)}>{menu[0]!.actions.find(a => a.checked)?.label}</button> : null)(standingMenu(pickedLine.link))}
          <button type="button" onClick={() => nameLine(pickedLine.link.to)}>{threadOf(doc, byId.get(pickedLine.link.to)?.thread)?.name ? "Rename thread" : "Name this thread"}</button>
          {(thread => thread && thread !== alone ? <button type="button" onClick={() => openThread(thread)}>Open thread</button> : null)(byId.get(pickedLine.link.to)?.thread ?? byId.get(pickedLine.link.from)?.thread)}
          <button type="button" onClick={() => remove()}>Remove</button>
        </div></div>)(worldToScreen(viewport, middleOf(pickedLine))) : null}
      </div>

      {room ? (<>
        <SceneRoom key={room.id} doc={doc} scene={room} entities={entities} sessions={sessions} preparing={preparing} boards={boards} outName={alone && threadOf(doc, alone)?.name || within?.name || doc.story.name}
          space={space} grid={grid} onGrid={setGrid} keys={roomKeys} say={say} apply={apply} menu={openMenu} onBack={comeOut} onGo={goInside} onEnter={onEnterEntity ? id => enterBoard(id, room.id) : undefined}
          onLink={(at, beatId) => setOverlay({ kind: "find", point: at instanceof HTMLElement ? beneath(at) : at, sceneId: room.id, beatId })} onPick={(who, at, beatId) => openWho(room.id, beatId, who, at)} onMore={(who, at, beatId) => entityMenu(room.id, beatId, who, at)} onPicture={at => setOverlay({ kind: "picture", point: at instanceof HTMLElement ? beneath(at) : at, sceneId: room.id })}
          onLift={beatId => { const id = newId(); apply(d => liftOut(d, room.id, beatId, id, placeBeside(d, room.id, "after", heights.current))); }} onLead={(beatId, point) => leadMenu(room.id, beatId, point)} onReuse={(beatId, point) => reuseBeatMenu(room.id, beatId, point)} coming={nextUp} onPrepare={startable(room.id) ? spot => void prepare(room.id, spot) : undefined} live={room.sheet ? undefined : play} />
      </>) : atTop ? (<>
        <StoryTop doc={doc} entities={entities} ties={ties} space={space} grid={grid} onGrid={setGrid} keys={roomKeys} apply={apply} say={say} menu={openMenu} onSaga={openSaga} onThread={openThread} onEverything={showAll} threadMenu={waitingMenu}
          onNameSaga={(id, point) => setOverlay({ kind: "saga", point, id })} onNewSaga={(threads, point) => setOverlay({ kind: "saga", point, id: newId(), threads })} onNewThread={(point, saga) => setOverlay({ kind: "thread", point, id: newId(), fresh: { saga } })} />
        {unsettled ? <SettleFirst session={unsettled.session} onGo={() => { setReviewing(unsettled.session.id); showAll(); setViewport(askView()); }} onLater={() => setLater(true)} /> : null}
        {heading}
      </>) : (
        <>
          <div className={styles.fade} aria-hidden="true" />
          {alone ? <PartHeading key={alone} what="thread" name={threadOf(doc, alone)!.name} colour={threadOf(doc, alone)!.colour} count={only!.on.size ? said(only!.on.size) : "No scenes yet"} out={within?.name ?? (all ? "Full story" : doc.story.name)} onLeave={leaveThread} onCard={onOpenEntity && threadOf(doc, alone)!.name && saidBefore.has(alone) ? () => onOpenEntity(alone) : undefined}
            onRename={name => apply(d => nameThread(d, { ...threadOf(d, alone)!, name }), `thread:${alone}`)} onColour={only!.on.size ? at => setOverlay({ kind: "colour", point: beneath(at), ids: [[...only!.on][0]!], thread: alone }) : undefined} />
          : within ? <PartHeading key={within.id} what="saga" name={within.name} count={`${within.threads.length} ${within.threads.length === 1 ? "thread" : "threads"}, ${said(only!.on.size)}`} out={doc.story.name} onLeave={goTop} onRename={name => apply(d => nameSaga(d, within.id, name), `saga:${within.id}`)} />
          : heading}
          {!sketched && !isBack ? <div className={threadStyles.side}>
          {!alone && waiting.length ? <OpenThreads ref={threadList} threads={waiting} from={id => tiedTo(id, entities, ties)} open={threadsOpen} onToggle={() => setThreadsOpen(!threadsOpen)} onOpen={openThread} onBegin={beginThread} onTake={(id, event) => take({ kind: "thread", id }, event)} onMenu={waitingMenu} /> : null}
          <SetAside items={asideOn(doc, partThreads).filter(a => !a.deleted).map(a => asideScene(a, entities))} onRestore={restorePlan} onReuse={reuseMenu} onThrow={id => { apply(d => deleteAside(d, id)); say("Deleted. Ctrl+Z to undo."); }} />
          <SetAside label="Deleted" items={asideOn(doc, partThreads).filter(a => a.deleted).map(a => asideScene({ id: a.id, scene: a.scene }, entities))} onRestore={restorePlan} onThrow={id => { apply(d => throwAwayAside(d, id)); say("Deleted for good. Ctrl+Z to undo."); }} />
          </div> : null}
          {nearing && travelling === "zoom" ? <CrossingCue way="in" name={nearing.name} amount={nearing.amount} /> : null}
          {around && letting !== null ? <CrossingCue way="out" name={around.name} amount={letting} /> : null}
          {followed ? <Following entity={followed} here={trail.length} all={[...scenes, ...points].filter(s => s.kind !== "idea" && s.kind !== "gap").length} onOpen={onOpenEntity ? () => onOpenEntity(followed.id) : undefined} onClose={() => setFollowing(null)} onTake={event => take({ kind: "carry", entity: followed }, event)} /> : null}
          {unsettled && outcome && !followed && !isBack && !sketched && !built ? reviewing !== unsettled.session.id ? <SettleFirst session={unsettled.session} onGo={() => { setReviewing(unsettled.session.id); navigate(askView()); }} onLater={() => setLater(true)} /> : <AfterSession session={unsettled.session} scenes={unsettled.scenes} answers={outcome.given} begun={Object.keys(answers).length > 0} missed={outcome.rows} aside={outcome.aside}
            onAside={(row, to) => setDropping(was => { const next = new Set(was); if (to) next.add(row.key); else next.delete(row.key); return next; })} onLater={() => { setLater(true); setAnswers({}); setDropping(NONE); }}
            onAll={() => { setAnswers(Object.fromEntries(unsettled.scenes.filter(s => s.kind !== "choice" && s.state !== "possible" && !outcome.missed.has(s.id)).map(s => [s.id, { how: "planned" as const }]))); navigate(askView()); }}
            onInk={() => { const { given, rows, aside } = outcome, n = unsettled.session.number, gone = rows.filter(r => aside.has(r.key)); apply(d => { const settled = answered(unsettled.scenes.reduce((to, s) => { const a = given[s.id]; return !a || a.how === "not yet" ? to : a.how === "way" ? takeWay(settleScene(to, s.id, unsettled.session.number), s.id, a.way!) : settleScene(to, s.id, unsettled.session.number, a.words); }, d), n); return gone.reduce((to, r) => r.beat ? setAsideBeats(to, r.scene, [r.beat], n) : setAside(to, [r.scene], n), settled); }); setAnswers({}); setDropping(NONE); setEditing(null); say(`Session settled.${gone.length ? ` ${gone.length} set aside.` : ""} Ctrl+Z to undo.`); }} /> : null}
          <Shelf ref={shelf} items={onShelf} open={shelfOpen} ready={live.shelf} arriving={live.shelf ? [...selection].flatMap(id => byId.get(id)?.title ?? []) : undefined} onToggle={() => setShelfOpen(!shelfOpen)} verb={item => item.is === "card" ? "Link to a scene" : "Add to Story"} onMenu={shelfMenu}
            onTake={(id, event) => { const card = byId.has(id) ? undefined : entities.get(id); take(card ? { kind: "carry", entity: card, kept: true } : { kind: "unshelve", id }, event); }}
            onPlace={id => { if (!byId.has(id)) { linkKept(id); return; } place(id); }}
            onJot={title => { const id = newId(); apply(d => toShelf(addPiece(d, { id, kind: "idea", title, state: "possible" }, { x: 0, y: 0 }), new Set([id]))); }} onPicture={at => setOverlay({ kind: "picture", point: beneath(at) })}
            actions={onAsk && onShelf.some(i => i.is === "idea" && !i.image) ? <button type="button" className={`${styles.secondary} ${styles.workIn}`} title="Draft scenes with the Librarian" onClick={() => workIn(onShelf.filter(i => i.is === "idea" && !i.image).map(i => i.id))}>Make scenes</button> : undefined} />
          {isBack ? <div className={styles.past} role="status">{looking ? `After Session ${looking}` : "Before the first session"}<button type="button" className={styles.primary} onClick={() => setBack(null)}>Return to Present</button></div> : null}
          {sketched && sketch ? <div className={styles.past} role="status">{`${said(sketched.scenes.length)} suggested`}<span className={styles.choices}>{sketch.onChange ? <button type="button" className={styles.plain} onClick={sketch.onChange}>Change the plan</button> : null}<button type="button" className={styles.plain} disabled={sketch.busy} onClick={sketch.onDrop}>Discard</button><button type="button" className={styles.primary} disabled={sketch.busy} onClick={sketch.onBuild}>{sketch.busy ? "Building…" : "Add to story"}</button></span></div> : null}
          {asks && !sketched && !isBack && !followed && !built && !picking ? <div className={styles.past} role="group" aria-label={`Update Session ${asks.session}`}>
            <span role="status">{[...(asks.add.length ? [`Add ${titled(asks.add)} to Session ${asks.session}`] : []), ...(asks.out.length ? [asks.add.length ? `take out ${titled(asks.out)}` : `Take ${titled(asks.out)} out of Session ${asks.session}`] : [])].join(" and ")}?</span><span className={styles.choices}><button type="button" className={styles.plain} disabled={preparing} onClick={() => setStood(null)}>Keep as is</button><button type="button" className={styles.primary} disabled={preparing} onClick={() => void refill(asks)}>Update session</button></span>
          </div> : null}
          {sole && !asks && startable(sole) && !picking && !sketched && !isBack && !followed && !built && !editing && !draft && live === IDLE && !(unsettled && outcome) && nextUp.starts !== sole ? <div className={styles.past} data-start>
            <span>{byId.get(sole)?.title || "This scene"}</span><span className={styles.choices}>{nextUp.scenes.has(sole) ? null : <button type="button" className={styles.plain} disabled={preparing} onClick={() => void prepare(sole)}>Add to Session {nextUp.session}</button>}<button type="button" className={styles.primary} disabled={preparing} onClick={() => void prepare(sole, { first: true })}>Start Session {nextUp.session} here</button></span>
          </div> : null}
          {built && !sketched && !isBack && !followed && (built.changed || built.ids.some(id => byId.has(id))) ? <div className={styles.past} role="status">{built.changed ? "Changed the story." : `Added ${said(built.ids.length)}.`}<span className={styles.choices}><button type="button" className={styles.plain} disabled={built.busy} onClick={built.onUndo}>{built.busy ? "Undoing…" : built.ids.length > 1 && !built.changed ? `Undo all ${built.ids.length}` : "Undo"}</button>{built.onAgain ? <button type="button" className={styles.plain} disabled={built.busy} onClick={built.onAgain}>Try another way</button> : null}<button type="button" className={styles.primary} disabled={built.busy} onClick={built.onKeep}>Keep</button></span></div> : null}
          <div className={styles.dock} data-tool-area><CanvasToolCluster activeTool={tool} openMenu={overlay?.kind === "create" ? "create" : null} onToolPress={onTool} connectAvailable={scenes.length > 1} /></div>
          <div className={styles.corner}>
            {minimap !== "off" && scenes.length > 1 && !sketched && !built && (minimap === "always" || shouldShowMinimap("auto", places, { ...viewport, scale: Math.min(viewport.scale, 0.45) }, size) || boundsExceed(places, viewRect(viewport, size))) ? <StoryMap doc={doc} spots={spots} view={viewRect(viewport, size)} now={now?.x} onTravel={onTravel} /> : null}
            <CanvasViewControls scale={scale} hasSelection={selection.size > 0} minimapMode={minimap} gridVisible={grid} onGridVisibleChange={setGrid} onMinimapModeChange={setMinimap}
              onZoomOut={() => { const next = zoomAboutCentre(view.current, size, 1 / 1.25); if (!lettingGo(next.scale)) navigate(next); }} onZoomIn={() => { const next = zoomAboutCentre(view.current, size, 1.25); if (next.scale >= INSIDE && sole) goInside(sole); else navigate(next); }}
              onResetZoom={() => navigate(zoomAt(view.current, { x: size.width / 2, y: size.height / 2 }, 1))} onFitBoard={() => fit()} onFitSelection={() => fit(selection)}
              extraOptions={[snapping.options, { label: "Cards", options: faces.map(f => ({ label: f.label, radio: true, checked: doc.layout.cards === f.face, onSelect: () => apply(d => setCards(d, f.face)) })) }, { label: "People and places", options: [{ label: "Show around the selected scene", checked: !calm, onSelect: () => setCalm(!calm) }] }, ...(part ? [] : [{ label: "Past", options: [{ label: "Fold into sessions", checked: past, onSelect: () => apply(d => past ? unfoldPast(d) : foldPast(d, newId)) }] }])]} />
          </div>
        </>
      )}
      <p className={styles.notice} role="status" data-shown={!!(notice || hint) || undefined}>{notice || hint}</p>

      {overlay?.kind === "menu" ? <DeskContextMenu point={overlay.point} label={overlay.label} groups={overlay.groups} onClose={restore => setOverlay(was => { if (was !== overlay) return was; if (restore) requestAnimationFrame(() => (sole ? focusCard(sole) : refocus())); return null; })} /> : null}
      <CreateMenu open={overlay?.kind === "create"} triggerRef={createButton as React.RefObject<HTMLElement | null>} colour={colour} onClose={closeCreate} onMake={make} onColour={c => setNextColour(was => was === c ? undefined : c)} onMix={at => setOverlay({ kind: "mix", point: beneath(at) })} />
      {overlay && "point" in overlay && overlay.kind !== "menu" ? (
        <Pin key={overlay.kind} point={overlay.point}>{anchor => {
          const scene = "sceneId" in overlay && overlay.sceneId ? byId.get(overlay.sceneId) : undefined;
          switch (overlay.kind) {
            case "mix": return <FloatingSurface open onClose={() => setOverlay({ kind: "create" })} triggerRef={anchor} label="Mix a colour" role="dialog" placement="top" align="center" width={262}><ColourPicker name="New thread" value={colour} onChange={setNextColour} /></FloatingSurface>;
            case "colour": { const { ids, thread } = overlay, known = threadOf(doc, thread); return <FloatingSurface open onClose={closeOverlay} triggerRef={anchor} label="Thread colour" role="dialog" placement="bottom" align="center" width={262}><ColourPicker name={known?.name} value={known?.colour} onChange={c => apply(d => { const first = threadOf(d, thread) ? setColour(d, d.story.scenes.find(s => s.thread === thread)?.id ?? ids[0]!, c, thread) : ids.length > 1 ? nameThread(d, { id: thread, name: "", colour: c }) : setColour(d, ids[0]!, c, thread); return ids.length > 1 ? setThread(first, ids, threadOf(first, thread)) : first; }, `colour:${thread}`)} /></FloatingSurface>; }
            case "find": { const { sceneId, beatId } = overlay, here = new Set((beatId ? scene?.beats.find(b => b.id === beatId)?.entities : scene?.entities)?.map(e => e.entityId)); const put = (id: string) => { setOverlay(null); apply(d => linkEntity(d, sceneId, { entityId: id }, beatId)); }; return <EntityFinder triggerRef={anchor} entities={entities} here={here} title={beatId ? "Who or what is in this beat?" : "Who or what is here?"} onClose={closeOverlay} onPick={e => put(e.id)}
              onCreate={(name, kind, line) => { const made = story.create(name, kind, line), cast = (scene?.entities ?? []).flatMap(e => entities.get(e.entityId) ?? []); put(made.id); if (world?.settle) setOverlay({ kind: "newcomer", point: overlay.point, made, ties: offerTies(made, cast) }); }} />; }
            case "newcomer": { const { made, ties } = overlay; return <Newcomer triggerRef={anchor} made={made} ties={ties} entities={entities} onClose={closeOverlay}
              onSettle={async (desk, chosen) => { if (await story.settle({ id: made.id, desk, ties: chosen.map(({ from, to, kind }) => ({ from, to, kind })) }, desk ? `${made.name} is on the Desk.` : `${made.name} is connected.`)) setOverlay(was => was === overlay ? null : was); }} />; }
            case "part": { const { sceneId, beatId, entityId } = overlay, links = beatId ? scene?.beats.find(b => b.id === beatId)?.entities : scene?.entities; return <Ask triggerRef={anchor} label={`Why ${entities.get(entityId)?.name ?? "they"} matters here`} initial={links?.find(e => e.entityId === entityId)?.part} placeholder="Backstory, clue, rival…" onClose={closeOverlay} onSave={part => apply(d => linkEntity(d, sceneId, { entityId, part: part || undefined }, beatId))} />; }
            case "lead": { const { sceneId, beatId } = overlay; return <Ask triggerRef={anchor} label="New scene" placeholder="Name" onClose={closeOverlay} onSave={title => { if (title.trim()) leadToNew(sceneId, beatId, title.trim()); }} />; }
            case "delete": { const { ids } = overlay, kept = ids.every(id => keptWhenDeleted(doc, byId.get(id))), some = !kept && ids.some(id => keptWhenDeleted(doc, byId.get(id))), one = ids.length === 1 ? byId.get(ids[0]!)?.title.trim() : null, ready = kept && ids.length === 1 ? preparedFor(sessions, ids[0]!)?.number : undefined;
              return <Confirm triggerRef={anchor} title={ids.length > 1 ? `Delete ${said(ids.length)}?` : one ? `Delete “${one}”?` : "Delete this scene?"} act="Delete" onClose={closeOverlay} onConfirm={() => { setOverlay(null); deleteNow(ids); }}>
                {kept ? `You can restore ${ids.length > 1 ? "them" : "it"} from Deleted.${ready ? ` It’s also in Session ${ready}.` : ""}` : some ? "Plans can be restored from Deleted. The rest can’t." : "You won’t find it under Deleted. Ctrl+Z brings it back until you leave."}</Confirm>; }
            case "pressure": { const p = doc.story.pressures.find(x => x.id === overlay.id); return p ? <PressureEditor triggerRef={anchor} pressure={p} onClose={restore => { closeOverlay(restore); if (!current().story.pressures.find(x => x.id === p.id)?.name.trim()) apply(d => removePressure(d, p.id)); }} onChange={next => apply(d => putPressure(d, next), `pressure:${p.id}`)} onRemove={() => { setOverlay(null); apply(d => removePressure(d, p.id)); }} /> : null; }
            case "arc": { const stretch = planned.find(s => s.session === overlay.session); return stretch ? <ArcEditor key={stretch.session} triggerRef={anchor} stretch={stretch} titles={stretch.scenes.map(id => byId.get(id)?.title || "Untitled")} busy={preparing}
              ready={!!stretch.started && stretch.scenes.length > 0 && stretch.scenes.every(id => stretch.started!.scenes.includes(id))} onClose={closeOverlay} onSave={words => apply(d => describeArc(d, stretch.session, words))}
              onPrepare={onPrepareSession && stretch.session === planned[0]!.session ? () => void prepareAll(stretch.session) : undefined}
              onAsk={onAsk ? () => onAsk(`Write Session ${stretch.session} from what I’ve planned for it. `) : undefined}
              onRemove={() => { setOverlay(null); apply(d => dropArc(d, stretch.session)); say("Session removed. Its scenes stay."); }} /> : null; }
            case "stack": { const { id } = overlay, known = doc.layout.folds.find(f => f.id === id); return <Ask triggerRef={anchor} label="Stack name" initial={known && known.name !== said(known.members.length) ? known.name : ""} placeholder="Name" onClose={closeOverlay} onSave={name => apply(d => renameFold(d, id, name || said(known?.members.length ?? 0)))} />; }
            case "thread": { const known = threadOf(doc, overlay.id), { id, fresh } = overlay; return fresh ? <Ask triggerRef={anchor} label="Thread name" placeholder="Name" onClose={closeOverlay} onSave={name => { if (!name.trim()) return; const colour = spare(); apply(d => { const made = nameThread(d, { id, name: name.trim(), colour }), saga = made.layout.sagas?.find(s => s.id === fresh.saga); return saga ? gatherThread(made, id, saga) : made; }); say(`“${name.trim()}” created.`); }} /> : known ? <Ask triggerRef={anchor} label="Thread name" initial={known.name} placeholder="Name" onClose={closeOverlay} onSave={name => { if (name.trim()) apply(d => nameThread(d, { ...threadOf(d, known.id)!, name: name.trim() })); }} /> : null; }
            case "saga": { const { id, threads } = overlay, known = doc.layout.sagas?.find(s => s.id === id); return <Ask triggerRef={anchor} label="Saga name" initial={known?.name} placeholder="Name" onClose={closeOverlay} onSave={name => { if (known) apply(d => nameSaga(d, id, name)); else if (threads && name.trim()) { apply(d => { const spot = atTop && planTop(d).find(c => threads.includes(c.id))?.rect, made = gatherThreads(d, threads, { id, name: name.trim() }); return spot ? arrangeTop(made, [[id, spot]]) : made; }); say(atTop ? `“${name.trim()}” created.` : `“${name.trim()}” created.`); } }} />; }
            case "picture": return <PicturePicker triggerRef={anchor} linked={scene ? scene.entities.flatMap(e => entities.get(e.entityId) ?? []) : []} has={!!scene?.image} onClose={closeOverlay} onPick={image => { setOverlay(null); if (scene) apply(d => setPicture(d, scene.id, image)); else if (image) { const id = newId(); apply(d => toShelf(addPiece(d, { id, kind: "idea", title: "Picture", image, state: "possible" }, { x: 0, y: 0 }), new Set([id]))); setShelfOpen(true); } }} />;
          }
        }}</Pin>
      ) : null}
    </div>
  );
}

/** Two scenes one above the other are joined down the middle, not around their sides. */
const stepBetween = (a: Box, b: Box): [Point, Point, Point, Point] => {
  const down = a.y <= b.y, from = { x: a.x + a.width / 2, y: down ? a.y + a.height : a.y }, to = { x: b.x + b.width / 2, y: down ? b.y : b.y + b.height }, middle = (from.y + to.y) / 2;
  return [from, { x: from.x, y: middle }, { x: to.x, y: middle }, to];
};
function stackBox(stack: Stack, level: "cards" | "titles" | "points", scale: number, move?: { dx: number; dy: number }): Box {
  const x = stack.at.x + (move?.dx ?? 0), y = stack.at.y + (move?.dy ?? 0);
  const grow = level === "titles" ? Math.min(2.4, 0.75 / scale) : 1;
  return { x, y, width: CARD_WIDTH * grow, height: FOLD_HEIGHT * grow, mid: y + (FOLD_HEIGHT * grow) / 2 };
}
const boundsExceed = (rects: readonly Rect[], view: Rect) => { const b = boundsOf(rects); return !!b && (b.width > view.width * 1.15 || b.height > view.height * 1.15 || !rectsIntersect(b, view)); };

/** One number drives a card opening, so its lines and neighbours move exactly with it. */
function useOpening() {
  const [state, setState] = useState<{ id: string | null; t: number; height: number }>({ id: null, t: 0, height: CARD_HEIGHT });
  const now = useRef(state), frame = useRef(0);
  const put = (next: typeof state) => { now.current = next; setState(next); };
  const run = (to: 0 | 1) => {
    cancelAnimationFrame(frame.current);
    const from = now.current.t, start = performance.now(), length = prefersReducedMotion() ? 0 : 280 * Math.abs(to - from);
    const tick = (at: number) => {
      const p = length ? Math.min(1, Math.max(0, (at - start) / length)) : 1, t = from + (to - from) * (1 - Math.pow(1 - p, 4));
      put(p >= 1 && !to ? { ...now.current, id: null, t: 0 } : { ...now.current, t });
      if (p < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const [measure] = useState(() => (height: number) => { if (now.current.height !== height) put({ ...now.current, height }); });
  return { ...state, measure, open: (id: string, height: number) => { if (now.current.id !== id) put({ id, t: 0, height }); run(1); }, close: () => { if (now.current.id) run(0); } };
}
