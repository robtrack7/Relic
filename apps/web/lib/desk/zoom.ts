/**
 * Semantic zoom: what a card *says* at a given scale.
 *
 * Zoom changes information, not pixel size. A card at far zoom is not a small
 * card — it is the same object showing less of itself, because at that scale
 * the question is "what is over there" rather than "what does it say".
 */

export type Overview = "individual" | "miniature" | "cluster";
export function overviewFor(scale:number,previous:Overview="individual"):Overview {
  if(scale < (previous==="cluster" ? .165 : .15)) return "cluster";
  if(scale < (previous!=="individual" ? .315 : .30)) return "miniature";
  return "individual";
}

// Anchors are chosen in identity order and indexed in world space, independent of pan.
// Bound the distance from the anchor so a long chain never joins an entire board.
export function clusterCards<T extends {cardId:string;layout:{x:number;y:number;width:number;height:number}}>(
  cards:readonly T[],scale:number,groupOf:(card:T)=>string=()=>""
){
  type Group={x:number;y:number;members:T[]};
  const groups:Group[]=[], bins=new Map<string,Group[]>();
  const radius=56/scale;
  for(const card of [...cards].sort((a,b)=>a.cardId.localeCompare(b.cardId))){
    const x=card.layout.x+card.layout.width/2,y=card.layout.y+card.layout.height/2;
    const col=Math.floor(x/radius),row=Math.floor(y/radius),scope=groupOf(card);
    const key=(a:number,b:number)=>scope+"/"+a+"/"+b;
    let closest:Group|undefined, distance=radius;
    for(let a=col-1;a<=col+1;a++) for(let b=row-1;b<=row+1;b++){
      for(const group of bins.get(key(a,b))??[]){
        const d=Math.hypot(group.x-x,group.y-y);
        if(d<distance){closest=group;distance=d;}
      }
    }
    if(closest){closest.members.push(card);continue;}
    const group={x,y,members:[card]};
    groups.push(group);
    const bin=key(col,row);
    bins.set(bin,[...bins.get(bin)??[],group]);
  }
  return groups.filter(g=>g.members.length>1);
}

export type Tier = "far" | "mid" | "near";

/** Below this, a card is a mark in a cluster. */
export const FAR_EDGE = 0.45;
/** Above this, a card can afford prose, provenance and every claim. */
export const NEAR_EDGE = 1.4;

/**
 * How far past a boundary the scale must travel before the tier changes.
 *
 * Without this, a card sitting exactly on a threshold rewrites itself on every
 * frame of a pan or a trackpad pinch. The tier you are in widens its own
 * boundary, so leaving costs more than staying.
 */
export const HYSTERESIS = 0.05;

function step(scale: number, from: Tier): Tier {
  switch (from) {
    case "far":
      return scale >= FAR_EDGE + HYSTERESIS ? "mid" : "far";
    case "near":
      return scale <= NEAR_EDGE - HYSTERESIS ? "mid" : "near";
    case "mid":
      if (scale <= FAR_EDGE - HYSTERESIS) return "far";
      if (scale >= NEAR_EDGE + HYSTERESIS) return "near";
      return "mid";
  }
}

export function tierFor(scale: number, previous: Tier = "mid"): Tier {
  if (!Number.isFinite(scale)) return previous;

  // Settles rather than moving one tier per call. Fit-to-bounds can take the
  // scale from 0.2 to 4 in a single step, and a tier that advanced only one
  // level would stay a level short until something else happened to move the
  // scale again.
  let tier = previous;
  for (let guard = 0; guard < 2; guard += 1) {
    const next = step(scale, tier);
    if (next === tier) break;
    tier = next;
  }
  return tier;
}

/** From here the card in the middle of the view is read whole. */
export const FULL_EDGE = 2.6;
type Placed = Readonly<{ cardId: string; layout: Readonly<{ x: number; y: number; width: number; height: number }> }>;
/**
 * Detail on zoom: which cards are near enough to say more, and the one being
 * read whole. Only what is in view is asked to, so a large board costs no more
 * than a small one, and the saved size of a card never changes.
 */
export function closeUp<T extends Placed>(cards: readonly T[], view: Readonly<{ x: number; y: number; scale: number }>, size: Readonly<{ width: number; height: number }>, tier: Tier, wasFull = false): { seen: ReadonlySet<string>; full: string | null } {
  const seen = new Set<string>();
  if (tier !== "near" || !size.width || !size.height) return { seen, full: null };
  const left = -view.x / view.scale, top = -view.y / view.scale, right = left + size.width / view.scale, bottom = top + size.height / view.scale;
  const cx = (left + right) / 2, cy = (top + bottom) / 2, reading = view.scale >= FULL_EDGE - (wasFull ? HYSTERESIS * 2 : 0);
  let full: string | null = null, nearest = 120 / view.scale;
  for (const { cardId, layout: { x, y, width, height } } of cards) {
    if (x > right || y > bottom || x + width < left || y + height < top) continue;
    seen.add(cardId);
    const away = Math.hypot(Math.max(x - cx, 0, cx - x - width), Math.max(y - cy, 0, cy - y - height));
    if (reading && away < nearest) { full = cardId; nearest = away; }
  }
  return { seen, full };
}

/**
 * How many standing claims a card shows.
 *
 * Far shows none — the name is the whole message. Near shows everything,
 * because the reader has deliberately come close enough to ask.
 */
export function claimBudget(tier: Tier): number {
  switch (tier) {
    case "far":
      return 0;
    case "mid":
      return 4;
    case "near":
      return Number.POSITIVE_INFINITY;
  }
}
