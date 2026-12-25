"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";

import { Glyph, type GlyphName } from "@/components/ui/glyph";
import { DEFAULT_CARD_HEIGHT, type BoardFace, type Claim, type DeskCard, type Link } from "@/lib/world/model";
import { objectInitials, objectMedia, wornFace } from "@/lib/world/object-presentation";
import { expandedCardView, PRESSURE_TICKS, roomyCardView, threadBeads, worldCardView, type CardFaces, type CardMedia, type WorldCardView } from "@/lib/world/world-card";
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

/** Opens what a card is tied to, in an orbit around it. Only the Desk offers it, and only with detail on zoom. */
export type CardTies = Readonly<{ count: number; open: boolean; onOpen: (byKey: boolean) => void; onEnter: () => void; onLeave: () => void }>;
export const CardTiesContext = createContext<CardTies | null>(null);

/**
 * The World Card (Figma 45:584): the Desk's card-level face for every family.
 * Shared grammar — type cue, identity lockup, maturity as the shell's edge
 * plus a quiet "Pencil" word only while unfinished — and a family-owned
 * composition. All content comes from `worldCardView`.
 */
export function WorldCard({ card, claims, links, close = false }: { card: DeskCard; claims: readonly Claim[]; links: readonly Link[]; /** Seen from close up: whatever room that gives fills as a bigger card would. */ close?: boolean }) {
  const view = worldCardView(card, claims, links);
  const media = objectMedia(card) ?? null, board = useContext(BoardFaceContext);
  const chosen = wornFace(card, board), roomy = close || card.layout.height > DEFAULT_CARD_HEIGHT + 40;
  const more = roomy ? <More {...roomyCardView(card, claims, links)} /> : null;
  // A chosen face is the same object seen another way. Full art without art would be an empty frame.
  const body = chosen === "full-art" && media ? <FullArt view={view} media={media} />
    : chosen === "compact" ? <Compact view={view} media={media} />
    : chosen === "written" ? <Written view={view} media={media} prose={expandedCardView(card, claims, links).prose} more={roomy ? <More text={expandedCardView(card, claims, links).full} facts={[]} ties={null} /> : null} />
    : face(view, more);
  return <div className={styles.card} data-family={view.family} data-composition={chosen} data-roomy={roomy || undefined} data-recognition="small">{body}</div>;
}

/** Whatever room is left under a card's own words. It takes none itself, so making a card bigger only ever reveals. */
function More({ text, facts, ties }: { text: string | null; facts: readonly { label: string; value: string }[]; ties: string | null }) {
  const box = useRef<HTMLDivElement>(null);
  /* Whole lines only, so the writing ends in "…" where it is cut rather than partway down a line. */
  useLayoutEffect(() => {
    const node = box.current, words = node?.querySelector<HTMLElement>("p");
    if (!node || !text || !words || typeof ResizeObserver === "undefined") return;
    const fit = () => {
      const strips = [...node.querySelectorAll<HTMLElement>("[data-strip]")].reduce((sum, strip) => sum + strip.offsetHeight, 0);
      const lines = Math.floor((node.clientHeight - strips - 6) / (Number.parseFloat(getComputedStyle(words).lineHeight) || 21));
      words.style.display = lines < 1 ? "none" : "";
      words.style.setProperty("-webkit-line-clamp", String(Math.max(1, lines)));
    };
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    return () => observer.disconnect();
  }, [text, ties, facts.length]);
  if (!text && !facts.length && !ties) return null;
  return <div ref={box} className={styles.more} data-more><div>
    {text ? <p className={styles.rest}>{text}</p> : null}
    {ties ? <p className={styles.moreTies} data-strip>{ties}</p> : null}
    {facts.length ? <dl className={styles.moreFacts} data-strip>{facts.map(fact => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl> : null}
  </div></div>;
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
function Written({ view, media, prose, more }: { view: WorldCardView; media: CardMedia | null; prose: string | null; more: React.ReactNode }) {
  return <div className={styles.written}>
    <Cue view={view} /><Title view={view} />
    {more ?? (prose ? <p className={styles.writing}>{prose}</p> : null)}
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

function face(view: WorldCardView, more: React.ReactNode) {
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
          {more}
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
        {more}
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
        {more}
      </div>
      <Faces faces={view.faces} />
    </>;
    case "artifact": return <>
      <div className={styles.plate}>{view.image ? <div className={styles.object}><Picture media={view.image} /></div> : <span className={styles.emblem} data-initials aria-hidden="true">{view.initials}</span>}</div>
      <div className={styles.body}>
        <Cue view={view} />
        <Title view={view} />
        {view.quote ? <p className={styles.quote}>{view.quote}</p> : null}
        {more}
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
          {more}
        </div>
        {view.scan ? <div className={styles.scan}><Picture media={view.scan} />{view.pages ? <span className={styles.pages}>{view.pages}</span> : null}</div> : null}
      </div>
      {view.extent || view.citedBy ? <footer className={styles.footer}>
        {view.extent ? <span>{view.extent}</span> : null}
        {view.extent && view.citedBy ? <span className={styles.dot} aria-hidden="true">·</span> : null}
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
        {more}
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
        {more}
      </div>
      {view.progress || view.movedIn ? <footer className={styles.footer}>
        {view.progress ? <span className={styles.progress} role="img" aria-label={`${view.progress.established} of ${view.progress.total}`}>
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
    {"faces" in view && view.faces ? null : <TiesButton label="Connections" />}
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
    <TiesButton label={faces.label}><span className={styles.faces} role="img" aria-label={`${faces.label}: ${names}${faces.more ? ` and ${faces.more} more` : ""}`}>
      {faces.faces.map(face => face.image
        // eslint-disable-next-line @next/next/no-img-element
        ? <img key={face.objectId} className={styles.face} src={face.image} alt="" loading="lazy" draggable={false} />
        : <span key={face.objectId} className={styles.face}>{face.initials}</span>)}
    </span>
    {faces.more ? <span aria-hidden="true">+{faces.more}</span> : null}</TiesButton>
  </footer>;
}

/** The faces themselves where a card has them, a small count where it does not. */
function TiesButton({ label, children }: { label: string; children?: React.ReactNode }) {
  const ties = useContext(CardTiesContext);
  if (!ties?.count) return children;
  return <button type="button" className={styles.tiesButton} aria-expanded={ties.open} aria-label={`${label}: show ${ties.count === 1 ? "the connection" : `all ${ties.count} connections`}`}
    onPointerEnter={ties.onEnter} onPointerLeave={ties.onLeave} onClick={event => ties.onOpen(event.detail === 0)}>
    {children ?? <><Glyph name="connect" size={12} />{ties.count}</>}
  </button>;
}
