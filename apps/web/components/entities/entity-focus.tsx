"use client";

import { useCallback, useEffect, useId, useRef, useState, type PointerEvent } from "react";
import { richPlainText, type EntityBlock, type EntitySnapshot } from "@/lib/world/entity-document";
import { focusPages, type FocusPageId } from "@/lib/world/entity-composition";
import { claimKindLabel, FAMILY_LABELS, objectFamily, objectInitials, objectMedia } from "@/lib/world/object-presentation";
import { relationshipPhrase } from "@/lib/world/relationship-types";
import { expandedCardView, worldCardView } from "@/lib/world/world-card";
import { Glyph } from "@/components/ui/glyph";
import type { Link } from "@/lib/world/model";
import { legacyMechanicsProfile } from "@/lib/world/mechanics-presentation";
import { ObjectGlyph, ObjectMedia } from "@/components/world-objects/object-parts";
import { MechanicsVitals } from "./mechanics-stat-block";
import { EditableText, EntityDetails, EntityHistory, EntityMechanics, EntityRelationships, EntityState } from "./entity-blocks";
import { Chevron, CloseGlyph, EntityRecovery, EntitySaveStatus, NameEditor } from "./entity-chrome";
import { InkToggle } from "./ink-toggle";
import type { EntitySession } from "./entity-session";
import styles from "./entity-workspace.module.css";

/** With "Open in Focus" chosen, Focus follows the selection until the GM pins it. */
export type FocusFollowing = Readonly<{ pinned: boolean; paused: boolean; onPin: (pinned: boolean) => void }>;

