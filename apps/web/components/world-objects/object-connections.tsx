"use client";

import { useContext, useState } from "react";
import type { DeskCard, Link } from "@/lib/world/model";
import { endedPhrase } from "@/lib/desk/tie-projection";
import type { DeskStore } from "@/components/desk/use-desk";
import type { EntitySession } from "@/components/entities/entity-session";
import { TruthMark } from "@/components/desk/truth";
import { Glyph } from "@/components/ui/glyph";
import { BoardTiesContext } from "./board-ties";
import { ObjectGlyph } from "./object-parts";
import { RelationshipComposer } from "./relationship-composer";
import { relationshipGroup, relationshipPhrase } from "./relationship-types";
import styles from "./object-detail.module.css";

type Card = Pick<DeskCard, "objectId" | "claims" | "links" | "representation" | "former"> & Partial<Pick<DeskCard, "body">>;
type Store = Pick<DeskStore, "assert" | "findObjects" | "search" | "retract"> & Partial<Pick<EntitySession, "endRelationship">>;

/** Focus relationship block. Rows are semantic claims; canvas placement is never edited here. */
export function ObjectConnections({ card, store, onFollow, mode = "all", readOnly = false }: { card: Card; store: Store; onFollow: (link: Link) => void; mode?: "all" | "relationships" | "sources"; readOnly?: boolean }) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Link | null>(null);
  const [ending, setEnding] = useState<string | null>(null);
  const [when, setWhen] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const board = useContext(BoardTiesContext);
  const isSource = (link: Link) => link.other.kind === "source";
  const sources = card.links.filter(isSource);
  const connections = card.links.filter(link => !isSource(link));
  const visible = mode === "sources" ? sources : connections;
  const former = (card.former ?? []).filter(link => mode === "sources" ? isSource(link) : !isSource(link));
  const versionOf = (link: Link) => card.claims.find(claim => claim.id === link.claimId)?.version;

  const remove = async (link: Link) => {
    if (readOnly || busy) return;
    setBusy(link.claimId); setError("");
    const ok = await store.retract(card.objectId, link.claimId, versionOf(link));
    setBusy(null);
    if (!ok) setError("Could not remove this relationship. It may have changed; review it again.");
  };
  const end = async (link: Link, ended: { label: string | null } | null) => {
    if (readOnly || busy || !store.endRelationship) return;
    setBusy(link.claimId); setError("");
    const problem = await store.endRelationship(link.claimId, ended ? versionOf(link) : undefined, ended);
    setBusy(null);
    if (problem) setError(problem); else setEnding(null);
  };

  const row = (link: Link) => {
    const phrase = relationshipPhrase(link.claimKind, link.direction);
    const context = card.claims.find(claim => claim.id === link.claimId) ?? link;
    const anchored = context.story !== undefined && context.story.order !== null;
    const correctable = link.direction === "out" && link.truthState !== "ink" && !anchored;
    return <div className={styles.connectionRow} key={`${link.relationshipId ?? link.claimId}-${link.direction}`} data-relationship-id={link.relationshipId ?? undefined}>
      <button type="button" className={styles.connectionLink} onClick={() => onFollow(link)}><span className={styles.visuallyHidden}>Follow </span><Face link={link}/><strong>{link.other.label}</strong><small>{phrase}{link.truthState === "ink" ? null : <TruthMark state={link.truthState}/>}</small></button>
      {board?.canShow(link) ? <button type="button" className={styles.connectionShow} onClick={() => board.show(link)} aria-label={`Show on Board: ${phrase} ${link.other.label}`}><Glyph name="canvas" size={14}/>Show on Board</button> : null}
      {context.provenance ? <details className={styles.relationshipContext}><summary>Context</summary><p>{context.provenance.authoredBy === "gm" ? "Recorded by you" : `Recorded by ${context.provenance.authoredBy}`} · {context.provenance.kind.replace(/_/g, " ")}</p><p>Story time: {context.story?.label || "Not placed in story time"}</p>{context.settled ? <p>{link.truthState === "ink" ? "Established" : "Reviewed"} by {context.settled.by === "gm" ? "you" : context.settled.by}</p> : <p>Pending interpretation · not established truth</p>}{link.direction === "out" && !correctable ? <p>{anchored ? "Placed in story time, so its wording changes in review." : "Established, so its wording changes in review."}</p> : null}</details> : null}
      {!readOnly && ending !== link.claimId ? <span className={styles.connectionActions}>
        {correctable ? <button type="button" className={styles.connectionAction} onClick={() => { setEditing(link); setAdding(false); }} aria-label={`Edit relationship to ${link.other.label}`}>Edit</button> : null}
        {store.endRelationship ? <button type="button" className={styles.connectionAction} title="It was true, and stopped being true" onClick={() => { setWhen(board?.position ?? ""); setEnding(link.claimId); setError(""); }} aria-label={`End relationship to ${link.other.label}`}>End</button> : null}
        {correctable ? <button type="button" className={styles.connectionAction} title="It was never true" onClick={() => void remove(link)} disabled={busy === link.claimId} aria-label={`Remove relationship to ${link.other.label}`}>{busy === link.claimId ? "Removing…" : "Remove"}</button> : null}
      </span> : null}
      {ending === link.claimId ? <form className={styles.endForm} aria-label={`End relationship to ${link.other.label}`} onSubmit={event => { event.preventDefault(); void end(link, { label: when.trim() || null }); }}
        onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setEnding(null); } }}>
        <label>When did it end?<input autoFocus value={when} maxLength={200} placeholder="After the harbour fire" onFocus={event => { event.currentTarget.select(); event.currentTarget.form?.scrollIntoView({ block: "nearest" }); }} onChange={event => setWhen(event.target.value)}/></label>
        <div className={styles.localActions}><button type="submit" className={styles.strongAction} disabled={busy === link.claimId}>{busy === link.claimId ? "Saving…" : "End relationship"}</button><button type="button" className={styles.quietAction} onClick={() => setEnding(null)}>Cancel</button></div>
        <p className={styles.composerHint}>It stays in the history as something that was true.</p>
      </form> : null}
    </div>;
  };
  const rows = (links: readonly Link[]) => <div className={styles.connections}>{[...new Set(links.map(link => relationshipGroup(link.claimKind)))].map(group => <div key={group} className={styles.connectionGroup}>
    {links.filter(link => relationshipGroup(link.claimKind) === group).length > 1 ? <h3 className={styles.connectionGroupTitle}>{group}</h3> : null}
    {links.filter(link => relationshipGroup(link.claimKind) === group).map(row)}
  </div>)}</div>;
  return <>
    <section className={styles.section} aria-label={mode === "sources" ? "Sources and evidence" : "Connections"}>
      <div className={styles.sectionHead}>{!adding && !editing && !readOnly ? <button type="button" className={styles.editAction} onClick={() => setAdding(true)}>{mode === "sources" ? "Link a source" : "Add connection"}</button> : null}</div>
      {visible.length ? rows(visible) : <p className={styles.empty}>{mode === "sources" ? "Link the material behind this object." : "Connect this object to its people, places, and story."}</p>}
      {adding ? <RelationshipComposer card={card} store={store} kinds={mode === "sources" ? ["source"] : undefined} onCancel={() => setAdding(false)} onSaved={() => setAdding(false)}/> : null}
      {editing ? <RelationshipComposer card={card} store={store} existing={editing} kinds={mode === "sources" ? ["source"] : undefined} onCancel={() => setEditing(null)} onSaved={() => setEditing(null)}/> : null}
      {error ? <p role="alert" className={styles.error}>{error}</p> : null}
      {former.length ? <FormerConnections links={former} onFollow={onFollow} busy={busy} onResume={!readOnly && store.endRelationship ? link => void end(link, null) : undefined}/> : null}
    </section>
    {mode === "all" && sources.length ? <section className={styles.section} aria-label="Sources and evidence"><div className={styles.sectionHead}><h2 className={styles.sectionTitle}>Sources & evidence</h2></div>{rows(sources)}<p className={styles.sectionNote}>A source is evidence, not established story truth.</p></section> : null}
  </>;
}

