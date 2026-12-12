"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { ProfileControl, WorkspaceTopbar } from "@/components/canvas/canvas-controls";
import { WorldBar, type WorldNavigationRequest } from "@/components/desk/world-bar";
import { SearchField } from "@/components/ui/search-field";
import { WorkspaceNavigation } from "@/components/workspace/workspace-navigation";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { carryPossibility, type Saga, type TemporalView } from "@/lib/narrative/model";
import type { Workspace } from "@/lib/world/model";
import deskStyles from "@/components/desk/desk.module.css";
import { ThreadEditor, type Planning } from "./thread-editor";
import { ChronicleView } from "./chronicle-view";
import { TemporalViewSwitcher } from "./narrative-chrome";
import { RipplesView } from "./ripples-view";
import { WeaveView } from "./weave-view";
import styles from "./narrative.module.css";

/**
 * The Narrative destination (D26): one world's story, read three ways.
 * Chronicle remembers, the Weave composes, Ripples imagines. The Temporal View
 * Switcher is the only way between them, and the rail marks Narrative as
 * Current whichever is showing (D28).
 */
export function NarrativeSurface({ saga: initialSaga, workspace, initialView = "chronicle", onViewChange, planning }: {
  saga: Saga;
  planning?: Planning;
  workspace: Workspace;
  initialView?: TemporalView;
  /** Lets a route keep the view in its URL. */
  onViewChange?: (view: TemporalView) => void;
}) {
  const router = useRouter();
  // Live worlds persist the branch before switching views. Stories use a local preview.
  const [planError, setPlanError] = useState("");
  const [saga, setSaga] = useState(initialSaga);
  const [view, setView] = useState<TemporalView>(initialView);
  const [navigation, setNavigation] = useState<WorldNavigationRequest | null>(null);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const desk = workspace.compositions.find(composition => composition.kind === "desk");
  const changeView = (next: TemporalView) => {
    setView(next);
    if (planning) window.history.replaceState(null, "", "/narrative?view=" + next);
    onViewChange?.(next);
  };
  async function carry(id: string) {
    if (planning) {
      const [threadId, branchId] = id.split("/");
      const thread = planning.threads.find(t => t.id === threadId);
      if (!thread) return;
      const branches = thread.plan.branches.map(b => b.id === branchId ? {...b, carried:true} : b);
      const ok = await planning.save(thread.id, thread.revision, {...thread.plan, branches}).catch(() => false);
      if (!ok) { setPlanError("Couldn’t save this plan. Reload and try again."); return; }
      router.replace("/narrative?view=weave");
    }
    setSaga(current => carryPossibility(current,id));
    changeView("weave");
  }

  return <div className={deskStyles.liveShell}>
    <WorkspaceShell ariaLabel="Relic narrative" minCenterWidth={720}
      navigation={() => <WorkspaceNavigation active={navigation?.destination ?? "narrative"} expanded={navigation?.destination}
        onNavigate={(destination, trigger) => {
          if (destination === "desk") router.push(desk ? `/c/${desk.compositionId}` : "/");
          else if (destination === "library") router.push("/?library=");
          else if (destination === "narrative") { setNavigation(null); changeView("chronicle"); }
          else setNavigation(current => current?.destination === destination ? null : { destination, trigger });
        }} />}
      chrome={() => <WorkspaceTopbar
        identity={<div className={deskStyles.identity}><span className={deskStyles.wordmark}>Relic <small>V2</small></span></div>}
        context={<WorldBar workspace={workspace} active={desk?.compositionId ?? workspace.compositions[0]!.compositionId}
          surface={{ kind: "narrative", worldName: saga.source === "sample" ? saga.worldName : workspace.name }}
          navigationRequest={navigation} onNavigationClose={() => setNavigation(null)} />}
        search={<form className={deskStyles.finder} onSubmit={event => { event.preventDefault(); router.push(`/?library=${encodeURIComponent(query.trim())}`); }}>
          <SearchField value={query} onChange={setQuery} open={searchOpen} onOpenChange={setSearchOpen}
            triggerLabel="Search this world" placeholder="Search this world" panelLabel="Search this world" shortcut="⌘K">
            <p className={styles.controlsNote} style={{ padding: "12px 16px" }}>Press Enter to search the world in the Library.</p>
          </SearchField>
        </form>}
        actions={<ProfileControl label="GM" />}
      />}>
      <div className={styles.stage} data-temporal-view={view}>
        {!saga.beats.length && !(view === "ripples" && saga.possibilities.length) ? <div className={styles.emptyStory}>
          <h2>{view === "chronicle" ? "No story events yet" : "Plan a consequence"}</h2>
          <p>Open Threads below to create a thread, add a ripple and plan it in the Weave.</p>
          <p>Capture what happens on Stage, then accept events in Settlement to add them to the Chronicle.</p>
          {workspace.sessions.filter(s => s.state === "played").slice(0, 1).map(s =>
            <a key={s.sessionId} href={`/settlement?session=${s.sessionId}`}>Review {s.title}</a>)}
          <a href="/">Back to Desk</a>
        </div> : view === "chronicle" ? <ChronicleView saga={saga} onOpenInWeave={() => changeView("weave")} />
          : view === "weave" ? <WeaveView saga={saga} />
          : <RipplesView saga={saga} onCarry={carry} />}
        {saga.source === "sample" ? <p className={styles.sampleNote}><strong>Sample saga.</strong> This world has no Threads with placed Events yet, so Narrative shows {saga.worldName}, the reference saga. Place Events on Threads to see your own.</p> : null}
        {planError && <p role="alert" className={styles.sampleNote}>{planError}</p>}
        <TemporalViewSwitcher view={view} onViewChange={changeView}>
          {planning && <ThreadEditor planning={planning} />}
        </TemporalViewSwitcher>
      </div>
    </WorkspaceShell>
  </div>;
}
