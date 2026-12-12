"use client";

import { useEffect, useState } from "react";

import { Glyph, type GlyphName } from "@/components/ui/glyph";
import type { Claim, DeskCard, Link } from "@/lib/world/model";
import { PRESSURE_TICKS, threadBeads, worldCardView, type CardFaces, type CardMedia, type WorldCardView } from "@/lib/world/world-card";
import styles from "./world-card.module.css";

const CUE: Record<WorldCardView["family"], { glyph: GlyphName; label: string }> = {
  character: { glyph: "character", label: "Character" }, place: { glyph: "place", label: "Place" },
  faction: { glyph: "faction", label: "Faction" }, artifact: { glyph: "artifact", label: "Artifact" },
  source: { glyph: "source", label: "Source" }, event: { glyph: "event", label: "Event" },
  thread: { glyph: "thread", label: "Thread" }, fragment: { glyph: "fragment", label: "Fragment" },
  note: { glyph: "fragment", label: "Note" }
};

/**
 * The World Card (Figma 45:584): the Desk's card-level face for every family.
 * Shared grammar — type cue, identity lockup, maturity as the shell's edge
 * plus a quiet "Pencil" word only while unfinished — and a family-owned
 * composition. All content comes from `worldCardView`.
 */
export function WorldCard({ card, claims, links }: { card: DeskCard; claims: readonly Claim[]; links: readonly Link[] }) {
  const view = worldCardView(card, claims, links);
  return <div className={styles.card} data-family={view.family} data-composition={view.composition} data-recognition="small">{face(view)}</div>;
}

