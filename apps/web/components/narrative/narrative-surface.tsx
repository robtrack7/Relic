"use client";

import {useStoryCarriage} from "@/components/librarian/story-carriage";
import { useRouter } from "next/navigation";
import {useEffect, useState } from "react";

import { ProfileControl, WorkspaceTopbar } from "@/components/canvas/canvas-controls";
import { WorldBar, type WorldNavigationRequest } from "@/components/desk/world-bar";
import { SearchField } from "@/components/ui/search-field";
import { WorkspaceNavigation } from "@/components/workspace/workspace-navigation";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { carryPossibility, type Saga, type TemporalView } from "@/lib/narrative/model";
import type { Workspace } from "@/lib/world/model";
import deskStyles from "@/components/desk/desk.module.css";
import {StoryEditor,type StoryTool} from "./story-editor";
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
  useEffect(()=>setSaga(initialSaga),[initialSaga]);
  const [open,setOpen]=useState(Boolean(planning?.source));
  const [tool,setTool]=useState<StoryTool>(planning?.source?.includes("/")?"Threads":planning?.source?"Compose":"Select");
  const [selected,setSelected]=useState(planning?.source??"");
  const item=planning?.items?.find(i=>i.id===selected);
  const pick=(id:string)=>{
    if(!planning?.items)return;
    setSelected(id);
    setTool(t=>t==="Connect"?"Connect":"Compose");
    setOpen(true);
  };
  const choose=(next:StoryTool)=>{
    if(next==="Create")setSelected("");
    setTool(next);
    setOpen(true);
  };
  const [view, setView] = useState<TemporalView>(initialView);
  const [navigation, setNavigation] = useState<WorldNavigationRequest | null>(null);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const desk = workspace.compositions.find(composition => composition.kind === "desk");
  const [thread,setThread]=useState(planning?.source?.includes("/")?planning.source.split("/")[0]!:"");
  const focus=tool==="Threads"?thread:selected;
  const label=tool==="Threads"?planning?.threads.find(t=>t.id===focus)?.name:
    item?.title??saga.beats.find(b=>b.id===focus)?.title;
  const librarian=useStoryCarriage(workspace,{view,id:focus||undefined},label);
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
      rightCarriage={planning?librarian:undefined}
      leftOpen={open} onLeftOpenChange={setOpen}
      leftCarriage={planning?{id:"story",label:"Story",title:tool==="Threads"?"Threads":tool+" story",variant:"neutral",
        defaultWidth:320,footer:false,content:tool==="Threads"?<ThreadEditor planning={{...planning,source:thread?thread+"/":undefined}} onPick={setThread}/>:
        <StoryEditor key={(item?.id??"new")+":"+item?.revision+":"+(tool==="Select")} planning={planning} tool={tool} selected={selected} pick={pick} saga={saga}/>} : undefined}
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
      <div className={styles.stage} data-story-open={open||undefined} data-temporal-view={view}>
        {!saga.beats.length && !(view === "ripples" && saga.possibilities.length) ? <div className={styles.emptyStory}>
          <h2>{view === "chronicle" ? "No story events yet" : "Plan a consequence"}</h2>
          <p>Choose Create for an arc, beat or event. Open Threads to explore possible consequences.</p>
          <p>Capture what happens on Stage, then accept events in Settlement to add them to the Chronicle.</p>
          {workspace.sessions.filter(s => s.state === "played").slice(0, 1).map(s =>
            <a key={s.sessionId} href={`/settlement?session=${s.sessionId}`}>Review {s.title}</a>)}
          <a href="/">Back to Desk</a>
        </div> : view === "chronicle" ? <ChronicleView onPick={pick} saga={saga} onOpenInWeave={() => changeView("weave")} />
          : view === "weave" ? <WeaveView onPick={pick} saga={saga} />
          : <RipplesView saga={saga} onCarry={carry} />}
        {saga.source === "sample" ? <p className={styles.sampleNote}><strong>Sample saga.</strong> This world has no Threads with placed Events yet, so Narrative shows {saga.worldName}, the reference saga. Place Events on Threads to see your own.</p> : null}
        {planError && <p role="alert" className={styles.sampleNote}>{planError}</p>}
        {planning?<div className={styles.storyTools} role="group" aria-label="Story tools">
          {(["Select","Create","Compose","Connect","Threads"] as const).map(name=><button type="button" key={name} aria-pressed={open&&name===tool} onClick={()=>choose(name)}>{name}</button>)}
        </div>:null}
        <TemporalViewSwitcher view={view} onViewChange={changeView} />
      </div>
    </WorkspaceShell>
  </div>;
}
