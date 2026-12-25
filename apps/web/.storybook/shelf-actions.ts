import { fn } from "storybook/test";
import type { Played } from "@/lib/story/play";
import type { LibraryScene } from "@/lib/story/scenes";
import type { ShelfAnswer, ShelfChange, ShelfItem } from "@/lib/story/shelf";

/** A shelf that lasts as long as the story does. */
let items: readonly ShelfItem[] = [];
export const setShelf = (next: readonly ShelfItem[]) => { items = next; };
export const openShelf = async () => items;
export async function shelve(change: ShelfChange): Promise<ShelfAnswer> {
  if (change.do === "jot") items = [...items, { id: change.id, title: change.title, is: "idea", ...(change.image ? { image: change.image } : {}) }];
  else if (change.do === "aside") items = [...items, ...change.ids.map(id => ({ id, title: "Set aside", is: "card" as const }))];
  else items = items.filter(i => i.id !== change.id);
  return { items, ...(change.do === "take" ? { placed: change.id } : {}) };
}
export const readScenesAction = async (): Promise<readonly LibraryScene[]> => [];
/** A scene supplies its own answer, usually the session it opened with, moved on. */
export const playAction = fn(async (_: { sessionId: string; scene: string; beat?: string; unplayed?: boolean }): Promise<Played> => ({ problem: "Nothing to play here." }));
export const beginSceneAction = fn(async (raw: { objectId: string; title: string }): Promise<string | null> => raw.title ? "00000000-0000-4000-8000-000000000001" : null);
