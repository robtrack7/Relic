/** One shelf for the whole world, whichever view it is seen from. */
import { isLoose, type Entity, type EntityKind, type StoryDoc } from "./model";

export type ShelfItem = Readonly<{ id: string; title: string; image?: string;
  /** An idea or scene with no place yet, an event the world holds, or a record set aside from a board. */
  is: "idea" | "event" | "card"; kind?: EntityKind }>;

export function shelfItems({ story, layout }: StoryDoc, entities: ReadonlyMap<string, Entity>): ShelfItem[] {
  const scenes = new Map(story.scenes.map(s => [s.id, s]));
  return [
    ...layout.shelf.flatMap(id => { const s = scenes.get(id); return s ? [{ id, title: s.title || "Picture", is: isLoose(s) ? "event" as const : "idea" as const, ...(s.image ? { image: s.image } : {}) }] : []; }),
    ...(layout.kept ?? []).flatMap(id => { const e = entities.get(id); return e ? [{ id, title: e.name, is: "card" as const, kind: e.kind, ...(e.image ? { image: e.image } : {}) }] : []; })
  ];
}

export type ShelfChange =
  | Readonly<{ do: "jot"; id: string; title: string; image?: string }>
  | Readonly<{ do: "aside"; ids: readonly string[] }>
  /** Onto a board. */
  | Readonly<{ do: "take"; id: string }>
  /** Off the shelf for good. An idea goes; a record only leaves the shelf. */
  | Readonly<{ do: "drop"; id: string }>;
export type ShelfAnswer = Readonly<{ items: readonly ShelfItem[]; /** The record to put on the board. */ placed?: string }> | Readonly<{ problem: string }>;
