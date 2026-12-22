"use server";

import { revalidatePath } from "next/cache";
import { readImage, UUID } from "@/lib/story/canvas";
import type { ShelfAnswer, ShelfChange, ShelfItem } from "@/lib/story/shelf";
import { changeShelf, readShelf } from "@/lib/story/shelf-store";
import { db } from "@/lib/world/db";
import { currentWorld } from "@/lib/world/store";
import { worldForStory } from "./read";

/** What the world's shelf holds, for a board. */
export async function openShelf(): Promise<readonly ShelfItem[]> {
  const world = await currentWorld();
  return readShelf(db(), world, (await worldForStory(world)).events);
}

const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
function readChange(raw: ShelfChange): ShelfChange | null {
  if (!raw || typeof raw !== "object") return null;
  if (raw.do === "aside") return Array.isArray(raw.ids) && raw.ids.length > 0 && raw.ids.length <= 200 && raw.ids.every(isId) ? { do: "aside", ids: raw.ids } : null;
  if (!isId(raw.id)) return null;
  if (raw.do === "take" || raw.do === "drop") return { do: raw.do, id: raw.id };
  const title = raw.do === "jot" && typeof raw.title === "string" ? raw.title.trim().slice(0, 180) : "", image = raw.do === "jot" ? readImage(raw.image) : undefined;
  return title ? { do: "jot", id: raw.id, title, ...(image ? { image } : {}) } : null;
}

export async function shelve(raw: ShelfChange): Promise<ShelfAnswer> {
  const change = readChange(raw);
  if (!change) return { problem: "That couldn’t be read, so the shelf is as it was." };
  const world = await currentWorld(), answer = await changeShelf(db(), world, (await worldForStory(world)).events, change);
  if ("items" in answer) revalidatePath("/narrative");
  return answer;
}
