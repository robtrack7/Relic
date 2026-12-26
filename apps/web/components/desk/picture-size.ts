import type { DeskCard } from "@/lib/world/model";
import { objectMedia, wornFace } from "@/lib/world/object-presentation";
import type { BoardFace } from "@/lib/world/model";

type Size = { width: number; height: number };
/** A card is a card, but a picture can cover the table. */
const CARD = { least: { width: 180, height: 120 }, most: { width: 720, height: 640 } }, PICTURE = { least: { width: 96, height: 64 }, most: { width: 4000, height: 4000 } };
/** Wider than this, a picture is something to put cards on. */
export const BACKDROP = 420;

/** The card is the picture and nothing else, so it keeps the picture's shape. */
export const isPicture = (card: DeskCard, board: BoardFace = "editorial") => !!objectMedia(card) && wornFace(card, board) === "full-art";
/** Moving or choosing one of these leaves it under whatever stands on it. */
export const isBackdrop = (card: DeskCard) => card.layout.width >= BACKDROP && isPicture(card);

const within = (value: number, least: number, most: number) => Math.round(Math.min(most, Math.max(least, value)));
export function cardSize(width: number, height: number, picture = false): Size {
  const { least, most } = picture ? PICTURE : CARD;
  if (!picture) return { width: within(width, least.width, most.width), height: within(height, least.height, most.height) };
  // Held to its limits as one thing, or the picture would be cropped by them.
  const by = Math.min(Math.max(1, least.width / width, least.height / height), most.width / width, most.height / height);
  return { width: within(width * by, 1, most.width), height: within(height * by, 1, most.height) };
}

/** As large as it is, or as large as there is room for. */
export function fitInto(picture: Size, room: Size): Size {
  const by = Math.min(1, room.width / picture.width, room.height / picture.height);
  return cardSize(picture.width * by, picture.height * by, true);
}

/** Pictures in rows, around the point they were dropped at. Returns each one's centre. */
export function rowsAround(sizes: readonly Size[], at: { x: number; y: number }, gap = 24): { x: number; y: number }[] {
  const across = Math.ceil(Math.sqrt(sizes.length)), rows = Array.from({ length: Math.ceil(sizes.length / across) }, (_, r) => sizes.slice(r * across, (r + 1) * across));
  const tall = rows.map(row => Math.max(...row.map(s => s.height))), left = at.x - Math.max(...rows.map(row => row.reduce((sum, s) => sum + s.width + gap, -gap))) / 2;
  let top = at.y - tall.reduce((sum, h) => sum + h + gap, -gap) / 2;
  return rows.flatMap((row, r) => {
    let x = left; const y = top; top += tall[r]! + gap;
    return row.map(s => { const centre = { x: x + s.width / 2, y: y + s.height / 2 }; x += s.width + gap; return centre; });
  });
}

/** How big a picture really is. */
export function naturalSize(src: string): Promise<Size | null> {
  return new Promise(resolve => {
    const image = new Image();
    image.onload = () => resolve(image.naturalWidth ? { width: image.naturalWidth, height: image.naturalHeight } : null);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}
