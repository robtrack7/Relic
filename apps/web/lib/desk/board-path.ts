/**
 * What zooming out of a board leads up to: the boards gone in through, never a parent.
 * Boards overlap, so the same place can be reached from two of them.
 * It lives in the address, so a reload keeps it. Going back to where the GM just was is `places.ts`.
 */
const LONGEST = 8;

/** The boards passed through to get here, oldest first. Anything unknown or repeated is left out. */
export function readPath(via: string | null | undefined, here: string, known: ReadonlySet<string>): string[] {
  const seen = new Set([here]);
  return (via ?? "").split(".").filter(id => known.has(id) && !seen.has(id) && (seen.add(id), true)).slice(-LONGEST);
}

/** Going to a board already passed through is going back to it, not round in a circle. */
export function pathTo(target: string, path: readonly string[], here: string): string[] {
  const route = [...path, here], at = route.indexOf(target);
  return (at < 0 ? route : route.slice(0, at)).slice(-LONGEST);
}

/** A thread seen on its own in the story. */
export const threadHref = (thread: string) => `/narrative?thread=${thread}`;

/** Inside one scene. */
export const sceneHref = (scene: string) => `/narrative?source=${scene}&inside=1`;
/** A board opened out of a scene, which zooming out then leads up to. */
export const boardFromScene = (board: string, scene: string) => `/c/${board}?scene=${scene}`;

export const boardHref = (id: string, path: readonly string[] = []) => `/c/${id}${path.length ? `?via=${path.join(".")}` : ""}`;
