"use client";

import {ArtCollection,PaintedFrom} from "./art-collection";
import { historyEvents } from "@/app/settlement/actions";
import { useEffect, useRef, useState } from "react";
import { richPlainText, richText, legacyMechanics, type EntityBlock, type EntitySnapshot, type MechanicsProfile } from "@/lib/world/entity-document";
import { builtInTemplate } from "@/lib/world/templates";
import { cardFacePreference, claimKindLabel, objectField, objectMedia, type CardFacePreference } from "@/lib/world/object-presentation";
import { projectEntity } from "@/lib/world/object-projection";
import { ProvenanceLine, TruthMark } from "@/components/desk/truth";
import { FormerConnections, ObjectConnections } from "@/components/world-objects/object-connections";
import { ObjectPicker } from "@/components/world-objects/object-picker";
import type { ObjectRef, Link } from "@/lib/world/model";
import { RichContent, RichContentEditor } from "./rich-content";
import type { EntitySession } from "./entity-session";
import styles from "./entity-workspace.module.css";

export function EditableText({ block, session, onReference, editingInitially = false, showTitle = true, heading, readOnly = false, onEditingChange }: { block: EntityBlock & { kind: "text" }; session: EntitySession; onReference: (id: string) => void; editingInitially?: boolean; showTitle?: boolean; /** Shown in place of the block's own title. */ heading?: string; readOnly?: boolean; onEditingChange?: (editing: boolean) => void }) {
  const [editing, setEditing] = useState(editingInitially);
  const reportEditing = useRef(onEditingChange);
  reportEditing.current = onEditingChange;
  useEffect(() => { reportEditing.current?.(editing); return () => reportEditing.current?.(false); }, [editing]);
  return <section className={styles.writingBlock} data-block-id={block.id} data-private={block.role === "notes" || undefined}>
    {showTitle ? <div className={styles.blockHeading}><h2>{heading ?? block.title}</h2>{readOnly ? null : <button type="button" className={styles.revealAction} aria-label={`Edit ${block.title.toLowerCase()}`} onClick={() => setEditing(true)}>Write</button>}</div> : null}
    {readOnly ? <RichContent value={block.content} onReference={onReference}/> : editing ? <RichContentEditor value={block.content} ariaLabel={block.title} placeholder={`Write ${block.title.toLowerCase()}…`} onChange={content => session.patchBlock(block.id, current => current.kind === "text" ? { ...current, content } : current)} onBlur={() => { void session.flush(); }} onExit={() => { setEditing(false); void session.flush(); }} onSearchReferences={session.searchReferences} onReference={onReference}/> : <div className={styles.readingText} tabIndex={0} aria-label={`${block.title}; press Enter to write`} onKeyDown={event => { if (event.key === "Enter" && event.target === event.currentTarget) { event.preventDefault(); event.stopPropagation(); setEditing(true); } }} onClick={event => { if ((event.target as Element).closest("button, a") || window.getSelection()?.toString()) return; setEditing(true); }}>
      {richPlainText(block.content).trim() ? <RichContent value={block.content} onReference={onReference}/> : <p className={styles.writePrompt}>Begin with a thought…</p>}
    </div>}
  </section>;
}

export function EntityRelationships({ entity, session, onFollow, sources = false, readOnly = false }: { entity: EntitySnapshot; session: EntitySession; onFollow: (link: Link) => void; sources?: boolean; readOnly?: boolean }) {
  return <div className={styles.domainContent}><ObjectConnections card={entity} store={session} onFollow={onFollow} mode={sources ? "sources" : "relationships"} readOnly={readOnly}/></div>;
}

