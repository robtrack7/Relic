"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { inspectEvent as Inspect, reviseEvent as Revise } from "@/app/narrative/actions";
import { ProfileControl, WorkspaceTopbar } from "@/components/canvas/canvas-controls";
import { useEntityVisits } from "@/components/entities/use-entity-visits";
import deskStyles from "@/components/desk/desk.module.css";
import { PrepLensBar } from "@/components/desk/prep-lens";
import { PrepareCarriage, type PrepControls, type PrepLens } from "@/components/desk/prepare-carriage";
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
import { WORLD_KIND, type Scene } from "@/lib/story/model";
import type { OpenStory } from "@/lib/story/store";
import { sessionPhase } from "@/lib/desk/context-label";
import { asWorldObjectId, type ObjectRef, type Prep, type Workspace } from "@/lib/world/model";
import { CampaignPlan, type OpenPlan, type SavePlan } from "./campaign-plan";
import { StoryCanvas } from "./story-canvas";
import type { StoryWorld } from "./use-story";
import styles from "./story.module.css";

/** The Story destination: one world's whole story on one canvas, with the Librarian beside it. */
export function StorySurface({ workspace, open, world, focus, records = [], prepareScene, prepareSession, inspectEvent, reviseEvent, sketches, campaign, savePlan, prep }: {
  workspace: Workspace;
  open: OpenStory;
  world?: StoryWorld;
  focus?: string;
  /** What settled sessions recorded, as it was written down. Correcting one goes through its own review. */
  records?: readonly StoryBeat[];
  prepareScene?: (sceneId: string) => Promise<string | null>;
  prepareSession?: (session: number) => Promise<string | null>;
  inspectEvent?: typeof Inspect;
  reviseEvent?: typeof Revise;
  /** What the Librarian has offered and not yet been answered on, and the last thing it built. */
  sketches?: { waiting: PendingSketch | null; built: BuiltStory | null };
  /** What is behind the story being played, when a campaign was made for it. */
  campaign?: OpenPlan | null;
  savePlan?: SavePlan;
  /** The session being prepared beside the story, when it was opened from there. */
  prep?: Prep;
}) {
  const router = useRouter();
  const [navigation, setNavigation] = useState<WorldNavigationRequest | null>(null);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [correcting, setCorrecting] = useState<StoryBeat | null>(null);
  const [planning, setPlanning] = useState(false);
  const [preparing, setPreparing] = useState(!!prep), [lens, setLens] = useState<PrepLens | null>(null), [lensOn, setLensOn] = useState(true);
  const prepControls = useRef<PrepControls | null>(null);
  const [about, setAbout] = useState<{ sceneId?: string; threadId?: string }>({});
  const desk = workspace.compositions.find(c => c.kind === "desk");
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
    } catch { setMessage({ text: "Couldn’t reach the world. Nothing was changed." }); return null; }
    finally { setWorking(false); setPulse(n => n + 1); refresh(); }
  };
  const build = async (sketch: PendingSketch) => {
    const result = await answer("apply", sketch.id);
    if (result?.effect) { setBuilding(sketch); setAdded({ ids: sketch.plan.scenes.map(s => s.scene.id) }); }
    else if (result) setMessage({ text: result.told ?? "Those scenes couldn’t be added." });
  };
  const takeBack = async (task: string, then?: () => void) => {
    const result = await answer("undo", task);
    if (!result) return;
    if (!result.reload) { setMessage({ text: result.told ?? "Those scenes couldn’t be taken back." }); return; }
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

  const librarian = useStoryCarriage(workspace, { view: "story", id }, (id && labels.get(id)) || undefined, undefined, { opener, pulse, onEffect, onChanged: refresh });
  const correct = useCallback((scene: Scene) => setCorrecting(records.find(r => r.id === scene.id) ?? null), [records]);
  // Whoever is in the chosen scene is what + brings into the session.
  const cast = useMemo((): readonly ObjectRef[] => {
    const scene = prep && open.doc.story.scenes.find(s => s.id === about.sceneId), ids = new Set(scene ? [...scene.entities, ...scene.beats.flatMap(b => b.entities ?? [])].map(e => e.entityId) : []);
    return open.entities.filter(e => ids.has(e.id)).map(e => ({ objectId: asWorldObjectId(e.id), label: e.name, kind: WORLD_KIND[e.kind], ...(e.image ? { image: e.image } : {}) }));
  }, [about.sceneId, open, prep]);
  const tonights = useMemo(() => prep && [...prep.beats.flatMap(b => b.storySource?.split("/").at(-1) ?? []), ...prep.planned?.scenes ?? []], [prep]);
  const visits = useEntityVisits({ worldId: workspace.worldId, origin: "Story", onShowOnDesk: entityId => router.push(`/?show=${entityId}`), onClosed: refresh, onAsk: talk });

  return (
    <div className={deskStyles.liveShell}>
      <WorkspaceShell ariaLabel="Relic story" minCenterWidth={720} rightOpen={asking} onRightOpenChange={setAsking} rightCarriage={world ? librarian : undefined}
        {...visits.shell} leftOpen={!!correcting || planning && !!campaign || preparing} onLeftOpenChange={on => { if (on) setPreparing(!!prep); else if (correcting || planning) { setCorrecting(null); setPlanning(false); } else setPreparing(false); }}
        leftCarriage={correcting && inspectEvent && reviseEvent ? {
          id: "record", label: "Record", title: "Correct the record", variant: "neutral", defaultWidth: 320, footer: false,
          content: <HistoryEditor key={correcting.id} event={correcting} close={() => setCorrecting(null)} inspectEvent={inspectEvent} reviseEvent={reviseEvent} />
        } : planning && campaign && savePlan ? {
          id: "plan", label: "Campaign plan", title: "Campaign plan", variant: "neutral", defaultWidth: 380, footer: false,
          content: <CampaignPlan key={campaign.id} open={campaign} save={savePlan} onSaved={refresh} />
        } : prep ? {
          id: "prepare", label: "Prepare", title: "Prepare", variant: "prepare", defaultWidth: 336,
          render: carriage => <PrepareCarriage initial={prep} selected={cast} controls={prepControls} onReveal={ref => visits.open(ref.objectId)} onLens={setLens}
            onEnterStage={() => router.push(`/session/${prep.session.id}`)} onAddPlanned={prepareSession} onCollapse={carriage.onCollapse} carriage={carriage} />
        } : undefined}
        navigation={() => <WorkspaceNavigation active={navigation?.destination ?? "narrative"} expanded={navigation?.destination}
          onNavigate={(destination, trigger) => {
            if (destination === "desk") router.push(desk ? `/c/${desk.compositionId}` : "/");
            else if (destination === "library") router.push("/?library=");
            else if (destination === "narrative") setNavigation(null);
            else setNavigation(was => was?.destination === destination ? null : { destination, trigger });
          }} />}
        chrome={() => <WorkspaceTopbar
          identity={<div className={deskStyles.identity}><span className={deskStyles.wordmark}>Relic <small>V2</small></span></div>}
          context={<WorldBar workspace={workspace} active={desk?.compositionId ?? workspace.compositions[0]!.compositionId}
            surface={prep ? { kind: "session", title: `Session ${prep.session.number}`, phase: sessionPhase(prep.session.state) } : { kind: "narrative", worldName: workspace.name }} navigationRequest={navigation} onNavigationClose={() => setNavigation(null)} />}
          search={<form className={deskStyles.finder} onSubmit={event => { event.preventDefault(); router.push(`/?library=${encodeURIComponent(query.trim())}`); }}>
            <SearchField value={query} onChange={setQuery} open={searching} onOpenChange={setSearching} triggerLabel="Search this world" placeholder="Search this world" panelLabel="Search this world" shortcut="⌘K">
              <p className={styles.searchNote}>Press Enter to search the world in the Library.</p>
            </SearchField>
          </form>}
          actions={<ProfileControl label="GM" />} />}>
        {prep ? <PrepLensBar sessionId={prep.session.id} sessionNumber={prep.session.number} on="story" view={["scene", "scenes"]} count={lens?.scenes?.size ?? 0} lit={lensOn} onLit={setLensOn} /> : null}
        <StoryCanvas tonight={prep && lensOn && lens?.scenes?.size ? lens.scenes : undefined} plan={campaign && savePlan ? { open: planning && !correcting, toggle: () => { setCorrecting(null); setPlanning(on => !!correcting || !on); } } : undefined} open={open} world={world} focus={focus} viewKey={world && !prep ? workspace.worldId : undefined} preparing={tonights} onAttend={setAbout} onAsk={world ? talk : undefined}
          onPrepare={prepareScene} onPrepareSession={prepareSession} onOpenEntity={visits.open} onCorrect={inspectEvent && reviseEvent ? correct : undefined} message={message}
          sketch={offered ? { id: offered.id, plan: offered.plan, busy: working || refreshing || !waiting, onBuild: () => void build(offered), onChange: () => talk("Change the plan: "), onDrop: () => void answer("skip", offered.id) } : undefined}
          show={added?.ids}
          built={taken ? { ids: taken.ids, changed: taken.changed, busy: working || refreshing, onUndo: () => void takeBack(taken.task), onAgain: () => void takeBack(taken.task, () => talk("Try it another way: ")), onKeep: () => { setAdded(null); setBuilding(null); } } : undefined} />
      </WorkspaceShell>
    </div>
  );
}
