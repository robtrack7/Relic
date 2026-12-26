"use client";
import { useRouter } from "next/navigation";
import { flushSync } from "react-dom";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { inspectEvent as Inspect, reviseEvent as Revise } from "@/app/narrative/actions";
import { openBoardForAction } from "@/app/actions";
import { startCrossing } from "@/lib/desk/crossing";
import { ProfileControl, WorkspaceTopbar } from "@/components/canvas/canvas-controls";
import { useEntityVisits } from "@/components/entities/use-entity-visits";
import deskStyles from "@/components/desk/desk.module.css";
import { PrepLensBar, StageViewBar } from "@/components/desk/prep-lens";
import { StageCarriage } from "@/components/desk/stage-carriage";
import type { PrepStore } from "@/components/desk/use-prep";
import { LiveSheetRoll } from "@/components/entities/shared-mechanics";
import type { SceneSpot } from "@/app/prepare/actions";
import { PrepareCarriage, type PrepControls, type PrepLens, type PrepPicking } from "@/components/desk/prepare-carriage";
import { WorldBar, type WorldNavigationRequest } from "@/components/desk/world-bar";
import { useStoryCarriage } from "@/components/librarian/story-carriage";
import { takeAsked } from "@/components/librarian/asked";
import { HistoryEditor } from "@/components/narrative/history-editor";
import { SearchField } from "@/components/ui/search-field";
import { WorkspaceNavigation } from "@/components/workspace/workspace-navigation";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import type { Effect } from "@/lib/librarian/model";
import type { StoryBeat } from "@/lib/narrative/model";
import type { BuiltStory, PendingSketch } from "@/lib/librarian/sketch";
import { plannedSessions } from "@/lib/story/arcs";
import { WORLD_KIND, type Scene } from "@/lib/story/model";
import { aheadIn } from "@/lib/story/start";
import type { OpenStory } from "@/lib/story/store";
import { boardFromScene, boardHref } from "@/lib/desk/board-path";
import { hasBegun } from "@/lib/desk/places";
import { sessionPhase } from "@/lib/desk/context-label";
import { asWorldObjectId, type ObjectRef, type Prep, type Workspace } from "@/lib/world/model";
import { CampaignPlan, type OpenPlan, type SavePlan } from "./campaign-plan";
import { hereIn, reachedIn, routeOf, type Here } from "@/lib/story/route";
import { StoryCanvas, type CanvasHold, type StoryPlace } from "./story-canvas";
import type { StoryWorld } from "./use-story";
import styles from "./story.module.css";

const NONE: ReadonlySet<string> = new Set();
type Part = Omit<StoryPlace, "name">;
const written = (p: Part) => new URLSearchParams(Object.entries({ scene: p.inside, thread: p.thread, saga: p.saga, scenes: p.everything ? "all" : undefined }).flatMap(([k, v]) => v ? [[k, v]] : [])).toString() || "top";
function placeHere(): Part | null {
  const now = window.location.hash.slice(1), q = new URLSearchParams(now), read = (key: string) => q.get(key) ?? undefined;
  return now ? { inside: read("scene"), thread: read("thread"), saga: read("saga"), everything: q.has("scenes") || undefined } : null;
}

