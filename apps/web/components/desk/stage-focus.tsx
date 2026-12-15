"use client";
import {SharedMechanics} from "@/components/entities/shared-mechanics";

import { useEffect, useRef, useState } from "react";

import { loadEntityAction } from "@/app/entity-actions";
import { Glyph } from "@/components/ui/glyph";
import { diceSpans, encounterReference, type EncounterReference } from "@/lib/world/encounter-reference";
import { legacyMechanicsProfile } from "@/lib/world/mechanics-presentation";
import type { ObjectRef, Participant, WorldId } from "@/lib/world/model";

import styles from "./stage.module.css";

/**
 * Focus, centred in Stage (Figma 65:742): the Encounter Reference for one
 * participant. The mechanics come from the World Object (or the object an
 * instance runs on); the hit points are the encounter's live values, edited
 * here by hand and never written back to the sheet.
 *
 * The full Focus (level 3) is one step away from the header.
 */
export function StageFocus({
  worldId,
  participant,
  returnTo,
  asOf,
  onClose,
  onFullFocus,
  onBuilder,
  onRoll,
  onHp
}: {
  worldId: WorldId;
  participant: Participant;
  /** Where the GM came from: the current scene. */
  returnTo: string;
  /** "Now · after Session 11": the story position the mechanics are read at. */
  asOf: string;
  onClose: () => void;
  onFullFocus: (ref: ObjectRef) => void;
  onBuilder: (ref: ObjectRef) => void;
  onRoll?: (expression: string) => Promise<string>;
  onHp: (current: number) => void;
}) {
  const subject = participant.subject;
  const ref = subject.kind === "object" ? subject.object : subject.instance.template;
  const name = subject.kind === "object" ? subject.object.label : subject.instance.name;
  const [reference, setReference] = useState<EncounterReference | null>(null);
  const [problem, setProblem] = useState(false);
  const [result,setResult]=useState("");
  const [rolling,setRolling]=useState(false);
  const [editingHp, setEditingHp] = useState(false);
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    let live = true;
    setReference(null);
    setProblem(false);
    if (!ref) return;
    void loadEntityAction({ worldId, objectId: ref.objectId }).then(result => {
      if (!live) return;
      if (result.state !== "ok") { setProblem(true); return; }
      const entity = result.data;
      setReference(encounterReference(entity.representation?.mechanics ?? legacyMechanicsProfile(entity), null));
    });
    return () => { live = false; };
  }, [worldId, ref?.objectId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Focus lands in the panel so the keyboard follows the GM's intent. Escape
  // closes it from anywhere except a field, which uses Escape to cancel itself.
  useEffect(() => { panel.current?.focus({ preventScroll: true }); }, [participant.id]);
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (event.target instanceof HTMLElement && event.target.closest("input, textarea, [contenteditable]")) return;
      onClose();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  const hp = participant.hp ?? reference?.hp ?? null;

  return <section ref={panel} className={styles.focus} aria-label={`${name}, encounter reference`} tabIndex={-1}>
    <header className={styles.focusHeader}>
      <span className={styles.returnTo}><Glyph name="canvas" size={14} />{returnTo}</span>
      <span className={styles.fill} />
      <span className={styles.asOf}><Glyph name="history" size={14} />{asOf}</span>
      {ref ? <button type="button" className={styles.focusAction} aria-label={`Open ${name} in the Builder`} title="Open in Builder" onClick={() => onBuilder(ref)}><Glyph name="edit" size={18} /></button> : null}
      {ref ? <button type="button" className={styles.focusAction} aria-label={`Open ${name} in full Focus`} title="Full Focus" onClick={() => onFullFocus(ref)}><Glyph name="more" size={18} /></button> : null}
      <button type="button" className={styles.focusAction} aria-label="Close" onClick={onClose}><Glyph name="close" size={18} /></button>
    </header>
    <div className={styles.reference}>
      <div className={styles.referenceHead}>
        <h2>{name}</h2>
        <span className={styles.fill} />
        {reference?.challenge ? <span className={styles.caps}>{reference.challenge}</span> : null}
      </div>
      {!ref ? <p className={styles.empty}>This instance has no mechanics to run on.</p>
        : problem ? <p className={styles.empty}>Relic could not read its mechanics.</p>
        : !reference ? <p className={styles.empty} role="status">Reading its mechanics…</p>
        : <>
          {reference.vitals.length ? <dl className={styles.vitals}>{reference.vitals.map(vital => <div key={vital.label}><dd>{vital.value}</dd><dt>{vital.label}</dt></div>)}</dl> : null}
          {hp ? <div className={styles.track}>
            <span className={styles.caps}>Hit points</span>
            <span className={styles.trackBar} aria-hidden="true"><i style={{ width: `${(hp.current / hp.max) * 100}%` }} /></span>
            {participant.hp && editingHp
              ? <HpInput panel={panel.current} label={`Hit points for ${name}`} initial={hp.current} onDone={value => { setEditingHp(false); if (value !== null) onHp(value); }} />
              : participant.hp
                ? <button type="button" className={styles.trackValue} aria-label={`${hp.current} / ${hp.max} hit points: edit`} onClick={() => setEditingHp(true)}>{hp.current} / {hp.max}</button>
                : <span className={styles.trackValue}>{hp.current} / {hp.max}</span>}
          </div> : null}
          {reference.turn.length ? <>
            <h3 className={styles.statSection}>On its turn</h3>
            {reference.turn.map((line, index) => <p key={index} className={styles.turnLine}>
              {line.name ? <strong>{line.name}</strong> : null}{line.name ? " " : null}
              {diceSpans(line.rest).map((span, at) => span.dice && onRoll
                ? <button key={at} type="button" className={styles.dice} aria-label={`Roll ${span.text}`} disabled={rolling} onClick={async () => {setRolling(true);setResult(await onRoll(span.text));setRolling(false)}}>{span.text}</button>
                : <span key={at}>{span.text}</span>)}
            </p>)}
          </> : null}
          {reference.defences ? <p className={styles.defences}>{reference.defences}</p> : null}
        </>}
      {result && <output className={styles.turnLine}>{result}</output>}
      <SharedMechanics key={participant.id} world={worldId} holder={subject.kind==="object"?{objectId:subject.object.objectId}:{instanceId:subject.instance.id}} onRoll={onRoll}/>
    </div>
  </section>;
}

function HpInput({ panel, label, initial, onDone }: { panel: HTMLElement | null; label: string; initial: number; onDone: (value: number | null) => void }) {
  const [value, setValue] = useState(String(initial));
  const done = useRef(false);
  const finish = (commit: boolean) => {
    if (done.current) return;
    done.current = true;
    const parsed = Number(value.trim());
    onDone(commit && value.trim() !== "" && Number.isFinite(parsed) ? Math.round(parsed) : null);
  };
  return <input className={styles.number} aria-label={label} inputMode="numeric" autoFocus value={value}
    onChange={event => setValue(event.target.value)} onBlur={() => finish(true)}
    onKeyDown={event => {
      if (event.key === "Enter") { event.preventDefault(); finish(true); panel?.focus({ preventScroll: true }); }
      else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); finish(false); panel?.focus({ preventScroll: true }); }
    }} />;
}