export function EntityState({ entity, session, allowAdd = false, factsOnly = false, stated, label = "Current state" }: { /** Tells two copies apart when the Builder and its preview stand side by side. */ label?: string; entity: EntitySnapshot; session: EntitySession; allowAdd?: boolean; factsOnly?: boolean; /** Already said in the role line, so not repeated as a fact. */ stated?: string | null }) {
  const projection = projectEntity(entity);
  const standing = projection.settledClaims.filter(claim => !claim.claimKind.startsWith("development") && (!stated || claim.value?.trim().toLowerCase() !== stated.toLowerCase()));
  const pending = projection.pendingClaims.filter(claim => !claim.claimKind.startsWith("development"));
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState("status");
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  return <section className={styles.stateBlock} aria-label={label}>
    {standing.length ? <dl className={styles.facts}>{standing.map(claim => <div key={claim.id}><dt>{claimKindLabel(claim.claimKind)}</dt><dd>{claim.value}</dd></div>)}</dl> : null}
    {pending.length && !factsOnly ? <details className={styles.pending}><summary>{pending.length} pending {pending.length === 1 ? "assertion" : "assertions"}</summary><p>Pending material has not been established as world truth.</p>{pending.map(claim => <div className={styles.pendingRow} key={claim.id}><TruthMark state={claim.truthState}/><span><strong>{claimKindLabel(claim.claimKind)}</strong> {claim.value}</span><ProvenanceLine provenance={claim.provenance} settled={claim.settled} truth={claim.truthState}/></div>)}</details> : null}
    {allowAdd && !adding ? <button type="button" className={styles.textAction} onClick={() => setAdding(true)}>Add an assertion</button> : null}
    {adding ? <form className={styles.compactForm} onSubmit={event => { event.preventDefault(); setSaving(true); void session.assert(entity.objectId, kind, value).then(ok => { setSaving(false); if (ok) { setAdding(false); setValue(""); } else setError("This assertion could not save. Your words are still here."); }); }}><label>Attribute<select value={kind} onChange={event => setKind(event.target.value)}>{(entity.representation ? builtInTemplate(entity.representation.kind).claims : [{ key: "assertion", label: "Assertion" }]).map(def => <option value={def.key} key={def.key}>{def.label}</option>)}</select></label><label>What is being asserted?<input autoFocus value={value} onChange={event => setValue(event.target.value)} required maxLength={4000}/></label><p className={styles.caption}>Saved as pending; this does not establish it.</p><div className={styles.rowActions}><button disabled={saving || !value.trim()}>Add assertion</button><button type="button" onClick={() => setAdding(false)}>Cancel</button></div>{error ? <p role="alert">{error}</p> : null}</form> : null}
  </section>;
}

export function EntityHistory({ entity, session, allowAdd = false, onFollow }: { entity: EntitySnapshot; session?: EntitySession; allowAdd?: boolean; onFollow?: (link: Link) => void }) {
  const [adding, setAdding] = useState(false);
  const [summary, setSummary] = useState("");
  const [story, setStory] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [events, setEvents] = useState<Awaited<ReturnType<typeof historyEvents>> | null>([]);
  useEffect(() => {
    let current = true;
    setEvents([]);
    void historyEvents(entity.worldId, entity.objectId).then(rows => {
      if (current) setEvents(rows);
    }).catch(() => { if (current) setEvents(null); });
    return () => { current = false; };
  }, [entity.worldId, entity.objectId]);
  const entries = entity.claims.filter(claim => claim.story.order !== null || claim.claimKind.startsWith("development")).sort((a, b) => (a.story.order ?? Infinity) - (b.story.order ?? Infinity));
  return <section className={styles.history} aria-label="Story history">
    {events === null && <p role="status">Couldn’t load session events.</p>}
    {!!events?.length && <ol>{events.map((event,index) => <li key={index}>
      <span>Story position {event.position}</span><p>{event.title}</p>
      <a href={"/settlement?session=" + event.sessionId}>Session {event.number} review</a>
    </li>)}</ol>}
    {entries.length ? <ol>{entries.map(claim => <li key={claim.id}><span>{claim.story.label || "Unplaced in story time"}</span><p>{claim.value}</p><small>{claim.truthState === "ink" ? "Established" : "Pending interpretation"} · {claim.provenance.authoredBy === "gm" ? "Recorded by you" : `Recorded by ${claim.provenance.authoredBy}`}</small></li>)}</ol> : events?.length === 0 && !entity.former?.length && <p className={styles.quiet}>No developments recorded yet.</p>}{entity.former?.length && onFollow ? <FormerConnections links={entity.former} onFollow={onFollow}/> : null}{allowAdd && session ? adding ? <form className={styles.compactForm} onSubmit={event => { event.preventDefault(); setSaving(true); void session.assert(entity.objectId, `development:${crypto.randomUUID()}`, summary, undefined, story.trim() ? { order: null, label: story.trim(), precision: "relative" } : undefined).then(ok => { setSaving(false); if (ok) { setAdding(false); setSummary(""); setStory(""); } else setError("This development could not save. Your words are still here."); }); }}><label>What changed?<textarea rows={3} autoFocus value={summary} onChange={event => setSummary(event.target.value)} required maxLength={4000}/></label><label>Story position<input value={story} onChange={event => setStory(event.target.value)} placeholder="e.g. after the fourth toll" maxLength={160}/></label><p className={styles.caption}>A meaningful story turn, saved as pending interpretation.</p><div className={styles.rowActions}><button disabled={saving || !summary.trim()}>{saving ? "Adding…" : "Add development"}</button><button type="button" onClick={() => setAdding(false)}>Cancel</button></div>{error ? <p role="alert">{error}</p> : null}</form> : <button type="button" className={styles.textAction} onClick={() => setAdding(true)}>Add development</button> : null}</section>;
}

