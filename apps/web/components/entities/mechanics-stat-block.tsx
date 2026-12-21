"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { richPlainText, richText, type MechanicsModule, type MechanicsProfile, type RichDocument } from "@/lib/world/entity-document";
import { signed, statBlockLayout, statLabel, trainingChoices, unfilled, type StatAttribute, type StatVital } from "@/lib/world/mechanics-presentation";
import { ObjectPicker } from "@/components/world-objects/object-picker";
import type { DeskStore } from "@/components/desk/use-desk";
import type { ObjectRef, WorldObjectId } from "@/lib/world/model";
import { RichContent, RichContentEditor } from "./rich-content";
import {calculateMechanicsProfile,setMechanicsField,sheetCalculations} from "@/lib/mechanics/calculations";
import { adaptMechanicsProfile, MECHANICS_TEMPLATES, searchMechanicsTemplates, templateMapping, unanswered, type MechanicsTemplate } from "@/lib/mechanics/templates";
import { splitByModule, summaryVitals } from "@/lib/mechanics/modules";
import { insertMechanicsCompendiumEntry, searchMechanicsCompendium, type MechanicsCompendiumKind } from "@/lib/mechanics/compendium";
import styles from "./mechanics.module.css";

export type StatBlockDepth = "card" | "focus" | "builder";
type Field = MechanicsProfile["fields"][number];
type Resource = MechanicsProfile["resources"][number];
type Feature = MechanicsProfile["features"][number];

export type MechanicsStatBlockProps = Readonly<{
  profile: MechanicsProfile;
  depth: StatBlockDepth;
  /** Builder depth is editable by default; set false for a read-only builder preview. */
  editable?: boolean;
  /** Keep lines nobody has filled in out of the way, behind one button. */
  foldEmpty?: boolean;
  onChange?: (next: MechanicsProfile) => void;
  onReference?: (objectId: string) => void;
  /** Lets the equipment add flow link an existing world object. */
  objectPicker?: Readonly<{ store: Pick<DeskStore, "findObjects" | "search">; subject: WorldObjectId }>;
  /** GM-authored entity mechanics projected into transient reusable templates. */
  worldTemplates?: readonly MechanicsTemplate[];
  /** Stat block layouts the GM built in Settings. */
  savedTemplates?: readonly MechanicsTemplate[];
  /** Searches the current world for entities that already have mechanics. */
  onSearchWorldTemplates?: (query: string) => Promise<readonly MechanicsTemplate[]>;
}>;

const CARD_FEATURES = 3;
const CARD_VITALS = 4;
const ROLES: readonly [MechanicsProfile["variant"], string][] = [["general", "General"], ["pc", "Player character"], ["npc", "NPC"], ["adversary", "Adversary"]];
const newId = () => crypto.randomUUID();
const display = (value: string | number | null) => value === null || value === "" ? "—" : String(value);
const coerceField = (previous: Field["value"], raw: string): Field["value"] => typeof previous === "number" && raw.trim() !== "" && Number.isFinite(Number(raw)) ? Number(raw) : typeof previous === "number" && raw.trim() === "" ? "" : raw;
const coerceCount = (raw: string): number | null | undefined => raw.trim() === "" ? null : Number.isFinite(Number(raw)) ? Number(raw) : undefined;
/** "30 ft." and "15 (natural armor)" keep the number large and the qualifier quiet. */
const leadNumber = (text: string): ReactNode => {
  const match = /^([+\-−]?\d+(?:[.,]\d+)?)\s+(.+)$/.exec(text);
  return match ? <>{match[1]}<span className={styles.vitalQualifier}> {match[2]}</span></> : /^\S{0,4}$/.test(text) ? text : <span className={styles.vitalText}>{text}</span>;
};
const move = <T,>(list: readonly T[], index: number, delta: number): T[] => {
  const next = [...list]; const target = index + delta;
  if (target < 0 || target >= next.length) return next;
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
};