/** Who or what is at the other end: its picture when it has one. */
function Face({ link }: { link: Link }) {
  return <span className={styles.connectionFace} aria-hidden="true">{link.other.image
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={link.other.image} alt="" loading="lazy" draggable={false}/> : <ObjectGlyph family={link.other.kind ?? "fragment"}/>}</span>;
}

/** What was true and stopped (Figma Relationship Row 50:191, Status=Ended). */
export function FormerConnections({ links, onFollow, onResume, busy = null }: { links: readonly Link[]; onFollow: (link: Link) => void; onResume?: (link: Link) => void; busy?: string | null }) {
  return <div className={styles.connectionGroup}>
    <h3 className={styles.connectionGroupTitle}>Ended</h3>
    {links.map(link => <div className={styles.connectionRow} data-ended key={`${link.claimId}-${link.direction}`}>
      <button type="button" className={styles.connectionLink} onClick={() => onFollow(link)}><span className={styles.visuallyHidden}>Follow </span><Face link={link}/><strong>{link.other.label}</strong><small>{relationshipPhrase(link.claimKind, link.direction)} · {endedPhrase(link)}</small></button>
      {onResume ? <button type="button" className={styles.connectionAction} disabled={busy === link.claimId} title="Take the ending back" onClick={() => onResume(link)} aria-label={`Still true: ${relationshipPhrase(link.claimKind, link.direction)} ${link.other.label}`}>Still true</button> : null}
    </div>)}
  </div>;
}