export function EntityMedia({ entity, session, editable = false }: { entity: EntitySnapshot; session: EntitySession; editable?: boolean }) {
  const media = objectMedia(entity);
  const [editing, setEditing] = useState(!media && editable);
  const [url, setUrl] = useState(media?.src ?? "");
  const [alt, setAlt] = useState(media?.alt ?? "");
  const [focus, setFocus] = useState(() => parseImagePosition(media?.position));
  const [face, setFace] = useState(() => ownFace(entity));
  const label = entity.representation?.label ?? "";
  useEffect(() => {
    setUrl(media?.src ?? "");
    setAlt(media?.alt ?? "");
    setFocus(parseImagePosition(media?.position));
    setFace(ownFace(entity));
  }, [media?.src, media?.alt, media?.position, entity.representation?.fields.composition]);
  const saveImage = (patch: Record<string, string>) => { if (entity.representation) void session.saveIdentity(label, patch); };
  const saveFocus = () => saveImage({ image: url, imageAlt: alt, imagePosition: `${focus.x}% ${focus.y}%` });
  const previewPosition = `${focus.x}% ${focus.y}%`;
  return <section className={styles.mediaBlock}>
    {media ? <img src={media.src} alt={media.alt} style={{ objectPosition: previewPosition }} draggable={false}/> : null}
    {editable && entity.representation ? <><button type="button" className={styles.revealAction} onClick={() => setEditing(current => !current)}>{media ? "Change image" : "Add image"}</button>{editing ? <div className={styles.compactForm}>
      <ArtCollection existing={!!media} attach={fields=>saveImage(fields)}/>
      {media?<PaintedFrom src={media.src}/>:null}
      <label>Image URL<input type="text" value={url} onChange={event => setUrl(event.target.value)} onBlur={() => { if (url !== media?.src) saveImage({ image: url, imageAlt: alt }); }}/></label>
      <label>Description<input value={alt} onChange={event => setAlt(event.target.value)} onBlur={() => { if (alt !== media?.alt) saveImage({ image: url, imageAlt: alt }); }}/></label>
      {media ? <fieldset className={styles.focalControls}><legend>Image focal point</legend><label>Horizontal <input type="range" min="0" max="100" value={focus.x} onChange={event => setFocus(current => ({ ...current, x: Number(event.target.value) }))} onBlur={saveFocus}/><output>{focus.x}%</output></label><label>Vertical <input type="range" min="0" max="100" value={focus.y} onChange={event => setFocus(current => ({ ...current, y: Number(event.target.value) }))} onBlur={saveFocus}/><output>{focus.y}%</output></label><p>Drag the sliders to keep the important part in the card crop.</p></fieldset> : null}
      <label>Card face<select value={face} onChange={event => { const value = event.target.value as typeof face; setFace(value); saveImage({ composition: value }); }}><option value="">The board&rsquo;s choice</option><option value="editorial">Standard</option><option value="written">Editorial</option><option value="full-art">Full art</option><option value="compact">Compact</option>{entity.representation.kind === "place" ? <option value="cinematic">Cinematic</option> : null}</select></label>
      <button type="button" className={styles.textAction} onClick={() => setEditing(false)}>Done</button></div> : null}</> : null}
  </section>;
}