/** A typeset value that becomes an input when activated. Enter or blur keeps, Escape restores. */
function EditableValue({ value, label, numeric, editable, onCommit, className, format, choices }: { choices?: readonly (readonly [number, string])[] | null; value: string | number | null; label: string; numeric?: boolean; editable: boolean; onCommit: (raw: string) => void; className?: string; format?: (text: string) => ReactNode }) {
  const [draft, setDraft] = useState<string | null>(null);
  if (choices) return editable
    ? <select className={`${styles.editable} ${className ?? ""}`} aria-label={label} value={String(value)} onChange={event => onCommit(event.target.value)}>{choices.map(([option, word]) => <option key={option} value={option}>{word}</option>)}</select>
    : <span className={className}>{choices.find(([option]) => option === value)?.[1]}</span>;
  const text = display(value);
  const shown = format ? format(text) : text;
  if (!editable) return <span className={className}>{shown}</span>;
  if (draft === null) return <button type="button" className={`${styles.editable} ${className ?? ""}`} aria-label={`${label}: ${text}. Edit`} onClick={() => setDraft(value === null ? "" : String(value))}>{shown}</button>;
  const finish = (keep: boolean) => { if (keep && draft !== String(value ?? "")) onCommit(draft); setDraft(null); };
  return <input autoFocus className={`${styles.editInput} ${className ?? ""}`} aria-label={label} value={draft} size={Math.max(2, draft.length + 1)} inputMode={numeric ? "decimal" : "text"}
    onFocus={event => event.currentTarget.select()} onChange={event => setDraft(event.target.value)} onBlur={() => finish(true)}
    onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => { if (event.key === "Enter") { event.preventDefault(); finish(true); } else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); finish(false); } }}/>;
}

