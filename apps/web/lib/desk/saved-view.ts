/** Where the GM left each board (BRD-005): kept on this device, and never part of the world. */
import { clampScale, type Size, type Viewport } from "./viewport";

type Kept = { x: number; y: number; scale: number };
const key = (board: string) => `relic.board.view.${board}`;

/** The middle of the view is what is kept, so a window of another size opens on the same thing. */
export function keepView(board: string, view: Viewport, size: Size) {
  if (!size.width || !size.height) return;
  const kept: Kept = { x: (size.width / 2 - view.x) / view.scale, y: (size.height / 2 - view.y) / view.scale, scale: view.scale };
  try { localStorage.setItem(key(board), JSON.stringify(kept)); } catch { /* a private window remembers nothing */ }
}

export function keptView(board: string, size: Size): Viewport | null {
  try {
    const kept = JSON.parse(localStorage.getItem(key(board)) ?? "null") as Kept | null;
    if (!kept || ![kept.x, kept.y, kept.scale].every(Number.isFinite)) return null;
    const scale = clampScale(kept.scale);
    return { x: size.width / 2 - kept.x * scale, y: size.height / 2 - kept.y * scale, scale };
  } catch { return null; }
}

const RECENT = 30, recentKey = (world: string) => `relic.boards.recent.${world}`;
/** Boards opened on this device, the latest first. */
export function recentBoards(world: string): string[] {
  try { const ids = JSON.parse(localStorage.getItem(recentKey(world)) ?? "[]"); return Array.isArray(ids) ? ids.filter(id => typeof id === "string") : []; } catch { return []; }
}
export function visitBoard(world: string, board: string) {
  try { localStorage.setItem(recentKey(world), JSON.stringify([board, ...recentBoards(world).filter(id => id !== board)].slice(0, RECENT))); } catch { /* the same */ }
}
