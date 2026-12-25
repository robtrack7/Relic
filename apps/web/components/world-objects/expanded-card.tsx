"use client";

import { Glyph } from "@/components/ui/glyph";
import type { Claim, DeskCard, Link } from "@/lib/world/model";
import { objectInitials } from "@/lib/world/object-presentation";
import type { StoryDevelopment } from "@/lib/world/object-projection";
import { relationshipPhrase } from "@/lib/world/relationship-types";
import { expandedCardView, worldCardView, type WorldCardView } from "@/lib/world/world-card";
import { Cue, Picture, Pressure, Title } from "./world-card";
import face from "./world-card.module.css";
import styles from "./expanded-card.module.css";

/**
 * The Expanded Card (Figma 49:69 §1): enough to use without leaving the Board.
 * Every family keeps the Card's cue, lockup and lead, then adds one paragraph,
 * at most three facts across a strip, and its ties. Actions stay in the tray.
 */
export function ExpandedCard({ card, claims, links, developments, onFollow, fill = false }: { /** Fills the room it is given, and scrolls when there is more to say. */ fill?: boolean; card: DeskCard; claims: readonly Claim[]; links: readonly Link[]; developments: readonly StoryDevelopment[]; onFollow?: (link: Link) => void }) {
  const view = worldCardView(card, claims, links), more = expandedCardView(card, claims, links, developments);
  const sized = fill || card.presentation?.reading?.height !== undefined;
  return <div className={styles.expanded} data-sized={sized || undefined} data-fill={fill || undefined} data-family={view.family} data-recognition="expanded">
    <div className={styles.lead}>
      <Lead view={view} />
      <div className={styles.body} data-reading={fill || undefined}>
        <Cue view={view}>{view.family === "thread" && view.pressure ? <span className={face.pressure}><Pressure level={view.pressure} />{view.pressure}</span> : null}</Cue>
        {view.family === "event" && view.date ? <p className={face.date}>{view.date}</p> : null}
        {(view.family === "fragment" && view.name) || (view.family !== "fragment" && view.family !== "note") ? <Title view={view} /> : view.text ? <p className={styles.words} data-card-title>{view.text}</p> : null}
        {more.label ? <p className={face.labelLine}>{more.label}</p> : null}
        {view.family === "character" && view.byline ? <p className={face.byline}>{view.byline}</p> : null}
        {"quote" in view && view.quote ? <p className={face.quote}>{view.quote}</p> : null}
        {view.family === "thread" && view.question ? <div className={face.question}><span>Open question</span><p>{view.question}</p></div> : null}
        {more.full ? <p className={styles.prose} data-identity-statement>{more.full}</p> : null}
        {more.quote ? <p className={face.quote}>{more.quote}</p> : null}
        {more.notes.map(note => <section key={note.label} className={styles.notes} aria-label={note.label}><h3>{note.label}</h3><ul>{note.items.map((item, index) => <li key={index}>{item}</li>)}</ul></section>)}
        {/* Read whole, it names everything it is tied to, and how. */}
        {fill && links.length ? <section className={styles.notes} aria-label="Connections"><h3>Connections</h3><ul className={styles.all}>{[...new Map(links.map(link => [`${link.claimKind}/${link.direction}/${link.other.objectId}`, link])).entries()].map(([key, link]) => <li key={key}>
          <span>{relationshipPhrase(link.claimKind, link.direction)}</span> {onFollow ? <button type="button" onClick={() => onFollow(link)}>{link.other.label}</button> : link.other.label}</li>)}</ul></section> : null}
        {"context" in view && view.context ? <p className={face.context}>{view.context}</p> : null}
      </div>
    </div>
    {more.facts.length ? <dl className={styles.facts}>{more.facts.map(fact => <div key={fact.label}><dt>{fact.label}</dt><dd title={fact.value}>{fact.value}</dd></div>)}</dl> : null}
    {(more.ties && !fill) || (more.tail && !fill) ? <div className={styles.ties}>
      {more.ties ? <>
        <span className={styles.tiesLabel}>{more.ties.label}</span>
        <span className={face.faces} aria-hidden="true">{more.ties.links.map(link => link.other.image
          // eslint-disable-next-line @next/next/no-img-element
          ? <img key={link.other.objectId} className={face.face} src={link.other.image} alt="" loading="lazy" draggable={false} />
          : <span key={link.other.objectId} className={face.face}>{link.other.kind === "thread" ? <Glyph name="thread" size={12} /> : objectInitials(link.other.label)}</span>)}</span>
        <span className={styles.names}>{more.ties.links.map((link, index) => <span key={link.other.objectId}>{index ? <i aria-hidden="true"> · </i> : null}
          {onFollow ? <button type="button" title={`${relationshipPhrase(link.claimKind, link.direction)} · ${link.other.label}`} onClick={() => onFollow(link)}>{link.other.label}</button> : link.other.label}</span>)}{more.ties.more ? ` +${more.ties.more}` : ""}</span>
      </> : <span className={styles.names} />}
      {more.tail ? <span className={styles.tail}>{more.tail}</span> : null}
    </div> : null}
  </div>;
}

/** The family's lead, larger: portrait, picture, plate, emblem or scan. Threads and Fragments lead with words. */
function Lead({ view }: { view: WorldCardView }) {
  const mark = (letters: string) => <span className={styles.mark} data-initials aria-hidden="true">{letters}</span>;
  switch (view.family) {
    case "character": return <div className={styles.portrait}>{view.portrait ? <Picture media={view.portrait} /> : mark(view.initials)}{view.pc ? <span className={face.seal}>PC</span> : null}</div>;
    case "source": return view.scan ? <div className={styles.scan}><Picture media={view.scan} />{view.pages ? <span className={face.pages}>{view.pages}</span> : null}</div> : null;
    case "faction": return <div className={styles.emblem}>{mark(view.emblem)}</div>;
    case "artifact": return <div className={styles.plate}>{view.image ? <div><Picture media={view.image} /></div> : mark(view.initials)}</div>;
    case "place": case "fragment": case "note": return view.image ? <div className={styles.picture}><Picture media={view.image} /></div> : null;
    default: return null;
  }
}