/** Empty while the card wears whatever its Board gives it. */
const ownFace = (entity: EntitySnapshot): CardFacePreference | "" => objectField(entity, "composition") ? cardFacePreference(entity) : "";

function parseImagePosition(value: string | undefined): { x: number; y: number } {
  const values = (value ?? "50% 35%").match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  return { x: Math.min(100, Math.max(0, values[0] ?? 50)), y: Math.min(100, Math.max(0, values[1] ?? 35)) };
}

const DETAIL_FIELDS: Record<string, readonly [string, string][]> = {
  character: [["quote", "Byline"], ["pronouns", "Pronouns"], ["ancestry", "Ancestry"], ["aliases", "Aliases"], ["player", "Played by"]],
  place: [["category", "Kind of place"], ["terrain", "Terrain"], ["population", "Population"]],
  faction: [["category", "Kind of faction"], ["size", "Scale"], ["quote", "Byline"]],
  artifact: [["rarity", "Rarity"], ["attunement", "Attunement"], ["quote", "Byline"]],
  source: [["sourceType", "Kind of source"], ["origin", "Origin"], ["confidence", "Confidence"], ["page", "Page or anchor"], ["url", "Reference URL"], ["excerpt", "Excerpt"]],
  thread: [["category", "Kind of concern"], ["concerns", "Concerns"]], event: [["category", "Kind of event"], ["date", "Date"]], note: [["category", "Kind of note"]]
};
export function EntityDetails({ entity, session, showEmpty = false, readOnly = false, omit = [] }: { entity: EntitySnapshot; session: EntitySession; showEmpty?: boolean; readOnly?: boolean; omit?: readonly string[] }) {
  const representation = entity.representation;
  if (!representation) return null;
  const fields = (DETAIL_FIELDS[representation.kind] ?? []).filter(([key]) => !omit.includes(key) && (showEmpty || String(representation.fields[key] ?? "").trim()));
  return fields.length ? <section className={styles.entityDetails} aria-label="Entity details">{fields.map(([key, label]) => <label key={key}><span>{label}</span>{key === "excerpt" || key === "concerns" ? <textarea readOnly={readOnly} aria-label={label} placeholder={showEmpty ? "Empty" : undefined} value={String(representation.fields[key] ?? "")} rows={showEmpty ? 2 : 4} onChange={event => session.setIdentityDraft(representation.label ?? "", { [key]: event.target.value })} onBlur={() => { void session.flush(); }}/> : <input readOnly={readOnly} aria-label={label} placeholder={showEmpty ? "Empty" : undefined} value={String(representation.fields[key] ?? "")} onChange={event => session.setIdentityDraft(representation.label ?? "", { [key]: event.target.value })} onBlur={() => { void session.flush(); }}/>}</label>)}</section> : null;
}

/** The line under the name on every card: what they are in this world. */
export function EntityRole({ entity, session }: { entity: EntitySnapshot; session: EntitySession }) {
  const representation = entity.representation;
  if (!representation) return null;
  return <input className={styles.roleInput} aria-label="Role" placeholder="Role or title" maxLength={160} value={String(representation.fields.role ?? "")} onChange={event => session.setIdentityDraft(representation.label ?? "", { role: event.target.value })} onBlur={() => { void session.flush(); }}/>;
}

// Mechanics live in their own module; re-exported so existing imports stay stable.
export { EntityMechanics } from "./entity-mechanics";
