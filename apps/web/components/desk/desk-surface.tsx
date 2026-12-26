"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { createSessionAction, setCardFaceAction, setColoursAction } from "@/app/actions";
import { isPicture } from "./picture-size";
import { asWorldObjectId, cardRef, cardSheet, cardTitle } from "@/lib/world/model";
import { add, EMPTY_SELECTION, only, type Selection } from "@/lib/desk/selection";
import type { Effect } from "@/lib/librarian/model";
import type {
  BoardFace,
  CardId,
  WorldObjectId,
  DeskView,
  Link,
  ObjectRef,
  Prep,
  Workspace
} from "@/lib/world/model";

import { WorldColoursPanel } from "./world-colours";
import { NATURAL, THEMES, type WorldColours } from "@/lib/world/world-colours";
import { BoardFaceContext } from "@/components/world-objects/world-card";
import { DeskCanvas } from "./desk-canvas";
import { DeskStack } from "./desk-stack";
import { Finder } from "./finder";
import { Librarian } from "./librarian";
import { Library } from "./library";
import { readNamesAction, readScenesAction } from "@/app/narrative/shelf";
import { BoardTiesContext, type BoardTies } from "@/components/world-objects/board-ties";
import { EntityFocusVisit, EntityBuilderVisit } from "@/components/entities/entity-visits";
import { EntityCreation } from "@/components/entities/entity-creation";
import { entitySession, onEntityCommitted } from "@/components/entities/entity-session";
import { readPlayPreference, usePlayPreference } from "@/components/desk/play-preferences";
import type { FocusPageId } from "@/lib/world/entity-composition";
import { PrepLensBar, StageViewBar } from "./prep-lens";
import type { PrepStore } from "./use-prep";
import { PrepareCarriage, type PrepControls, type PrepLens } from "./prepare-carriage";
import { StageCarriage } from "./stage-carriage";
import type { Route } from "@/lib/story/route";
import type { SurfaceControls } from "./surface-controls";
import { useBoardPlaces } from "./use-board-places";
import { BoardOffer } from "./board-offer";
import { BoardScenes } from "./board-scenes";
import type { SceneHere } from "@/lib/story/here";
import { readPath, sceneHref } from "@/lib/desk/board-path";
import { visitBoard } from "@/lib/desk/saved-view";
import { useDeskShelf } from "./desk-shelf";
import { useDesk, type DeskStore } from "./use-desk";
import { LiveSheetRoll } from "@/components/entities/shared-mechanics";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { CanvasGlyph, ProfileControl, WorkspaceTopbar } from "@/components/canvas/canvas-controls";
import { CarriageEmpty, CarriageIcon, CarriageSection, CarriageShell } from "@/components/carriage/carriage";
import { IconButton } from "@/components/ui/control";
import { FloatingSurface } from "@/components/ui/floating-surface";
import { WorldBar, type WorldNavigationRequest } from "./world-bar";
import { WorkspaceNavigation } from "@/components/workspace/workspace-navigation";
import { currentDestination, sessionPhase, surfaceOf, type WorkspaceSurface } from "@/lib/desk/context-label";
import { Glyph } from "@/components/ui/glyph";
import type { CanvasObjectProposal, ObjectProposalExecutor } from "@/lib/world/object-proposal";
import styles from "./desk.module.css";

type Arrangement = "canvas" | "stack";

const atLibrary = () => window.location.hash === "#library" || new URLSearchParams(window.location.search).has("library");

