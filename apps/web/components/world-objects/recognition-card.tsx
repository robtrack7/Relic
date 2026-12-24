"use client";

import type { CSSProperties } from "react";
import type { Claim, DeskCard, Link } from "@/lib/world/model";
import { objectMedia, type Disclosure } from "@/lib/world/object-presentation";
import type { StoryDevelopment } from "@/lib/world/object-projection";
import { worldCardView } from "@/lib/world/world-card";
import { ExpandedCard } from "./expanded-card";
import { ObjectGlyph, ObjectMedia, ObjectMonogram } from "./object-parts";
import { Pressure, WorldCard } from "./world-card";
import styles from "./recognition-card.module.css";

/** Portrait crops keep the face's focal point at this fraction of the frame height. */
const PORTRAIT_FOCAL = 0.4;

type FaceProps = {
  card: DeskCard;
  claims: readonly Claim[];
  links: readonly Link[];
  developments: readonly StoryDevelopment[];
  disclosure: Disclosure;
  onFollow?: (link: Link) => void;
};

/** Letters in the longest word, so a name can be set small enough that no word breaks. */
const longestWord = (text: string) => Math.min(14, Math.max(1, ...text.slice(0, 80).split(/[\s—–-]+/).map(word => word.length)));

const MARKED = new Set(["character", "faction", "artifact"]);

/**
 * DSK-026 far tier (Figma 49:69 §9): the same card simplified in its own
 * footprint. The lead stays where the Card keeps it, a Thread leads with its
 * pressure, a Fragment is its opening words. The name counter-scales against
 * the Desk camera so it is never rendered below 11px on screen, then clamps.
 */
export function FarRecognitionCard({ card, claims = [], links = [] }: { card: DeskCard; claims?: readonly Claim[]; links?: readonly Link[] }) {
  const view = worldCardView(card, claims, links);
  const media = Boolean(objectMedia(card)), words = view.family === "fragment" || view.family === "note";
  return <div className={styles.far} data-recognition="far" data-family={view.family} data-media={media || undefined}>
    {media ? <div className={styles.farImage}><ObjectMedia card={card} className={styles.fill} focal={view.family === "character" ? PORTRAIT_FOCAL : undefined}/></div>
      : MARKED.has(view.family) ? <ObjectMonogram title={view.title} className={styles.farMark}/> : null}
    {media && words && !view.name && !view.text ? null : <div className={styles.farName} style={{ "--far-letters": longestWord(words && view.text ? view.text : view.title) } as CSSProperties}>
      {view.family === "thread" && view.pressure ? <span className={styles.farTicks}><Pressure level={view.pressure}/></span> : <ObjectGlyph family={view.family} className={styles.farGlyph}/>}
      <h2 data-card-title>{words && view.text ? view.text : view.title}</h2>
    </div>}
  </div>;
}

/**
 * Selects the face for a disclosure: far → the simplified marker, card → the
 * World Card (Figma 45:584), expanded → the Expanded Card. Shell, selection
 * and motion stay with the host.
 */
export function RecognitionFace({ card, claims, links, developments, disclosure, onFollow }: FaceProps) {
  if (disclosure === "marker") return <FarRecognitionCard card={card} claims={claims} links={links}/>;
  if (disclosure === "card") return <WorldCard card={card} claims={claims} links={links}/>;
  return <ExpandedCard card={card} claims={claims} links={links} developments={developments} onFollow={onFollow}/>;
}
