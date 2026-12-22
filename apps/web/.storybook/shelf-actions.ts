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