function face(view: WorldCardView) {
  switch (view.family) {
    case "character": return <>
      <div className={styles.split}>
        <div className={styles.portrait}>
          {view.portrait ? <Picture media={view.portrait} /> : <span className={styles.initials} data-initials aria-hidden="true">{view.initials}</span>}
          {view.pc ? <span className={styles.seal}>PC</span> : null}
        </div>
        <div className={styles.body}>
          <Cue view={view} />
          <Title view={view} />
          {view.label ? <p className={styles.labelLine}>{view.label}</p> : null}
          {view.byline ? <p className={styles.byline}>{view.byline}</p> : null}
          {view.facts.length ? <dl className={styles.facts}>{view.facts.map(fact => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl> : null}
        </div>
      </div>
      <Faces faces={view.faces} />
    </>;
    case "place": return <>
      {view.image ? <div className={styles.lead}><Picture media={view.image} /></div> : null}
      <div className={styles.body}>
        <Cue view={view} />
        <Title view={view} />
        {view.label ? <p className={styles.labelLine}>{view.label}</p> : null}
        {view.description ? <p className={styles.prose}>{view.description}</p> : null}
      </div>
    </>;
    case "faction": return <>
      <div className={styles.body} data-spacious>
        <Cue view={view} />
        <div className={styles.identity}>
          <span className={styles.emblem} aria-hidden="true">{view.emblem}</span>
          <div className={styles.names}><Title view={view} />{view.label ? <p className={styles.labelLine}>{view.label}</p> : null}</div>
        </div>
        {view.quote ? <p className={styles.quote}>{view.quote}</p> : null}
      </div>
      <Faces faces={view.faces} />
    </>;
    case "artifact": return <>
      <div className={styles.plate}>{view.image ? <div className={styles.object}><Picture media={view.image} /></div> : <span className={styles.emblem} data-initials aria-hidden="true">{view.initials}</span>}</div>
      <div className={styles.body}>
        <Cue view={view} />
        <Title view={view} />
        {view.quote ? <p className={styles.quote}>{view.quote}</p> : null}
      </div>
      {view.holder ? <footer className={styles.footer}><Glyph name="character" size={14} /><span>Held by {view.holder}</span></footer> : null}
    </>;
    case "source": return <>
      <div className={styles.sourceSplit}>
        <div className={styles.body} data-flush>
          <Cue view={view} />
          <Title view={view} />
          {view.label ? <p className={styles.labelLine}>{view.label}</p> : null}
          {view.description ? <p className={styles.prose}>{view.description}</p> : null}
        </div>
        {view.scan ? <div className={styles.scan}><Picture media={view.scan} />{view.pages ? <span className={styles.pages}>{view.pages}</span> : null}</div> : null}
      </div>
      {view.confidence || view.citedBy ? <footer className={styles.footer}>
        {view.confidence ? <><Glyph name="check" size={14} /><span>{view.confidence}</span></> : null}
        {view.confidence && view.citedBy ? <span className={styles.dot} aria-hidden="true">·</span> : null}
        {view.citedBy ? <span>cited by {view.citedBy} {view.citedBy === 1 ? "thread" : "threads"}</span> : null}
      </footer> : null}
    </>;
    case "event": return <div className={styles.dated}>
      <span className={styles.spine} aria-hidden="true" />
      <div className={styles.body}>
        <Cue view={view} />
        {view.date ? <p className={styles.date}>{view.date}</p> : null}
        <Title view={view} />
        {view.description ? <p className={styles.prose}>{view.description}</p> : null}
        {view.where ? <p className={styles.where}><Glyph name="place" size={14} />{view.where}</p> : null}
      </div>
    </div>;
    case "thread": return <>
      <div className={styles.body} data-spacious>
        <Cue view={view}>{view.pressure ? <span className={styles.pressure}>
          <span className={styles.ticks} aria-hidden="true">{[1, 2, 3, 4].map(tick => <i key={tick} data-on={tick <= PRESSURE_TICKS[view.pressure!] || undefined} />)}</span>
          {view.pressure}
        </span> : null}</Cue>
        <Title view={view} />
        {view.question ? <div className={styles.question}><span>Open question</span><p>{view.question}</p></div> : null}
      </div>
      {view.progress || view.movedIn ? <footer className={styles.footer}>
        {view.progress ? <span className={styles.progress} role="img" aria-label={`${view.progress.established} of ${view.progress.total} beats established`}>
          <span className={styles.beads} aria-hidden="true">{threadBeads(view.progress).map((filled, index) => <i key={index} data-filled={filled || undefined} />)}</span>
          <span aria-hidden="true">{view.progress.established} of {view.progress.total}</span>
        </span> : null}
        <span className={styles.spacer} />
        {view.movedIn ? <span>moved in Session {view.movedIn}</span> : null}
      </footer> : null}
    </>;
    default: return <>
      {view.image ? <div className={styles.lead}><Picture media={view.image} /></div> : null}
      <div className={styles.body} data-spacious>
        <Cue view={view} />
        {view.text ? <p className={styles.fragment} data-card-title data-compact={view.image ? true : undefined}>{view.text}</p> : null}
        {view.context ? <p className={styles.context}>{view.context}</p> : null}
      </div>
    </>;
  }
}

function Cue({ view, children }: { view: WorldCardView; children?: React.ReactNode }) {
  const cue = CUE[view.family];
  return <div className={styles.header}>
    <span className={styles.cue}><Glyph name={cue.glyph} size={14} />{cue.label}</span>
    <span className={styles.spacer} />
    {view.pencil ? <span className={styles.pencil}>Pencil</span> : null}
    {children}
  </div>;
}

function Title({ view }: { view: WorldCardView }) {
  return <h2 className={styles.title} data-card-title>{view.title}</h2>;
}

/** Missing or failed imagery collapses rather than leaving an empty frame. */
function Picture({ media }: { media: CardMedia }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [media.src]);
  if (failed) return null;
  // Authored media may be external; no image-optimizer allowlist.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={styles.picture} data-shared="media" src={media.src} alt={media.alt} style={{ objectPosition: media.position }} loading="lazy" draggable={false} onError={() => setFailed(true)} />;
}

function Faces({ faces }: { faces: CardFaces | null }) {
  if (!faces) return null;
  const names = faces.faces.map(face => face.name).join(", ");
  return <footer className={styles.footer}>
    <span>{faces.label}</span>
    <span className={styles.spacer} />
    <span className={styles.faces} role="img" aria-label={`${faces.label}: ${names}${faces.more ? ` and ${faces.more} more` : ""}`}>
      {faces.faces.map(face => face.image
        // eslint-disable-next-line @next/next/no-img-element
        ? <img key={face.objectId} className={styles.face} src={face.image} alt="" loading="lazy" draggable={false} />
        : <span key={face.objectId} className={styles.face}>{face.initials}</span>)}
    </span>
    {faces.more ? <span aria-hidden="true">+{faces.more}</span> : null}
  </footer>;
}