export function DeskSurface({
  workspace,
  initial,
  prep,
  prepareSession,
  route,
  proposals,
  onApplyProposal,
  onDismissProposal,
  initialLibraryQuery = null,
  initialShow = null,
  via = null,
  scenes,
  fromScene = null
}: {
  workspace: Workspace;
  initial: DeskView;
  /**
   * The session this board prepares for, when it prepares for one.
   *
   * Null for the Desk and every Board. Prep is not a different surface — it is
   * this surface with a running order beside it, because Prep is the same world.
   */
  prep?: Prep | null;
  /** Brings in everything the GM planned for a session on the Story canvas. */
  prepareSession?: (session: number) => Promise<string | null>;
  /** The story behind a session being played, so Stage follows its lines here too. */
  route?: Route;
  /** Supplied only by an authorized proposal runtime; selection never starts model work. */
  proposals?: readonly CanvasObjectProposal[];
  onApplyProposal?: ObjectProposalExecutor;
  onDismissProposal?: (proposalId: string) => void;
  /** Opens the Library on arrival with this query (from Narrative's search or rail). */
  initialLibraryQuery?: string | null;
  /** A record to look at on arrival. Its card comes in when this board doesn't hold it. */
  initialShow?: string | null;
  /** The boards passed through to get here, from the address. */
  via?: string | null;
  /** The scenes this board's subject is in, when it has one. */
  scenes?: readonly SceneHere[];
  /** The scene the GM came here from, which is then the way back. */
  fromScene?: Readonly<{ id: string; name: string }> | null;
}) {
  const store = useDesk(initial);
  const [selection, setSelection] = useState<Selection>(EMPTY_SELECTION);
  const [editing, setEditing] = useState<CardId | null>(null);
  const path = useMemo(() => readPath(via, initial.compositionId, new Set(workspace.compositions.map(board => board.compositionId as string))), [via, initial.compositionId, workspace.compositions]);
  const places = useBoardPlaces(workspace, initial, path, fromScene);
  useEffect(() => { if (!prep) visitBoard(initial.worldId, initial.compositionId); }, [prep, initial.worldId, initial.compositionId]);
  const insideOf = places.here ? store.cards.find(card => card.objectId === places.here) : undefined;
  const [entityFocusId, setEntityFocusId] = useState<string | null>(null);
  const [entityFocusRequest, setEntityFocusRequest] = useState(0);
  const [builderId, setBuilderId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [entityVisits, setEntityVisits] = useState<readonly string[]>([]);
  const [entityPages, setEntityPages] = useState<Readonly<Record<string, FocusPageId>>>({});
  const [entityTrail, setEntityTrail] = useState<{ ids: readonly string[]; index: number }>({ ids: [], index: -1 });
  const focusOrigin = useRef<{ cardId: CardId | null; selection: Selection } | null>(null);
  const builderOrigin = useRef<{ focusId: string | null; page: FocusPageId } | null>(null);
  const lastFocus = useRef<string | null>(null);
  const [pendingFocusCard, setPendingFocusCard] = useState<CardId | null>(null);
  const focused = store.cards.find(card => card.objectId === entityFocusId) ?? null;
  const focusId = focused?.cardId ?? null;
  const openEntity = (objectId: string, page: FocusPageId = "overview", append = true, requestPreview = true) => {
    if (!entityFocusId) focusOrigin.current = { cardId: store.cards.find(card => card.objectId === objectId)?.cardId ?? null, selection: new Set(selection) };
    setEntityVisits(current => current.includes(objectId) ? current : [...current, objectId]);
    setEntityPages(current => ({ ...current, [objectId]: page }));
    setEntityFocusId(objectId); lastFocus.current = objectId;
    if (requestPreview) setEntityFocusRequest(current => current + 1);
    if (append) setEntityTrail(current => { if (current.ids[current.index] === objectId) return current; const ids = [...current.ids.slice(0, current.index + 1), objectId]; return { ids, index: ids.length - 1 }; });
  };
  const openBuilder = (objectId: string) => {
    if (!builderId) builderOrigin.current = { focusId: entityFocusId, page: entityFocusId ? entityPages[entityFocusId] ?? "overview" : "overview" };
    setEntityVisits(current => current.includes(objectId) ? current : [...current, objectId]);
    setBuilderId(objectId); openEntity(objectId, entityPages[objectId] ?? "overview", true, false);
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-entity-builder]')?.focus({ preventScroll: true }));
  };
  const setFocusId = (cardId: CardId | null, section?: import("@/components/world-objects/use-focus-history").FocusSection) => {
    if (!cardId) { setEntityFocusId(null); return; }
    const card = store.byId.get(cardId);
    if (!card) { setPendingFocusCard(cardId); return; }
    const page: FocusPageId = section === "state" ? "overview" : section === "record" ? "sources" : section === "classify" ? "overview" : section ?? "overview";
    openEntity(card.objectId, page);
  };
  // In play (or just ended, inside the undo window) the Session is on Stage.
  const staging = prep?.session.state === "in_play" || prep?.session.state === "played";
  /** Where the story stands: everything Focus shows is true as of the last Session played. */
  const played = Math.max(0, ...workspace.sessions.filter(item => item.state === "played").map(item => item.number));
  const asOf = played ? `Present · Session ${played}` : undefined;
  // What a relationship list in Focus can say and do about this Board (REL-006).
  const boardTies: BoardTies = {
    position: played ? `Session ${played}` : null,
    canShow: link => Boolean(focused && link.relationshipId) && store.cards.some(card => card.objectId === link.other.objectId) && !store.cards.some(card => card.presentation?.semanticEdges?.includes(link.relationshipId!)),
    show: link => { if (focused && link.relationshipId) void store.setRelationshipVisible(focused.cardId, link.relationshipId, true); }
  };
  /*
   * "Selecting a card: Open in Focus" (Settings). Off by default, because a click
   * orients and Focus is a deliberate act. Read at the click, so a change in
   * Settings applies at once. Stage keeps its own Focus rule, a narrow window
   * has no room beside the Canvas, and writing that is not saved is never replaced.
   */
  const [colours, setColours] = useState<WorldColours>(workspace.colours ?? NATURAL), [coloursOpen, setColoursOpen] = useState(false), [coloursProblem, setColoursProblem] = useState(false);
  const saving = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const saveColours = useCallback((next: WorldColours) => {
    setColours(next); setColoursProblem(false);
    clearTimeout(saving.current);
    // Dragging through a colour well says a hundred things a second. Only where it comes to rest is kept.
    saving.current = setTimeout(() => { void setColoursAction({ worldId: initial.worldId, colours: next }).then(result => { if (result.state !== "ok") throw new Error(); }).catch(() => setColoursProblem(true)); }, 350);
  }, [initial.worldId]);
  // Colours used to be this browser's own. The first visit gives them to the world, once.
  const chosenColours = workspace.colours;
  useEffect(() => {
    const key = `relic.paper.${initial.worldId}`;
    try {
      const was = THEMES.find(theme => theme.name === localStorage.getItem(key));
      localStorage.removeItem(key);
      if (was && !chosenColours) saveColours(was.colours);
    } catch { /* No storage, so nothing was chosen here. */ }
  }, [chosenColours, initial.worldId, saveColours]);
  const [cardFace, setCardFace] = useState<BoardFace>(initial.cardFace ?? "editorial");
  const [faceProblem, setFaceProblem] = useState(false);
  const chooseCardFace = (face: BoardFace) => {
    const before = cardFace;
    setFaceProblem(false);
    setCardFace(face);
    void setCardFaceAction({ compositionId: initial.compositionId, face })
      .then(result => { if (result.state !== "ok") throw new Error(); })
      .catch(() => { setCardFace(before); setFaceProblem(true); });
  };
  const following = usePlayPreference("relic.canvas.select") === "focus" && !staging;
  const [focusPinned, setFocusPinned] = useState(false);
  const [followHeld, setFollowHeld] = useState(false);
  const pinFocus = (pinned: boolean) => {
    setFocusPinned(pinned);
    // Unpinned, Focus catches up with whatever was selected meanwhile.
    const [selected, ...others] = selection;
    if (!pinned && selected && !others.length) setFocusId(selected);
  };
  useEffect(() => { if (!entityFocusId) { setFocusPinned(false); setFollowHeld(false); } }, [entityFocusId]);
  const followTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (followTimer.current) clearTimeout(followTimer.current); }, []);
  // A held key never thrashes the panel: Focus follows once the selection rests.
  const stepCard = (cardId: CardId) => {
    if (followTimer.current) clearTimeout(followTimer.current);
    if (readPlayPreference("relic.canvas.followKeys") === "false") return;
    followTimer.current = setTimeout(() => pressRef.current(cardId), 240);
  };
  const pressCard = (cardId: CardId | null) => {
    if (!following || builderId || window.innerWidth < 1024) return;
    if (!cardId) { if (readPlayPreference("relic.canvas.keepFocus") === "false") setEntityFocusId(null); return; }
    if (cardId === focusId) return;
    if (entityFocusId && focusPinned) return;
    const open = entityFocusId ? entitySession(initial.worldId, entityFocusId).getSnapshot().status : null;
    if (open === "unsaved" || open === "saving" || open === "conflict" || open === "error") { setFollowHeld(true); return; }
    setFollowHeld(false);
    setFocusId(cardId);
  };
  const pressRef = useRef(pressCard);
  pressRef.current = pressCard;
  const closeBuilder = () => {
    if (builderId) void entitySession(initial.worldId, builderId).flush();
    setBuilderId(null); setCreating(false);
    const origin = builderOrigin.current;
    if (origin?.focusId) openEntity(origin.focusId, origin.page, false); else setEntityFocusId(null);
    builderOrigin.current = null;
  };
  useEffect(()=>{
    const refresh=()=>{
      void store.refreshObjects();
      for(const id of new Set([builderId,entityFocusId])){
        if(!id)continue;
        const session=entitySession(initial.worldId,id);
        if(session.getSnapshot().status==="saved")void session.load(true);
      }
    };
    window.addEventListener("relic:art",refresh);
    return ()=>window.removeEventListener("relic:art",refresh);
  },[initial.worldId,builderId,entityFocusId,store.refreshObjects]);
  const [asking, setAsking] = useState<{ text: string; send?: boolean } | null>(null);
  useEffect(() => onEntityCommitted(entity => {
    if (entity.worldId !== initial.worldId) return;
    const cards = store.cards.filter(card => card.objectId === entity.objectId).map(card => ({ ...card, body: entity.body, bodyVersion: entity.bodyVersion, representation: entity.representation, sheet: entity.sheet, claims: entity.claims, links: entity.links, former: entity.former, maturity: entity.maturity, settled: entity.settled, written: entity.written }));
    if (cards.length) store.absorbObjects(cards);
    void store.refreshObjects();
  }), [initial.worldId, store.cards, store.absorbObjects, store.refreshObjects]);
  useEffect(() => {
    if (pendingFocusCard && store.byId.has(pendingFocusCard)) { setPendingFocusCard(null); setFocusId(pendingFocusCard); }
  }, [pendingFocusCard, store.byId]);
  const [narrow, setNarrow] = useState(false);
  const [override, setOverride] = useState<Arrangement | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(initialLibraryQuery !== null);
  const [libraryQuery, setLibraryQuery] = useState(initialLibraryQuery ?? "");
  /* The Library is a step of its own: Back closes it, and Forward opens it again. */
  const libraryStep = useRef(false);
  const openLibrary = () => {
    if (!atLibrary()) { window.history.pushState(null, "", `${window.location.pathname}${window.location.search}#library`); libraryStep.current = true; }
    setLibraryOpen(true);
  };
  const closeLibrary = () => {
    if (!atLibrary()) { setLibraryOpen(false); return; }
    if (libraryStep.current) { window.history.back(); return; }
    window.history.replaceState(null, "", window.location.pathname);
    setLibraryOpen(false);
  };
  useEffect(() => {
    const path = window.location.pathname, moved = () => { if (window.location.pathname !== path) return; libraryStep.current = false; setLibraryOpen(atLibrary()); };
    if (atLibrary()) setLibraryOpen(true);
    window.addEventListener("popstate", moved);
    return () => window.removeEventListener("popstate", moved);
  }, []);
  // The Library's navigator stands where Stage does while the Library is open;
  // a Session being prepared keeps its own carriage, and the navigator folds in.
  const [libraryNavigator, setLibraryNavigator] = useState<HTMLElement | null>(null);
  const [libraryNavOpen, setLibraryNavOpen] = useState(true);
  const navigatorDocked = libraryOpen && !prep && !narrow;
  // Library is a full-surface view rather than a FloatingSurface, so it owns
  // the return path explicitly. This keeps Escape and in-panel actions from
  // dropping keyboard users back at an arbitrary point in the Canvas.
  const libraryTrigger = useRef<HTMLButtonElement | null>(null);
  const libraryWasOpen = useRef(false);
  const [librarianOpen, setLibrarianOpen] = useState(false);
  const [preparingFirst, setPreparingFirst] = useState(false);
  /** SGA-003 "Prepare Session 1": the Session and its Prep, then straight to it. */
  const prepareFirstSession = async () => {
    if (preparingFirst) return;
    setPreparingFirst(true);
    const sessionId = crypto.randomUUID();
    const result = await createSessionAction({ worldId: workspace.worldId, sessionId, compositionId: crypto.randomUUID(), title: "Session 1" });
    if (result.state === "ok") router.push(`/session/${sessionId}`);
    else setPreparingFirst(false);
  };
  // Open by default on a Prep: the running order is what the GM came here for.
  const [prepOpen, setPrepOpen] = useState(Boolean(prep));
  const [worldNavigation, setWorldNavigation] = useState<WorldNavigationRequest | null>(null);
  const canvasControls = useRef<SurfaceControls | null>(null);
  const stackControls = useRef<SurfaceControls | null>(null);
  const activeArrangement = useRef<Arrangement>("canvas");
  // Retrieval always addresses the visible projection while each view keeps its state.
  const controls = useRef<SurfaceControls>({
    landing: () => (activeArrangement.current === "canvas" ? canvasControls : stackControls).current?.landing() ?? { x: 0, y: 0 },
    reveal: cardId => (activeArrangement.current === "canvas" ? canvasControls : stackControls).current?.reveal(cardId),
    show: cardIds => (activeArrangement.current === "canvas" ? canvasControls : stackControls).current?.show(cardIds),
    at: event => activeArrangement.current === "canvas" ? canvasControls.current?.at?.(event) : undefined
  });
  const { shelf, element: shelfBar } = useDeskShelf({ store, controls, onLanded: ids => setSelection(new Set(ids)) });
  const prepControls = useRef<PrepControls | null>(null);
  const [recordingNow, setRecordingNow] = useState(!!prep?.stage.recording);
  const noteStage = useCallback((stage: PrepStore) => setRecordingNow(!!stage.stage.recording), []);
  // The Prep lens (PREP-003): tonight's context in front, the rest of the
  // Desk softened but still there. Dismissed for this visit only.
  const [lens, setLens] = useState<PrepLens | null>(null);
  const [lensOn, setLensOn] = useState(true);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 600px)");
    const apply = () => setNarrow(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  // The Builder may fold the navigator to make room; it comes back afterwards.
  useEffect(() => { if (!builderId) setLibraryNavOpen(true); }, [builderId, libraryOpen]);

  useEffect(() => {
    if (libraryOpen) {
      libraryWasOpen.current = true;
      return;
    }
    if (!libraryWasOpen.current) return;
    libraryWasOpen.current = false;
    const trigger = libraryTrigger.current;
    trigger?.focus({ preventScroll: true });
  }, [libraryOpen]);

  const router = useRouter();
  // The browser keeps each page as it first arrived and shows that one again on Back. Once changes here are saved, that copy is dropped.
  const { cards: cardsNow, spatial: spatialNow, sync: { kind: syncNow } } = store;
  const kept = useRef({ cards: cardsNow, spatial: spatialNow }), outdated = useRef(false);
  useEffect(() => {
    if (kept.current.cards !== cardsNow || kept.current.spatial !== spatialNow) { kept.current = { cards: cardsNow, spatial: spatialNow }; outdated.current = true; }
    if (!outdated.current || syncNow !== "settled") return;
    const quiet = setTimeout(() => { outdated.current = false; router.refresh(); }, 1200);
    return () => clearTimeout(quiet);
  }, [cardsNow, spatialNow, syncNow, router]);
  useEffect(() => () => { if (outdated.current) { outdated.current = false; router.refresh(); } }, [router]);
  // Preparing a Session happens on the Desk (PREP-001), so the Session, not
  // the composition, names where the GM stands.
  const surface: WorkspaceSurface = prep && !libraryOpen
    ? { kind: "session", title: `Session ${prep.session.number}`, phase: sessionPhase(prep.session.state) }
    : surfaceOf({ composition: workspace.compositions.find(c => c.compositionId === initial.compositionId) ?? { compositionId: initial.compositionId, kind: initial.kind, name: initial.name ?? "", cardCount: 0 }, sessions: workspace.sessions, libraryOpen });
  const deskComposition = workspace.compositions.find(c => c.kind === "desk");
  const deskHref = deskComposition ? `/c/${deskComposition.compositionId}` : "/";

  const arrangement: Arrangement = override ?? (narrow ? "stack" : "canvas");
  activeArrangement.current = arrangement;
  const surfaceName = initial.kind === "desk" ? "desk" : initial.kind;

  /*
   * Focus is one piece of state, not two.
   *
   * Selection is not focus: clicking a card reveals what can be done with it,
   * and a further deliberate act — double-click, or the control that appears —
   * deepens into it. That second stage is what opens the entity surface *and*
   * what makes the rest of the world recede, because they are the same idea
   * seen from the panel and from the canvas.
   */
  const closeDetails = () => {
    if (entityFocusId) void entitySession(initial.worldId, entityFocusId).flush();
    const origin = focusOrigin.current;
    if (origin) setSelection(new Set([...origin.selection].filter(id => store.byId.has(id))));
    setEntityFocusId(null);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-card-id="${origin?.cardId ?? focusId}"]`)?.focus({ preventScroll: true }));
  };
  const applyProposal = onApplyProposal ? async (proposal: Parameters<ObjectProposalExecutor>[0]) => {
    if (proposal.context.kind !== "now" || proposal.scope.worldId !== initial.worldId || proposal.scope.compositionId !== initial.compositionId) return false;
    const committed = await onApplyProposal(proposal);
    if (!committed) return false;
    store.absorbExternal({ kind: "cards", cards: committed.cards });
    onDismissProposal?.(proposal.id);
    return true;
  } : undefined;

  // A focused card that is removed, or a composition that changes underneath,
  // must not leave the surface open on nothing.
  useEffect(() => {
    if (focusId !== null && !store.byId.has(focusId)) setFocusId(null);
    if (editing !== null && !store.byId.has(editing)) setEditing(null);
    setSelection(current => {
      const remaining = new Set([...current].filter(id => store.byId.has(id)));
      return remaining.size === current.size ? current : remaining;
    });
  }, [editing, focusId, store.byId]);

  /*
   * The neighbourhood: what the focused object is connected to.
   *
   * Focus suppresses everything unrelated, but "unrelated" is a claim Relic can
   * now actually make. A card the focused object points at, or that points at
   * it, keeps its weight — so deepening into Mara shows her footprint rather
   * than dimming the world uniformly around her.
   */
  const neighbours = useMemo(() => {
    if (!focused) return new Set<string>();
    const objectIds = new Set(focused.links.map((link) => link.other.objectId as string));
    return new Set(
      store.cards
        .filter((card) => objectIds.has(card.objectId))
        .map((card) => card.cardId as string)
    );
  }, [focused, store.cards]);

  /**
   * Follows a relationship to its other end.
   *
   * Off-Board identities use the same read/edit projection as Library. Following
   * knowledge never changes this Board's placement or camera.
   */
  const follow = (link: Link) => openEntity(link.other.objectId);
  const backInEntityFocus = () => {
    const index = entityTrail.index - 1;
    const id = entityTrail.ids[index];
    if (!id) return;
    setEntityTrail(current => ({ ...current, index }));
    openEntity(id, entityPages[id] ?? "overview", false);
  };
  const forwardInEntityFocus = () => {
    const index = entityTrail.index + 1;
    const id = entityTrail.ids[index];
    if (!id) return;
    setEntityTrail(current => ({ ...current, index }));
    openEntity(id, entityPages[id] ?? "overview", false);
  };


  /**
   * What happens when something is retrieved from search or the Library.
   *
   * Selection because it is what the GM asked for; Focus, for a single thing,
   * because searching for one object is already the deliberate act that Focus
   * asks for — the second stage happened at the keyboard. A batch is only
   * selected: nine things arriving at once is an arrangement, not a reading, and
   * opening a panel on one of them would be Relic choosing which.
   */
  const arrive = (cardIds: readonly CardId[]) => {
    if (cardIds.length === 0) return;
    setSelection(add(EMPTY_SELECTION, cardIds));
    setFocusId(cardIds.length === 1 ? cardIds[0]! : null);
    const first = cardIds[0];
    if (first) requestAnimationFrame(() => controls.current?.reveal(first));
  };

  /**
   * Following a source the Librarian cited.
   *
   * The same gesture as following a relationship or retrieving from the Library:
   * the thing is referenced onto the composition the GM is already on, rather
   * than the conversation navigating them somewhere else. It is worth being
   * exact about who acted — the Librarian named a source, and the GM chose to
   * bring it here. Nothing the Librarian said wrote to the world.
   */
  const followSource = async (ref: ObjectRef) => { openEntity(ref.objectId); };

  /**
   * Something the Librarian did, arriving already committed.
   *
   * The world half goes to the store, which is the only thing that knows how to
   * hold cards. The attention half selects the cards and brings them into view,
   * clear of the panels. It never opens Focus: that would cover the answer the GM
   * is reading, and opening is their own second step.
   */
  const point = (cardIds: readonly CardId[]) => {
    if (!librarianOpen || cardIds.length === 0) return;
    setSelection(add(EMPTY_SELECTION, cardIds));
    requestAnimationFrame(() => controls.current?.show(cardIds));
  };
  const librarianActed = (effect: Effect, quiet = false) => {
    if (effect.kind === "attend") {
      point(effect.cardIds);
      return;
    }
    // The running order is the session's, not the composition's, so it goes to
    // the rail rather than to the store that holds cards.
    if(effect.kind==="session"){
      if(effect.createdCards?.length){
        store.absorbExternal({kind:"cards",cards:effect.createdCards});
        if(!quiet)point(effect.createdCards.map(card=>card.cardId));
      }
      // The new board and session come from the server.
      if(!effect.live)router.refresh();
      return;
    }
    // Scenes brought in from the story, or a new place to start.
    if(effect.kind==="story"&&effect.prepared){ router.refresh(); return; }
    if(effect.kind==="roll"){ prepControls.current?.absorb([],effect.capture); return; }
    // A new board joins Boards, and Stage reads itself again; both come from the server.
    if(effect.kind==="board"||effect.kind==="stage"){ router.refresh(); return; }
    if(effect.kind==="art"){ window.dispatchEvent(new Event("relic:paint")); return; }
    if (effect.kind === "beats") {
      prepControls.current?.absorb(effect.beats);
      return;
    }
    store.absorbExternal(effect);
    if (effect.kind === "cards" && !quiet) point(effect.cards.map((card) => card.cardId));
  };

  /**
   * What the selection is, as the world names it.
   *
   * The rail attaches identities to a beat, never cards: a beat is about a
   * thing, and whether that thing happens to have a card on tonight's Prep is a
   * fact about the composition rather than about the evening.
   */
  const selectedRefs = useMemo(
    () =>
      [...selection]
        .map((cardId) => store.byId.get(cardId))
        .filter((card): card is NonNullable<typeof card> => card !== undefined)
        .map(cardRef),
    [selection, store.byId]
  );

  /**
   * Following a beat's reference.
   *
   * The same gesture as following a relationship or a cited source: if the thing
   * is not on this Prep it is brought here and looked at, rather than the rail
   * navigating away from the evening being planned.
   */
  const revealRef = async (ref: ObjectRef) => {
    // Primary interaction orients (STG-005): locate and select, never open
    // Focus. Opening is the deliberate second gesture.
    const locate = (cardId: CardId) => {
      setSelection(only(cardId));
      requestAnimationFrame(() => controls.current?.reveal(cardId));
    };
    const here = store.cards.find((card) => card.objectId === ref.objectId);
    if (here) {
      locate(here.cardId);
      return;
    }
    const [cardId] = await store.pullIn([ref], controls.current?.landing() ?? { x: 0, y: 0 });
    if (cardId) locate(cardId);
  };

  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (!initialShow || shown.current === initialShow) return;
    shown.current = initialShow;
    // Only the thing to show is spent. The way back to the board above stays.
    const rest = new URLSearchParams(window.location.search);
    rest.delete("show");
    window.history.replaceState(window.history.state, "", window.location.pathname + (rest.size ? `?${rest}` : ""));
    // The Canvas settles where it was left first, then goes to the card.
    requestAnimationFrame(() => void revealRef({ objectId: asWorldObjectId(initialShow) } as ObjectRef));
  });

  const captureFromChrome = () => {
    // Placed just below the newest card so the stack view stays readable and
    // the canvas does not pile every card on one spot.
    const cardId = store.capture(0, store.cards.length * 190);
    setSelection(only(cardId));
    setEditing(cardId);
  };

  const shelved = arrangement === "canvas" && !staging && !libraryOpen;
  const status = (
    <footer className={styles.workspaceStatus} data-above-shelf={shelved || undefined}>
      <span className={styles.tally}>{store.cards.length} {store.cards.length === 1 ? "card" : "cards"}{selection.size > 0 ? " · " + selection.size + " selected" : ""}</span>
      {selection.size > 0 ? <SendToComposition workspace={workspace} store={store} selection={selection} here={initial.compositionId} /> : null}
      <SyncBadge store={store} />
      {faceProblem ? <span className={styles.problem} role="alert">Couldn’t change the card’s look. Try again.</span> : null}
    </footer>
  );

  return (
    <div className={styles.liveShell} data-library-open={libraryOpen || undefined}>
      <LiveSheetRoll.Provider value={prep?.session.state==="in_play" ? expression=>
        prepControls.current?.rollSheet?.(expression)??Promise.resolve("Open Stage to roll.") : undefined}>
      <WorkspaceShell
        ariaLabel="Relic workspace"
        minCenterWidth={720}
        leftOpen={navigatorDocked ? libraryNavOpen : prepOpen}
        rightOpen={librarianOpen}
        onLeftOpenChange={navigatorDocked ? setLibraryNavOpen : setPrepOpen}
        onRightOpenChange={setLibrarianOpen}
        builderActive={Boolean(builderId || creating)}
        focusOpen={Boolean(entityFocusId)}
        focusRequest={entityFocusRequest}
        onFocusOpenChange={open => { if (!open) closeDetails(); else if (lastFocus.current) openEntity(lastFocus.current, entityPages[lastFocus.current] ?? "overview", false); }}
        focusPanel={<BoardTiesContext.Provider value={boardTies}>{entityVisits.map(objectId => <EntityFocusVisit key={objectId} worldId={initial.worldId} objectId={objectId} seed={store.cards.find(card => card.objectId === objectId)} active={(entityFocusId ?? lastFocus.current) === objectId} open={entityFocusId === objectId} page={entityPages[objectId] ?? "overview"} onPageChange={page => setEntityPages(current => ({ ...current, [objectId]: page }))} onClose={closeDetails} onBuilder={() => openBuilder(objectId)} onFollow={id => openEntity(id)} onBack={backInEntityFocus} canBack={entityTrail.index > 0} onForward={forwardInEntityFocus} canForward={entityTrail.index < entityTrail.ids.length - 1} builderEntityId={builderId} origin={initial.name || "Desk"} asOf={asOf} follow={following && entityFocusId === objectId ? { pinned: focusPinned, paused: focusPinned || followHeld, onPin: pinFocus } : undefined} onOpenBoard={!staging && places.inside.has(objectId) && places.here !== objectId ? () => void places.enter(objectId) : undefined}/>)}</BoardTiesContext.Provider>}
        overlayChildren={<>{entityVisits.map(objectId => <EntityBuilderVisit key={objectId} worldId={initial.worldId} objectId={objectId} seed={store.cards.find(card => card.objectId === objectId)} active={builderId === objectId} onClose={closeBuilder} onFollow={id => openEntity(id)} onAsk={passage => { setAsking({ text: `About this passage: “${passage.length > 600 ? `${passage.slice(0, 600)}…` : passage}”\n\n` }); setLibrarianOpen(true); }}/>)}{creating ? <EntityCreation worldId={initial.worldId} onClose={() => setCreating(false)} onCreated={id => { setCreating(false); openBuilder(id); }}/>:null}</>}

        navigation={() => <WorkspaceNavigation active={worldNavigation?.destination ?? currentDestination(surface)} expanded={worldNavigation?.destination}
          onNavigate={(destination, trigger) => {
            if (destination === "library") {
              libraryTrigger.current = trigger;
              setWorldNavigation(null);
              if (libraryOpen) closeLibrary(); else openLibrary();
            }
            else if (destination === "desk") {
              setWorldNavigation(null);
              // A Session page shares the Desk canvas; leaving Prepare or Stage is still a navigation.
              if (initial.kind !== "desk" || prep) { router.push(deskHref); return; }
              if (libraryOpen) closeLibrary();
              // Already there: whatever is open closes, and the whole Desk comes back into view.
              if (entityFocusId) closeDetails();
              setSelection(new Set());
              canvasControls.current?.whole?.();
            }
            else if (destination === "narrative") {
              setWorldNavigation(null);
              router.push("/narrative");
            }
            else setWorldNavigation(current => current?.destination === destination ? null : { destination, trigger });
          }} />}
        leftCarriage={navigatorDocked ? {
          id: "library", label: "Library", title: "Library", variant: "neutral", defaultWidth: 280,
          render: carriage => <CarriageShell {...carriage} id="carriage-library" ariaLabel="Library filters" header={null}><div ref={setLibraryNavigator} style={{ display: "contents" }} /></CarriageShell>
        } : prep && staging ? {
          // The same workspace becoming live (PREP-010): Prepare's dock turns into Stage's.
          id: "stage", label: "Stage", title: "Stage", variant: "stage", defaultWidth: 312,
          render: (carriage) => <StageCarriage initial={prep} controls={prepControls} onReveal={revealRef} onOpen={(ref, page) => openEntity(ref.objectId, page ?? "overview")} onBuilder={ref => openBuilder(ref.objectId)}
            route={route} onStore={noteStage} onLens={setLens} onEnded={session => router.push(`/settlement?session=${session.id}`)} onCollapse={carriage.onCollapse} carriage={carriage} />
        } : prep ? {
          id: "prepare", label: "Prepare", title: "Prepare", variant: "prepare", defaultWidth: 336,
          render: (carriage) => <PrepareCarriage initial={prep} selected={selectedRefs} controls={prepControls} onReveal={revealRef}
            onLens={setLens} onEnterStage={() => router.refresh()} onAddPlanned={prepareSession} onAsk={text => { setLibrarianOpen(true); setAsking({ text, send: true }); }} onCollapse={carriage.onCollapse} carriage={carriage} />
        } : {
          id: "stage", label: "Stage", title: "Stage", variant: "stage", defaultWidth: 312,
          status: "Not in play", statusTone: "quiet",
          content: workspace.sessions.length > 0 ? <CarriageSection title="Sessions">
            {workspace.sessions.map(session => <a className={styles.sessionDockLink} key={session.sessionId} href={`/session/${session.sessionId}`}>{session.title}<CarriageIcon kind="collapse-right" /></a>)}
          </CarriageSection> : <CarriageEmpty title="No sessions yet" />
        }}
        rightCarriage={{
          id: "librarian", label: "Librarian", title: "Librarian", variant: "librarian", defaultWidth: 352,
          render: (carriage) => <Librarian opener={asking} staging={staging} open={carriage.open} onOpenChange={setLibrarianOpen}
            compositionId={initial.compositionId} compositionName={initial.name ?? "this board"}
            sessionId={prep?.session.id ?? null} sessionLabel={prep ? `Session ${prep.session.number}` : null}
            focusCardId={focusId} focusLabel={focused ? cardTitle(focused) || "Unnamed" : null}
            selectedCardIds={[...selection]} chosen={(focused ? [focused] : [...selection].flatMap(id => store.byId.get(id) ?? [])).map(card => ({ name: cardTitle(card), picture: !card.representation && isPicture(card, cardFace) }))} onFollowSource={followSource} onActed={librarianActed}
            here={() => controls.current?.landing() ?? null} carriage={carriage} />
        }}
        chrome={(dock) => <WorkspaceTopbar
          identity={<div className={styles.identity}><span className={styles.wordmark}>Relic <small>V2</small></span></div>}
          context={<WorldBar workspace={workspace} active={initial.compositionId} surface={surface} path={libraryOpen ? [] : path} from={fromScene && !libraryOpen ? { ...fromScene, href: sceneHref(fromScene.id) } : null} held={recordingNow ? "Stop recording first" : undefined} navigationRequest={worldNavigation} onNavigationClose={() => setWorldNavigation(null)} />}
          search={<Finder store={store} controls={controls} onArrive={arrive} onOpenLibrary={(query) => {
            // Finder opens Library from inside its own dialog, so its trigger
            // is about to unmount. Keep the stable rail button as the return
            // target instead of leaving focus on a detached node.
            libraryTrigger.current ??= document.querySelector<HTMLButtonElement>('[aria-label="Library"]');
            setLibraryQuery(query ?? "");
            openLibrary();
          }} />}
          beside={!prep || arrangement !== "canvas" || libraryOpen ? undefined : !staging ? <PrepLensBar sessionId={prep.session.id} sessionNumber={prep.session.number} on="desk" view={["card", "cards"]} count={lens?.count ?? 0} lit={lensOn} onLit={setLensOn} />
            : route ? <StageViewBar sessionId={prep.session.id} sessionNumber={prep.session.number} on="desk" recording={recordingNow} /> : undefined}
          actions={<>
            <IconButton tooltipPlacement="left" label={arrangement === "canvas" ? "Switch to Stack" : "Switch to Canvas"} aria-pressed={arrangement === "stack"} onClick={() => setOverride(arrangement === "canvas" ? "stack" : "canvas")}><CanvasGlyph name={arrangement === "canvas" ? "stack" : "canvas"} /></IconButton>
            <ProfileControl label="GM" />
          </>}
        />}
      >
        <div className={styles.liveSurface} data-detail-open={Boolean(focused) || undefined}>
          <div className={path.length ? `${styles.surfaceProjection} ${styles.arriving}` : styles.surfaceProjection} hidden={arrangement !== "canvas"} data-view="canvas">
            <BoardFaceContext.Provider value={cardFace}><DeskCanvas viewKey={initial.compositionId} places={places} onOpenObject={id => openEntity(id)} colours={colours} onColours={() => setColoursOpen(true)} store={store} surfaceName={surfaceName} selection={selection} onSelectionChange={setSelection}
              onInspect={cardId => setFocusId(cardId)} onPress={pressCard} onStep={stepCard} onFollow={follow} cardFace={{ value: cardFace, onChange: chooseCardFace }}
              onCardLook={async (cardId, face) => { const card = store.byId.get(cardId); if (!card) return; const session = entitySession(initial.worldId, card.objectId, card); await session.load(true); const now = session.getSnapshot().entity; if (now) await session.saveIdentity(cardSheet(now).label ?? "", { composition: face ?? "" }); }}
              editing={arrangement === "canvas" ? editing : null} onEditingChange={cardId => { const card = cardId ? store.byId.get(cardId) : null; if (card) openBuilder(card.objectId); else setEditing(cardId); }} focusId={focusId} onFocusChange={setFocusId}
              proposals={proposals} onApplyProposal={applyProposal} onDismissProposal={onDismissProposal}
              neighbours={neighbours} controls={canvasControls} shelf={staging ? undefined : shelf} active={arrangement === "canvas"}
              lens={prep && lensOn && lens?.count ? lens.objectIds : undefined}
              readingHistory={entityFocusId !== null && entityPages[entityFocusId] === "history"}
              firstDesk={initial.kind === "desk" && workspace.sessions.length === 0 ? { onOpenLibrarian: () => setLibrarianOpen(true), onPrepareSession: prepareFirstSession, preparing: preparingFirst } : undefined} /></BoardFaceContext.Provider>
          </div>
          {coloursOpen && arrangement === "canvas" && !libraryOpen ? <WorldColoursPanel value={colours} onChange={saveColours} onClose={() => setColoursOpen(false)} problem={coloursProblem} /> : null}
          {insideOf && !prep && arrangement === "canvas" && !libraryOpen ? <BoardOffer boardId={initial.compositionId} focus={insideOf} cards={store.cards}
            onAdd={async refs => { const added = await store.pullIn(refs, { x: insideOf.layout.x + insideOf.layout.width / 2, y: insideOf.layout.y + insideOf.layout.height / 2 }); if (added.length) { setSelection(add(EMPTY_SELECTION, added)); requestAnimationFrame(() => controls.current?.show(added)); } return added; }} /> : null}
          {insideOf && scenes && !prep && !staging && arrangement === "canvas" && !libraryOpen ? <BoardScenes scenes={scenes} about={{ id: insideOf.objectId, name: insideOf.representation?.label ?? "them", place: insideOf.representation?.kind === "place" }} /> : null}
          {staging ? <div id="stage-focus-slot" className={styles.stageFocusSlot} /> : null}
          <div className={styles.surfaceProjection} hidden={arrangement !== "stack"} data-view="stack">
            <DeskStack store={store} surfaceName={surfaceName} selection={selection} onSelectionChange={setSelection}
              onFollow={follow}
              editing={arrangement === "stack" ? editing : null} onEditingChange={cardId => { const card = cardId ? store.byId.get(cardId) : null; if (card) openBuilder(card.objectId); else setEditing(cardId); }} focusId={focusId} onFocusChange={setFocusId}
              neighbours={neighbours} controls={stackControls} onCapture={captureFromChrome} />
          </div>
          <div hidden={!libraryOpen} inert={!libraryOpen}><Library readScenes={readScenesAction} readNames={readNamesAction} navigator={libraryNavigator} sessions={workspace.sessions} boards={workspace.compositions.filter(item => item.kind === "board")} worldId={initial.worldId} activeEntityId={entityFocusId} onInspectEntity={id => openEntity(id)} onBuildEntity={openBuilder} onCreateEntity={() => { builderOrigin.current = { focusId: entityFocusId, page: "overview" }; setCreating(true); }} onCloseInspection={closeDetails} store={store} controls={controls} active={libraryOpen && !builderId && !creating} compositionName={initial.name ?? "this board"} initialQuery={libraryQuery} onArrive={arrive} onClose={closeLibrary} /></div>
          {shelved ? shelfBar(status) : status}
        </div>
      </WorkspaceShell>
      </LiveSheetRoll.Provider>
    </div>
  );
}

/**
 * Places the selected objects on another composition of the same world.
 *
 * The wording is deliberate: the cards are *referenced*, not moved or copied.
 * The same world material ends up visible in two places at once, which is the
 * point of a Board.
 */
function SendToComposition({
  workspace,
  store,
  selection,
  here
}: {
  workspace: Workspace;
  store: DeskStore;
  selection: Selection;
  here: DeskView["compositionId"];
}) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const elsewhere = workspace.compositions.filter((c) => c.compositionId !== here);

  if (elsewhere.length === 0) return null;

  return (
    <div className={styles.sendTo} ref={wrapper}>
      <button
        ref={trigger}
        type="button"
        className={styles.sendToButton}
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
      >
        Add {selection.size === 1 ? "card" : `${selection.size} cards`} to…
      </button>

      {open ? (
        <FloatingSurface label="Add to board" open={open} triggerRef={trigger} onClose={restore => { setOpen(false); if (restore) trigger.current?.focus(); }}>
          {elsewhere.map((composition) => (
            <button
              key={composition.compositionId}
              type="button"
              role="menuitem"
              className={styles.switcherItem}
              aria-label={composition.name}
              onClick={() => {
                store.referenceInto(composition.compositionId, [...selection]);
                setOpen(false);
              }}
            >
              <span className={styles.switcherName}>{composition.name}</span>
            </button>
          ))}
        </FloatingSurface>
      ) : null}
    </div>
  );
}

function SyncBadge({ store }: { store: DeskStore }) {
  const { sync } = store;

  if (sync.kind === "problem") {
    return <div className={styles.problem} role="alert"><span>{sync.message}</span>{store.canRetry ? <button type="button" onClick={store.retryFailed}>Retry save</button> : null}</div>;
  }

  return (
    <span className={styles.syncBadge} data-state={sync.kind} role="status">
      {sync.kind === "saving" ? "Saving…" : "Saved"}
    </span>
  );
}
