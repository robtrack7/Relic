"use client";

import type { Claim, DeskCard, Link } from "@/lib/world/model";
import { objectFamily, objectMedia, type Disclosure } from "@/lib/world/object-presentation";
import type { StoryDevelopment } from "@/lib/world/object-projection";
import { displayTitle, type ObjectCardContentProps } from "./card-content";
import { CharacterExpandedCard, PORTRAIT_FOCAL } from "./character-card";
import { ArtifactExpandedCard, EventExpandedCard, FactionExpandedCard } from "./family-cards";
import { FragmentCard, PlaceExpandedCard, SourceExpandedCard } from "./material-cards";
import { ObjectGlyph, ObjectMedia, ObjectMonogram } from "./object-parts";
import { ThreadExpandedCard } from "./thread-card";
import { WorldCard } from "./world-card";
import styles from "./recognition-card.module.css";

type FaceProps = {
  card: DeskCard;
  claims: readonly Claim[];
  links: readonly Link[];
  developments: readonly StoryDevelopment[];
  disclosure: Disclosure;
  onFollow?: (link: Link) => void;
};

const MARKED = new Set(["character", "faction", "artifact"]);

/**
 * DSK-026 far tier: the same Small Card simplified to image or mark, a type
 * cue and the name. The name counter-scales against the Desk camera so it is
 * never rendered below 11px on screen.
 */
export function FarRecognitionCard({ card }: { card: DeskCard }) {
  const family = objectFamily(card);
  const media = Boolean(objectMedia(card));
  return <div className={styles.far} data-recognition="far" data-media={media || undefined}>
    {media ? <div className={styles.farImage}><ObjectMedia card={card} className={styles.fill} focal={family === "character" ? PORTRAIT_FOCAL : undefined}/></div>
      : MARKED.has(family) ? <ObjectMonogram title={displayTitle(card)} className={styles.farMark}/> : null}
    <div className={styles.farName}>
      <ObjectGlyph family={family} className={styles.farGlyph}/>
      <h2 data-card-title>{displayTitle(card)}</h2>
    </div>
  </div>;
}

/**
 * Selects the face for a disclosure: far → the simplified marker, card → the
 * World Card (Figma 45:584), expanded → the family's expanded composition.
 * Shell, selection and motion stay with the host.
 */
export function RecognitionFace({ card, claims, links, developments, disclosure, onFollow }: FaceProps) {
  if (disclosure === "marker") return <FarRecognitionCard card={card}/>;
  if (disclosure === "card") return <WorldCard card={card} claims={claims} links={links}/>;
  const props: ObjectCardContentProps = { card, claims, links, onFollow };
  switch (objectFamily(card)) {
    case "character": return <CharacterExpandedCard {...props}/>;
    case "place": return <PlaceExpandedCard {...props}/>;
    case "thread": return <ThreadExpandedCard {...props} developments={developments}/>;
    case "source": return <SourceExpandedCard {...props}/>;
    case "faction": return <FactionExpandedCard {...props}/>;
    case "artifact": return <ArtifactExpandedCard {...props}/>;
    case "event": return <EventExpandedCard {...props}/>;
    default: return <FragmentCard {...props} expanded/>;
  }
}
