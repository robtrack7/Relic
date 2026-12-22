"use client";
import {useStoryCarriage} from "@/components/librarian/story-carriage";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { ProfileControl, WorkspaceTopbar } from "@/components/canvas/canvas-controls";
import { WorldBar, type WorldNavigationRequest } from "@/components/desk/world-bar";
import { Button } from "@/components/ui/control";
import { SearchField } from "@/components/ui/search-field";
import { WorkspaceNavigation } from "@/components/workspace/workspace-navigation";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import type { Saga } from "@/lib/narrative/model";
import { applySettlement, reviewProgress, settlementDiff, type ChangeDecision, type ChangeSet, type Decisions } from "@/lib/narrative/settlement";
import type { Workspace } from "@/lib/world/model";
import deskStyles from "@/components/desk/desk.module.css";
import { ChangeSetView, Glyph } from "./change-set";
import { SettlementPreview } from "./settlement-preview";
import styles from "./settlement.module.css";

/**
 * Session Settlement (REV-002; Figma 210:2530): the Session's story on the
 * left, what happened and what it changes in the middle, and the Weave after
 * settling on the right (D31). Review answers last for the visit; settling
 * is a preview of the write until Settlement persistence exists.
 */
export function SettlementSurface({ before, changes, workspace, sample = false, initialDecisions = {} }: {
  before: Saga;
  changes: ChangeSet;
  workspace: Workspace;
  /** The reference change set stands in for one this world has not gathered. */
  sample?: boolean;
  initialDecisions?: Decisions;
}) {
  const router = useRouter();
  const [decisions, setDecisions] = useState<Decisions>(initialDecisions);
  const [settled, setSettled] = useState(false);
  const desk = workspace.compositions.find(composition => composition.kind === "desk");
  const session = changes.session;

  const after = useMemo(() => applySettlement(before, changes, decisions, "preview"), [before, changes, decisions]);
  const diff = useMemo(() => settlementDiff(before, after, changes, decisions, "preview"), [before, after, changes, decisions]);
  const progress = reviewProgress(changes, decisions);
  const decide = (id: string, decision: ChangeDecision | null) => setDecisions(current => {
    const next = { ...current };
    if (decision) next[id] = decision; else delete next[id];
    return next;
  });
  const nextSession = workspace.sessions.find(candidate => candidate.state === "planned" || candidate.state === "ready");

  const carriageBody = <div className={styles.carriageBody}>
    <section>
      <h3>The session, as told</h3>
      {changes.story.map(paragraph => <p key={paragraph} className={styles.told}>{paragraph}</p>)}
    </section>
    <section>
      <h3>To review</h3>
      <dl className={styles.stats}>
        <div><dt>Events</dt><dd>{progress.events}</dd></div>
        <div><dt>world changes</dt><dd>{progress.world}</dd></div>
        <div><dt>plans to reconcile</dt><dd>{progress.weave}</dd></div>
      </dl>
      <p className={styles.meta} role="status">{progress.reviewed} of {progress.total} reviewed. Unreviewed items stay Pending; they never become history on their own.</p>
    </section>
    <section>
      <h3>Evidence</h3>
      <ul className={styles.evidence}>{changes.evidence.map(item => <li key={item}>{item}</li>)}</ul>
    </section>
  </div>;

  const carriageActions = settled
    ? <div className={styles.settleBlock}>
      <p className={styles.meta} role="status"><strong>Session {session.number} is settled.</strong> Now is {changes.now.label}.{sample ? " This is the sample Session: nothing was written." : ""}</p>
      <div className={styles.settleButtons}>
        <Button variant="primary" onClick={() => router.push("/narrative")}>Open the story</Button>
        <Button variant="quiet" onClick={() => router.push(desk ? `/c/${desk.compositionId}` : "/")}>Desk</Button>
      </div>
    </div>
    : <div className={styles.settleBlock}>
      <p className={styles.meta}>Settling writes the Events into the story’s history, applies the world changes and reconciles the plans ahead. Now moves to {changes.now.label}.</p>
      <div className={styles.settleButtons}>
        <Button variant="primary" onClick={() => setSettled(true)}>Settle Session {session.number}</Button>
        <Button variant="quiet" onClick={() => router.push(desk ? `/c/${desk.compositionId}` : "/")}>Later</Button>
      </div>
    </div>;

  return <SettlementShell workspace={workspace} session={session} carriageBody={carriageBody} carriageActions={carriageActions}>
        <ChangeSetView set={changes} decisions={decisions} onDecide={decide} settled={settled}
          notice={sample ? <p className={styles.sampleNote}><strong>Sample.</strong> No played Session has been gathered in this world yet; this is Ironshore’s Session {session.number}.</p> : null} />
        <SettlementPreview after={after} diff={diff}
          note={!sample && nextSession ? `${nextSession.title} is in preparation. After settling, its prep sees the story as it now stands.` : `Session ${session.number + 1} has no prep yet. After settling, the Weave opens on what lies ahead.`} />
  </SettlementShell>;
}

