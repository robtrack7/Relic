"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import {
  boundsOf,
  centreOfView,
  centreOn,
  showWithin,
  fitToBounds,
  panBy,
  rectFromCorners,
  rectsIntersect,
  screenToWorld,
  zoomAboutCentre,
  zoomBy,
  wheelNavigationIntent,
  type Insets,
  type Point,
  type Rect,
  type Size,
  type Viewport
} from "@/lib/desk/viewport";
import { CanvasChrome, CanvasGlyph, CanvasSelectionToolbar, ToolbarSpacer, TRAY_MIN, type MinimapMode, type PersistentCanvasTool } from "@/components/canvas/canvas-controls";
import { Button, IconButton } from "@/components/ui/control";
import { SpatialCollection } from "@/components/canvas/spatial-collection";
import { Guides, useSnapping } from "@/components/canvas/guides";
import { REACH, snapCorner, type Guide } from "@/lib/canvas/snap";
import { align, distribute, tidy, type Edge, type Item, type Places } from "@/lib/canvas/tidy";
import { SectionToken } from "@/components/canvas/section-token";
import { useSpatialCamera } from "@/components/canvas/use-spatial-camera";
import { collectionFor, collectionBounds, hitCollection, projectCollections } from "@/lib/desk/collections";
import { RelationshipComposer } from "@/components/world-objects/relationship-composer";
import { edgeLabelSize, Tie, TieEdgeChip, TieLayers, UPPER } from "@/components/world-objects/tie";
import { relationshipPhrase } from "@/lib/world/relationship-types";
import { curveCrosses, layoutTies, tieExit, TIE_DRAW_ORDER } from "@/lib/desk/tie-layout";
import { projectTies } from "@/lib/desk/tie-projection";
import { aggregateTies, spreadTokens, threadWeight, tokenHeight, TOKEN_WIDTH } from "@/lib/desk/overview";
import {
  add,
  EMPTY_SELECTION,
  gridStep,
  only,
  soleMember,
  toggle,
  within,
  type Selection
} from "@/lib/desk/selection";
import { artFields } from "@/lib/art/media";
import { cardFacePreference, objectField, objectMedia, type CardFacePreference } from "@/lib/world/object-presentation";
import {closeUp,overviewFor,clusterCards,type Overview, tierFor, type Tier } from "@/lib/desk/zoom";
import { groupName } from "@/lib/desk/group-name";
import { NATURAL, TINT_KEYS, TINT_NAMES, type WorldColours } from "@/lib/world/world-colours";
import { cardRef, cardSheet, cardTitle, type PicturePin, cardReading, pictureName, READING_WIDTH, DEFAULT_CARD_WIDTH, DEFAULT_CARD_HEIGHT, type BoardFace, type CardId, type RepresentationKind } from "@/lib/world/model";

import { cardSize, fitInto, BACKDROP, isBackdrop, isPicture, naturalSize, rowsAround } from "./picture-size";
import { PictureViewer } from "./picture-viewer";
import { DeskCard } from "./desk-card";
import { PicturePins, PinPicker, PinPreview, type Placing } from "./picture-pins";
import type { BoardPlaces } from "./use-board-places";
import { keepView, keptView } from "@/lib/desk/saved-view";
import { APPROACH_EDGE, closeOn, crossingTo, endCrossing, ENTER_EDGE, heavier, howFar, wayOut } from "@/lib/desk/crossing";
import { wheelZoom } from "@/lib/desk/wheel-zoom";
import { CrossingCue, type Approach } from "./crossing-cue";
import { prefersReducedMotion } from "@/lib/motion/shared-element";
import { usePlayPreference } from "./play-preferences";
import { ObjectProposalPreview } from "@/components/world-objects/object-proposal";
import { previewObjectProposal, type CanvasObjectProposal, type ObjectProposalReviewAction } from "@/lib/world/object-proposal";
import type { SurfaceControlsRef } from "./surface-controls";
import type { ShelfDrop } from "./desk-shelf";
import type { DeskStore } from "./use-desk";
import styles from "./desk.module.css";
import { DeskContextMenu, type DeskMenuGroup } from "./desk-context-menu";

type Gesture =
  | { kind: "none" }
  | { kind: "pan"; pointerId: number; lastScreen: Point }
  | { kind: "pinch"; pointerId: number; pointerIds: readonly number[]; lastMid: Point; lastDistance: number }
  | { kind: "wire"; pointerId: number; from: CardId; start: Point; moved: boolean }
  | { kind: "marquee"; pointerId: number; origin: Point; base: Selection; additive: boolean }
  | { kind: "resize"; pointerId: number; cardId: CardId; startWorld: Point; original: Size }
  | { kind: "drag"; pointerId: number; ids: readonly CardId[]; startWorld: Point; lastWorld: Point; moved: boolean; pressed?: CardId; collectionId?: string; liftOffset?: Point; /** Where it was picked up, what it may line up with, and how far it has been put so far. */ held?: { base: Rect; others: readonly Rect[]; put: Point }; before: readonly import("@/lib/world/model").DeskCard[] };

const NUDGE_COMMIT_MS = 350;

type Props = {
  store: DeskStore;
  /** What this composition calls itself when it is empty. */
  /** This world's card papers. */
  colours?: WorldColours;
  /** Opens the world's colours. */
  onColours?: () => void;
  surfaceName: string;
  selection: Selection;
  onSelectionChange: (selection: Selection) => void;
  editing: CardId | null;
  onEditingChange: (cardId: CardId | null) => void;
  /** The card being deepened into, if any. Focus is a second, deliberate stage. */
  focusId: CardId | null;
  /** Focus is on its History page, so relationships that ended are drawn as well. */
  readingHistory?: boolean;
  onFocusChange: (cardId: CardId | null, section?: import("@/components/world-objects/use-focus-history").FocusSection) => void;
  onInspect?: (cardId: CardId) => void;
  /** One plain click finished, without a drag: on a card, or (null) on empty Canvas. */
  onPress?: (cardId: CardId | null) => void;
  /** The keyboard moved the selection to this card (Alt+arrow). */
  onStep?: (cardId: CardId) => void;
  /** The face this Board gives cards that have not chosen one. */
  cardFace?: { value: BoardFace; onChange: (face: BoardFace) => void };
  onFollow?: (link: import("@/lib/world/model").Link) => void;
  /** Gives a card its own face, wherever it is placed. Null leaves it to each board. */
  onCardLook?: (cardId: CardId, face: CardFacePreference | null) => Promise<unknown>;
  /** Cards the focused object is connected to. They do not recede. */
  neighbours: ReadonlySet<string>;
  /** Filled in here, so the chrome can place and reveal things on this canvas. */
  controls: SurfaceControlsRef;
  active?: boolean;
  proposals?: readonly CanvasObjectProposal[];
  onApplyProposal?: ObjectProposalReviewAction;
  onDismissProposal?: (proposalId: string) => void;
  /** The world's shelf: a card dropped there leaves this board, not the world. */
  shelf?: ShelfDrop;
  /**
   * The world's first Desk (SGA-003): nothing captured and no Session yet.
   * The empty prompt then offers the starting actions instead of the
   * generic empty-Board prompt (DSK-030).
   */
  firstDesk?: Readonly<{ onOpenLibrarian: () => void; onPrepareSession: () => void; preparing?: boolean }>;
  /**
   * The Prep lens (PREP-003): object ids in tonight's context. Everything else
   * softens without leaving. Focus and a selection's ties still take precedence.
   */
  lens?: ReadonlySet<string>;
  /** This board, for reopening it where it was left (BRD-005). */
  viewKey?: string;
  /** Boards that are the inside of something here, and the pins on its maps. */
  places?: BoardPlaces;
  /** Opens a record that may have no card on this board. */
  onOpenObject?: (objectId: string) => void;
};

