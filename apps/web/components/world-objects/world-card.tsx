"use client";

import { createContext, useContext, useEffect, useState } from "react";

import { Glyph, type GlyphName } from "@/components/ui/glyph";
import type { BoardFace, Claim, DeskCard, Link } from "@/lib/world/model";
import { objectInitials, objectMedia, wornFace } from "@/lib/world/object-presentation";
import { expandedCardView, PRESSURE_TICKS, threadBeads, worldCardView, type CardFaces, type CardMedia, type WorldCardView } from "@/lib/world/world-card";
import styles from "./world-card.module.css";

const CUE: Record<WorldCardView["family"], { glyph: GlyphName; label: string }> = {
  character: { glyph: "character", label: "Character" }, place: { glyph: "place", label: "Place" },
  faction: { glyph: "faction", label: "Faction" }, artifact: { glyph: "artifact", label: "Artifact" },
  source: { glyph: "source", label: "Source" }, event: { glyph: "event", label: "Event" },
  thread: { glyph: "thread", label: "Thread" }, fragment: { glyph: "fragment", label: "Fragment" },
  note: { glyph: "fragment", label: "Note" }
};

/** The Board's own default, for cards that have not chosen a face. */
export const BoardFaceContext = createContext<BoardFace>("editorial");

/**
 * The World Card (Figma 45:584): the Desk's card-level face for every family.
 * Shared grammar — type cue, identity lockup, maturity as the shell's edge
 * plus a quiet "Pencil" word only while unfinished — and a family-owned
 * composition. All content comes from `worldCardView`.
 */
export function WorldCard({ card, claims, links }: { card: DeskCard; claims: readonly Claim[]; links: readonly Link[] }) {
  const view = worldCardView(card, claims, links);
  const media = objectMedia(card) ?? null, board = useContext(BoardFaceContext);
  const chosen = wornFace(card, board);
  // A chosen face is the same object seen another way. Full art without art would be an empty frame.
  const body = chosen === "full-art" && media ? <FullArt view={view} media={media} />
    : chosen === "compact" ? <Compact view={view} media={media} />
    : chosen === "written" ? <Written view={view} media={media} prose={expandedCardView(card, claims, links).prose} />
    : face(view);
  return <div className={styles.card} data-family={view.family} data-composition={chosen} data-recognition="small">{body}</div>;
}

/** Imagery carries the object: the picture is the card, its name set over it. */
function FullArt({ view, media }: { view: WorldCardView; media: CardMedia }) {
  return <div className={styles.fullArt}>
    <Picture media={media} />
    {/* A picture with no name of its own is left alone. */}
    {view.family === "fragment" && !view.name && !view.text ? null : <div className={styles.overArt}>{view.family === "fragment" ? <span className={styles.unseen}>Fragment</span> : <Cue view={view} />}<Title view={view} />{caption(view) ? <p className={styles.labelLine}>{caption(view)}</p> : null}</div>}
  </div>;
}

/** The writing carries it: the name, a few lines, and a small picture beside where it belongs. */
function Written({ view, media, prose }: { view: WorldCardView; media: CardMedia | null; prose: string | null }) {
  return <div className={styles.written}>
    <Cue view={view} /><Title view={view} />
    {prose ? <p className={styles.writing}>{prose}</p> : null}
    {media || caption(view) ? <div className={styles.belongs}>{media ? <span className={styles.thumb}><Picture media={media} /></span> : null}<span>{caption(view)}</span></div> : null}
  </div>;
}

/** One row, for dense Boards and rosters. */
function Compact({ view, media }: { view: WorldCardView; media: CardMedia | null }) {
  return <div className={styles.row}>
    <span className={styles.thumb}>{media ? <Picture media={media} /> : <b aria-hidden="true">{objectInitials(view.title)}</b>}</span>
    <span className={styles.rowText}><Title view={view} /><span>{[CUE[view.family].label, caption(view)].filter(Boolean).join(" · ")}</span>{view.pencil ? <span className={styles.unseen}>Pencil</span> : null}</span>
  </div>;
}

function caption(view: WorldCardView): string | null {
  return view.family === "artifact" && view.holder ? `Held by ${view.holder}` : view.family === "event" ? view.date ?? view.label : view.label;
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
          <Pressure level={view.pressure} />
          {view.pressure}
        </span> : null}</Cue>
        <Title view={view} />
        {view.question ? <div className={styles.question}><span>Open question</span><p>{view.question}</p></div> : null}
      </div>
      {view.progress || view.movedIn ? <footer className={styles.footer}>
        {view.progress ? <span className={styles.progress} role="img" aria-label={`${view.progress.established} of ${view.progress.total} beats settled`}>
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
        {view.name ? <Title view={view} /> : null}
        {view.name && view.label ? <p className={styles.labelLine}>{view.label}</p> : null}
        {view.text ? view.name ? <p className={styles.prose}>{view.text}</p> : <p className={styles.fragment} data-card-title data-compact={view.image ? true : undefined}>{view.text}</p> : null}
        {view.context ? <p className={styles.context}>{view.context}</p> : null}
      </div>
    </>;
  }
}

export function Cue({ view, children }: { view: WorldCardView; children?: React.ReactNode }) {
  const cue = CUE[view.family];
  return <div className={styles.header}>
    <span className={styles.cue}><Glyph name={cue.glyph} size={14} />{cue.label}</span>
    <span className={styles.spacer} />
    {/* The dashed edge says it to the eye; this says it to a screen reader. */}
    {view.pencil ? <span className={styles.unseen}>Pencil</span> : null}
    {children}
  </div>;
}

export function Pressure({ level }: { level: keyof typeof PRESSURE_TICKS }) {
  return <span className={styles.ticks} aria-hidden="true">{[1, 2, 3, 4].map(tick => <i key={tick} data-on={tick <= PRESSURE_TICKS[level] || undefined} />)}</span>;
}

export function Title({ view }: { view: WorldCardView }) {
  return <h2 className={styles.title} data-card-title>{view.title}</h2>;
}

/** Missing or failed imagery collapses rather than leaving an empty frame. */
export function Picture({ media }: { media: CardMedia }) {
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