/** Rules prose that folds after three lines at Focus depth. */
function FeatureEntry({ name, description, depth, editable, onName, onDescription, onReference, nameEditable = true, emptyText = "No rules text yet." }: { emptyText?: string; name: string; description: RichDocument; depth: StatBlockDepth; editable: boolean; onName?: (name: string) => void; onDescription?: (value: RichDocument) => void; onReference?: (id: string) => void; nameEditable?: boolean }) {
  const body = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const [editing, setEditing] = useState(false);
  const folds = depth === "focus" && !editable;
  const hasText = richPlainText(description).trim() !== "";
  useLayoutEffect(() => {
    const element = body.current;
    if (!element || !folds || open) return;
    const measure = () => setOverflows(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(element);
    return () => observer?.disconnect();
  }, [folds, open, description]);
  const title = editable && nameEditable && onName
    ? <EditableValue className={styles.featureName} value={name} label="Feature name" editable onCommit={raw => raw.trim() && onName(raw.trim())}/>
    : <span className={styles.featureName}>{name}</span>;
  return <div className={styles.feature} data-depth={depth}>
    <div ref={body} className={styles.featureBody} data-folded={(folds && !open) || depth === "card" || undefined} data-writable={(editable && !!onDescription && !editing) || undefined}
      onClick={editable && onDescription && !editing ? event => { if ((event.target as Element).closest("button, a, input") || window.getSelection()?.toString()) return; setEditing(true); } : undefined}>
      {title}<span className={styles.featureStop}>. </span>
      {editing ? null : hasText ? <RichContent className={styles.featureProse} value={description} onReference={onReference}/> : editable ? <span className={styles.quiet}>{emptyText}</span> : null}
    </div>
    {folds && (overflows || open) ? <button type="button" className={styles.fold} aria-expanded={open} onClick={() => setOpen(current => !current)}>{open ? "Show less" : "Show more"}</button> : null}
    {editable && onDescription ? editing
      ? <div className={styles.featureEditor}><RichContentEditor value={description} ariaLabel={`${name} description`} onChange={onDescription} onExit={() => setEditing(false)}/><button type="button" className={styles.textAction} onClick={() => setEditing(false)}>Done</button></div>
      // Clicking the text is the usual way in. This one is for the keyboard, and shows itself when reached.
      : <button type="button" className={`${styles.textAction} ${styles.keyboardAction}`} onClick={() => setEditing(true)} aria-label={`Edit text: ${name}`}>Edit text</button> : null}
  </div>;
}

function Vital({ vital, editable, onField, onResource }: { vital: StatVital; editable: boolean; onField: (field: Field, raw: string) => void; onResource: (resource: Resource, patch: Partial<Resource>) => void }) {
  if (vital.kind === "field") {
    const { field } = vital;
    return <div className={styles.vital}><dt>{field.label}</dt><dd><EditableValue className={styles.vitalValue} value={field.value} label={field.label} numeric={typeof field.value === "number"} editable={editable} onCommit={raw => onField(field, raw)} format={leadNumber}/></dd></div>;
  }
  const { resource } = vital;
  const step = (delta: number) => onResource(resource, { current: (resource.current ?? resource.max ?? 0) + delta });
  return <div className={styles.vital}>
    <dt>{resource.label}</dt>
    <dd>
      <EditableValue className={styles.vitalValue} value={resource.current} label={`${resource.label} current`} numeric editable={editable} onCommit={raw => { const next = coerceCount(raw); if (next !== undefined) onResource(resource, { current: next }); }}/>
      {resource.max !== null || editable ? <span className={styles.vitalMax}><span aria-hidden="true">/</span><span className={styles.visuallyHidden}>of</span><EditableValue value={resource.max} label={`${resource.label} maximum`} numeric editable={editable} onCommit={raw => { const next = coerceCount(raw); if (next !== undefined) onResource(resource, { max: next }); }}/></span> : null}
      {editable ? <span className={styles.stepper}><button type="button" aria-label={`Decrease ${resource.label}`} onClick={() => step(-1)}>−</button><button type="button" aria-label={`Increase ${resource.label}`} onClick={() => step(1)}>+</button></span> : null}
    </dd>
  </div>;
}

/** The ruleset's vitals alone, read-only: the at-the-table line in Focus. Renders nothing when there are none. */
export function MechanicsVitals({ profile, limit = CARD_VITALS }: { profile: MechanicsProfile; limit?: number }) {
  const vitals = summaryVitals(profile).slice(0, limit);
  if (!vitals.length) return null;
  const ignore = () => undefined;
  return <dl className={styles.vitals} aria-label="Vitals">{vitals.map(vital => <Vital key={vital.kind === "field" ? vital.field.id : vital.resource.id} vital={vital} editable={false} onField={ignore} onResource={ignore}/>)}</dl>;
}

export function MechanicsStatBlock({ profile, depth, editable = depth === "builder", foldEmpty = false, onChange, onReference, objectPicker, worldTemplates, savedTemplates, onSearchWorldTemplates }: MechanicsStatBlockProps) {
  const canEdit = editable && !!onChange && depth === "builder";
  const update = (next: MechanicsProfile) => onChange?.(next.edition?calculateMechanicsProfile(next):next);
  // A template's grid comes first; whatever it does not hold keeps the standard layout below.
  const [showEmpty, setShowEmpty] = useState(false);
  const everything = canEdit && (!foldEmpty || showEmpty);
  const blanks = profile.fields.filter(unfilled).length + profile.features.filter(unanswered).length;
  const { modules, rest } = splitByModule(depth === "card" ? { ...profile, modules: undefined } : profile);
  const layout = statBlockLayout(everything ? rest : { ...rest, fields: rest.fields.filter(field => !unfilled(field)) }, { includeEmpty: everything });
  const { attributes, groups } = layout;
  const vitals = depth === "card" ? summaryVitals(profile).slice(0, CARD_VITALS) : layout.vitals;
  const [templateOpen, setTemplateOpen] = useState(false);
  const [addRequest, setAddRequest] = useState(0);
  const setField = (field: Field, raw: string) => profile.edition
    ? update(setMechanicsField(profile,field.id,raw.trim()!==""&&Number.isFinite(Number(raw))?Number(raw):raw))
    : update({ ...profile, fields: profile.fields.map(current => current.id === field.id ? { ...current, value: coerceField(current.value, raw) } : current) });
  const setResource = (resource: Resource, patch: Partial<Resource>) => update({ ...profile, resources: profile.resources.map(current => current.id === resource.id ? { ...current, ...patch } : current) });
  const setFeature = (feature: Feature, patch: Partial<Feature>) => update({ ...profile, features: profile.features.map(current => current.id === feature.id ? { ...current, ...patch } : current) });
  const written = everything ? profile.features : profile.features.filter(feature => !unanswered(feature));
  const features = depth === "card" ? written.slice(0, CARD_FEATURES) : rest.features.filter(feature => written.includes(feature));
  const notesText = richPlainText(profile.notes).trim();
  const populated = profile.fields.filter(field => String(field.value).trim() !== "").length + profile.resources.length + profile.features.length;
  const empty = !modules.length && !vitals.length && !attributes.length && !groups.length && !profile.features.length && !profile.equipment.length;

  const vitalStrip = (list: readonly StatVital[], key: string, label: string) => <dl key={key} className={styles.vitals} aria-label={label}>{list.map(vital => <Vital key={vital.kind === "field" ? vital.field.id : vital.resource.id} vital={vital} editable={canEdit} onField={setField} onResource={setResource}/>)}</dl>;
  const attributeRow = (list: readonly StatAttribute[], key: string, label: string) => {
    const columns = Math.min(6, list.length);
    return <dl key={key} className={styles.attributes} aria-label={label} data-columns={columns} style={{ "--columns": columns } as CSSProperties}>
      {list.map(({ field, display: name, modifier }) => <div key={field.id}>
        <dt title={name === field.label ? undefined : field.label}>{name}</dt>
        <dd><EditableValue value={field.value} label={field.label} numeric={typeof field.value === "number"} editable={canEdit} onCommit={raw => setField(field, raw)}/>{modifier !== null ? <span className={styles.modifier}> ({signed(modifier)})</span> : null}</dd>
      </div>)}
    </dl>;
  };
  const fieldLines = (list: readonly Field[], key: string, label: string) => <div key={key} className={styles.lines} role="group" aria-label={label || "Statistics"}>
    {list.length > 1 && label ? <span className={styles.groupLead}>{label}</span> : null}
    {list.map(field => <span key={field.id} className={styles.line} data-long={String(field.value).length > 40 || undefined}>
      <span className={styles.lineLabel}>{statLabel(field.label)}</span>{" "}
      <EditableValue className={styles.lineValue} value={field.value} label={statLabel(field.label)} choices={trainingChoices(field)} numeric={typeof field.value === "number"} editable={canEdit} onCommit={raw => setField(field, raw)}/>
    </span>)}
  </div>;
  const featureList = (list: readonly Feature[], key: string, label: string, more: ReactNode = null) => <div key={key} className={styles.features} role="group" aria-label={label}>
    {list.map(feature => <FeatureEntry key={feature.id} name={feature.name} description={feature.description} depth={depth} editable={canEdit} onReference={onReference}
      onName={name => setFeature(feature, { name })} onDescription={description => setFeature(feature, { description })}/>)}
    {more}
  </div>;
  /** One cell of a template's grid. An unfilled section stays out of the way until it is edited. */
  const moduleCell = (module: MechanicsModule, part: MechanicsProfile): ReactNode => {
    const fields = everything ? part.fields : part.fields.filter(field => !unfilled(field));
    if (module.kind === "abilities") {
      const own = statBlockLayout({ ...part, fields: fields.map(field => ({ ...field, group: "Abilities" })) }, { includeEmpty: true }).attributes;
      const inOrder = module.items.flatMap(id => own.filter(item => item.field.id === id));
      return inOrder.length ? attributeRow(inOrder, module.id, module.label) : null;
    }
    if (module.kind === "track") return part.resources.some(item => everything || item.current !== null || item.max !== null)
      ? vitalStrip(part.resources.map(resource => ({ kind: "resource", resource })), module.id, module.label) : null;
    if (module.kind === "actions" || module.kind === "spells") {
      const filled = everything ? part.features : part.features.filter(feature => richPlainText(feature.description).trim() !== "");
      return filled.length ? featureList(filled, module.id, module.label) : null;
    }
    if (!fields.length) return null;
    return (module.kind === "number" || module.kind === "dice") && fields.length === 1
      ? vitalStrip([{ kind: "field", field: fields[0]! }], module.id, module.label) : fieldLines(fields, module.id, module.label);
  };
  const cells = modules.map(({ module, part }) => ({ module, content: moduleCell(module, part) })).filter(cell => cell.content !== null);
  const sections: ReactNode[] = [];
  if (cells.length) sections.push(<div key="modules" className={styles.moduleGrid}>{cells.map(({ module, content }) => <div key={module.id} className={styles.moduleCell} data-width={module.width}>{content}</div>)}</div>);
  if (vitals.length) sections.push(vitalStrip(vitals, "vitals", "Vitals"));
  if (attributes.length) sections.push(attributeRow(attributes, "attributes", "Attributes"));
  if (depth !== "card") {
    for (const group of groups) sections.push(fieldLines(group.fields, `group:${group.label}`, group.label));
    if (profile.equipment.length) sections.push(<p key="equipment" className={styles.equipment}>
      <span className={styles.lineLabel}>Equipment</span>{" "}
      {profile.equipment.map((item, index) => <span key={item.id}>{item.objectId && onReference ? <button type="button" className={styles.reference} onClick={() => onReference(item.objectId!)}>{item.label}</button> : item.label}{index < profile.equipment.length - 1 ? ", " : ""}</span>)}
    </p>);
  }
  if (features.length) sections.push(featureList(features, "features", "Features",
    depth === "card" && written.length > CARD_FEATURES ? <p className={styles.quiet}>{written.length - CARD_FEATURES} more in Focus</p> : null));
  if (depth !== "card" && (notesText || canEdit)) sections.push(<div key="notes" className={styles.features}>
    <FeatureEntry name="Notes" emptyText="No notes yet." nameEditable={false} description={profile.notes} depth={depth} editable={canEdit} onReference={onReference} onDescription={notes => update({ ...profile, notes })}/>
  </div>);

  return <div className={styles.statBlock} data-depth={depth} data-editable={canEdit || undefined}>
    {depth !== "card" ? <p className={styles.system}><span>{profile.system || "Mechanics"}</span>{profile.variant !== "general" ? <span>{ROLES.find(([value]) => value === profile.variant)?.[1]}</span> : null}</p> : null}
    {sections}
    {canEdit && foldEmpty && blanks ? <button type="button" className={styles.addStatistics} aria-expanded={showEmpty} onClick={() => setShowEmpty(current => !current)}>{showEmpty ? "Hide empty lines" : `Fill in ${blanks} empty ${blanks === 1 ? "line" : "lines"}`}</button> : null}
    {canEdit&&profile.edition?<details><summary>Calculations &amp; overrides</summary>
      {profile.fields.map(field=>{
        const calculation=sheetCalculations(profile).get(field.id);
        return calculation?<p key={field.id}><strong>{field.label}</strong> · {calculation.formula} = {calculation.value===""?"Needs inputs":calculation.value}
          {profile.overrides?.some(o=>o.fieldId===field.id)?<button type="button" onClick={()=>setField(field,"")}>Reset {field.label}</button>:null}</p>:null;
      })}
    </details>:null}
    {canEdit && populated < 6 ? <button type="button" className={styles.addStatistics} onClick={() => { setTemplateOpen(true); setAddRequest(count => count + 1); }}>Add statistics</button>
      : empty && !canEdit ? <p className={styles.quiet}>No statistics recorded yet.</p> : null}
    {canEdit ? <TemplatePanel profile={profile} update={update} open={templateOpen} onOpenChange={setTemplateOpen} objectPicker={objectPicker} addRequest={addRequest} worldTemplates={worldTemplates} savedTemplates={savedTemplates} onSearchWorldTemplates={onSearchWorldTemplates}/> : null}
  </div>;
}

function RowControls({ label, index, count, onMove, onRemove }: { label: string; index: number; count: number; onMove: (delta: number) => void; onRemove: () => void }) {
  return <span className={styles.rowControls}>
    <button type="button" aria-label={`Move ${label} up`} disabled={index === 0} onClick={() => onMove(-1)}>↑</button>
    <button type="button" aria-label={`Move ${label} down`} disabled={index === count - 1} onClick={() => onMove(1)}>↓</button>
    <button type="button" aria-label={`Remove ${label}`} onClick={onRemove}>Remove</button>
  </span>;
}

const EMPTY_WORLD_TEMPLATES: readonly MechanicsTemplate[] = [];

function TemplatePanel({ profile, update, open, onOpenChange, objectPicker, addRequest, worldTemplates = EMPTY_WORLD_TEMPLATES, savedTemplates = EMPTY_WORLD_TEMPLATES, onSearchWorldTemplates }: { profile: MechanicsProfile; update: (next: MechanicsProfile) => void; open: boolean; onOpenChange: (open: boolean) => void; objectPicker?: MechanicsStatBlockProps["objectPicker"]; addRequest: number; worldTemplates?: readonly MechanicsTemplate[]; savedTemplates?: readonly MechanicsTemplate[]; onSearchWorldTemplates?: MechanicsStatBlockProps["onSearchWorldTemplates"] }) {
  const addInput = useRef<HTMLInputElement>(null);
  useEffect(() => { if (addRequest) addInput.current?.focus(); }, [addRequest]);
  const [fieldLabel, setFieldLabel] = useState("");
  const [fieldGroup, setFieldGroup] = useState("");
  const [fieldKind, setFieldKind] = useState<"number" | "text">("number");
  const [equipmentLabel, setEquipmentLabel] = useState("");
  const [equipmentRef, setEquipmentRef] = useState<ObjectRef | null>(null);
  const [templateQuery, setTemplateQuery] = useState("");
  const [pendingTemplate, setPendingTemplate] = useState<MechanicsTemplate | null>(null);
  const [worldQuery, setWorldQuery] = useState("");
  const [worldMatches, setWorldMatches] = useState<readonly MechanicsTemplate[]>([]);
  const [compendiumQuery, setCompendiumQuery] = useState("");
  const [compendiumKind, setCompendiumKind] = useState<MechanicsCompendiumKind | "all">("all");
  const groups = [...new Set(profile.fields.map(field => field.group).filter(Boolean))];
  const addField = (event: FormEvent) => {
    event.preventDefault();
    if (!fieldLabel.trim()) return;
    update({ ...profile, fields: [...profile.fields, { id: newId(), label: fieldLabel.trim(), group: fieldGroup.trim() || groups[0] || "Statistics", value: fieldKind === "number" ? 0 : "" }] });
    setFieldLabel("");
  };
  const addEquipment = (event: FormEvent) => {
    event.preventDefault();
    if (!equipmentLabel.trim() && !equipmentRef) return;
    update({ ...profile, equipment: [...profile.equipment, { id: newId(), label: equipmentRef?.label || equipmentLabel.trim(), ...(equipmentRef ? { objectId: equipmentRef.objectId } : {}) }] });
    setEquipmentLabel(""); setEquipmentRef(null);
  };
  const matches = searchMechanicsTemplates(templateQuery, [...savedTemplates, ...MECHANICS_TEMPLATES]);
  const compendiumMatches = searchMechanicsCompendium(compendiumQuery, compendiumKind === "all" ? undefined : compendiumKind);
  useEffect(() => {
    const query = worldQuery.trim();
    let cancelled = false;
    const local = searchMechanicsTemplates(query, worldTemplates);
    setWorldMatches(local);
    if (!query || !onSearchWorldTemplates) return () => { cancelled = true; };
    void onSearchWorldTemplates(query).then(found => { if (!cancelled) setWorldMatches(found); }).catch(() => { if (!cancelled) setWorldMatches(local); });
    return () => { cancelled = true; };
  }, [onSearchWorldTemplates, worldQuery, worldTemplates]);
  const chooseTemplate = (candidate: MechanicsTemplate) => {
    const mapping = templateMapping(profile, candidate);
    if (mapping.unmatchedFields.length || mapping.unmatchedResources.length) {
      setPendingTemplate(candidate);
      return;
    }
    update(adaptMechanicsProfile(profile, candidate));
  };
  const applyPendingTemplate = () => {
    if (!pendingTemplate) return;
    update(adaptMechanicsProfile(profile, pendingTemplate));
    setPendingTemplate(null);
  };
  return <details className={styles.template} open={open} onToggle={event => onOpenChange(event.currentTarget.open)}>
    <summary>Template</summary>
    <div className={styles.templateBody}>
      <fieldset className={styles.templatePicker}><legend>Start from a reusable template</legend>
        <input aria-label="Search mechanics templates" value={templateQuery} onChange={event => setTemplateQuery(event.target.value)} placeholder="Search character, adversary, or threat" />
        {matches.length ? <ul className={styles.templateMatches}>{matches.map(candidate => <li key={candidate.id}><span><strong>{candidate.name}</strong><small>{candidate.description}</small></span><button type="button" aria-label={"Use template " + candidate.name} onClick={() => chooseTemplate(candidate)}>Use template</button></li>)}</ul> : <p className={styles.quiet}>No templates match that search.</p>}
        <a className={styles.textAction} href="/settings/templates">Build your own template</a>
        {pendingTemplate ? <div className={styles.templateWarning} role="alert"><p><strong>{pendingTemplate.name}</strong> will add a new structure. Existing unmatched mechanics stay on the sheet under “Previous”.</p><div className={styles.templateActions}><button type="button" onClick={applyPendingTemplate}>Apply and keep existing data</button><button type="button" onClick={() => setPendingTemplate(null)}>Cancel</button></div></div> : null}
      </fieldset>
      <fieldset className={styles.templatePicker}><legend>Reuse a GM-authored entity</legend>
        <input aria-label="Search GM mechanics templates" value={worldQuery} onChange={event => setWorldQuery(event.target.value)} placeholder="Search this world's entities with mechanics" />
        {worldQuery.trim() && worldMatches.length ? <ul className={styles.templateMatches}>{worldMatches.map(candidate => <li key={candidate.id}><span><strong>{candidate.name}</strong><small>{candidate.description}</small></span><button type="button" onClick={() => chooseTemplate(candidate)}>Use GM template</button></li>)}</ul> : worldQuery.trim() ? <p className={styles.quiet}>No GM-authored mechanics match that search.</p> : <p className={styles.quiet}>Search the current world to reuse a mechanics profile without copying its identity.</p>}
      </fieldset>
      <fieldset className={styles.templatePicker}><legend>Original Relic entries</legend>
        <div className={styles.templateRow}><input aria-label="Search original mechanics entries" value={compendiumQuery} onChange={event => setCompendiumQuery(event.target.value)} placeholder="Search bestiary, equipment, or spells"/><select aria-label="Compendium category" value={compendiumKind} onChange={event => setCompendiumKind(event.target.value as MechanicsCompendiumKind | "all")}><option value="all">Everything</option><option value="bestiary">Bestiary</option><option value="equipment">Equipment</option><option value="spell">Spells</option></select></div>
        <ul className={styles.templateMatches}>{compendiumMatches.map(entry => <li key={entry.id}><span><strong>{entry.name}</strong><small>{entry.description}</small></span><button type="button" onClick={() => update(insertMechanicsCompendiumEntry(profile, entry))}>{entry.kind === "bestiary" ? "Apply creature" : entry.kind === "equipment" ? "Insert equipment" : "Insert spell"}</button></li>)}</ul>
      </fieldset>
      <div className={styles.templateRow}>
        <label>Ruleset<input aria-label="Ruleset" value={profile.system} onChange={event => update({ ...profile, system: event.target.value })}/></label>
        <label>Role<select aria-label="Mechanical role" value={profile.variant} onChange={event => update({ ...profile, variant: event.target.value as MechanicsProfile["variant"] })}>{ROLES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      </div>

      <fieldset><legend>Fields</legend>
        <ul className={styles.templateList}>{profile.fields.map((field, index) => <li key={field.id}>
          <input aria-label="Field label" value={field.label} onChange={event => update({ ...profile, fields: profile.fields.map(current => current.id === field.id ? { ...current, label: event.target.value } : current) })}/>
          <input aria-label={`${field.label} group`} value={field.group} list="mechanics-groups" onChange={event => update({ ...profile, fields: profile.fields.map(current => current.id === field.id ? { ...current, group: event.target.value } : current) })}/>
          <select aria-label={`${field.label} type`} value={typeof field.value === "number" ? "number" : "text"} onChange={event => update({ ...profile, fields: profile.fields.map(current => current.id !== field.id ? current : { ...current, value: event.target.value === "number" ? (Number.isFinite(Number(current.value)) && String(current.value).trim() !== "" ? Number(current.value) : 0) : String(current.value) }) })}><option value="number">Number</option><option value="text">Text</option></select>
          <RowControls label={field.label} index={index} count={profile.fields.length} onMove={delta => update({ ...profile, fields: move(profile.fields, index, delta) })} onRemove={() => update({ ...profile, fields: profile.fields.filter(current => current.id !== field.id) })}/>
        </li>)}</ul>
        <datalist id="mechanics-groups">{groups.map(group => <option key={group} value={group}/>)}</datalist>
        <form className={styles.templateAdd} onSubmit={addField}>
          <input ref={addInput} aria-label="New mechanical field" value={fieldLabel} onChange={event => setFieldLabel(event.target.value)} placeholder="Field name"/>
          <input aria-label="New field group" value={fieldGroup} list="mechanics-groups" onChange={event => setFieldGroup(event.target.value)} placeholder={groups[0] || "Group"}/>
          <select aria-label="New field type" value={fieldKind} onChange={event => setFieldKind(event.target.value as "number" | "text")}><option value="number">Number</option><option value="text">Text</option></select>
          <button>Add field</button>
        </form>
      </fieldset>

      <fieldset><legend>Resources</legend>
        <ul className={styles.templateList}>{profile.resources.map((resource, index) => <li key={resource.id}>
          <input aria-label="Resource name" value={resource.label} onChange={event => update({ ...profile, resources: profile.resources.map(current => current.id === resource.id ? { ...current, label: event.target.value } : current) })}/>
          <RowControls label={resource.label} index={index} count={profile.resources.length} onMove={delta => update({ ...profile, resources: move(profile.resources, index, delta) })} onRemove={() => update({ ...profile, resources: profile.resources.filter(current => current.id !== resource.id) })}/>
        </li>)}</ul>
        <button type="button" className={styles.textAction} onClick={() => update({ ...profile, resources: [...profile.resources, { id: newId(), label: "New resource", current: null, max: null }] })}>Add resource</button>
      </fieldset>

      <fieldset><legend>Features</legend>
        <ul className={styles.templateList}>{profile.features.map((feature, index) => <li key={feature.id}>
          <input aria-label="Feature name" value={feature.name} onChange={event => update({ ...profile, features: profile.features.map(current => current.id === feature.id ? { ...current, name: event.target.value } : current) })}/>
          <RowControls label={feature.name} index={index} count={profile.features.length} onMove={delta => update({ ...profile, features: move(profile.features, index, delta) })} onRemove={() => update({ ...profile, features: profile.features.filter(current => current.id !== feature.id) })}/>
        </li>)}</ul>
        <button type="button" className={styles.textAction} onClick={() => update({ ...profile, features: [...profile.features, { id: newId(), name: "New feature", description: richText("") }] })}>Add feature</button>
      </fieldset>

      <fieldset><legend>Equipment</legend>
        <ul className={styles.templateList}>{profile.equipment.map((item, index) => <li key={item.id}>
          <input aria-label="Equipment name" value={item.label} onChange={event => update({ ...profile, equipment: profile.equipment.map(current => current.id === item.id ? { ...current, label: event.target.value } : current) })}/>
          <RowControls label={item.label} index={index} count={profile.equipment.length} onMove={delta => update({ ...profile, equipment: move(profile.equipment, index, delta) })} onRemove={() => update({ ...profile, equipment: profile.equipment.filter(current => current.id !== item.id) })}/>
        </li>)}</ul>
        <form className={styles.templateAdd} data-picker={objectPicker ? true : undefined} onSubmit={addEquipment}>
          <input aria-label="New equipment" value={equipmentLabel} onChange={event => setEquipmentLabel(event.target.value)} placeholder="Equipment name"/>
          {objectPicker ? <ObjectPicker store={objectPicker.store} subject={objectPicker.subject} value={equipmentRef} onChange={setEquipmentRef} label="Or link an existing item"/> : null}
          <button>Add equipment</button>
        </form>
      </fieldset>
    </div>
  </details>;
}