export function DeskCanvas({
  store,
  colours = NATURAL,
  onColours,
  surfaceName,
  selection,
  onSelectionChange,
  editing,
  onEditingChange,
  focusId,
  readingHistory = false,
  onFocusChange,
  onPress,
  onStep,
  cardFace,
  onCardLook,
  onInspect,
  onFollow,
  neighbours,
  controls,
  active = true,
  proposals = [],
  onApplyProposal,
  onDismissProposal,
  firstDesk,
  lens,
  shelf,
  viewKey,
  places,
  onOpenObject
}: Props) {
  const surface = useRef<HTMLDivElement>(null);
  const { viewport, setViewport, navigate, glide, stop: stopCamera } = useSpatialCamera();
  /** Coming in from, or back out of, another board: the camera carries the movement on. */
  const [crossing] = useState(() => crossingTo(viewKey));
  const arriving = useRef(!!crossing);
  /** Where the zoom is heading, once it is close to going through. */
  const [approach, setApproachState] = useState<(Approach & { cardId?: CardId }) | null>(null);
  const approachRef = useRef(approach);
  const setApproach = useCallback((next: typeof approach) => { approachRef.current = next; setApproachState(next); }, []);
  const fitRef = useRef<() => void>(() => {});
  /** The last view that wasn't on its way through a door: the one worth coming back to. */
  const settled = useRef<Viewport | null>(null);
  const through = useRef<(next: Viewport, anchor: Point) => boolean>(() => false);
  const weigh = useRef<(from: number, to: number, anchor: Point) => number>((_from, to) => to);
  const zoomStep = useRef<(factor: number) => void>(() => {});
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [toolbarInsets, setToolbarInsets] = useState({ top: 132, left: 84, right: 12, bottom: 90 });
  const insetsRef = useRef(toolbarInsets);
  insetsRef.current = toolbarInsets;
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const [guides, setGuides] = useState<readonly Guide[]>([]);
  const snapping = useSnapping();
  const snappingRef = useRef(snapping);
  snappingRef.current = snapping;
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [interacting, setInteracting] = useState<Gesture["kind"]>("none");
  const [minimapMode, setMinimapMode] = useState<MinimapMode>("auto");
  const [gridVisible, setGridVisible] = useState(true);
  const [tool, setTool] = useState<PersistentCanvasTool>("select");
  const [connectionSource, setConnectionSource] = useState<CardId | null>(null);
  const [connectionTarget, setConnectionTarget] = useState<CardId | null>(null);
  const [contextMenu, setContextMenu] = useState<{ point: Point; world: Point; cardId?: CardId; collectionId?: string; page?: "placement" | "connections" | "paper" | "look" | "create" | "organize" | "size" | "arrange" } | null>(null);
  const [renameRequests, setRenameRequests] = useState<ReadonlyMap<string, number>>(new Map());
  const contextReturn = useRef<HTMLElement | null>(null);
  const [resizePreview, setResizePreview] = useState<{ cardId: CardId; width: number; height: number } | null>(null);
  const expandedCards = useMemo<ReadonlySet<CardId>>(() => new Set(store.cards.flatMap(card => card.presentation?.reading?.open ? [card.cardId] : [])), [store.cards]);
  const [measuredSizes, setMeasuredSizes] = useState<ReadonlyMap<CardId, Size>>(new Map());
  const collections = useMemo(() => store.spatial?.collections ?? [], [store.spatial?.collections]);
  const collectionsRef = useRef(collections);
  collectionsRef.current = collections;
  /** Being carried: past the first few pixels, not merely pressed. */
  const [carrying, setCarrying] = useState(false);
  /** A connection being drawn from a card's edge, and the card it would land on. */
  const [wire, setWire] = useState<{ from: Point; to: Point; target: CardId | null } | null>(null);
  const [looking, setLooking] = useState<CardId | null>(null);
  const boardFace = cardFace?.value ?? "editorial";
  const [liftedCards, setLiftedCards] = useState<ReadonlySet<CardId>>(new Set());
  const [frozenOrigins, setFrozenOrigins] = useState<ReadonlyMap<string, Point> | undefined>();
  const [dropCollection, setDropCollection] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const liftEpoch = useRef(0);
  useEffect(() => {
    const root = surface.current?.closest<HTMLElement>('[data-left-mode]');
    if (!root || !size.width) return;
    const measure = () => {
      const style = getComputedStyle(root);
      const left = Number.parseFloat(style.getPropertyValue('--workspace-left-inset')) || 0;
      const right = Number.parseFloat(style.getPropertyValue('--workspace-right-inset')) || 0;
      // The open Shelf covers the bottom of the board, with the card count standing on it.
      const tray = root.querySelector('[data-shelf][data-open] section')?.getBoundingClientRect(), floor = surface.current?.getBoundingClientRect().bottom ?? 0;
      const next = { top: Math.min(132, Math.max(12, size.height / 3)), left: left + (size.width > 480 ? 84 : 12), right: right + 12, bottom: Math.min(size.height / 3, Math.max(Math.min(90, size.height / 4), tray ? floor - tray.top + 36 : 0)) };
      setToolbarInsets(current => Object.keys(next).every(key => current[key as keyof typeof current] === next[key as keyof typeof next]) ? current : next);
    };
    measure();
    const observer = new MutationObserver(measure);
    observer.observe(root, { attributes: true, attributeFilter: ['style', 'data-left-mode', 'data-right-mode'] });
    const shelf = root.querySelector('[data-shelf]');
    if (shelf) observer.observe(shelf, { attributes: true, attributeFilter: ['data-open'] });
    return () => observer.disconnect();
  }, [size]);
  useEffect(() => { if (!active) stopCamera(); }, [active, stopCamera]);

  const gesture = useRef<Gesture>({ kind: "none" });
  const touches = useRef(new Map<number, Point>());
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const straightenRef = useRef(() => {});
  const nudgeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Disclosure and measured footprints belong to this Canvas, never to object state.
  const baseCards = useMemo(() => store.cards.map(card => {
    const reading = card.presentation?.reading, expanded = reading?.open;
    const measured = measuredSizes.get(card.cardId);
    const preview = resizePreview?.cardId === card.cardId ? resizePreview : null;
    return { ...card, ...(expanded && preview ? { presentation: { ...card.presentation!, reading: { ...reading, width: preview.width, height: preview.height } } } : {}), layout: { ...card.layout, width: preview?.width ?? (expanded ? reading.width ?? Math.max(READING_WIDTH, card.layout.width) : card.layout.width), height: preview?.height ?? measured?.height ?? card.layout.height } };
  }), [store.cards, measuredSizes, resizePreview]);
  const cards = useMemo(() => projectCollections(baseCards, collections, liftedCards, frozenOrigins), [baseCards, collections, liftedCards, frozenOrigins]);
  const toggleExpanded = (cardId: CardId) => { store.setReading(cardId, { open: !expandedCards.has(cardId) }); };
  /** An open card keeps the size it is read at, apart from the size it goes back to. */
  const resizeTo = (cardId: CardId, width: number, height: number) => {
    const card = store.byId.get(cardId);
    if (card?.presentation?.reading?.open) store.setReading(cardId, { open: true, width, height });
    else void store.resizeCard(cardId, width, height, !!card && isPicture(card, boardFace));
  };
  const measureCard = (cardId: CardId, width: number, height: number) => {
    if (!width || !height) return;
    setMeasuredSizes(current => { const previous = current.get(cardId); if (previous && Math.abs(previous.width - width) < 1 && Math.abs(previous.height - height) < 1) return current; return new Map(current).set(cardId, { width, height }); });
  };
  const cardsRef = useRef(cards);
  cardsRef.current = cards;
  /**
   * On a big board, a card well out of sight keeps what it last drew instead of
   * drawing again on every step of the camera. It is still there for the
   * keyboard and screen readers, and catches up before it comes into view.
   */
  const drawnCards = useRef(new Map<CardId, { card: (typeof cards)[number]; state: string; drawn: ReactNode }>());
  const resting = (card: (typeof cards)[number], draw: () => ReactNode): ReactNode => {
    if (cards.length < BIG_BOARD || !size.width) return draw();
    const { cardId, layout } = card, { x, y, scale } = viewport, left = layout.x * scale + x, top = layout.y * scale + y;
    const near = left < size.width * 1.35 && left + layout.width * scale > size.width * -.35 && top < size.height * 1.35 && top + layout.height * scale > size.height * -.35;
    const state = [selection.has(cardId), expandedCards.has(cardId), editing === cardId, focusId === cardId, trayCardId === cardId].join();
    const last = drawnCards.current.get(cardId);
    if (!near && last?.card === card && last.state === state) return last.drawn;
    const drawn = draw();
    drawnCards.current.set(cardId, { card, state, drawn });
    return drawn;
  };
  const cardAt = (point: Point, except?: CardId) => [...cardsRef.current].sort((a, b) => b.z - a.z).find(({ cardId, layout }) => cardId !== except && point.x >= layout.x && point.y >= layout.y && point.x <= layout.x + layout.width && point.y <= layout.y + layout.height);
  /** What something held can line up with: the cards in view, and each stack as one thing. */
  const neighboursOf = (ids: readonly CardId[]): Rect[] => {
    const held = new Set(ids), stacks = collectionsRef.current.filter(group => group.collapsed), stacked = new Set(stacks.flatMap(group => group.cardIds)), v = viewportRef.current;
    const view = { x: -v.x / v.scale, y: -v.y / v.scale, width: sizeRef.current.width / v.scale, height: sizeRef.current.height / v.scale };
    return [...cardsRef.current.filter(card => !held.has(card.cardId) && !stacked.has(card.cardId)).map(card => card.layout),
      ...stacks.flatMap(group => group.cardIds.some(id => held.has(id)) ? [] : collectionBounds(group, cardsRef.current) ?? [])].filter(rect => rectsIntersect(rect, view));
  };
  const initialFootprints = useRef(store.cards.map(card => card.cardId));
  // Cards reach their full height as fonts and pictures arrive. Until the GM
  // touches the canvas, or two seconds pass, the opening view follows them.
  const opening = useRef(true);
  const drawn = size.width > 0 && measuredSizes.size > 0;
  useEffect(() => {
    if (!drawn) return;
    const timer = setTimeout(() => { opening.current = false; }, 2000);
    return () => clearTimeout(timer);
  }, [drawn]);
  useEffect(() => {
    const opened = () => { opening.current = false; };
    const touches = ["pointerdown", "wheel", "keydown"] as const;
    touches.forEach(kind => window.addEventListener(kind, opened, { capture: true, passive: true }));
    return () => touches.forEach(kind => window.removeEventListener(kind, opened, { capture: true }));
  }, []);
  useEffect(() => {
    if (!opening.current || arriving.current || !initialFootprints.current.length || !measuredSizes.size || !size.width) return;
    setViewport(fitSpatialScene(cards, collections, size, insetsRef.current));
  }, [cards, collections, measuredSizes, size, toolbarInsets]);
  const chooseConnectionCard = (cardId: CardId) => {
    if (!connectionSource) { setConnectionSource(cardId); onSelectionChange(only(cardId)); }
    else if (connectionSource !== cardId) setConnectionTarget(cardId);
  };
  const changeTool = (next: PersistentCanvasTool) => {
    setTool(next); setConnectionTarget(null);
    setConnectionSource(next === "connect" ? soleMember(selection) : null);
  };

  // Centre the origin once we know how big the surface is, so an empty Desk
  // opens looking at (0, 0) rather than with it pinned to the top-left corner.
  const centred = useRef(false);
  useEffect(() => {
    const node = surface.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const next = {
        width: entry.contentRect.width,
        height: entry.contentRect.height
      };
      setSize(next);
      if (!centred.current && next.width > 0) {
        centred.current = true;
        // Back where it was left, unless everything has since moved out from under that spot.
        const kept = viewKey ? keptView(viewKey, next) : null;
        const seen = kept && { x: -kept.x / kept.scale, y: -kept.y / kept.scale, width: next.width / kept.scale, height: next.height / kept.scale };
        const back = kept && seen && cardsRef.current.some(card => rectsIntersect(card.layout, seen)) ? kept : null;
        const home = back ?? fitSpatialScene(cardsRef.current, collectionsRef.current, next, insetsRef.current);
        if (back) opening.current = false;
        if (!crossing || prefersReducedMotion()) { arriving.current = false; setViewport(home); return; }
        // Going in, the board comes up to meet the GM. Coming out, it starts at the thing they were inside and draws back.
        const door = crossing.way === "out" ? cardsRef.current.find(card => card.objectId === crossing.from) : undefined;
        const doorSeen = door && rectsIntersect(door.layout, { x: -home.x / home.scale, y: -home.y / home.scale, width: next.width / home.scale, height: next.height / home.scale });
        setViewport(doorSeen ? closeOn(door.layout, next) : zoomAboutCentre(home, next, crossing.way === "out" ? 1.7 : .7));
        requestAnimationFrame(() => navigate(home, crossing.way === "out" ? 620 : 480));
        setTimeout(() => {
          arriving.current = false; endCrossing();
          // A first visit is framed again once its cards have their real size.
          if (opening.current) navigate(fitSpatialScene(cardsRef.current, collectionsRef.current, sizeRef.current, insetsRef.current), 260);
        }, 680);
      }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Kept as the GM moves about, and once more on the way out. Going inside moves the camera too, but that isn't where they were.
  const leaving = useRef(false);
  const keep = useRef(() => {});
  keep.current = () => { if (viewKey && centred.current && !opening.current && !arriving.current && !leaving.current && !approachRef.current) keepView(viewKey, viewportRef.current, sizeRef.current); };
  useEffect(() => { if (!approachRef.current && !arriving.current) settled.current = viewport; }, [viewport]);
  // A zoom that stops short is only a closer look.
  useEffect(() => { if (!approach || leaving.current) return; const timer = setTimeout(() => setApproach(null), 1400); return () => clearTimeout(timer); }, [approach, setApproach]);
  useEffect(() => { const timer = setTimeout(() => keep.current(), 400); return () => clearTimeout(timer); }, [viewport]);
  useEffect(() => {
    const now = () => keep.current();
    window.addEventListener("pagehide", now);
    return () => { window.removeEventListener("pagehide", now); now(); };
  }, []);

  /*
   * What the chrome can ask of this canvas.
   *
   * Read through refs rather than state so that the Finder holding these does
   * not re-render on every frame of a pan — and answered here rather than
   * lifted, because where the GM is looking is a property of the surface, not
   * something the surrounding frame should be tracking.
   */
  useEffect(() => {
    controls.current = {
      whole: () => fitRef.current(),
      landing: () => centreOfView(viewportRef.current, sizeRef.current),
      at: ({ clientX, clientY }) => {
        const node = surface.current, rect = node?.getBoundingClientRect();
        return rect && node!.contains(document.elementFromPoint(clientX, clientY)) ? screenToWorld(viewportRef.current, { x: clientX - rect.left, y: clientY - rect.top }) : undefined;
      },
      reveal: (cardId) => {
        const card = cardsRef.current.find((c) => c.cardId === cardId);
        if (!card) return;
        navigate(centreOn(viewportRef.current, sizeRef.current, card.layout));
      },
      show: (cardIds, onlyIfHidden) => {
        const wanted = new Set<string>(cardIds);
        const bounds = boundsOf(cardsRef.current.filter((c) => wanted.has(c.cardId)).map((c) => c.layout));
        if (!bounds) return;
        const inset = (name: string) => surface.current ? parseFloat(getComputedStyle(surface.current).getPropertyValue(name)) || 0 : 0;
        // Room for the chrome above and below, the rail on the left, and whatever panel is open.
        const left = inset("--workspace-left-inset") + 100, right = inset("--workspace-right-inset") + inset("--workspace-focus-inset") + 32;
        if (onlyIfHidden) {
          // A card already in the clear stays put, so walking between neighbours never moves the canvas.
          const { x, y, scale } = viewportRef.current, { width, height } = sizeRef.current;
          if (bounds.x * scale + x >= left - 20 && (bounds.x + bounds.width) * scale + x <= width - right + 20
            && bounds.y * scale + y >= 128 && (bounds.y + bounds.height) * scale + y <= height - 80) return;
        }
        navigate(showWithin(viewportRef.current, sizeRef.current, bounds, { top: 204, bottom: 110, left, right }));
      }
    };
    return () => {
      controls.current = null;
    };
  }, [controls, navigate]);

  const toWorld = useCallback((event: { clientX: number; clientY: number }): Point => {
    const rect = surface.current?.getBoundingClientRect();
    const local = {
      x: event.clientX - (rect?.left ?? 0),
      y: event.clientY - (rect?.top ?? 0)
    };
    return screenToWorld(viewportRef.current, local);
  }, []);

  // Wheel must be a non-passive listener or the browser scrolls the page under us.
  useEffect(() => {
    const node = surface.current;
    if (!node) return;

    // The wheel that brought the GM here is often still turning. Let it run down before it counts again.
    let quietBy = crossing ? performance.now() + 900 : 0, lastTurn = performance.now();
    const onWheel = (event: WheelEvent) => {
      const turned = performance.now(), since = turned - lastTurn;
      lastTurn = turned;
      if (leaving.current || (turned < quietBy && since < 160 + (quietBy && arriving.current ? 700 : 0))) { event.preventDefault(); return; }
      quietBy = 0;
      // A long entry being read whole scrolls until it runs out. Then the canvas moves again.
      const page = wheelNavigationIntent(event) === "pan" ? (event.target as Element).closest<HTMLElement>("[data-reading]") : null;
      if (page && Math.abs(event.deltaY) > Math.abs(event.deltaX) && (event.deltaY > 0 ? page.scrollTop + page.clientHeight < page.scrollHeight - 1 : page.scrollTop > 0)) return;
      event.preventDefault();
      if (gesture.current.kind !== "none") return;
      const rect = node.getBoundingClientRect();
      opening.current = false;
      setContextMenu(null);
      const anchor = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      const multiplier = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? sizeRef.current.height : 1;
      if (wheelNavigationIntent(event) === "zoom") {
        const { factor, notch } = wheelZoom(event, sizeRef.current.height);
        glide(anchor, factor, notch, (next, at) => { if (through.current(next, at)) return true; viewportRef.current = next; return false; }, (from, to) => weigh.current(from, to, anchor));
      } else {
        setViewport((current) => {
          const next = panBy(current, -event.deltaX * multiplier, -event.deltaY * multiplier);
          viewportRef.current = next;
          return next;
        });
      }
    };

    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    if (!active) { setSpaceHeld(false); return; }
    const down = (event: KeyboardEvent) => {
      if (event.code === "Space" && !isTextEntry(event.target) &&
          !(event.target instanceof Element && event.target.closest("button, a, summary")) &&
          (!(event.target instanceof Node) || event.target === document.body || surface.current?.contains(event.target))) {
        event.preventDefault();
        setSpaceHeld(true);
      }
    };
    const up = (event: KeyboardEvent) => {
      if (event.code === "Space") setSpaceHeld(false);
    };
    const blur = () => setSpaceHeld(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [active]);

  const commitNudgeSoon = useCallback(
    (ids: readonly CardId[]) => {
      if (nudgeTimer.current) clearTimeout(nudgeTimer.current);
      nudgeTimer.current = setTimeout(() => store.commitMove(ids), NUDGE_COMMIT_MS);
    },
    [store]
  );

  const captureAt = useCallback(
    (world: Point) => {
      const cardId = store.capture(world.x, world.y);
      onSelectionChange(only(cardId));
      onEditingChange(cardId);
    },
    [onEditingChange, onSelectionChange, store]
  );

  /** Pictures from this computer, each on a card of its own, side by side from where they were dropped. */
  const pictures = useRef<{ input: HTMLInputElement | null; at: Point }>({ input: null, at: { x: 0, y: 0 } });
  const [adding, setAdding] = useState("");
  const choosePictures = (at: Point) => { pictures.current.at = at; pictures.current.input?.click(); };
  const addPictures = async (files: readonly File[], at: Point) => {
    const images = files.filter(file => /^image\/(png|jpeg|webp)$/.test(file.type)).slice(0, 12);
    if (!files.length) return;
    // Left unselected: a selection would tell the Librarian that only these are meant.
    let missed = files.length - images.length;
    // Each lands as large as it is, or as large as this view has room for among the others.
    const across = Math.ceil(Math.sqrt(images.length)), scale = viewportRef.current.scale, room = { width: Math.max(260, sizeRef.current.width * .72 / scale / across), height: Math.max(180, sizeRef.current.height * .72 / scale / Math.ceil(images.length / across)) };
    const sizes = await Promise.all(images.map(async file => { const url = URL.createObjectURL(file), real = await naturalSize(url); URL.revokeObjectURL(url); return fitInto(real ?? { width: DEFAULT_CARD_WIDTH, height: DEFAULT_CARD_HEIGHT }, room); }));
    const places = rowsAround(sizes, at);
    for (const [i, file] of images.entries()) {
      setAdding(images.length > 1 ? `Adding picture ${i + 1} of ${images.length}…` : "Adding your picture…");
      try {
        const name = pictureName(file.name.replace(/\.\w+$/, "").replace(/[-_[\]]+/g, " ").trim().slice(0, 200)) || "Picture";
        const response = await fetch("/api/art", { method: "POST", headers: { "x-description": encodeURIComponent(name) }, body: file });
        if (!response.ok) throw new Error();
        const { image } = artFields(await response.json());
        const id = store.capture(places[i]!.x, places[i]!.y, `![${name}](${image})`, undefined, sizes[i]);
        // A large one is something to put cards on, so it goes under those already there.
        if (sizes[i]!.width >= BACKDROP && cardsRef.current.length) void store.sendToBack([id]);
      } catch { missed++; }
    }
    setAdding(missed ? `${missed === 1 ? "One picture" : `${missed} pictures`} couldn’t be added. Use JPG, PNG or WebP files up to 12 MB.` : "");
  };
  useEffect(() => {
    // Pasted anywhere but into a field, a picture goes to the middle of the view.
    const pasted = (event: ClipboardEvent) => {
      const files = [...(event.clipboardData?.files ?? [])];
      if (!files.some(file => file.type.startsWith("image/")) || isTextEntry(event.target)) return;
      event.preventDefault();
      void addPictures(files, centreOfView(viewportRef.current, sizeRef.current));
    };
    window.addEventListener("paste", pasted);
    return () => window.removeEventListener("paste", pasted);
  });

  const onSurfacePointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0 && event.button !== 1) return;
      if (gesture.current.kind !== "none") return;
      opening.current = false;
      setContextMenu(null);
      event.preventDefault();
      surface.current?.focus({ preventScroll: true });
      if (editing) {
        // Let the editor's blur commit its local draft before Canvas acts.
        onSelectionChange(EMPTY_SELECTION);
        return;
      }
      event.currentTarget.setPointerCapture(event.pointerId);

      const panning = event.button === 1 || tool === "hand" || spaceHeld || event.pointerType === "touch";
      if (panning) {
        gesture.current = { kind: "pan", pointerId: event.pointerId, lastScreen: { x: event.clientX, y: event.clientY } };
        setInteracting("pan");
        return;
      }

      const additive = event.shiftKey || event.metaKey || event.ctrlKey;
      gesture.current = {
        kind: "marquee",
        pointerId: event.pointerId,
        origin: toWorld(event),
        base: additive ? selection : EMPTY_SELECTION,
        additive
      };
      setInteracting("marquee");
      if (!additive) onSelectionChange(EMPTY_SELECTION);
      setMarquee({ x: 0, y: 0, width: 0, height: 0 });
    },
    [editing, onEditingChange, onSelectionChange, selection, spaceHeld, store, toWorld, tool]
  );

  const onCardPointerDown = useCallback(
    (cardId: CardId) => (event: React.PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      if (spaceHeld) return;
      if (gesture.current.kind !== "none") return;
      event.stopPropagation();
      setContextMenu(null);
      if (editing === cardId) return;
      event.preventDefault();
      surface.current?.focus({ preventScroll: true });
      if (tool === "hand") {
        surface.current?.setPointerCapture(event.pointerId);
        gesture.current = { kind: "pan", pointerId: event.pointerId, lastScreen: { x: event.clientX, y: event.clientY } };
        setInteracting("pan");
        return;
      }
      if (tool === "connect") { chooseConnectionCard(cardId); return; }
      stopCamera();
      liftEpoch.current += 1;
      if (editing) {
        return;
      }

      const additive = event.shiftKey || event.metaKey || event.ctrlKey;
      let next: Selection;
      if (additive) {
        next = toggle(selection, cardId);
      } else if (selection.has(cardId)) {
        // Whole-collection movement belongs to its boundary/heading. A member
        // remains an independently draggable placement even after group selection.
        const wholeCollection = collectionsRef.current.some(group => group.cardIds.length === selection.size && group.cardIds.every(id => selection.has(id)));
        next = wholeCollection ? only(cardId) : selection;
      } else {
        next = only(cardId);
      }
      onSelectionChange(next);

      // Toggling a card off is a selection change, not the start of a drag.
      if (!next.has(cardId)) return;

      gesture.current = {
        kind: "drag",
        pointerId: event.pointerId,
        ids: [...next],
        startWorld: toWorld(event),
        lastWorld: toWorld(event),
        moved: false,
        pressed: !additive && next.size === 1 ? cardId : undefined,
        before: store.cards.filter(card => next.has(card.cardId))
      };
      setInteracting("drag");
    },
    [editing, onEditingChange, onSelectionChange, selection, spaceHeld, store, toWorld, tool, connectionSource]
  );

  const onPointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const active = gesture.current;
      if (event.pointerType === "touch" && touches.current.has(event.pointerId)) touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (active.kind === "pinch") {
        const points = active.pointerIds.map(id => touches.current.get(id)).filter((point): point is Point => Boolean(point));
        if (points.length !== 2) return;
        const mid = { x: (points[0]!.x + points[1]!.x) / 2, y: (points[0]!.y + points[1]!.y) / 2 };
        const distance = Math.max(1, Math.hypot(points[0]!.x - points[1]!.x, points[0]!.y - points[1]!.y));
        const rect = surface.current!.getBoundingClientRect();
        const at = { x: mid.x - rect.left, y: mid.y - rect.top }, next = zoomBy(panBy(viewportRef.current, mid.x - active.lastMid.x, mid.y - active.lastMid.y), at, distance / active.lastDistance);
        if (!through.current(next, at)) { viewportRef.current = next; setViewport(next); }
        active.lastMid = mid; active.lastDistance = distance;
        return;
      }
      if (active.kind !== "none" && active.pointerId !== event.pointerId) return;
      switch (active.kind) {
        case "none":
          return;
        case "pan": {
          const dx = event.clientX - active.lastScreen.x;
          const dy = event.clientY - active.lastScreen.y;
          active.lastScreen = { x: event.clientX, y: event.clientY };
          setViewport((current) => panBy(current, dx, dy));
          return;
        }
        case "resize": {
          const world = toWorld(event);
          const own = cardsRef.current.find(card => card.cardId === active.cardId)?.layout, how = snappingRef.current, scale = viewportRef.current.scale;
          let width = active.original.width + world.x - active.startWorld.x, height = active.original.height + world.y - active.startWorld.y;
          if (own) {
            const snap = snapCorner({ x: own.x, y: own.y, width, height }, how.cards && !event.altKey ? neighboursOf([active.cardId]) : [], REACH / scale, how.dots && !event.altKey ? gridStep(scale) : undefined);
            width += snap.dx; height += snap.dy;
            setGuides(snap.guides);
          }
          const card = store.byId.get(active.cardId), open = !!card?.presentation?.reading?.open, picture = !!card && !open && isPicture(card, boardFace);
          // A picture keeps its shape, following whichever way it is pulled further. Shift lets it be cropped.
          if (picture && !event.shiftKey) { const by = Math.max(width / active.original.width, height / active.original.height); width = active.original.width * by; height = active.original.height * by; }
          const asked = { width: Math.max(1, width), height: Math.max(1, height) }, held = open ? cardReading({ open, ...asked }) : cardSize(asked.width, asked.height, picture);
          setResizePreview({ cardId: active.cardId, width: held?.width ?? asked.width, height: held?.height ?? asked.height });
          return;
        }
        case "wire": {
          if (!active.moved && Math.hypot(event.clientX - active.start.x, event.clientY - active.start.y) < 4) return;
          active.moved = true;
          const to = toWorld(event), target = cardAt(to, active.from);
          setWire(now => now && { ...now, to, target: target?.cardId ?? null });
          return;
        }
        case "marquee": {
          const band = rectFromCorners(active.origin, toWorld(event));
          setMarquee(band);
          const caught = within(cardsRef.current, band);
          onSelectionChange(active.additive ? add(active.base, caught) : new Set(caught));
          return;
        }
        case "drag": {
          const world = toWorld(event);
          if (!active.moved && Math.hypot(world.x - active.startWorld.x, world.y - active.startWorld.y) * viewportRef.current.scale < 3) return;
          if (!active.moved) surface.current?.setPointerCapture(event.pointerId);
          if (!active.moved && !active.collectionId && active.ids.length === 1) {
            const id = active.ids[0]!;
            const collection = collectionFor(collectionsRef.current, id);
            const projected = cardsRef.current.find(card => card.cardId === id);
            const original = store.byId.get(id);
            if (collection?.collapsed && projected && original) {
              const origins = new Map<string, Point>();
              for (const group of collectionsRef.current) {
                const rect = collectionBounds(group, cardsRef.current);
                if (rect) origins.set(group.id, { x: rect.x + 26, y: rect.y + 64 });
              }
              setFrozenOrigins(origins);
              active.liftOffset = { x: projected.layout.x - original.layout.x, y: projected.layout.y - original.layout.y };
              store.nudge([id], active.liftOffset.x, active.liftOffset.y);
              setLiftedCards(new Set([id]));
            }
          }
          active.lastWorld = world;
          if (!active.moved) setCarrying(true);
          active.moved = true;
          if (!active.held) {
            const group = active.collectionId ? collectionsRef.current.find(item => item.id === active.collectionId) : undefined, held = new Set(active.ids);
            const base = (group && collectionBounds(group, cardsRef.current)) || boundsOf(cardsRef.current.filter(card => held.has(card.cardId)).map(card => card.layout));
            if (!base) return;
            active.held = { base, others: neighboursOf(active.ids), put: { x: 0, y: 0 } };
          }
          const { base, others, put } = active.held, dx = world.x - active.startWorld.x, dy = world.y - active.startWorld.y, scale = viewportRef.current.scale;
          const shelving = !active.collectionId && !!shelf?.over(event);
          const into = active.collectionId || shelving ? null : hitCollection(world, collectionsRef.current, cardsRef.current, new Set(active.ids))?.id ?? null;
          // Keep guides while moving within an open collection.
          const snap = snappingRef.current.snap({ ...base, x: base.x + dx, y: base.y + dy }, others, scale, gridStep(scale), event.altKey || shelving || !!into);
          const to = { x: dx + snap.dx, y: dy + snap.dy };
          if (to.x !== put.x || to.y !== put.y) { store.nudge(active.ids, to.x - put.x, to.y - put.y); active.held.put = to; }
          setGuides(snap.guides);
          shelf?.hover(shelving ? active.ids : null);
          if (!active.collectionId) setDropCollection(into);
        }
      }
    },
    [boardFace, onSelectionChange, shelf, store, toWorld]
  );

  const cancelGesture = useCallback(() => {
    const active = gesture.current;
    gesture.current = { kind: "none" };
    liftEpoch.current += 1;
    setInteracting("none");
    setCarrying(false);
    setWire(null);
    setGuides([]);
    setResizePreview(null);
    touches.current.clear();
    if (active.kind === "drag" && active.moved) {
      store.nudge(active.ids, -(active.held?.put.x ?? 0) - (active.liftOffset?.x ?? 0), -(active.held?.put.y ?? 0) - (active.liftOffset?.y ?? 0));
      store.cancelMove();
    } else if (active.kind === "marquee") onSelectionChange(active.base);
    if (active.kind !== "none" && surface.current?.hasPointerCapture(active.pointerId)) surface.current.releasePointerCapture(active.pointerId);
    setMarquee(null);
    shelf?.hover(null);
    setLiftedCards(new Set()); setFrozenOrigins(undefined); setDropCollection(null);
  }, [onSelectionChange, shelf, store]);

  const endGesture = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const active = gesture.current;
      touches.current.delete(event.pointerId);
      if (active.kind === "pinch") {
        const remaining = [...touches.current.entries()][0];
        gesture.current = remaining ? { kind: "pan", pointerId: remaining[0], lastScreen: remaining[1] } : { kind: "none" };
        setInteracting(remaining ? "pan" : "none");
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        return;
      }
      if (active.kind === "none" || active.pointerId !== event.pointerId) return;
      gesture.current = { kind: "none" };
      setInteracting("none");
      setCarrying(false);
      setWire(null);
      setGuides([]);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      setMarquee(null);
      if (active.kind === "wire") {
        // Let go over a card and it asks how they are connected. A click leaves the choice for the next click.
        const target = active.moved ? cardAt(toWorld(event), active.from) : undefined;
        if (active.moved && !target) return;
        onSelectionChange(only(active.from));
        setConnectionSource(active.from); setConnectionTarget(target?.cardId ?? null); setTool("connect");
        return;
      }
      if (active.kind === "resize") {
        if (resizePreview?.cardId === active.cardId) resizeTo(active.cardId, resizePreview.width, resizePreview.height);
        setResizePreview(null);
        return;
      }
      if (active.kind === "drag" && active.moved && !active.collectionId && shelf?.over(event)) {
        gesture.current = active;
        cancelGesture();
        shelf.aside(active.ids);
        return;
      }
      if (active.kind === "drag" && active.moved) {
        const destination = active.collectionId ? undefined : hitCollection(toWorld(event), collectionsRef.current, cardsRef.current, new Set(active.ids));
        if (active.collectionId || destination || active.ids.some(id => collectionFor(collectionsRef.current, id))) {
          const epoch = liftEpoch.current;
          void store.commitCollectionMove(active.ids, destination?.id, active.before).then(ok => {
            if (epoch === liftEpoch.current) { setLiftedCards(new Set()); setFrozenOrigins(undefined); }
            setAnnouncement(ok ? destination ? `Added to ${destination.title}.` : "Arranged." : "Couldn’t move that. Try again.");
          });
          setDropCollection(null);
          return;
        }
        store.commitMove(active.ids);
      }
      if (active.kind === "drag" && !active.moved && active.pressed) onPress?.(active.pressed);
      if (active.kind === "marquee" && !active.additive) {
        const end = toWorld(event);
        if (Math.hypot(end.x - active.origin.x, end.y - active.origin.y) * viewportRef.current.scale < 4) onPress?.(null);
      }
      setLiftedCards(new Set()); setFrozenOrigins(undefined); setDropCollection(null);
    },
    [boardFace, store, toWorld, resizePreview, onPress, onSelectionChange, shelf, cancelGesture]
  );

  useEffect(() => {
    window.addEventListener("blur", cancelGesture);
    return () => window.removeEventListener("blur", cancelGesture);
  }, [cancelGesture]);

  useEffect(() => {
    if (!active) return;
    const historyKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTextEntry(event.target) || !(event.metaKey || event.ctrlKey)) return;
      if (event.target !== document.body && !(event.target instanceof Node && surface.current?.contains(event.target))) return;
      if (event.key.toLowerCase() === "z" || event.key.toLowerCase() === "y") {
        event.preventDefault();
        if (event.shiftKey || event.key.toLowerCase() === "y") void store.redo(); else void store.undo();
      }
    };
    window.addEventListener("keydown", historyKey);
    return () => window.removeEventListener("keydown", historyKey);
  }, [active, store]);

  const onKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.defaultPrevented) return;
      if (isTextEntry(event.target)) return;
      if (event.target instanceof Element && event.target.closest("button, a, [role=menu]")) return;
      const ids = [...selection];

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) void store.redo(); else void store.undo();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "y") { event.preventDefault(); void store.redo(); return; }
      if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
        event.preventDefault();
        const target = event.target as HTMLElement;
        const rect = target.getBoundingClientRect();
        contextReturn.current = target;
        const cardId = target.closest<HTMLElement>('[data-card-id]')?.dataset.cardId as CardId | undefined ?? soleMember(selection) ?? undefined;
        if (cardId && !selection.has(cardId)) onSelectionChange(only(cardId));
        setContextMenu({ point: { x: rect.left + Math.min(rect.width / 2, 120), y: rect.top + Math.min(rect.height / 2, 80) }, world: centreOfView(viewportRef.current, sizeRef.current), cardId });
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "g" && ids.length) {
        event.preventDefault();
        if (event.shiftKey) void store.changeCollection({ kind: "transfer", id: null, cardIds: ids });
        else void store.changeCollection({ kind: "create", id: crypto.randomUUID(), title: groupName(ids.flatMap(id => store.byId.get(id) ?? []), collections.map(group => group.title)), cardIds: ids, collapsed: false });
        return;
      }

      if (event.key === "Escape") {
        if (contextMenu) { event.preventDefault(); setContextMenu(null); return; }
        if (gesture.current.kind !== "none") { event.preventDefault(); cancelGesture(); return; }
        if (placingRef.current) { event.preventDefault(); stopPinRef.current(); return; }
        if (tool !== "select") { event.preventDefault(); changeTool("select"); return; }
        // Leave the deepest thing first. Escaping out of Focus and out of the
        // selection at once would lose the place the reader was in.
        if (focusId !== null) {
          onFocusChange(null);
          return;
        }
        const sole = soleMember(selection);
        if (sole && expandedCards.has(sole)) { event.preventDefault(); toggleExpanded(sole); return; }
        onSelectionChange(EMPTY_SELECTION);
        return;
      }
      if (!event.metaKey && !event.ctrlKey && !event.altKey && (event.key === "0" || event.key === "1" || event.key === "+" || event.key === "=" || event.key === "-")) {
        event.preventDefault();
        if (event.key === "0") setViewport(fitSpatialScene(cardsRef.current, collectionsRef.current, sizeRef.current, insetsRef.current));
        else if (event.key === "1") setViewport((current) => zoomAboutCentre(current, sizeRef.current, 1 / current.scale));
        else zoomStep.current(event.key === "-" ? 1 / 1.2 : 1.2);
        return;
      }
      if (event.key.toLowerCase() === "f" && !event.metaKey && !event.ctrlKey) {
        const sole = soleMember(selection);
        if (sole) {
          event.preventDefault();
          onFocusChange(focusId === sole ? null : sole);
        }
        return;
      }
      if (event.key.toLowerCase() === "e" && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const sole = soleMember(selection);
        if (sole) { event.preventDefault(); toggleExpanded(sole); }
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "a") {
        event.preventDefault();
        onSelectionChange(new Set(cardsRef.current.map((card) => card.cardId)));
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        if (ids.length === 0) return;
        event.preventDefault();
        store.remove(ids);
        onSelectionChange(EMPTY_SELECTION);
        return;
      }
      if (event.key === "Enter") {
        const single = soleMember(selection);
        if (single) {
          event.preventDefault();
          onFocusChange(single);
        }
        return;
      }
      if (event.key === "F2") {
        const single = soleMember(selection);
        if (single) { event.preventDefault(); onEditingChange(single); }
        return;
      }
      if (event.key === "n" && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        captureAt(screenToWorld(viewportRef.current, { x: size.width / 2, y: size.height / 2 }));
        return;
      }

      // Alt+arrow walks the selection to the nearest card that way; plain arrows move the cards.
      if (event.altKey && !event.metaKey && !event.ctrlKey && event.key.startsWith("Arrow")) {
        event.preventDefault();
        const next = nearestCard(cardsRef.current, soleMember(selection), event.key, centreOfView(viewportRef.current, sizeRef.current));
        if (!next) return;
        onSelectionChange(only(next.cardId));
        controls.current?.show([next.cardId], true);
        onStep?.(next.cardId);
        return;
      }

      if (event.shiftKey && event.key.toLowerCase() === "t" && !event.metaKey && !event.ctrlKey && !event.altKey) { event.preventDefault(); straightenRef.current(); return; }

      const step = event.shiftKey ? 32 : 8;
      const delta =
        event.key === "ArrowLeft"
          ? { x: -step, y: 0 }
          : event.key === "ArrowRight"
            ? { x: step, y: 0 }
            : event.key === "ArrowUp"
              ? { x: 0, y: -step }
              : event.key === "ArrowDown"
                ? { x: 0, y: step }
                : null;

      if (delta && ids.length > 0) {
        event.preventDefault();
        store.nudge(ids, delta.x, delta.y);
        commitNudgeSoon(ids);
      }
    },
    [
      captureAt,
      cancelGesture,
      commitNudgeSoon,
      focusId,
      expandedCards,
      onEditingChange,
      onFocusChange,
      onSelectionChange,
      onStep,
      controls,
      selection,
      size,
      store,
      tool,
      contextMenu
    ]
  );

  const placingRef = useRef(false), stopPinRef = useRef(() => {});
  const pitch = useMemo(() => gridStep(viewport.scale), [viewport.scale]);

  /*
   * Semantic zoom. The tier is state rather than a pure derivation of scale
   * because hysteresis needs to know where it came from — that is what stops a
   * card rewriting itself on every frame of a pinch.
   */
  // Resolve both thresholds before committing a frame. A jump from a cluster
  // to 100% would otherwise mount every member as a marker first.
  const [lastOverview, setOverview] = useState<Overview>(() => overviewFor(viewport.scale));
  const [lastTier, setTier] = useState<Tier>(() => tierFor(viewport.scale));
  const overview = overviewFor(viewport.scale, lastOverview);
  const tier = tierFor(viewport.scale, lastTier);
  if (overview !== lastOverview) setOverview(overview);
  if (tier !== lastTier) setTier(tier);
  const detail = usePlayPreference("relic.canvas.detail") === "true", [reading, setReading] = useState(false);
  const near = useMemo(() => closeUp(detail ? cards.filter(card => !isPicture(card, boardFace)) : [], viewport, size, tier, reading), [detail, cards, boardFace, viewport, size, tier, reading]);
  if (reading !== (near.full !== null)) setReading(near.full !== null);
  /**
   * Below 15% a Section is one object (D41), unless the card being worked on,
   * or one it is tied to, is inside: then its cards stay cards.
   */
  const sections = useMemo(() => {
    if (overview !== "cluster") return [];
    const one = focusId ?? soleMember(selection), worked = cards.find(card => card.cardId === one);
    const company = new Set(worked?.links.map(link => link.other.objectId));
    return collections.flatMap(collection => {
      const members = cards.filter(card => collection.cardIds.includes(card.cardId));
      const inside = members.some(card => card.cardId === one || card.cardId === editing || expandedCards.has(card.cardId) || liftedCards.has(card.cardId) || company.has(card.objectId))
        || (members.some(card => selection.has(card.cardId)) && !members.every(card => selection.has(card.cardId)));
      const top = members.find(card => card.cardId === collection.cardIds.at(-1)) ?? members[0], bounds = collectionBounds(collection, members);
      return inside || !top || !bounds ? [] : [{ collection, top, bounds, ids: new Set<string>(collection.cardIds) }];
    });
  }, [cards, overview, collections, selection, expandedCards, liftedCards, editing, focusId]);
  const inSection = new Map(sections.flatMap(section => [...section.ids].map(id => [id, section.collection.id] as const)));
  const clusters=useMemo(()=>overview==="cluster"?clusterCards(
    cards.filter(card=>!sections.some(section=>section.ids.has(card.cardId))&&!selection.has(card.cardId)&&!expandedCards.has(card.cardId)&&editing!==card.cardId&&focusId!==card.cardId),
    viewport.scale,card=>collectionFor(collections,card.cardId)?.id??"") : [],
    [cards,overview,viewport.scale,collections,sections,selection,expandedCards,editing,focusId]);
  const grouped=new Set<string>([...clusters.flatMap(g=>g.members.map(c=>c.cardId)),...inSection.keys()]);
  const clusterRect=(g:{x:number;y:number}):Rect=>({x:g.x-22/viewport.scale,y:g.y-15/viewport.scale,width:44/viewport.scale,height:30/viewport.scale});
  const [faceHeights, setFaceHeights] = useState<ReadonlyMap<string, number>>(new Map());
  const tokenRects = spreadTokens(new Map(sections.map(({ collection, bounds, top }) => {
    const width = TOKEN_WIDTH / viewport.scale, height = tokenHeight({ width: top.layout.width, height: faceHeights.get(top.cardId) ?? top.layout.height }) / viewport.scale;
    return [collection.id, { x: bounds.x + (bounds.width - width) / 2, y: bounds.y + (bounds.height - height) / 2, width, height }];
  })), sections.length ? [...clusters.map(clusterRect), ...cards.filter(card => !grouped.has(card.cardId)).map(card => card.layout)] : [], 16 / viewport.scale);
  const [litSection, setLitSection] = useState<string | null>(null);

  const zoom = useCallback((factor: number) => {
    glide({ x: size.width / 2, y: size.height / 2 }, factor, true, (next, at) => { if (through.current(next, at)) return true; viewportRef.current = next; return false; });
  }, [glide, size]);
  zoomStep.current = zoom;
  const fit = useCallback(
    () => navigate(fitSpatialScene(cards, collections, size, insetsRef.current)),
    [cards, collections, navigate, size]
  );
  useEffect(() => { fitRef.current = fit; }, [fit]);
  const selectedCards = cards.filter(card => selection.has(card.cardId));
  const selectionBounds = boundsOf(selectedCards.map(card => card.layout));
  const selectedCard = selectedCards.length === 1 ? selectedCards[0] : null;
  const source = cards.find(card => card.cardId === connectionSource);
  const target = cards.find(card => card.cardId === connectionTarget);
  const [gone, setGone] = useState(false), stuck = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(stuck.current), []);
  /** Into something's own board: the camera leans in while the board opens, and comes back if it can't. */
  const goInside = (objectId: string, rect: Rect, kind?: RepresentationKind | null) => {
    if (!places || leaving.current) return;
    const from = goAway();
    if (!prefersReducedMotion()) {
      const scale = Math.min(4, Math.max(from.scale * 1.7, closeOn(rect, size).scale)), x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
      navigate({ scale, x: size.width / 2 - x * scale, y: size.height / 2 - y * scale });
    }
    void places.enter(objectId, kind).then(ok => { if (!ok) comeBack(from); });
  };
  /** Off this board, one way or the other. What is kept is where they were before they headed for the door. */
  const goAway = (): Viewport => {
    const from = approachRef.current && settled.current ? settled.current : viewportRef.current;
    if (viewKey && centred.current) keepView(viewKey, from, sizeRef.current);
    leaving.current = true; setGone(true);
    clearTimeout(stuck.current);
    stuck.current = setTimeout(() => comeBack(from), 10_000);
    return from;
  };
  const comeBack = (from: Viewport) => { clearTimeout(stuck.current); leaving.current = false; setGone(false); setApproach(null); navigate(from); };
  const goOut = () => {
    if (!places?.out || leaving.current) return;
    goAway();
    if (!prefersReducedMotion()) navigate(zoomAboutCentre(viewportRef.current, size, .6), 320);
    places.leave();
  };
  /** What the zoom is on, if it has a board: a pin it is near, or else the card on top there. */
  const doorAt = (anchor: Point) => {
    const box = surface.current?.getBoundingClientRect();
    if (!places || !box) return null;
    let near: { pin: PicturePin; away: number } | null = null;
    for (const node of surface.current!.querySelectorAll<HTMLElement>("[data-pin][data-door]")) {
      const mark = node.getBoundingClientRect(), away = Math.hypot(mark.left + 14 - box.left - anchor.x, mark.top + 14 - box.top - anchor.y);
      const pin = places.pins.find(item => item.id === node.dataset.pin);
      if (pin && away < Math.min(90, near?.away ?? 90)) near = { pin, away };
    }
    const at = screenToWorld(viewportRef.current, anchor), card = cardAt(at);
    if (near) return { objectId: near.pin.target.objectId as string, name: near.pin.target.label, kind: near.pin.target.kind, rect: { x: at.x - 60, y: at.y - 45, width: 120, height: 90 }, cardId: card?.cardId };
    return card && canEnter(card) ? { objectId: card.objectId as string, name: cardTitle(card), kind: cardRef(card).kind, rect: card.layout, cardId: card.cardId } : null;
  };
  // Zooming on goes through: into what has a board of its own, or out to the board around this one. It never makes one.
  through.current = (next, anchor) => {
    if (!places || leaving.current || editing || placing) return false;
    const closer = next.scale > viewportRef.current.scale, door = next.scale >= APPROACH_EDGE ? doorAt(anchor) : null;
    if (door) {
      const amount = howFar(next.scale, APPROACH_EDGE, ENTER_EDGE);
      setApproach({ way: "in", name: door.name, amount, cardId: door.cardId });
      if (!closer || amount < 1) return false;
      goInside(door.objectId, door.rect, door.kind);
      return true;
    }
    const edge = places.out && wayOut(fitSpatialScene(cards, collections, size, insetsRef.current).scale);
    if (edge && next.scale <= edge.start) {
      const amount = howFar(next.scale, edge.start, edge.leave);
      setApproach({ way: "out", name: places.out!.name, amount });
      if (closer || amount < 1) return false;
      goOut();
      return true;
    }
    if (approachRef.current) setApproach(null);
    return false;
  };
  weigh.current = (from, to, anchor) => {
    if (!places || leaving.current) return to;
    if (to > from) return to > APPROACH_EDGE && doorAt(anchor) ? heavier(from, to, APPROACH_EDGE, ENTER_EDGE) : to;
    if (!places.out) return to;
    const edge = wayOut(fitSpatialScene(cards, collections, size, insetsRef.current).scale);
    return heavier(from, to, edge.start, edge.leave);
  };
  const goInsideCard = (card: import("@/lib/world/model").DeskCard) => goInside(card.objectId, card.layout, cardRef(card).kind);
  const canEnter = (card: import("@/lib/world/model").DeskCard) => !!places && places.here !== card.objectId && (places.inside.has(card.objectId) || isThread(card));
  /** Every named thread already has an inside: its line in the story. */
  const isThread = (card: import("@/lib/world/model").DeskCard) => cardRef(card).kind === "thread" && !!cardSheet(card).label?.trim();
  /** Putting a pin on a picture: first the spot, then what is there. A pin being moved already knows. */
  const [placing, setPlacing] = useState<(Placing & { cardId: CardId; anchor: HTMLElement | null }) | null>(null);
  const [openPin, setOpenPin] = useState<{ id: string; cardId: CardId; anchor: HTMLElement; at: number } | null>(null);
  const shownPin = openPin && places?.pins.find(pin => pin.id === openPin.id);
  const pinsOn = useMemo(() => { const by = new Map<string, PicturePin[]>(); for (const pin of places?.pins ?? []) by.set(pin.pictureId, [...by.get(pin.pictureId) ?? [], pin]); return by; }, [places?.pins]);
  const parent = places?.here ? cards.find(card => card.objectId === places.here) : undefined;
  const startPin = (cardId: CardId, moved: PicturePin | null = null) => {
    onSelectionChange(EMPTY_SELECTION); setOpenPin(null); setTool("select");
    setPlacing({ cardId, target: moved?.target ?? null, spot: null, anchor: null });
    // A map too small to aim at comes closer first.
    const picture = cards.find(card => card.cardId === cardId)?.layout;
    if (!picture) return;
    const clear = { width: size.width - toolbarInsets.left - toolbarInsets.right, height: size.height - toolbarInsets.top - toolbarInsets.bottom };
    const scale = Math.min(4, .92 * clear.width / picture.width, .92 * clear.height / picture.height);
    if (picture.width * viewport.scale >= 480 || scale <= viewport.scale) controls.current?.show([cardId], true);
    else navigate({ scale, x: toolbarInsets.left + clear.width / 2 - (picture.x + picture.width / 2) * scale, y: toolbarInsets.top + clear.height / 2 - (picture.y + picture.height / 2) * scale });
  };
  const stopPin = () => { setPlacing(null); surface.current?.focus({ preventScroll: true }); };
  const putPin = async (pictureId: string, target: import("@/lib/world/model").ObjectRef, spot: Point) => {
    stopPin();
    if (await places!.setPin(pictureId, target, spot)) setAnnouncement(`${target.label} is pinned.`);
  };
  placingRef.current = !!placing; stopPinRef.current = stopPin;
  // The camera moving leaves a pin's card behind, so it closes.
  // Moving the board puts the preview away. Opening it stops any move still settling, whose last frame may only be drawn now.
  useEffect(() => { setOpenPin(was => was && performance.now() - was.at < 120 ? was : null); }, [viewport]);
  const lookedAt = looking ? store.byId.get(looking) : undefined, lookedMedia = lookedAt && objectMedia(lookedAt);
  const fitSelected = () => navigate(fitClear(selectionBounds, size, insetsRef.current));
  const selectedCollection = collections.find(collection => collection.cardIds.length === selection.size && collection.cardIds.every(id => selection.has(id)));
  const toolbarCollection = selectedCollection ?? (selectedCard && collectionFor(collections, selectedCard.cardId)?.collapsed ? collectionFor(collections, selectedCard.cardId) : undefined);
  const toolbarBounds = toolbarCollection ? collectionBounds(toolbarCollection, cards) ?? selectionBounds : selectionBounds;
  const toolbarVisible = Boolean(toolbarBounds) && selectedCards.length > 0 && !editing && !focusId && !contextMenu && interacting === "none" && tool === "select";
  // Every single selected card wears the tray (D39): Compact on the Desk,
  // Regular once expanded. A card inside a stack is the stack's selection.
  const trayCardId = toolbarVisible && selectedCard && !toolbarCollection ? selectedCard.cardId : null;
  const trayCard = trayCardId ? selectedCard : null;
  const selectionActions = selectedCard ? (trayCardId ? <>
    <Button variant="quiet" aria-label="Open card" onClick={() => onFocusChange(selectedCard.cardId)}>Open</Button>
    <IconButton data-tray-priority="1" label={expandedCards.has(selectedCard.cardId) ? "Collapse card" : "Expand card"} onClick={() => toggleExpanded(selectedCard.cardId)}><CanvasGlyph name={expandedCards.has(selectedCard.cardId) ? "collapse" : "fit"} /></IconButton>
    <IconButton data-tray-priority="2" label="Edit card" onClick={() => onEditingChange(selectedCard.cardId)}><CanvasGlyph name="edit" /></IconButton>
    {objectMedia(selectedCard) ? <IconButton data-tray-priority="4" label="View picture" onClick={() => setLooking(selectedCard.cardId)}><CanvasGlyph name="image" /></IconButton> : null}
    <IconButton data-tray-priority="3" label="Connect card" onClick={() => changeTool("connect")}><CanvasGlyph name="connect" /></IconButton>
    <ToolbarSpacer />
    <IconButton label="More" aria-haspopup="menu" aria-expanded={Boolean(contextMenu)} onClick={event => openContextMenu(event, selectedCard.cardId)}><CanvasGlyph name="more" /></IconButton>
  </> : <>
    <Button variant="quiet" onClick={() => onFocusChange(selectedCard.cardId)}>Open card</Button>
    {expandedCards.has(selectedCard.cardId)
      ? <IconButton data-tray-priority="1" label="Collapse card" onClick={() => toggleExpanded(selectedCard.cardId)}><CanvasGlyph name="collapse" /></IconButton>
      : <Button variant="quiet" onClick={() => toggleExpanded(selectedCard.cardId)}>Expand card</Button>}
    <IconButton data-tray-priority="2" label="Edit card" onClick={() => onEditingChange(selectedCard.cardId)}><CanvasGlyph name="edit" /></IconButton>
    {objectMedia(selectedCard) ? <IconButton data-tray-priority="4" label="View picture" onClick={() => setLooking(selectedCard.cardId)}><CanvasGlyph name="image" /></IconButton> : null}
    <IconButton data-tray-priority="3" label="Connect card" onClick={() => changeTool("connect")}><CanvasGlyph name="connect" /></IconButton>
    <ToolbarSpacer />
    <IconButton label="More" aria-haspopup="menu" aria-expanded={Boolean(contextMenu)} onClick={event => openContextMenu(event, selectedCard.cardId, selectedCollection?.id)}><CanvasGlyph name="more" /></IconButton>
  </>) : <>
    <span>{selectedCards.length} selected</span>
    <Button variant="quiet" onClick={() => selectedCollection ? void store.changeCollection({ kind: "collapse", id: selectedCollection.id, collapsed: !selectedCollection.collapsed }) : collectSelection(true)}>{selectedCollection ? selectedCollection.collapsed ? "Expand group" : "Stack group" : "Stack"}</Button>
    <Button variant="quiet" aria-haspopup="menu" onClick={event => openContextMenu(event, undefined, undefined, "arrange")}>Arrange</Button>
    <IconButton label="More" aria-haspopup="menu" aria-expanded={Boolean(contextMenu)} onClick={event => openContextMenu(event, undefined, selectedCollection?.id)}><CanvasGlyph name="more" /></IconButton>
  </>;
  const collectSelection = (collapsed: boolean) => {
    if (!selection.size) { setAnnouncement("Select cards, then collect them into a Section or Stack."); return; }
    void store.changeCollection({ kind: "create", id: crypto.randomUUID(), title: groupName(selectedCards, collections.map(group => group.title)), cardIds: [...selection].sort((a, b) => (store.byId.get(a)?.z ?? 0) - (store.byId.get(b)?.z ?? 0)), collapsed });
    setAnnouncement(collapsed ? "Stacked." : "Grouped.");
  };
  const bringForward = (id: CardId) => {
    const group = collectionFor(collections, id);
    if (group) void store.changeCollection({ kind: "reorder", id: group.id, cardIds: [...group.cardIds.filter(member => member !== id), id] });
    else store.commitMove([id]);
    onSelectionChange(only(id));
  };
  const moveCollection = (id: string, event: React.PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || gesture.current.kind !== "none" || tool !== "select") return;
    const group = collections.find(collection => collection.id === id);
    if (!group) return;
    event.preventDefault(); event.stopPropagation(); stopCamera();
    onSelectionChange(new Set(group.cardIds));
    surface.current?.focus({ preventScroll: true });
    liftEpoch.current += 1;
    gesture.current = { kind: "drag", collectionId: id, ids: group.cardIds, pointerId: event.pointerId, startWorld: toWorld(event), lastWorld: toWorld(event), moved: false, before: store.cards.filter(card => group.cardIds.includes(card.cardId)) };
    setInteracting("drag");
  };
  /** What is being put in order: the chosen cards, or everything. A collection moves as one thing. */
  const toOrder = (): (Item & { cardIds: readonly CardId[] })[] => {
    const some = selection.size > 1, whole = collections.filter(group => group.cardIds.length && (!some || group.cardIds.every(id => selection.has(id))) && !(some && group.cardIds.length === selection.size));
    const inside = new Set(whole.flatMap(group => group.cardIds)), stacked = new Set(collections.filter(group => group.collapsed).flatMap(group => group.cardIds));
    return [...whole.flatMap(group => { const rect = collectionBounds(group, cards); return rect ? [{ id: group.id, rect, cardIds: group.cardIds }] : []; }),
      ...cards.filter(card => (!some || selection.has(card.cardId)) && !inside.has(card.cardId) && !stacked.has(card.cardId)).map(card => ({ id: card.cardId as string, rect: card.layout, cardIds: [card.cardId] }))];
  };
  const order = (how: (items: readonly Item[]) => Places, said: string) => {
    const items = toOrder(), places = how(items);
    const done = store.shiftCards(new Map(items.flatMap(item => { const to = places.get(item.id); return to ? item.cardIds.map(id => [id, { x: to.x - Math.round(item.rect.x), y: to.y - Math.round(item.rect.y) }] as const) : []; })));
    setAnnouncement(done ? `${said} Ctrl+Z to undo.` : "Already in order.");
  };
  const straighten = () => order(tidy, selection.size > 1 ? "Selection tidied." : "Board tidied.");
  straightenRef.current = straighten;
  const inRows = () => { void store.arrangeCards([...selection], new Map(selectedCards.map(card => [card.cardId, card.layout]))); };
  const arrangeMenu = (back?: () => void): DeskMenuGroup[] => [
    ...(back ? [{ actions: [{ label: "Back", keepOpen: true, onSelect: back }] }] : []),
    { actions: [{ label: "Tidy up", shortcut: "Shift T", onSelect: straighten }, { label: "Lay out in rows", onSelect: inRows }] },
    { label: "Line up", actions: ([["Left edges", "left"], ["Centres", "centre"], ["Right edges", "right"], ["Tops", "top"], ["Middles", "middle"], ["Bottoms", "bottom"]] as const).map(([label, edge]: readonly [string, Edge]) => ({ label, onSelect: () => order(items => align(items, edge), "Lined up.") })) },
    ...(selection.size > 2 ? [{ label: "Space evenly", actions: [{ label: "Across", onSelect: () => order(items => distribute(items, "across"), "Spaced evenly.") }, { label: "Down", onSelect: () => order(items => distribute(items, "down"), "Spaced evenly.") }] }] : [])
  ];
  const openContextMenu = (event: React.MouseEvent<HTMLElement>, cardId?: CardId, collectionId?: string, page?: "arrange") => {
    if (editing) return;
    event.preventDefault(); event.stopPropagation();
    const node = event.currentTarget;
    const rect = node.getBoundingClientRect();
    const point = event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : { x: rect.left + Math.min(rect.width / 2, 120), y: rect.top + Math.min(rect.height / 2, 80) };
    contextReturn.current = node;
    if (cardId && !selection.has(cardId)) onSelectionChange(only(cardId));
    if (collectionId) {
      const group = collections.find(item => item.id === collectionId);
      if (group) onSelectionChange(new Set(group.cardIds));
    }
    setContextMenu({ point, world: toWorld({ clientX: point.x, clientY: point.y }), cardId, collectionId, page });
  };
  const beginResize = (card: import("@/lib/world/model").DeskCard, event: React.PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || gesture.current.kind !== "none" || editing) return;
    event.preventDefault(); event.stopPropagation(); stopCamera();
    setContextMenu(null);
    onSelectionChange(only(card.cardId));
    surface.current?.setPointerCapture(event.pointerId);
    gesture.current = { kind: "resize", pointerId: event.pointerId, cardId: card.cardId, startWorld: toWorld(event), original: { width: card.layout.width, height: card.layout.height } };
    setResizePreview({ cardId: card.cardId, width: card.layout.width, height: card.layout.height });
    setInteracting("resize");
  };
  const beginWire = (card: import("@/lib/world/model").DeskCard, from: Point, event: React.PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || gesture.current.kind !== "none" || editing) return;
    event.preventDefault(); event.stopPropagation(); stopCamera();
    setContextMenu(null);
    surface.current?.setPointerCapture(event.pointerId);
    gesture.current = { kind: "wire", pointerId: event.pointerId, from: card.cardId, start: { x: event.clientX, y: event.clientY }, moved: false };
    setWire({ from: { x: card.layout.x + from.x * card.layout.width, y: card.layout.y + from.y * card.layout.height }, to: toWorld(event), target: null });
    setInteracting("wire");
  };
  /** Its own face. As a picture it takes the picture's shape, and gives it back with any other. */
  const chooseLook = async (ids: readonly CardId[], face: CardFacePreference | null) => {
    for (const id of ids) {
      const card = store.byId.get(id), media = card && objectMedia(card);
      if (!card || (face === "full-art" && !media)) continue;
      await onCardLook?.(id, face);
      const real = face === "full-art" ? await naturalSize(media!.src) : null;
      if (real) void store.resizeCard(id, card.layout.width, card.layout.width * real.height / real.width, true);
      else if (face !== "full-art") void store.resizeCard(id, card.layout.width, card.layout.height);
    }
  };
  const pictureWidth = async (id: CardId, wanted: number | "real" | "view") => {
    const card = store.byId.get(id), media = card && objectMedia(card), real = media ? await naturalSize(media.src) : null;
    if (!card || !real) return;
    const view = { width: size.width * .8 / viewport.scale, height: size.height * .72 / viewport.scale };
    const next = wanted === "view" ? { width: real.width * Math.min(view.width / real.width, view.height / real.height), height: real.height * Math.min(view.width / real.width, view.height / real.height) } : wanted === "real" ? real : { width: wanted, height: wanted * real.height / real.width };
    void store.resizeCard(id, next.width, next.height, true);
  };
  const arrangeCollection = (collectionId: string) => {
    const group = collections.find(item => item.id === collectionId);
    if (!group) return;
    const members = baseCards.filter(card => group.cardIds.includes(card.cardId));
    void store.arrangeCards(group.cardIds, new Map(members.map(card => [card.cardId, card.layout])));
  };
  /** A thread made inside a place, or a faction, is about it, so it is linked as soon as its card is there. The story lists it under that name. */
  const begun = useRef(new Set<CardId>());
  useEffect(() => {
    for (const id of begun.current) {
      const made = cards.find(card => card.cardId === id);
      if (!made) continue;
      begun.current.delete(id);
      if (parent && cardSheet(parent).label?.trim()) void store.assert(made.objectId, "involved-with", cardTitle(parent), cardRef(parent));
    }
  });
  const createMaterial = (kind: RepresentationKind | "fragment", point: Point) => {
    const id = store.capture(point.x, point.y, "", kind === "fragment" ? undefined : kind);
    onSelectionChange(only(id));
    if (kind === "thread") begun.current.add(id);
    if (kind === "fragment" || kind === "note") onEditingChange(id); else onFocusChange(id);
  };
  const menuCard = contextMenu?.cardId ? store.byId.get(contextMenu.cardId) : selectedCard;
  const menuCollection = contextMenu?.collectionId ? collections.find(item => item.id === contextMenu.collectionId) : null;
  const menuIds = menuCollection?.cardIds ?? (contextMenu?.cardId && !selection.has(contextMenu.cardId) ? [contextMenu.cardId] : [...selection]);
  const relationships = (menuCard?.links ?? []).filter(link => link.relationshipId);
  const back = (page?: "look" | "placement"): DeskMenuGroup => ({ actions: [
    { label: "Back", keepOpen: true, onSelect: () => setContextMenu(contextMenu && { ...contextMenu, page }) }
  ] });
  const menuGroups: DeskMenuGroup[] = !contextMenu ? [] : contextMenu.page === "connections" ? [
    back(),
    { label: "Connections shown", actions: relationships.map(link => {
      const relationshipId = link.relationshipId!;
      const owner = cards.find(card => card.presentation?.semanticEdges?.includes(relationshipId));
      const otherHere = cards.some(card => card.objectId === link.other.objectId);
      return { label: `${owner ? "Hide" : "Show"} ${relationshipPhrase(link.claimKind, link.direction)} · ${link.other.label}`, disabled: !owner && !otherHere,
        onSelect: () => { if (menuCard) void store.setRelationshipVisible(owner?.cardId ?? menuCard.cardId, relationshipId, !owner); } };
    }) },
  ] : contextMenu.page === "placement" ? [
    back(),
    { label: "On this board", actions: [
      { label: "Bring to front", onSelect: () => bringForward(contextMenu.cardId!) }, { label: "Send to back", onSelect: () => { void store.sendToBack(menuIds); } },
      ...(menuIds.length > 1 ? [{ label: "Arrange…", keepOpen: true, onSelect: () => setContextMenu({ ...contextMenu, page: "arrange" }) }] : []), { label: "Stack", onSelect: () => collectSelection(true) }, { label: "New section", onSelect: () => collectSelection(false) }, ...(collections.length ? [{ label: "Add to group…", keepOpen: true, onSelect: () => setContextMenu({ ...contextMenu, page: "organize" as const }) }] : []), ...(menuIds.some(id => collectionFor(collections, id)) ? [{ label: "Remove from group", shortcut: "Ctrl Shift G", onSelect: () => { void store.changeCollection({ kind: "transfer", id: null, cardIds: menuIds }); } }] : [])] },
  ] : contextMenu.page === "create" ? [{ actions: [{ label: "Back", keepOpen: true, onSelect: () => setContextMenu({ ...contextMenu, page: undefined }) }] }, { label: "New card", actions: (["character", "place", "faction", "artifact", "event", "thread", "note", "source"] as const).map(kind => ({ label: kind.charAt(0).toUpperCase() + kind.slice(1), onSelect: () => createMaterial(kind, contextMenu.world) })) }] : contextMenu.page === "paper" ? [
    back(menuCollection ? undefined : "look"),
    { label: "Paper tint", actions: TINT_KEYS.map(tint => ({
      label: TINT_NAMES[tint], swatch: colours[tint], checked: menuIds.every(id => store.byId.get(id)?.presentation?.tint === tint),
      onSelect: () => { void store.setCardTint(menuIds, tint); }
    })) },
    ...(onColours ? [{ actions: [{ label: "Campaign colours…", onSelect: onColours }] }] : [])
  ] : contextMenu.page === "size" ? [
    back("look"),
    menuCard && isPicture(menuCard, boardFace) ? { label: "Picture size", actions: ([["Small", DEFAULT_CARD_WIDTH], ["Medium", 520], ["Large", 960], ["Fill the view", "view"], ["Actual size", "real"]] as const).map(([label, wanted]) => ({ label, onSelect: () => { void pictureWidth(menuCard.cardId, wanted); } })) }
    : { label: "Card size", actions: ([['Standard', DEFAULT_CARD_WIDTH, DEFAULT_CARD_HEIGHT], ['Wide', 360, 220], ['Large', 440, 300]] as const).map(([label, width, height]) => ({ label, onSelect: () => { if (menuCard) void store.resizeCard(menuCard.cardId, width, height); } })) }
  ] : contextMenu.page === "look" ? [
    back(),
    { actions: [{ label: "Card size…", keepOpen: true, onSelect: () => setContextMenu({ ...contextMenu, page: "size" }) }, { label: "Paper tint…", keepOpen: true, onSelect: () => setContextMenu({ ...contextMenu, page: "paper" }) }] },
    { label: "Card look", actions: !onCardLook ? [] : LOOKS.filter(([face]) => face === "full-art" ? menuCard && objectMedia(menuCard) : menuCard?.representation || face === "editorial" || face === null).map(([face, label]) => ({ label, checked: (menuCard && objectField(menuCard, "composition") ? cardFacePreference(menuCard) : null) === face, onSelect: () => { void chooseLook(menuIds, face); } })) }
  ] : contextMenu.page === "arrange" ? arrangeMenu(contextMenu.cardId ? () => setContextMenu({ ...contextMenu, page: undefined }) : undefined) : contextMenu.page === "organize" ? [
    back("placement"),
    { label: "Add to group", actions: collections.filter(group => !menuIds.every(id => group.cardIds.includes(id))).map(group => ({ label: group.title, onSelect: () => { void store.changeCollection({ kind: "transfer", id: group.id, cardIds: menuIds }); } })) }
  ] : menuCollection ? [
    { actions: [{ label: menuCollection.collapsed ? "Expand group" : "Stack group", shortcut: "E", onSelect: () => { void store.changeCollection({ kind: "collapse", id: menuCollection.id, collapsed: !menuCollection.collapsed }); } }, { label: "Arrange", onSelect: () => arrangeCollection(menuCollection.id) }, { label: "Rename", shortcut: "F2", onSelect: () => setRenameRequests(current => new Map(current).set(menuCollection.id, (current.get(menuCollection.id) ?? 0) + 1)) }] },
    { actions: [{ label: "Paper tint…", keepOpen: true, onSelect: () => setContextMenu({ ...contextMenu, page: "paper" }) }, { label: "Ungroup", onSelect: () => { void store.changeCollection({ kind: "dissolve", id: menuCollection.id }); } }] }
  ] : contextMenu.cardId ? [
    { actions: [...(places && menuIds.length === 1 && menuCard && cardSheet(menuCard).label?.trim() && places.here !== menuCard.objectId ? [{ label: isThread(menuCard) ? "Show in Story" : "Open board", onSelect: () => goInsideCard(menuCard) }] : []),
      ...(places && menuCard && isPicture(menuCard, boardFace) ? [{ label: "Add pin", onSelect: () => startPin(menuCard.cardId) }] : []),
      { label: "Open card", shortcut: "F", onSelect: () => onFocusChange(contextMenu.cardId!) }, { label: "Edit card", shortcut: "Enter", onSelect: () => onEditingChange(contextMenu.cardId!) }, { label: expandedCards.has(contextMenu.cardId) ? "Collapse card" : "Expand card", shortcut: "E", onSelect: () => toggleExpanded(contextMenu.cardId!) }, ...(menuCard && objectMedia(menuCard) ? [{ label: "View picture", onSelect: () => setLooking(contextMenu.cardId!) }] : []), { label: "Connect to…", shortcut: "L", onSelect: () => { onSelectionChange(only(contextMenu.cardId!)); setConnectionSource(contextMenu.cardId!); setTool("connect"); } }] },
    { actions: [
      ...(relationships.length ? [{ label: `Connections (${relationships.length})…`, keepOpen: true, onSelect: () => setContextMenu({ ...contextMenu, page: "connections" as const }) }] : []),
      { label: "Appearance…", keepOpen: true, onSelect: () => setContextMenu({ ...contextMenu, page: "look" as const }) },
      { label: "Arrange & group…", keepOpen: true, onSelect: () => setContextMenu({ ...contextMenu, page: "placement" as const }) }
    ] },
    { actions: [...(shelf ? [{ label: "Move to Shelf", onSelect: () => { shelf.aside(menuIds); onSelectionChange(EMPTY_SELECTION); } }] : []), { label: "Remove from board", destructive: true, shortcut: "Delete", onSelect: () => { store.remove(menuIds); onSelectionChange(EMPTY_SELECTION); } }] }
  ] : [
    { actions: [{ label: "New fragment", shortcut: "N", onSelect: () => createMaterial("fragment", contextMenu.world) }, { label: "Add pictures…", onSelect: () => choosePictures(contextMenu.world) }, { label: "New card…", keepOpen: true, onSelect: () => setContextMenu({ ...contextMenu, page: "create" }) }, ...(selection.size ? [{ label: "Stack selected cards", onSelect: () => collectSelection(true) }] : [])] },
    { actions: [{ label: selection.size > 1 ? "Tidy up selected cards" : `Tidy up this ${surfaceName}`, shortcut: "Shift T", disabled: cards.length < 2, onSelect: straighten }] },
    { actions: [{ label: "Undo arrangement", shortcut: "Ctrl Z", disabled: !store.canUndo, onSelect: () => { void store.undo(); } }, { label: "Redo arrangement", shortcut: "Ctrl Shift Z", disabled: !store.canRedo, onSelect: () => { void store.redo(); } }] },
    { actions: [{ label: "Fit board", shortcut: "0", onSelect: fit }, { label: "Actual size", shortcut: "1", onSelect: () => zoom(1 / viewport.scale) }, { label: gridVisible ? "Hide dot grid" : "Show dot grid", onSelect: () => setGridVisible(current => !current) }, ...(onColours ? [{ label: "Campaign colours…", onSelect: onColours }] : [])] }
  ];
  // Ties (D40–D43): projected from card rects every render, never stored.
  const edgeCard = focusId ? cards.find(card => card.cardId === focusId) : selectedCard;
  const stackedCards = new Map<string, { stack: string; top: boolean }>();
  for (const collection of collections) if (collection.collapsed) collection.cardIds.forEach((id, index) => stackedCards.set(id, { stack: collection.id, top: index === collection.cardIds.length - 1 }));
  const projectedTies = projectTies({
    cards: cards.map(card => ({ cardId: card.cardId, objectId: card.objectId, links: card.links, former: card.former, shown: card.presentation?.semanticEdges })),
    focal: edgeCard?.cardId ?? null, labelSize: edgeLabelSize, stacked: stackedCards, inFocus: Boolean(focusId && edgeCard), history: Boolean(focusId && readingHistory)
  });
  // Pull-forward (D42): a buried card slides half its width out toward the selection.
  const pulledLayout = new Map<string, Rect>();
  if (edgeCard) for (const id of projectedTies.pulled) {
    const card = cards.find(candidate => candidate.cardId === id);
    if (!card) continue;
    const toward = edgeCard.layout.x + edgeCard.layout.width / 2 >= card.layout.x + card.layout.width / 2 ? 1 : -1;
    pulledLayout.set(id, { ...card.layout, x: card.layout.x + toward * card.layout.width * 0.5 });
  }
  // At overview the ends are whatever a card is drawn inside, and each pair shares one thread.
  const ownerOf = new Map<string, string>(inSection);
  for (const group of clusters) for (const card of group.members) ownerOf.set(card.cardId, `cluster:${group.members[0]!.cardId}`);
  const ownerName = (id: string) => collections.find(item => item.id === id)?.title ?? (id.startsWith("cluster:") ? `${clusters.find(g => `cluster:${g.members[0]!.cardId}` === id)?.members.length ?? 0} cards` : cardTitle(cards.find(card => card.cardId === id)!) || "Untitled");
  const threads = overview === "cluster" && !edgeCard ? aggregateTies(projectedTies.ties, ownerOf, ownerName) : null;
  const drawnTies = threads ?? projectedTies.ties.filter(tie => !inSection.has(tie.from) && !inSection.has(tie.to));
  const tieMeta = new Map(drawnTies.map(tie => [tie.key, tie]));
  const threadCounts = new Map(threads?.map(tie => [tie.key, tie.count]));
  const tieRects = threads
    ? new Map<string, Rect>([...tokenRects, ...clusters.map(group => [`cluster:${group.members[0]!.cardId}`, clusterRect(group)] as const), ...cards.filter(card => !grouped.has(card.cardId)).map(card => [card.cardId as string, card.layout] as const)])
    : new Map(cards.map(card => [card.cardId as string, pulledLayout.get(card.cardId) ?? card.layout]));
  const goInto = (rect: Rect) => { onSelectionChange(EMPTY_SELECTION); setLitSection(null); navigate(fitToBounds(rect, size)); };
  let tieGeometry = layoutTies({ rects: tieRects, ties: drawnTies, scale: viewport.scale, screenSized: threads ? new Set(tokenRects.keys()) : undefined });
  if (edgeCard) {
    // Background ties never pass beneath the selection or its tray (D43).
    const tray = 54 / viewport.scale;
    const guard = { x: edgeCard.layout.x, y: edgeCard.layout.y, width: edgeCard.layout.width, height: edgeCard.layout.height + tray };
    const hidden = new Set(tieGeometry.filter(tie => tie.tier === "background" && curveCrosses(tie.points, guard)).map(tie => tie.key));
    if (hidden.size) tieGeometry = layoutTies({ rects: tieRects, ties: drawnTies.filter(tie => !hidden.has(tie.key)), scale: viewport.scale });
  }
  tieGeometry.sort((p, q) => TIE_DRAW_ORDER[p.tier] - TIE_DRAW_ORDER[q.tier]);
  // The selection's ties whose far end is out of view dock an edge chip.
  const visibleScreen = { x: toolbarInsets.left, y: toolbarInsets.top, width: Math.max(0, size.width - toolbarInsets.left - toolbarInsets.right), height: Math.max(0, size.height - toolbarInsets.top - toolbarInsets.bottom) };
  const toScreen = (point: Point) => ({ x: point.x * viewport.scale + viewport.x, y: point.y * viewport.scale + viewport.y });
  const edgeChips = tieGeometry.flatMap(tie => {
    const meta = tieMeta.get(tie.key);
    if ((tie.tier !== "selected" && tie.tier !== "revealed") || !meta?.far || !edgeCard) return [];
    const forward = meta.far === tie.to.cardId;
    const ordered = (forward ? tie.points : [...tie.points].reverse()).map(toScreen) as unknown as readonly [Point, Point, Point, Point];
    const exit = tieExit(ordered, visibleScreen);
    if (!exit) return [];
    const direction = exit.x <= visibleScreen.x + 0.5 ? "left" as const : exit.x >= visibleScreen.x + visibleScreen.width - 0.5 ? "right" as const : exit.y <= visibleScreen.y + 0.5 ? "up" as const : "down" as const;
    const inset = { left: 90, right: 90, up: 14, down: 14 }[direction];
    const x = Math.max(visibleScreen.x + (direction === "left" ? 0 : inset), Math.min(visibleScreen.x + visibleScreen.width - (direction === "right" ? 0 : inset), exit.x + (direction === "left" ? 90 : direction === "right" ? -90 : 0)));
    const y = Math.max(visibleScreen.y + 14, Math.min(visibleScreen.y + visibleScreen.height - 14, exit.y));
    return [{ key: tie.key, x, y, direction, predicate: meta.predicate, name: meta.farName, far: meta.far }];
  });
  const activePlacementZ = Math.max(0, ...cards.map(card => card.z)) + 1000;
  const lastMenu = useRef<{ point: Point; label: string; groups: DeskMenuGroup[] } | null>(null);
  if (contextMenu) lastMenu.current = { point: contextMenu.point, label: menuCollection ? "Group actions" : contextMenu.cardId ? "Card actions" : "Canvas actions", groups: menuGroups };

  return (
    <div className={styles.canvasFrame} style={{ ...Object.fromEntries(TINT_KEYS.map(key => [`--tint-${key}`, colours[key]])), ...(colours.paper === NATURAL.paper ? {} : { "--paper-tint": "color-mix(in oklab, var(--tint-paper) var(--tint-keep, 100%), var(--card))" }) } as React.CSSProperties} onKeyDown={event => {
      if (event.key === "Escape" && !event.defaultPrevented && !surface.current?.contains(event.target as Node)) {
        event.preventDefault();
        if (contextMenu) setContextMenu(null); else onSelectionChange(EMPTY_SELECTION);
      }
    }}>
      <div
        ref={surface}
        className={styles.canvas}
        data-panning={spaceHeld || undefined}
        data-interacting={interacting !== "none" ? interacting : undefined}
        data-tool={tool}
        role="application"
        aria-label="Desk canvas"
        tabIndex={0}
        onPointerDown={onSurfacePointerDown}
        onPointerDownCapture={event => {
          // While a pin is being put down only its picture listens, though the board can still be moved.
          if (placing && event.button === 0 && !spaceHeld && event.target instanceof Element && event.target.closest("[data-card-id]") && !event.target.closest("[data-pin-spot]")) { event.preventDefault(); event.stopPropagation(); return; }
          if (event.pointerType !== "touch") return;
          touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
          if (touches.current.size !== 2) return;
          event.preventDefault(); event.stopPropagation();
          const points = [...touches.current.entries()];
          cancelGesture(); stopCamera();
          touches.current = new Map(points);
          const a = points[0]![1], b = points[1]![1];
          gesture.current = { kind: "pinch", pointerId: points[0]![0], pointerIds: points.map(([id]) => id), lastMid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, lastDistance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
          for (const [id] of points) surface.current?.setPointerCapture(id);
          setInteracting("pinch"); setContextMenu(null);
        }}
        onPointerMove={onPointerMove}
        onPointerUp={endGesture}
        onPointerCancel={(event) => { if (gesture.current.kind !== "none" && gesture.current.pointerId === event.pointerId) cancelGesture(); }}
        onLostPointerCapture={(event) => { if (gesture.current.kind !== "none" && gesture.current.pointerId === event.pointerId) cancelGesture(); }}
        onDragOver={event => { if (event.dataTransfer.types.includes("Files")) { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; } }}
        onDrop={event => { if (!event.dataTransfer.files.length) return; event.preventDefault(); void addPictures([...event.dataTransfer.files], toWorld(event)); }}
        onKeyDown={onKeyDown}
        onContextMenu={event => openContextMenu(event)}
        onKeyDownCapture={event => {
          if (tool !== "connect" || event.key !== "Enter" || isTextEntry(event.target)) return;
          const cardId = (event.target as HTMLElement).closest<HTMLElement>("[data-card-id]")?.dataset.cardId as CardId | undefined;
          if (cardId) { event.preventDefault(); event.stopPropagation(); chooseConnectionCard(cardId); }
        }}
        onDoubleClick={event => {
          if (tool !== "select") return;
          if ((event.target as Element).closest('[data-collection-id], button, a, input, textarea, [contenteditable]')) return;
          // Pointer capture makes the surface the click target after a press.
          // Resolve the same projected geometry used for selection and edges.
          const point = toWorld(event);
          const section = sections.find(({ collection }) => { const r = tokenRects.get(collection.id)!; return point.x >= r.x && point.y >= r.y && point.x <= r.x + r.width && point.y <= r.y + r.height; });
          if (section) { goInto(section.bounds); return; }
          const hit = cardAt(point);
          if (hit && canEnter(hit)) goInsideCard(hit);
          else if (hit) { onSelectionChange(only(hit.cardId)); onFocusChange(hit.cardId); }
          else captureAt(point);
        }}
        style={{
          backgroundImage: gridVisible ? undefined : "none",
          backgroundSize: `${pitch * viewport.scale}px ${pitch * viewport.scale}px`,
          backgroundPosition: `${viewport.x - pitch * viewport.scale / 2}px ${viewport.y - pitch * viewport.scale / 2}px`
        }}
      >
        <div
          className={styles.world} data-overview={overview} data-approach={approach?.way} data-gone={gone || undefined} data-arriving={crossing?.way}
          style={{
            transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})`,
            // Lets screen-space affordances (card actions, handles) keep their hit size at any zoom.
            // Small on screen, a card's own buttons would cover its name. Selecting it brings the tray.
            "--card-actions": viewport.scale < .7 ? "none" : "block",
            "--canvas-scale": viewport.scale,
            "--approach": approach?.amount ?? 0
          } as React.CSSProperties}
        >
          {/* The tray lies just beneath its own card (D39) and above every neighbour, at screen size. */}
          {trayCard ? <div style={{ position: "absolute", left: trayCard.layout.x, top: trayCard.layout.y, zIndex: isBackdrop(trayCard) && !expandedCards.has(trayCard.cardId) ? trayCard.z : activePlacementZ + (expandedCards.has(trayCard.cardId) ? 100 : 0) + 1, transform: `scale(${1 / viewport.scale})`, transformOrigin: "0 0" }}>
            <CanvasSelectionToolbar attach size={expandedCards.has(trayCard.cardId) && trayCard.layout.width * viewport.scale >= 320 ? "regular" : "compact"} scale={viewport.scale}
              bounds={{ x: 0, y: 0, width: trayCard.layout.width * viewport.scale, height: trayCard.layout.height * viewport.scale }} viewportSize={size}>
              {selectionActions}
            </CanvasSelectionToolbar>
          </div> : null}
          {collections.map(collection => {
            if (tokenRects.has(collection.id)) return null;
            const bounds = collectionBounds(collection, cards.filter(card => !liftedCards.has(card.cardId)));
            return bounds ? <SpatialCollection key={collection.id} collection={collection} bounds={bounds} cards={cards} selected={collection.cardIds.every(id => selection.has(id))} dropTarget={dropCollection === collection.id}
              onMoveStart={event => moveCollection(collection.id, event)} onSelect={() => onSelectionChange(new Set(collection.cardIds))}
              onNudge={(dx, dy) => { onSelectionChange(new Set(collection.cardIds)); store.nudge(collection.cardIds, dx, dy); commitNudgeSoon(collection.cardIds); }}
              onToggle={() => { void store.changeCollection({ kind: "collapse", id: collection.id, collapsed: !collection.collapsed }); setAnnouncement(collection.collapsed ? `${collection.title} expanded.` : `${collection.title} stacked.`); }}
              onRename={title => { void store.changeCollection({ kind: "rename", id: collection.id, title }); }}
              renameRequested={renameRequests.get(collection.id)}
              onArrange={() => arrangeCollection(collection.id)} onContextMenu={event => openContextMenu(event, undefined, collection.id)}
              onBrowse={bringForward} onDissolve={() => { void store.changeCollection({ kind: "dissolve", id: collection.id }); }} /> : null;
          })}
          {tieGeometry.length ? <svg className={styles.semanticEdges} role="group" aria-label="Connections">
            <TieLayers ties={tieGeometry} scale={viewport.scale}>{layer => tieGeometry.filter(tie => (layer === "upper") === UPPER.has(tie.tier)).map(tie => {
              const meta = tieMeta.get(tie.key)!;
              return <Tie key={tie.key} tie={tie} scale={viewport.scale} label={meta.labelText} title={meta.title}
                {...(threads && tie.tier === "aggregated" ? { count: threadCounts.get(tie.key), weight: threadWeight(threadCounts.get(tie.key) ?? 1), lit: litSection !== null && (tie.from.cardId === litSection || tie.to.cardId === litSection) } : {})}
                onActivate={() => { if (tie.tier === "revealed" && edgeCard) { for (const link of meta.links) void store.setRelationshipVisible(edgeCard.cardId, link.relationshipId!, true); } else if (threads) goInto(boundsOf([tieRects.get(tie.from.cardId)!, tieRects.get(tie.to.cardId)!])!); else onFocusChange((edgeCard?.cardId ?? tie.from.cardId) as CardId, tie.tier === "ended" ? "history" : "relationships"); }} />;
            })}</TieLayers>
          </svg> : null}
          {sections.map(({ collection, top, bounds }) => <SectionToken key={collection.id} collection={collection} top={top} rect={tokenRects.get(collection.id)!} scale={viewport.scale}
            faceHeight={faceHeights.get(top.cardId) ?? top.layout.height} onFace={height => setFaceHeights(was => was.get(top.cardId) === height ? was : new Map(was).set(top.cardId, height))}
            selected={collection.cardIds.every(id => selection.has(id))} dropTarget={dropCollection === collection.id}
            onMoveStart={event => moveCollection(collection.id, event)} onOpen={() => goInto(bounds)} onLight={lit => setLitSection(was => lit ? collection.id : was === collection.id ? null : was)}
            onNudge={(dx, dy) => { onSelectionChange(new Set(collection.cardIds)); store.nudge(collection.cardIds, dx / viewport.scale, dy / viewport.scale); commitNudgeSoon(collection.cardIds); }}
            onContextMenu={event => openContextMenu(event, undefined, collection.id)} />)}
          {clusters.map(({x,y,members})=><div className={styles.overviewGroup} data-count={Math.min(3,String(members.length).length)} key={members[0]!.cardId}
            style={{left:x,top:y,zIndex:activePlacementZ+10,transform:"translate(-50%, -50%) scale("+(1/viewport.scale)+")"}}
            onPointerDown={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}>
            <button type="button" aria-label={"Fit "+members.length+" cards"} onClick={()=>navigate(fitToBounds(boundsOf(members.map(c=>c.layout)),size,48))}>
              {members.map(objectMedia).filter(Boolean).slice(0,2).map((media,i)=><img key={i} alt="" src={media!.src} style={{objectPosition:media!.position}}/>)}
              <strong>{members.length}</strong>
            </button>
            <div role="group" aria-label="In this group">
              {members.map(c=><button type="button" key={c.cardId} onClick={()=>{
                onSelectionChange(only(c.cardId));
                navigate(fitToBounds(c.layout,size));
              }}>{cardTitle(c)||"Untitled"}</button>)}
            </div>
          </div>)}
          {cards.filter(c=>!grouped.has(c.cardId)).map((card) => resting(card, () => (
            <DeskCard
              key={card.cardId}
              card={{ ...card, z: isBackdrop(card) && !expandedCards.has(card.cardId) ? card.z : trayCardId === card.cardId ? activePlacementZ + 2 : expandedCards.has(card.cardId) || editing === card.cardId || (interacting === "drag" && selection.has(card.cardId)) || pulledLayout.has(card.cardId) ? activePlacementZ : card.z, layout: { ...(pulledLayout.get(card.cardId) ?? card.layout), height: resizePreview?.cardId === card.cardId ? resizePreview.height : store.byId.get(card.cardId)?.layout.height ?? card.layout.height } }}
              source={resizePreview?.cardId === card.cardId ? card : store.byId.get(card.cardId)}
              tier={tier}
              close={near.full === card.cardId ? "full" : near.seen.has(card.cardId) ? "more" : undefined}
              orbits={detail && tier !== "far"}
              selected={selection.has(card.cardId)}
              approached={approach?.cardId === card.cardId}
              editing={editing === card.cardId}
              expanded={expandedCards.has(card.cardId)}
              trayed={trayCardId === card.cardId}
              carried={carrying && selection.has(card.cardId)}
              wired={wire?.target === card.cardId}
              onConnectStart={tool === "select" && interacting === "none" && !editing && !contextMenu ? (from, event) => beginWire(card, from, event) : undefined}
              stacked={Boolean(collectionFor(collections, card.cardId)?.collapsed) && !pulledLayout.has(card.cardId)}
              rotation={collectionFor(collections, card.cardId)?.collapsed && !liftedCards.has(card.cardId) && !pulledLayout.has(card.cardId) ? ((collectionFor(collections, card.cardId)!.cardIds.indexOf(card.cardId) % 3) - 1) * 1.1 : 0}
              onExpand={() => { onSelectionChange(only(card.cardId)); toggleExpanded(card.cardId); }}
              onMeasure={(width, height) => measureCard(card.cardId, width, height)}
              onFollow={onFollow ?? (async link => { const [targetId] = await store.pullIn([link.other], { x: card.layout.x + card.layout.width + 220, y: card.layout.y }); if (targetId) { onSelectionChange(only(targetId)); onFocusChange(targetId); } })}
              focused={focusId === card.cardId}
              // Attention suppresses unrelated material: once one object is
              // being deepened into, the rest of the world recedes without
              // leaving. What it is connected to is not unrelated, so a
              // neighbour keeps its weight and says why it kept it.
              neighbour={neighbours.has(card.cardId)}
              receded={
                focusId !== null ? focusId !== card.cardId && !neighbours.has(card.cardId)
                  // A selection with ties: unrelated cards rest back (§5 5C).
                  : selectedCard && projectedTies.company.size ? selectedCard.cardId !== card.cardId && !projectedTies.company.has(card.cardId)
                  // The Prep lens: tonight's context in front.
                  : near.full ? near.full !== card.cardId && !selection.has(card.cardId)
                  : Boolean(lens && !lens.has(card.objectId))
              }
              onPointerDown={onCardPointerDown(card.cardId)}
              onContextMenu={event => openContextMenu(event, card.cardId)}
              onResizeStart={card.layout.width * viewport.scale < TRAY_MIN ? undefined : event => beginResize(card, event)}
              onResizeBy={(dx, dy) => {
                const { width, height } = card.layout, picture = !expandedCards.has(card.cardId) && isPicture(card, boardFace), by = (width + dx + dy) / width;
                resizeTo(card.cardId, picture ? width * by : width + dx, picture ? height * by : height + dy);
              }}
              onEnter={canEnter(card) ? () => goInsideCard(card) : undefined}
              onTitleChange={card.representation ? label => { void store.editSheet(card.objectId, label, card.representation!.fields); } : undefined}
              onOpen={(section) => {
                onSelectionChange(only(card.cardId));
                onFocusChange(card.cardId, section);
              }}
              onRequestEdit={() => {
                onSelectionChange(only(card.cardId));
                onEditingChange(card.cardId);
              }}
              onBodyChange={(body) => store.setBody(card.cardId, body)}
              onEndEdit={() => {
                store.flushBody(card.cardId);
                onEditingChange(null);
                surface.current?.focus();
              }}
            >{places && (placing?.cardId === card.cardId || pinsOn.has(card.objectId)) && isPicture(card, boardFace) && !expandedCards.has(card.cardId) && editing !== card.cardId
              ? <PicturePins card={card} scale={viewport.scale} pins={pinsOn.get(card.objectId) ?? []} doors={places.inside} placing={placing?.cardId === card.cardId ? placing : null} still={tool !== "select" || spaceHeld}
                openPin={openPin?.cardId === card.cardId ? openPin.id : null}
                onOpen={(pin, anchor) => { stopCamera(); onSelectionChange(EMPTY_SELECTION); setOpenPin(was => was?.id === pin.id && was.cardId === card.cardId ? null : { id: pin.id, cardId: card.cardId, anchor, at: performance.now() }); }}
                onEnter={pin => { setOpenPin(null); goInside(pin.target.objectId, card.layout); }}
                onMove={(pin, spot) => { void places.setPin(pin.pictureId, pin.target, spot); }}
                onSpot={(spot, anchor) => { if (placing?.target) void putPin(card.objectId, placing.target, spot); else setPlacing(now => now && { ...now, spot, anchor }); }} />
              : null}</DeskCard>
          )))}

          {onApplyProposal && onDismissProposal ? proposals.map(({ card, proposal }) => { const preview = previewObjectProposal(card, proposal); return <div key={proposal.id} className={styles.objectProposalPlacement} data-proposal-id={proposal.id} style={{ left: preview.layout.x, top: preview.layout.y, width: Math.max(360, preview.layout.width) }} onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}><ObjectProposalPreview card={card} proposal={proposal} onApply={onApplyProposal} onDismiss={() => onDismissProposal(proposal.id)}/></div>; }) : null}

          {wire ? <svg className={styles.wire} aria-hidden="true"><path d={`M${wire.from.x} ${wire.from.y}L${wire.to.x} ${wire.to.y}`} style={{ strokeWidth: 2 / viewport.scale, strokeDasharray: wire.target ? "none" : `${6 / viewport.scale} ${5 / viewport.scale}` }} /><circle cx={wire.from.x} cy={wire.from.y} r={5 / viewport.scale} /><circle cx={wire.to.x} cy={wire.to.y} r={5 / viewport.scale} /></svg> : null}
          <Guides guides={guides} scale={viewport.scale} />
          {marquee && marquee.width > 1 && marquee.height > 1 ? (
            <div
              className={styles.marquee}
              style={{
                left: marquee.x,
                top: marquee.y,
                width: marquee.width,
                height: marquee.height
              }}
            />
          ) : null}
        </div>

        {cards.length === 0 && firstDesk ? (
          <div className={styles.emptyDesk} data-first-desk>
            <h1>A blank Desk</h1>
            <div className={styles.emptyActions} onPointerDown={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}>
              <button type="button" data-primary onClick={() => captureAt(centreOfView(viewportRef.current, sizeRef.current))}>Create</button>
              <button type="button" onClick={firstDesk.onOpenLibrarian}>Open Librarian</button>
              <button type="button" onClick={firstDesk.onPrepareSession} disabled={firstDesk.preparing}>{firstDesk.preparing ? "Preparing…" : "Prepare Session 1"}</button>
            </div>
            <small>Double-click to write, or drop in pictures and maps.</small>
          </div>
        ) : cards.length === 0 ? (
          <div className={styles.emptyDesk}>
            <h1>This {surfaceName} is empty</h1>
            <button type="button" onPointerDown={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()} onClick={() => captureAt(centreOfView(viewportRef.current, sizeRef.current))}>Write a fragment</button>
            <small>or double-click anywhere</small>
          </div>
        ) : null}
      </div>

      {lastMenu.current ? <DeskContextMenu open={Boolean(contextMenu)} {...lastMenu.current} onClose={restore => {
        setContextMenu(null);
        if (restore) {
          const card = contextMenu?.cardId ? surface.current?.querySelector<HTMLElement>(`[data-card-id="${contextMenu.cardId}"]`) : null;
          (contextReturn.current?.isConnected ? contextReturn.current : card ?? surface.current)?.focus({ preventScroll: true });
        }
      }}/>: null}

      {approach ? <CrossingCue way={approach.way} name={approach.name} amount={approach.amount} /> : null}
      {places && placing && !placing.spot ? <div className={styles.pinNotice} role="status">{placing.target ? `Click where ${placing.target.label} belongs` : "Click where the pin goes"}<button type="button" onClick={stopPin}>Cancel</button></div> : null}
      {places && placing?.spot && placing.anchor ? (() => {
        const picture = store.byId.get(placing.cardId), spot = placing.spot;
        return picture ? <PinPicker anchor={placing.anchor} store={store} taken={new Set([picture.objectId, ...(pinsOn.get(picture.objectId) ?? []).map(pin => pin.target.objectId)])}
          onPick={ref => { void putPin(picture.objectId, ref, spot); }} onClose={stopPin}
          onCreate={async label => { const ref = await places.createPlace(label); if (ref) await putPin(picture.objectId, ref, spot); }} /> : null;
      })() : null}
      {places && openPin && shownPin ? <PinPreview pin={shownPin} anchor={openPin.anchor} worldId={places.worldId} inside={places.inside.get(shownPin.target.objectId)}
        parent={parent?.representation?.kind === "place" ? cardRef(parent) : null}
        onEnter={() => { const map = store.byId.get(openPin.cardId); setOpenPin(null); goInside(shownPin.target.objectId, map?.layout ?? { x: 0, y: 0, width: 0, height: 0 }); }}
        onFocus={() => { setOpenPin(null); onOpenObject?.(shownPin.target.objectId); }}
        onMove={() => startPin(openPin.cardId, shownPin)}
        onRemove={() => { setOpenPin(null); void places.removePin(shownPin).then(ok => { if (ok) setAnnouncement(`${shownPin.target.label} is no longer pinned here.`); surface.current?.focus({ preventScroll: true }); }); }}
        onRelate={() => store.assert(shownPin.target.objectId, "location", cardTitle(parent!), cardRef(parent!))}
        onClose={restore => { const { anchor } = openPin; setOpenPin(null); if (restore) anchor.focus({ preventScroll: true }); }} /> : null}
      {places?.problem ? <div className={styles.addingPictures} role="alert"><span>{places.problem}</span><button type="button" onClick={places.dismissProblem}>Close</button></div> : null}

      {edgeChips.map(chip => <TieEdgeChip key={chip.key} predicate={chip.predicate} name={chip.name} x={chip.x} y={chip.y} direction={chip.direction}
        onActivate={() => { const far = cards.find(card => card.cardId === chip.far); if (far) navigate(centreOn(viewport, size, far.layout)); }} />)}
      {toolbarVisible && toolbarBounds && !trayCardId ? <CanvasSelectionToolbar
        bounds={{ x: toolbarBounds.x * viewport.scale + viewport.x, y: toolbarBounds.y * viewport.scale + viewport.y, width: toolbarBounds.width * viewport.scale, height: toolbarBounds.height * viewport.scale }} viewportSize={size} insets={toolbarInsets}>
        {selectionActions}
      </CanvasSelectionToolbar> : null}

      {lookedAt && lookedMedia ? <PictureViewer src={lookedMedia.src} alt={lookedMedia.alt} name={cardTitle(lookedAt)} onClose={() => { setLooking(null); surface.current?.focus({ preventScroll: true }); }}
        onShelve={shelf ? () => { setLooking(null); shelf.aside([lookedAt.cardId]); onSelectionChange(EMPTY_SELECTION); } : undefined} /> : null}

      {tool === "connect" && source && target ? <section className={styles.connectionEditor} aria-label="New connection" onPointerDown={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
        <h2 className={styles.connectionHeading}>Relationship</h2>
        <RelationshipComposer key={`${source.cardId}-${target.cardId}`} card={source} store={store} initialTarget={cardRef(target)} boardProjection
          onCancel={() => { changeTool("select"); surface.current?.focus(); }} onSaved={() => { changeTool("select"); surface.current?.focus(); }}/>
      </section> : null}

      <CanvasChrome extraViewOptions={[snapping.options, ...(cardFace ? [{ label: "Cards on this board", options: BOARD_FACE_LABELS.map(([face, label]) => ({ label, radio: true, checked: cardFace.value === face, onSelect: () => cardFace.onChange(face) })) }] : [])]} activeTool={tool} onToolChange={changeTool} gridVisible={gridVisible} onGridVisibleChange={setGridVisible} showTopFrame={false} showCanvasControls={active} contextLabel={surfaceName} scale={viewport.scale} selectionCount={selection.size}
        placements={cards.map(card => ({ ...card.layout, id: card.cardId }))}
        viewport={viewport} viewportSize={size} selectedIds={[...selection]} minimapMode={minimapMode}
        onMinimapModeChange={setMinimapMode} onNavigate={(point) => navigate(centreOn(viewport, size, { ...point, width: 0, height: 0 }))}
        onZoomOut={() => zoom(1 / 1.2)} onZoomIn={() => zoom(1.2)}
        onResetZoom={() => zoom(1 / viewport.scale)} onFitBoard={fit}
        onFitSelection={fitSelected}
        availableToolActions={["Fragment", "Picture", "Character", "Place", "Faction", "Artifact", "Event", "Thread", "Note", "Source", ...(selection.size ? ["Section", "Stack"] : [])]} onToolAction={(mode, action) => {
          if (mode === "compose") { collectSelection(action === "Stack"); return; }
          const point = centreOfView(viewportRef.current, sizeRef.current);
          if (action === "Fragment") { captureAt(point); return; }
          if (action === "Picture") { choosePictures(point); return; }
          const kind = action.toLowerCase() as RepresentationKind;
          const cardId = store.capture(point.x, point.y, "", kind);
          if (kind === "thread") begun.current.add(cardId);
          onSelectionChange(only(cardId));
          if (kind === "note") onEditingChange(cardId); else onFocusChange(cardId);
        }} />
      <input ref={node => { pictures.current.input = node; }} type="file" hidden multiple accept="image/png,image/jpeg,image/webp" aria-label="Pictures to add"
        onChange={event => { void addPictures([...event.target.files ?? []], pictures.current.at); event.target.value = ""; }} />
      {adding ? <div className={styles.addingPictures} role="status"><span>{adding}</span>{adding.endsWith("…") ? null : <button type="button" onClick={() => setAdding("")}>Close</button>}</div> : null}
      <span className={styles.spatialAnnouncement} role="status" aria-live="polite">{announcement}</span>
    </div>
  );
}

function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === "TEXTAREA" ||
    target.tagName === "INPUT" ||
    target.isContentEditable
  );
}


const LOOKS: readonly (readonly [CardFacePreference | null, string])[] = [[null, "Same as the board"], ["editorial", "Standard"], ["written", "Editorial"], ["full-art", "Full picture"], ["compact", "Compact"]];
const BOARD_FACE_LABELS: readonly (readonly [BoardFace, string])[] = [["editorial", "Standard"], ["written", "Editorial"], ["full-art", "Full art"], ["compact", "Compact"]];

/** The closest card in one direction, preferring what lies straight ahead over what is merely near. */
function nearestCard<T extends { cardId: CardId; layout: Rect }>(cards: readonly T[], from: CardId | null, key: string, centre: Point): T | null {
  const middle = (rect: Rect) => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
  const start = cards.find(card => card.cardId === from);
  const origin = start ? middle(start.layout) : centre;
  let best: T | null = null, least = Infinity;
  for (const card of cards) {
    if (card.cardId === from) continue;
    const at = middle(card.layout), dx = at.x - origin.x, dy = at.y - origin.y;
    const ahead = key === "ArrowRight" ? dx : key === "ArrowLeft" ? -dx : key === "ArrowDown" ? dy : -dy;
    const aside = Math.abs(key === "ArrowRight" || key === "ArrowLeft" ? dy : dx);
    // With nothing selected, any arrow starts at the card nearest the middle of the view.
    if (start && ahead <= 1) continue;
    const score = start ? ahead + aside * 2 : Math.hypot(dx, dy);
    if (score < least) { least = score; best = card; }
  }
  return best;
}

/** Fit into the part of the canvas the rail, the bars and any open panel leave clear. */
/** Fewer cards than this cost nothing to draw again. */
const BIG_BOARD = 80;

function fitClear(bounds: ReturnType<typeof boundsOf>, size: Size, insets: Insets): Viewport {
  if (!bounds) return fitToBounds(null, size);
  const fit = fitToBounds(bounds, { width: Math.max(1, size.width - insets.left - insets.right), height: Math.max(1, size.height - insets.top - insets.bottom) }, 24);
  return { ...fit, x: fit.x + insets.left, y: fit.y + insets.top };
}
function fitSpatialScene(cards: readonly import("@/lib/world/model").DeskCard[], collections: readonly import("@/lib/world/model").SpatialCollection[], size: Size, insets: Insets): Viewport {
  const regions = collections.flatMap(collection => { const rect = collectionBounds(collection, cards); return rect ? [rect] : []; });
  return fitClear(boundsOf([...cards.map(card => card.layout), ...regions]), size, insets);
}