export function SettlementShell({ workspace, session, carriageBody, carriageActions, children }: {
  workspace: Workspace;
  session: ChangeSet["session"];
  carriageBody: React.ReactNode;
  carriageActions: React.ReactNode;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [navigation, setNavigation] = useState<WorldNavigationRequest | null>(null);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const desk = workspace.compositions.find(composition => composition.kind === "desk");
  const played=workspace.sessions.find(s=>s.number===session.number&&s.state==="played");
  const librarian=useStoryCarriage(workspace,{view:"settlement"},session.title,played?.sessionId);
  return <div className={deskStyles.liveShell}>
    <WorkspaceShell rightCarriage={played?librarian:undefined} ariaLabel="Relic settlement" minCenterWidth={720} defaultLeftOpen
      leftCarriage={{
        id: "settlement", label: "Settlement", title: "Settlement", variant: "settlement", defaultWidth: 336,
        eyebrow: [...new Set([`Session ${session.number}`, session.title, session.ended])].join(" · "),
        icon: <Glyph name="history" size={20} />,
        content: carriageBody, actions: carriageActions, footer: false
      }}
      navigation={() => <WorkspaceNavigation active={navigation?.destination ?? "sessions"} expanded={navigation?.destination}
        onNavigate={(destination, trigger) => {
          if (destination === "desk") router.push(desk ? `/c/${desk.compositionId}` : "/");
          else if (destination === "library") router.push("/?library=");
          else if (destination === "narrative") router.push("/narrative");
          else setNavigation(current => current?.destination === destination ? null : { destination, trigger });
        }} />}
      chrome={() => <WorkspaceTopbar
        identity={<div className={deskStyles.identity}><span className={deskStyles.wordmark}>Relic <small>V2</small></span></div>}
        context={<WorldBar workspace={workspace} active={desk?.compositionId ?? workspace.compositions[0]!.compositionId}
          surface={{ kind: "session", title: `Session ${session.number}`, phase: "settlement" }}
          navigationRequest={navigation} onNavigationClose={() => setNavigation(null)} />}
        search={<form className={deskStyles.finder} onSubmit={event => { event.preventDefault(); router.push(`/?library=${encodeURIComponent(query.trim())}`); }}>
          <SearchField value={query} onChange={setQuery} open={searchOpen} onOpenChange={setSearchOpen}
            triggerLabel="Search this world" placeholder="Search this world" panelLabel="Search this world" shortcut="⌘K">
            <p className={styles.meta} style={{ padding: "12px 16px" }}>Press Enter to search the world in the Library.</p>
          </SearchField>
        </form>}
        actions={<ProfileControl label="GM" />}
      />}>
      <div className={styles.stage}><div className={styles.layout}>
        {children}
      </div>
      </div>
    </WorkspaceShell>
  </div>;
}