/** The Story destination: one world's whole story on one canvas, with the Librarian beside it. */
export function StorySurface({ workspace, open, world, focus, inside, thread, saga, everything, records = [], prepareScene, prepareSession, fitSession, inspectEvent, reviseEvent, sketches, campaign, savePlan, prep }: {
  workspace: Workspace;
  open: OpenStory;
  world?: StoryWorld;
  focus?: string;
  /** A scene to open on from the inside. */
  inside?: string;
  /** One thread seen on its own. */
  thread?: string;
  /** One saga seen on its own, or every scene at once. */
  saga?: string;
  everything?: boolean;
  /** What settled sessions recorded, as it was written down. Correcting one goes through its own review. */
  records?: readonly StoryBeat[];
  prepareScene?: (sceneId: string, spot?: SceneSpot) => Promise<string | null>;
  prepareSession?: (session: number) => Promise<string | null>;
  fitSession?: (session: number, add: readonly string[], out: readonly string[]) => Promise<string | null>;
  inspectEvent?: typeof Inspect;
  reviseEvent?: typeof Revise;
  /** What the Librarian has offered and not yet been answered on, and the last thing it built. */
  sketches?: { waiting: PendingSketch | null; built: BuiltStory | null };
  /** What is behind the story being played, when a campaign was made for it. */
  campaign?: OpenPlan | null;
  savePlan?: SavePlan;
  /** The session being prepared beside the story, or played from the scene the table is in. */
  prep?: Prep;
}) {
  const router = useRouter();
  const [navigation, setNavigation] = useState<WorldNavigationRequest | null>(null);
  /** Goes up by one each time the Story button is pressed, which leads to the top of the story. */
  const [home, setHome] = useState(0);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [correcting, setCorrecting] = useState<StoryBeat | null>(null);
  const [planning, setPlanning] = useState(false);
  const staging = prep?.session.state === "in_play" || prep?.session.state === "played";
  const [preparing, setPreparing] = useState(!!prep), [lens, setLens] = useState<PrepLens | null>(null), [lensOn, setLensOn] = useState(true);
  const prepControls = useRef<PrepControls | null>(null);
  /* Playing. Stage holds the session; the board draws from it and sends the table on. */
  const [stage, setStage] = useState<PrepStore | null>(null), hold = useRef<CanvasHold | null>(null), [told, setTold] = useState(open.doc);
  const played = staging ? stage?.prep ?? prep : undefined, route = useMemo(() => staging ? routeOf(told) : undefined, [staging, told]);
  const stagePlay = stage?.play;
  const goTo = useCallback((here: Here) => { void stagePlay?.(here, { first: () => hold.current?.ready(here.scene) ?? Promise.resolve() }); }, [stagePlay]);
  const live = useMemo(() => played && { session: played.session.number, here: hereIn(played), reached: reachedIn(played), over: played.session.state !== "in_play", onPlay: goTo, onUnplay: (here: Here) => { void stagePlay?.(here, { unplayed: true }); } }, [goTo, played, stagePlay]);
  /* Preparing. The carriage reads the story as it stands here, and a scene chosen here goes into the session there. */
  const beside = !!prep && !staging, sessionNumber = prep?.session.number;
  const ahead = useMemo(() => beside ? aheadIn(told, open.entities) : undefined, [beside, open.entities, told]);
  const plannedFor = useMemo(() => beside ? plannedSessions(told, open.sessions).find(p => p.session === sessionNumber) : undefined, [beside, open.sessions, sessionNumber, told]);
  const [picking, setPicking] = useState<PrepPicking | null>(null);
  const saveStory = useCallback((scene?: string) => hold.current?.ready(scene) ?? Promise.resolve(), []);
  const bringHere = useCallback(async (scene: string, spot?: SceneSpot) => {
    const bring = prepControls.current?.bring, title = told.story.scenes.find(s => s.id === scene)?.title || "Untitled";
    return bring ? bring({ id: scene, title }, spot) : prepareScene ? prepareScene(scene, spot) : null;
  }, [prepareScene, told]);
  /** A session's end was moved. Prepare, beside the canvas, shows it at once. */
  const fit = useCallback(async (...change: Parameters<NonNullable<typeof fitSession>>) => {
    const problem = await fitSession!(...change);
    if (!problem) await prepControls.current?.reread?.();
    return problem;
  }, [fitSession]);
  // What changes in a scene the session holds, or once held, changes in the session too, while it is played as well.
  const following = beside || played?.session.state === "in_play", stagedScenes = useMemo(() => played?.beats.flatMap(b => b.storySource?.split("/").at(-1) ?? []), [played?.beats]);
  const everHeld = useRef(new Set<string>());
  if (following) for (const id of (beside ? lens?.scenes : stagedScenes) ?? []) everHeld.current.add(id);
  const said = useMemo(() => following ? JSON.stringify(told.story.scenes.filter(s => everHeld.current.has(s.id)).map(s => [s.id, s.title, s.text, s.state, s.beats, s.entities])) : "", [following, told]);
  const read = useRef(said);
  useEffect(() => {
    if (!following || said === read.current) return;
    const timer = setTimeout(async () => { await saveStory(); if (await prepControls.current?.reread?.()) read.current = said; }, 900);
    return () => clearTimeout(timer);
  }, [following, said, saveStory]);
  const [about, setAbout] = useState<{ sceneId?: string; threadId?: string }>({});
  const desk = workspace.compositions.find(c => c.kind === "desk");
  /* Each scene, thread and saga is a step in the browser's history, so Back returns to the one before.
     It is written after the #, which the server never needs to hear about. */
  const given = useRef<Part>({}); given.current = { inside, thread, saga, everything };
  const [start] = useState<{ part: Part; kept: boolean }>(() => { const kept = hasBegun() ? placeHere() : null; return { part: kept ?? given.current, kept: !!kept }; }), arriving = useRef(true);
  const [place, setPlace] = useState<StoryPlace>({ name: "Story", ...start.part });
  const keepPlace = useCallback((place: StoryPlace) => {
    const next = written(place);
    if (next !== (window.location.hash.slice(1) || written(given.current))) window.history[arriving.current ? "replaceState" : "pushState"](null, "", `#${next}`);
    arriving.current = false;
    setPlace(place);
  }, []);
  const show = useCallback((part: Part) => {
    // What the canvas can't show any more, such as a scene since removed, changes the address without adding a step.
    arriving.current = true;
    flushSync(() => hold.current?.show(part));
    arriving.current = false;
  }, []);
  useEffect(() => {
    const path = window.location.pathname, moved = () => { if (window.location.pathname === path) show(placeHere() ?? given.current); };
    window.addEventListener("popstate", moved);
    return () => window.removeEventListener("popstate", moved);
  }, [show]);
  // After a reload the server can only draw where the link led, so the canvas goes on from there.
  const reloaded = useRef(typeof window === "undefined" || hasBegun() ? null : placeHere());
  useEffect(() => { const to = reloaded.current; reloaded.current = null; if (to) requestAnimationFrame(() => show(to)); }, [show]);
  /** Who and what has a board of its own, and which. */
  const boards = useMemo(() => new Map(workspace.compositions.flatMap(c => c.focus ? [[c.focus.objectId as string, c.compositionId as string] as const] : [])), [workspace.compositions]);
  const boardIds = useMemo(() => new Set(boards.keys()), [boards]);
  const enterEntity = useCallback(async (entityId: string, sceneId: string) => {
    try {
      let board = boards.get(entityId);
      if (!board) {
        const result = await openBoardForAction({ worldId: workspace.worldId, objectId: entityId });
        if (result.state !== "ok") { setMessage({ text: result.state === "refused" ? result.reason : "Couldn’t open that board. Try again." }); return; }
        board = result.data.compositionId;
      }
      startCrossing({ to: board!, way: "in", from: null });
      router.push(boardFromScene(board!, sceneId));
    } catch { setMessage({ text: "Couldn’t connect. Try again." }); }
  }, [boards, router, workspace.worldId]);
  const labels = useMemo(() => new Map([...open.doc.story.scenes.map(s => [s.id, s.title] as const), ...open.doc.story.threads.map(t => [t.id, t.name] as const)]), [open.doc.story]);
  const id = about.sceneId ?? about.threadId;

  /* The Librarian's sketch is answered here, on the canvas, where it can be seen. */
  const [asking, setAsking] = useState(false);
  const [opener, setOpener] = useState<{ text: string; send?: boolean } | null>(null);
  const [pulse, setPulse] = useState(0);
  const [message, setMessage] = useState<{ text: string } | null>(null);
  const [working, setWorking] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [building, setBuilding] = useState<PendingSketch | null>(null);
  const [added, setAdded] = useState<{ ids: readonly string[]; changed?: boolean } | null>(null);
  const refresh = useCallback(() => startRefresh(() => router.refresh()), [router]);
  const waiting = sketches?.waiting, offered = waiting ?? building;
  const taken = added && sketches?.built && (added.changed && sketches.built.changed || sketches.built.ids.some(i => added.ids.includes(i))) ? sketches.built : null;
  const talk = (text: string) => { setAsking(true); setOpener({ text }); };
  const answer = async (action: "apply" | "skip" | "undo", target: string): Promise<{ told?: string; effect?: Effect; reload?: boolean } | null> => {
    setWorking(true);
    try {
      const response = await fetch("/api/librarian", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: target, action }) });
      if (!response.ok) throw new Error("refused");
      return await response.json();
    } catch { setMessage({ text: "Couldn’t connect. Nothing changed." }); return null; }
    finally { setWorking(false); setPulse(n => n + 1); refresh(); }
  };
  const build = async (sketch: PendingSketch) => {
    const result = await answer("apply", sketch.id);
    if (result?.effect) { setBuilding(sketch); setAdded({ ids: sketch.plan.scenes.map(s => s.scene.id) }); }
    else if (result) setMessage({ text: result.told ?? "Couldn’t add those scenes." });
  };
  const takeBack = async (task: string, then?: () => void) => {
    const result = await answer("undo", task);
    if (!result) return;
    if (!result.reload) { setMessage({ text: result.told ?? "Couldn’t undo that." }); return; }
    setAdded(null); setBuilding(null);
    then?.();
  };
  const onEffect = useCallback((effect: Effect) => {
    if (effect.kind === "art") window.dispatchEvent(new Event("relic:paint"));
    if (effect.kind === "story" && effect.sketch) { setBuilding(null); setAdded({ ids: effect.sketch.items.map(i => i.id) }); }
    else if (effect.kind === "story" && effect.shaped) { setBuilding(null); setAdded({ ids: Object.keys(effect.shaped.revisions), changed: true }); }
  }, []);
  // Settlement asked for the next session, and sent the GM here to watch it being written.
  useEffect(() => { const text = takeAsked(); if (text) { setAsking(true); setOpener({ text, send: true }); } }, []);
  // A picture finished painting: the cast on the canvas wears it.
  useEffect(() => { window.addEventListener("relic:art", refresh); return () => window.removeEventListener("relic:art", refresh); }, [refresh]);

  const librarian = useStoryCarriage(workspace, { view: "story", id }, (id && labels.get(id)) || undefined, staging ? prep.session.id : undefined, { playing: staging ? `Session ${prep.session.number}` : undefined, opener, pulse, onEffect, onChanged: refresh });
  const correct = useCallback((scene: Scene) => setCorrecting(records.find(r => r.id === scene.id) ?? null), [records]);
  // Whoever is in the chosen scene is what + brings into the session.
  const cast = useMemo((): readonly ObjectRef[] => {
    const scene = prep && open.doc.story.scenes.find(s => s.id === about.sceneId), ids = new Set(scene ? [...scene.entities, ...scene.beats.flatMap(b => b.entities ?? [])].map(e => e.entityId) : []);
    return open.entities.filter(e => ids.has(e.id)).map(e => ({ objectId: asWorldObjectId(e.id), label: e.name, kind: WORLD_KIND[e.kind], ...(e.image ? { image: e.image } : {}) }));
  }, [about.sceneId, open, prep]);
  const tonights = useMemo(() => prep && [...prep.beats.flatMap(b => b.storySource?.split("/").at(-1) ?? []), ...prep.planned?.scenes ?? []], [prep]);
  const visits = useEntityVisits({ worldId: workspace.worldId, origin: "Story", /* Leaving for the Desk would close Stage in the middle of play. */ onShowOnDesk: staging ? undefined : entityId => router.push(`/?show=${entityId}`), boards, onOpenBoard: staging ? undefined : entityId => { startCrossing({ to: boards.get(entityId)!, way: "in", from: null }); router.push(boardHref(boards.get(entityId)!)); }, onClosed: refresh, onAsk: talk });
  const openEntity = (id: string) => visits.open(id);

  return (
    <div className={deskStyles.liveShell}>
      <LiveSheetRoll.Provider value={played?.session.state === "in_play" ? expression => prepControls.current?.rollSheet?.(expression) ?? Promise.resolve("Open Stage to roll.") : undefined}>
      <WorkspaceShell ariaLabel="Relic story" minCenterWidth={720} rightOpen={asking} onRightOpenChange={setAsking} rightCarriage={world ? librarian : undefined}
        {...visits.shell} leftOpen={!!correcting || planning && !!campaign || preparing} onLeftOpenChange={on => { if (on) setPreparing(!!prep); else if (correcting || planning) { setCorrecting(null); setPlanning(false); } else setPreparing(false); }}
        leftCarriage={correcting && inspectEvent && reviseEvent ? {
          id: "record", label: "Record", title: "Edit event", variant: "neutral", defaultWidth: 320, footer: false,
          content: <HistoryEditor key={correcting.id} event={correcting} close={() => setCorrecting(null)} inspectEvent={inspectEvent} reviseEvent={reviseEvent} />
        } : planning && campaign && savePlan ? {
          id: "plan", label: "Campaign plan", title: "Campaign plan", variant: "neutral", defaultWidth: 380, footer: false,
          content: <CampaignPlan key={campaign.id} open={campaign} save={savePlan} onSaved={refresh} />
        } : prep && staging ? {
          id: "stage", label: "Stage", title: "Stage", variant: "stage", defaultWidth: 312,
          render: carriage => <StageCarriage initial={prep} controls={prepControls} route={route} onPlay={goTo} onStore={setStage} onReveal={ref => visits.open(ref.objectId)} onOpen={(ref, page) => visits.open(ref.objectId, page)} onBuilder={ref => visits.build(ref.objectId)}
            onEnded={session => router.push(`/settlement?session=${session.id}`)} onCollapse={carriage.onCollapse} carriage={carriage} />
        } : prep ? {
          id: "prepare", label: "Prepare", title: "Prepare", variant: "prepare", defaultWidth: 336,
          render: carriage => <PrepareCarriage initial={prep} selected={cast} controls={prepControls} onReveal={ref => visits.open(ref.objectId)} onLens={setLens} story={ahead} planned={plannedFor} ready={saveStory} onPicking={setPicking}
            onEnterStage={() => router.push(`/session/${prep.session.id}`)} onAddPlanned={prepareSession} onAsk={text => { setAsking(true); setOpener({ text, send: true }); }} onCollapse={carriage.onCollapse} carriage={carriage} />
        } : undefined}
        navigation={() => <WorkspaceNavigation active={navigation?.destination ?? "narrative"} expanded={navigation?.destination}
          onNavigate={(destination, trigger) => {
            if (destination === "desk") router.push(desk ? `/c/${desk.compositionId}` : "/");
            else if (destination === "library") router.push("/?library=");
            else if (destination === "narrative") {
              setNavigation(null);
              if (prep && !staging) router.push("/narrative"); else { visits.close(); setHome(n => n + 1); }
            }
            else setNavigation(was => was?.destination === destination ? null : { destination, trigger });
          }} />}
        chrome={() => <WorkspaceTopbar
          identity={<div className={deskStyles.identity}><span className={deskStyles.wordmark}>Relic <small>V2</small></span></div>}
          context={<WorldBar workspace={workspace} active={desk?.compositionId ?? workspace.compositions[0]!.compositionId}
            surface={prep ? { kind: "session", title: `Session ${prep.session.number}`, phase: sessionPhase(prep.session.state) } : { kind: "narrative", worldName: workspace.name }} place={{ id: place.inside ?? place.thread ?? place.saga ?? (place.everything ? "story/all" : "story"), name: place.name }} held={played?.stage.recording ? "Stop recording first" : undefined}
            navigationRequest={navigation} onNavigationClose={() => setNavigation(null)} />}
          search={<form className={deskStyles.finder} onSubmit={event => { event.preventDefault(); router.push(`/?library=${encodeURIComponent(query.trim())}`); }}>
            <SearchField value={query} onChange={setQuery} open={searching} onOpenChange={setSearching} triggerLabel="Search this world" placeholder="Search this world" panelLabel="Search this world" shortcut="⌘K">
              <p className={styles.searchNote}>Enter to search</p>
            </SearchField>
          </form>}
          beside={staging ? <StageViewBar sessionId={prep.session.id} sessionNumber={prep.session.number} on="story" recording={!!played?.stage.recording}
            scene={(scene => scene && scene.id !== place.inside ? { title: scene.title || "the scene", go: () => hold.current?.enter(scene.id) } : undefined)(told.story.scenes.find(s => s.id === live?.here?.scene))} />
            : prep ? <PrepLensBar sessionId={prep.session.id} sessionNumber={prep.session.number} on="story" view={["scene", "scenes"]} count={lens?.scenes?.size ?? 0} lit={lensOn} onLit={setLensOn} /> : undefined}
          actions={<ProfileControl label="GM" />} />}>
        {staging ? <div id="stage-focus-slot" className={deskStyles.stageFocusSlot} /> : null}
        <StoryCanvas live={live} hold={hold} onStory={prep ? setTold : undefined} coming={beside && lens ? { session: lens.sessionNumber, starts: lens.starts, scenes: lens.scenes ?? NONE } : undefined} picking={picking ? { says: picking.kind === "start" ? `Click the scene Session ${sessionNumber} starts at. Esc to cancel.` : `Click a scene to add it to Session ${sessionNumber}. Esc to cancel.`, pick: picking.pick, cancel: picking.cancel } : undefined} tonight={prep && lensOn && lens?.scenes?.size ? lens.scenes : undefined} plan={campaign && savePlan && !staging ? { open: planning && !correcting, toggle: () => { setCorrecting(null); setPlanning(on => !!correcting || !on); } } : undefined} open={open} world={world} focus={start.kept ? start.part.inside : focus} thread={start.part.thread} inside={start.part.inside} boards={boardIds} onEnterEntity={world && !staging ? enterEntity : undefined} onPlace={world ? keepPlace : undefined} saga={start.part.saga} everything={start.part.everything} home={home} viewKey={world && !prep ? workspace.worldId : undefined} preparing={staging ? undefined : tonights} onAttend={setAbout} onAsk={world ? talk : undefined}
          onPrepare={beside ? bringHere : prepareScene} onPrepareSession={prepareSession} onFitSession={fitSession ? fit : undefined} onOpenEntity={openEntity} onCorrect={inspectEvent && reviseEvent && !staging ? correct : undefined} message={message}
          sketch={offered ? { id: offered.id, plan: offered.plan, busy: working || refreshing || !waiting, onBuild: () => void build(offered), onChange: () => talk("Change the plan: "), onDrop: () => void answer("skip", offered.id) } : undefined}
          show={added?.ids}
          built={taken ? { ids: taken.ids, changed: taken.changed, busy: working || refreshing, onUndo: () => void takeBack(taken.task), onAgain: () => void takeBack(taken.task, () => talk("Try it another way: ")), onKeep: () => { setAdded(null); setBuilding(null); } } : undefined} />
      </WorkspaceShell>
      </LiveSheetRoll.Provider>
    </div>
  );
}