export function EntityFocus({ entity, session, page = "overview", onPageChange, onBuilder, onClose, onFollow, onBack, canBack = false, onForward, canForward = false, builderEntityId, origin = "Desk", asOf, follow, onShowOnDesk }: {
  entity: EntitySnapshot; session: EntitySession; page?: FocusPageId; onPageChange: (page: FocusPageId) => void;
  onBuilder: () => void; onClose: () => void; onFollow: (id: string) => void; onBack?: () => void; canBack?: boolean; onForward?: () => void; canForward?: boolean; builderEntityId?: string | null;
  /** Where this was opened from, so the GM knows what closing returns to. */
  origin?: string;
  /** "Now · after Session 11": the story position this is read at. */
  asOf?: string;
  follow?: FocusFollowing;
  /** Offered where Focus is open somewhere other than the Desk. */
  onShowOnDesk?: () => void;
}) {
  const [activeEdits, setActiveEdits] = useState<ReadonlySet<string>>(() => new Set());
  const editingChanged = useCallback((id: string, editing: boolean) => setActiveEdits(current => {
    if (current.has(id) === editing) return current;
    const next = new Set(current); if (editing) next.add(id); else next.delete(id); return next;
  }), []);
  const pages = [...focusPages(entity)];
  if (!pages.some(item => item.id === "notes") && entity.document.blocks.some(block => block.kind === "text" && block.role === "notes" && activeEdits.has(block.id))) pages.push({ id: "notes", label: "Notes" });
  const selected = pages.some(item => item.id === page) ? page : "overview";
  const family = objectFamily(entity);
  const scope = useId(); const tabRefs = useRef(new Map<string, HTMLButtonElement>());
  const scroll = useRef<HTMLDivElement>(null);
  const scrollPositions = useRef(new Map<string, number>());
  const currentPage = useRef(selected);
  useEffect(() => {
    const node = scroll.current;
    if (node) node.scrollTop = scrollPositions.current.get(selected) ?? 0;
    currentPage.current = selected;
  }, [selected]);
  const gesture = useRef<{ x: number; y: number } | null>(null);
  const startSwipe = (event: PointerEvent) => { if (event.pointerType !== "touch" || (event.target as Element).closest('button, a, input, select, textarea, [contenteditable="true"]')) return; gesture.current = { x: event.clientX, y: event.clientY }; };
  const finishSwipe = (event: PointerEvent) => {
    const origin = gesture.current; gesture.current = null;
    if (!origin || window.getSelection()?.toString()) return;
    const dx = event.clientX - origin.x, dy = event.clientY - origin.y;
    if (Math.abs(dx) < 44 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const index = pages.findIndex(item => item.id === selected);
    // Let native touchend reach the original target before replacing its page.
    const next = pages[index + (dx < 0 ? 1 : -1)]; if (next) requestAnimationFrame(() => onPageChange(next.id));
  };
  const visibleWriting = entity.document.blocks.filter((block): block is EntityBlock & { kind: "text" } => block.kind === "text" && (!!richPlainText(block.content).trim() || activeEdits.has(block.id)));
  const prose = visibleWriting.filter(block => block.role !== "notes");
  const media = objectMedia(entity);
  const mechanicsProfile = family === "character" ? entity.representation?.mechanics ?? legacyMechanicsProfile(entity) : null;
  const onLink = (link: Link) => onFollow(link.other.objectId);
  const locked = builderEntityId === entity.objectId;
  const view = worldCardView(entity, entity.claims, entity.links), role = expandedCardView(entity, entity.claims, entity.links).label;
  const byline = view.family === "character" ? view.byline : view.family === "faction" || view.family === "artifact" ? view.quote : null;
  const written = family === "fragment" || family === "note";
  const turnTo = (id: FocusPageId) => { if (pages.some(item => item.id === id)) { onPageChange(id); tabRefs.current.get(id)?.focus(); } };
  return <aside className={styles.focus} data-entity-focus data-object-id={entity.objectId} aria-label={`${FAMILY_LABELS[family]} Focus`} onKeyDown={event => { if (event.key !== "Escape" || event.defaultPrevented) return; event.stopPropagation(); event.preventDefault(); if ((event.target as Element).closest("input, textarea, select")) { (event.target as HTMLElement).blur(); void session.flush(); } else onClose(); }}>
    <header className={styles.focusHeader}>
      <div className={styles.headerIdentity}>{canBack ? <button type="button" className={styles.iconButton} aria-label="Back in Focus" onClick={onBack}><Chevron direction="left"/></button> : null}{canForward ? <button type="button" className={styles.iconButton} aria-label="Forward in Focus" onClick={onForward}><Chevron direction="right"/></button> : null}<Glyph name="canvas" size={14}/><span title={origin}>{origin}</span>{follow?.paused ? <span className={styles.caption} role="status">Following paused</span> : null}</div>
      <div className={styles.headerControls}>{locked ? <span className={styles.caption}>Live preview</span> : <InkToggle maturity={entity.maturity} session={session}/>}{follow && !locked ? <button className={styles.iconButton} type="button" aria-label="Pin Focus" aria-pressed={follow.pinned} title={follow.pinned ? "Unpin: Focus follows the selection again" : "Pin: keep this open while you select other cards"} onClick={() => follow.onPin(!follow.pinned)}><Glyph name="pin" size={16}/></button> : null}<button className={styles.iconButton} type="button" aria-label="Close Focus" onClick={onClose}><CloseGlyph/></button></div>
    </header>
    <div className={styles.focusScroll} ref={scroll} onScroll={() => { if (scroll.current) scrollPositions.current.set(currentPage.current, scroll.current.scrollTop); }} onPointerDown={startSwipe} onPointerUp={finishSwipe}>
      {media && selected === "overview" ? <div className={styles.focusHero} data-family={family}><ObjectMedia card={entity} focal={family === "character" ? 0.52 : undefined} full/></div> : null}
      <div className={styles.focusIdentity}>
        <p className={styles.familyCue}><ObjectGlyph family={family}/>{FAMILY_LABELS[family]}{asOf ? <span className={styles.asOf}><Glyph name="history" size={14}/>{asOf}</span> : null}</p>
        <NameEditor entity={entity} session={session} compact readOnly={locked}/>
        {role ? <p className={styles.roleLine}>{role}</p> : null}
        {byline ? <p className={styles.identityLine}>{byline}</p> : null}
      </div>
      <div className={styles.focusTabs} role="tablist" aria-label="Focus pages">{pages.map((item, index) => <button ref={node => { if (node) tabRefs.current.set(item.id, node); }} role="tab" type="button" id={`${scope}-${item.id}`} key={item.id} aria-selected={selected === item.id} aria-controls={`${scope}-page`} tabIndex={selected === item.id ? 0 : -1} onClick={() => onPageChange(item.id)} onKeyDown={event => { let next = index; if (event.key === "ArrowRight") next = (index + 1) % pages.length; else if (event.key === "ArrowLeft") next = (index - 1 + pages.length) % pages.length; else if (event.key === "Home") next = 0; else if (event.key === "End") next = pages.length - 1; else return; event.preventDefault(); event.stopPropagation(); onPageChange(pages[next]!.id); tabRefs.current.get(pages[next]!.id)?.focus(); }}>{item.label}</button>)}</div>
      <div className={styles.focusBody} role="tabpanel" id={`${scope}-page`} aria-labelledby={`${scope}-${selected}`} tabIndex={0}>
        <EntityRecovery session={session}/>
        {selected === "overview" ? <>
          {/* Reference before reading: what is true now, who they are, and the numbers a table asks for. */}
          <section className={styles.keyFacts} data-key-facts>
            <h2 className={styles.focusSection}>Essentials</h2>
            <EntityState entity={entity} session={session} stated={role} label={locked ? "Current state, previewed" : undefined}/><EntityDetails entity={entity} session={session} readOnly={locked} omit={pages.some(item => item.id === "content") ? ["excerpt", "quote"] : ["quote"]}/>
            {family === "character" && mechanicsProfile ? <MechanicsVitals profile={mechanicsProfile}/> : null}
            {/* The full record lives on Provenance; Overview keeps only the evidence standing. */}
            {family === "source" ? <p className={styles.caption}>Evidence; not automatically established truth.</p> : null}
          </section>
          {prose.length ? prose.map(block => <EditableText key={block.id} block={block} session={session} readOnly={locked} onReference={onFollow} showTitle={block.role !== "narrative" || !written} heading={block.role === "narrative" ? "About" : undefined} onEditingChange={editing => editingChanged(block.id, editing)}/>) : <p className={styles.quiet}>A thought waiting to take shape.</p>}
          <FocusDigest entity={entity} pages={pages} onFollow={onFollow} onPage={turnTo}/>
        </> : null}
        {selected === "mechanics" ? <EntityMechanics entity={entity} session={session} foldEmpty onReference={onFollow}/> : null}
        {selected === "relationships" ? <><h2 className={styles.focusSection}>{pages.find(item => item.id === selected)?.label}</h2><EntityRelationships entity={entity} session={session} onFollow={onLink} readOnly={locked}/></> : null}
        {selected === "history" ? <><h2 className={styles.focusSection}>{family === "thread" ? "Developments" : "History"}</h2><EntityHistory entity={entity} session={session} allowAdd={family === "thread" && !locked} onFollow={onLink}/></> : null}
        {selected === "notes" ? <><p className={styles.privateNote}>Private GM material</p>{visibleWriting.filter(block => block.role === "notes").map(block => <EditableText key={block.id} block={block} session={session} readOnly={locked} onReference={onFollow} onEditingChange={editing => editingChanged(block.id, editing)}/>)}</> : null}
        {selected === "sources" ? <><h2 className={styles.focusSection}>{family === "source" ? "Provenance" : "Sources & evidence"}</h2>{family === "source" ? <SourceRecord entity={entity}/> : null}<EntityRelationships entity={entity} session={session} onFollow={onLink} sources readOnly={locked}/></> : null}
        {selected === "content" ? <><h2 className={styles.focusSection}>{family === "source" ? "Content" : "Participants & consequences"}</h2>{entity.representation?.fields.excerpt ? <blockquote>{String(entity.representation.fields.excerpt)}</blockquote> : null}{entity.representation?.fields.participants ? <p>{String(entity.representation.fields.participants)}</p> : null}<EntityRelationships entity={entity} session={session} onFollow={onLink} readOnly={locked}/></> : null}
      </div>
    </div>
    <footer className={styles.focusFooter}><EntitySaveStatus session={session}/>{onShowOnDesk && !locked ? <button type="button" className={styles.showOnDesk} onClick={onShowOnDesk}>Show on Desk</button> : null}{locked ? <span className={styles.caption}>Editing in the Builder</span> : <button type="button" className={styles.builderAction} onClick={onBuilder}>Open in Builder<svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor"><path d="M5 15 15 5M5 5h10v10"/></svg></button>}</footer>
  </aside>;
}

/** How much of each record the Overview shows before its own page takes over. */
const DIGEST = 4;

/** The end of the Overview (Figma 54:69): who they are tied to, the threads they pull, what last happened, what it rests on. */
function FocusDigest({ entity, pages, onFollow, onPage }: { entity: EntitySnapshot; pages: readonly { id: FocusPageId }[]; onFollow: (id: string) => void; onPage: (id: FocusPageId) => void }) {
  const once = (links: readonly Link[]) => links.filter((link, index) => links.findIndex(other => other.other.objectId === link.other.objectId) === index);
  const named = once(entity.links.filter(link => link.other.label));
  const ties = named.filter(link => link.other.kind !== "source" && link.other.kind !== "thread"), threads = named.filter(link => link.other.kind === "thread"), sources = named.filter(link => link.other.kind === "source");
  const turns = entity.claims.filter(claim => claim.story.order !== null || claim.claimKind.startsWith("development")).sort((a, b) => (b.story.order ?? Infinity) - (a.story.order ?? Infinity)).slice(0, 3);
  const head = (title: string, page: FocusPageId, count: number, shown: number) => <div className={styles.digestHead}><h2 className={styles.focusSection}>{title}</h2>{count > shown && pages.some(item => item.id === page) ? <button type="button" className={styles.textAction} onClick={() => onPage(page)}>All {count}</button> : null}</div>;
  return <>
    {ties.length ? <section className={styles.digest} aria-label="Closest ties">{head("Relationships", "relationships", ties.length, DIGEST)}<ul className={styles.tieRows}>{ties.slice(0, DIGEST).map(link => <li key={link.other.objectId}><button type="button" onClick={() => onFollow(link.other.objectId)}>
      <span className={styles.avatar} aria-hidden="true">{link.other.image
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={link.other.image} alt="" loading="lazy" draggable={false}/> : objectInitials(link.other.label)}</span>
      <span>{link.other.label}</span><small>{relationshipPhrase(link.claimKind, link.direction)}</small></button></li>)}</ul></section> : null}
    {threads.length ? <section className={styles.digest} aria-label="Threads"><h2 className={styles.focusSection}>Threads</h2><div className={styles.threadChips}>{threads.map(link => <button type="button" key={link.other.objectId} onClick={() => onFollow(link.other.objectId)}><Glyph name="thread" size={13}/>{link.other.label}</button>)}</div></section> : null}
    {turns.length ? <section className={styles.digest} aria-label="Latest history">{head("History", "history", turns.length, 0)}<ol className={styles.turns}>{turns.map(claim => <li key={claim.id}><span>{claim.story.label || "Unplaced in story time"}</span><p>{claim.claimKind.startsWith("development") ? claim.value : `${claimKindLabel(claim.claimKind)}: ${claim.value}`}</p></li>)}</ol></section> : null}
    {sources.length ? <section className={styles.digest} aria-label="Evidence">{head("Sources", "sources", sources.length, 3)}<div className={styles.sourceThumbs}>{sources.slice(0, 3).map(link => <button type="button" key={link.other.objectId} onClick={() => onFollow(link.other.objectId)}><span aria-hidden="true">{link.other.image
      // eslint-disable-next-line @next/next/no-img-element
      ? <img src={link.other.image} alt="" loading="lazy" draggable={false}/> : <ObjectGlyph family="source"/>}</span>{link.other.label}</button>)}</div></section> : null}
  </>;
}

function SourceRecord({ entity }: { entity: EntitySnapshot }) {
  const fields = entity.representation?.fields ?? {};
  return <dl className={styles.sourceRecord}>{["sourceType", "origin", "page", "citation", "url"].filter(key => fields[key]).map(key => <div key={key}><dt>{key === "sourceType" ? "Kind" : key}</dt><dd>{String(fields[key])}</dd></div>)}<div><dt>Authority</dt><dd>Evidence; not automatically established truth</dd></div></dl>;
}

