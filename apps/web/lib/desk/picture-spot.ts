/** Where a spot on a picture falls on the card that shows it. */
import type { Point, Rect, Size } from "./viewport";

/** The whole picture, in the card's own units. A picture that fills its card is cropped, so this can reach past the edges. */
export function pictureBox(card: Size, picture: Size | null, focal = "50% 50%"): Rect {
  if (!picture?.width || !picture.height) return { x: 0, y: 0, ...card };
  const by = Math.max(card.width / picture.width, card.height / picture.height), width = picture.width * by, height = picture.height * by;
  const [fx = 50, fy = 50] = focal.split(/\s+/).map(part => Number.parseFloat(part)).map(part => Number.isFinite(part) ? part : 50);
  return { x: (card.width - width) * fx / 100, y: (card.height - height) * fy / 100, width, height };
}
export const spotOnCard = (box: Rect, spot: Point): Point => ({ x: box.x + spot.x * box.width, y: box.y + spot.y * box.height });
const part = (value: number) => Math.min(1, Math.max(0, value));
export const spotOnPicture = (box: Rect, at: Point): Point => ({ x: part((at.x - box.x) / box.width), y: part((at.y - box.y) / box.height) });
export const isShown = (card: Size, at: Point) => at.x >= 0 && at.y >= 0 && at.x <= card.width && at.y <= card.height;
