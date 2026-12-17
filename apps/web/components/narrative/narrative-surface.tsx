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
import { DeskContextMenu, type DeskMenuGroup } from "@/components/desk/desk-context-menu";
import { QuickAdd, type NarrativeTarget, type QuickAddRequest, type QuickKind } from "./quick-add";
import styles from "./narrative.module.css";

/**
 * The Narrative destination (D26): one world's story, read three ways.
 * Chronicle remembers, the Weave composes, Ripples imagines. The Temporal View
 * Switcher is the only way between them, and the rail marks Narrative as
 * Current whichever is showing (D28).
 */
const pointOf=(el:HTMLElement)=>{const r=el.getBoundingClientRect();return {x:r.left,y:r.bottom+6};};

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
  const [tool,setTool]=useState<StoryTool>(planning?.source?.includes("/")?"Threads":"Story");
  const [selected,setSelected]=useState(planning?.source??"");
  const item=planning?.items?.find(i=>i.id===selected);
  // Selecting reads a beat in place; the Story panel opens only to edit.
  const pick=(id:string)=>{ if(planning?.items)setSelected(id); };
  const edit=(id:string)=>{
    if(!planning?.items)return;
    setSelected(id);
    setTool("Story");
    setOpen(true);
  };
  const editable=(id:string)=>Boolean(planning?.items?.some(i=>i.id===id)||planning?.events.some(e=>e.id===id));
  const [menu,setMenu]=useState<{point:{x:number;y:number};target:NarrativeTarget}|null>(null);
  const [quick,setQuick]=useState<QuickAddRequest|null>(null);
  const add=(kind:QuickKind,point:{x:number;y:number},extra:Partial<QuickAddRequest>={})=>{setMenu(null);setQuick({kind,point,...extra});};
  const choose=(next:StoryTool)=>{ setTool(next); setOpen(true); };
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
  const openThreads=(id:string)=>{ setThread(id); setTool("Threads"); setOpen(true); };
  const archive=async(id:string)=>{
    const item=planning?.items?.find(i=>i.id===id);
    if(!item||!planning?.saveStory)return;
    const saved=await planning.saveStory({...item,retire:true,participants:(item.metadata.participants??[]) as string[],follows:(item.metadata.follows??[]) as string[]}).catch(()=>null);
    if(!saved)setPlanError("Couldn’t archive this. Unlink anything that follows it, then try again.");
    else if(selected===id)setSelected("");
  };
  function menuGroups({point,target}:{point:{x:number;y:number};target:NarrativeTarget}):DeskMenuGroup[]{
    const threadName=(id?:string)=>planning?.threads.find(t=>t.id===id)?.name;
    const create=(extra:Partial<QuickAddRequest>={}):DeskMenuGroup=>({label:"Create",actions:[
      {label:extra.threadId?`New beat on ${threadName(extra.threadId)}`:"New story beat",onSelect:()=>add("beat",point,extra)},
      {label:"New planned event",onSelect:()=>add("event",point,extra)},
      {label:"New thread",onSelect:()=>add("thread",point)},
      {label:"New arc",onSelect:()=>add("arc",point)},
      {label:"New NPC",onSelect:()=>add("npc",point)}]});
    if(target.kind==="space")return view==="ripples"
      ?[{actions:[{label:"New consequence",onSelect:()=>add("ripple",point,{from:"now"})}]},create()]
      :[create({order:target.order,threadId:target.threadId})];
    if(target.kind==="thread"){
      const name=threadName(target.id);
      if(!name)return [create()];
      return [{label:name,actions:[
        {label:"Add a beat",onSelect:()=>add("beat",point,{threadId:target.id,order:target.order})},
        {label:"Add a consequence",onSelect:()=>add("ripple",point,{threadId:target.id,from:"now"})},
        {label:"Plan this thread…",onSelect:()=>openThreads(target.id)}]},create()];
    }
    if(target.kind==="pressure")return [{label:threadName(target.id),actions:[
      {label:"Add a consequence",onSelect:()=>add("ripple",point,{threadId:target.id,from:"now"})},
      {label:"Plan this thread…",onSelect:()=>openThreads(target.id)}]}];
    if(target.kind==="possibility"){
      const [threadId]=target.id.split("/");
      if(!target.id.includes("/")||!planning?.threads.some(t=>t.id===threadId))return [{actions:[{label:"Carry into the Weave",onSelect:()=>void carry(target.id)}]}];
      return [{label:"Consequence",actions:[
        {label:"Carry into the Weave",onSelect:()=>void carry(target.id)},
        {label:"Add what follows",onSelect:()=>add("ripple",point,{from:target.id,threadId})},
        {label:"Plan this thread…",onSelect:()=>openThreads(threadId!)}]}];
    }
    const beat=saga.beats.find(b=>b.id===target.id);
    const item=planning?.items?.find(i=>i.id===target.id);
    const recorded=planning?.events.some(e=>e.id===target.id);
    const nextOrder=Math.max(saga.now.order,beat?.order??saga.now.order)+1;
    const firstThread=beat?.threadIds.find(id=>planning?.threads.some(t=>t.id===id));
    return [{label:beat?.title,actions:[
      ...(item||recorded?[{label:recorded?"Revise this record…":"Edit details…",onSelect:()=>edit(target.id)}]:[]),
      ...(item?[{label:"Add an NPC to this beat",onSelect:()=>add("npc",point,{joinItem:target.id})}]:[]),
      {label:"Add a beat after",onSelect:()=>add("beat",point,{order:nextOrder,threadId:firstThread})},
      {label:view==="weave"?"Show in the Chronicle":"Show in the Weave",onSelect:()=>changeView(view==="weave"?"chronicle":"weave")}]},
      ...(item&&item.state!=="retired"?[{actions:[{label:"Archive",destructive:true,onSelect:()=>void archive(target.id)}]}]:[])];
  }
  const empty=!saga.beats.length && !saga.threads.length && !(view === "ripples" && saga.possibilities.length);
  const onMenu=planning?(point:{x:number;y:number},target:NarrativeTarget)=>{setQuick(null);setMenu({point,target});}:undefined;
  const newMenu=(trigger:HTMLElement)=>{const r=trigger.getBoundingClientRect();onMenu?.({x:r.left,y:r.top-8},{kind:"space"});};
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
      leftCarriage={planning?{id:"story",label:"Story",title:tool==="Threads"?"Threads":"Story",variant:"neutral",
        defaultWidth:320,footer:false,content:tool==="Threads"?<ThreadEditor planning={{...planning,source:thread?thread+"/":undefined}} onPick={setThread}/>:
        <StoryEditor planning={planning} selected={selected} open={id=>setSelected(id)} onBack={()=>setSelected("")} saga={saga}/>} : undefined}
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
        {empty ? <div className={styles.emptyStory} onContextMenu={onMenu ? e => { e.preventDefault(); onMenu({ x: e.clientX, y: e.clientY }, { kind: "space" }); } : undefined}>
          <h2>{view === "chronicle" ? "Nothing has happened yet" : view === "weave" ? "Start a thread" : "Nothing is pressing yet"}</h2>
          <p>{view === "chronicle" ? "Settled events from play appear here. Plan what comes next, or review a played session." : "A thread carries an open question through the story. Beats sit on threads; NPCs take part in them."}</p>
          {planning ? <div className={styles.emptyActions}>
            <button type="button" data-primary onClick={e => add("thread", pointOf(e.currentTarget))}>New thread</button>
            <button type="button" onClick={e => add("beat", pointOf(e.currentTarget))}>New story beat</button>
            <button type="button" onClick={e => add("npc", pointOf(e.currentTarget))}>New NPC</button>
          </div> : null}
          {workspace.sessions.filter(s => s.state === "played").slice(0, 1).map(s =>
            <a key={s.sessionId} href={`/settlement?session=${s.sessionId}`}>Review {s.title}</a>)}
        </div> : view === "chronicle" ? <ChronicleView onPick={pick} onEdit={planning ? edit : undefined} editable={editable} onMenu={onMenu} saga={saga} onOpenInWeave={() => changeView("weave")} />
          : view === "weave" ? <WeaveView onPick={pick} onEdit={planning ? edit : undefined} editable={editable} onMenu={onMenu} onCreate={planning ? (point, at) => add("beat", point, at) : undefined} saga={saga} />
          : <RipplesView saga={saga} onCarry={carry} onMenu={onMenu} onAddFrom={planning?(id,point)=>{const [threadId]=id.split("/");if(id.includes("/")&&planning.threads.some(t=>t.id===threadId))add("ripple",point,{from:id,threadId});}:undefined} />}
        {saga.source === "sample" ? <p className={styles.sampleNote}><strong>Sample saga.</strong> This world has no Threads with placed Events yet, so Narrative shows {saga.worldName}, the reference saga. Place Events on Threads to see your own.</p> : null}
        {planError && <p role="alert" className={styles.sampleNote}>{planError}</p>}
        {planning?<div className={styles.storyTools} role="group" aria-label="Story tools">
          <button type="button" aria-haspopup="menu" aria-expanded={menu?.target.kind==="space"&&!menu.target.order&&!menu.target.threadId||undefined} onClick={e=>newMenu(e.currentTarget)}>
            <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M8 3v10M3 8h10"/></svg>New
          </button>
          <button type="button" aria-pressed={open&&tool!=="Threads"} onClick={()=>{if(open&&tool!=="Threads")setOpen(false);else choose("Story");}}>Story</button>
          <button type="button" aria-pressed={open&&tool==="Threads"} onClick={()=>{if(open&&tool==="Threads")setOpen(false);else choose("Threads");}}>Threads</button>
        </div>:null}
        {menu&&planning?<DeskContextMenu point={menu.point} label="Story actions" groups={menuGroups(menu)} onClose={()=>setMenu(null)}/>:null}
        {quick&&planning?<QuickAdd key={quick.kind+quick.point.x+quick.point.y} request={quick} saga={saga} planning={planning} onEdit={edit} onClose={()=>setQuick(null)}/>:null}
        <TemporalViewSwitcher view={view} onViewChange={changeView} />
      </div>
    </WorkspaceShell>
  </div>;
}
