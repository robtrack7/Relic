"use server";

import { revalidatePath } from "next/cache";
import { readImage, UUID } from "@/lib/story/canvas";
import type { ShelfAnswer, ShelfChange, ShelfItem } from "@/lib/story/shelf";
import { deleteScene } from "@/lib/story/delete-store";
import { beginSceneWith, placesFor, type NewSceneSpot, type ScenePlaces } from "@/lib/story/here";
import { libraryScenes, type LibraryScene } from "@/lib/story/scenes";
import { changeShelf, readShelf } from "@/lib/story/shelf-store";
import { readStory } from "@/lib/story/store";
import { db } from "@/lib/world/db";
import { playFrom, type Played } from "@/lib/story/play";
import type { Named } from "@/lib/world/mentions";
import { namedIn } from "@/lib/world/mentions-store";
import { asSessionId } from "@/lib/world/model";
import { currentWorld } from "@/lib/world/store";
import { worldForStory } from "./read";

/** What the world's shelf holds, for a board. */
export async function openShelf(): Promise<readonly ShelfItem[]> {
  const world = await currentWorld();
  return readShelf(db(), world, (await worldForStory(world)).events);
}

/** Every scene of the story with its beats inside, for the Library. */
export async function readScenesAction(): Promise<readonly LibraryScene[]> {
  const world = await currentWorld(), { workspace, events } = await worldForStory(world);
  const [open, touched] = await Promise.all([readStory(db(), world, workspace.name ?? "Untitled story", events), db()<{ id: string; at: Date }[]>`select id,updated_at as at from story_items where world_id=${world}`]);
  return libraryScenes(open, new Map(touched.map(t => [t.id, new Date(t.at).toISOString()])));
}

/** Everyone and everything with a name, for writing that links to them. */
export const readNamesAction = async (): Promise<readonly Named[]> => namedIn(db(), await currentWorld());

/** Takes the table to a scene or one of its beats, or says the table never got to one. */
export async function playAction(raw: { sessionId: string; scene: string; beat?: string; unplayed?: boolean }): Promise<Played> {
  if (!raw || !isId(raw.sessionId) || !isId(raw.scene) || raw.beat !== undefined && (typeof raw.beat !== "string" || !raw.beat || raw.beat.length > 80)) return { problem: "Couldn’t move that." };
  return playFrom(db(), await currentWorld(), asSessionId(raw.sessionId), { scene: raw.scene, ...(raw.beat ? { beat: raw.beat } : {}) }, raw.unplayed === true);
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
  if (!change) return { problem: "Couldn’t change the Shelf." };
  const world = await currentWorld(), answer = await changeShelf(db(), world, (await worldForStory(world)).events, change);
  if ("items" in answer) revalidatePath("/narrative");
  return answer;
}

/** Deletes a planned scene from a board, or brings it back. */
export async function deleteSceneAction(id: string, back?: boolean): Promise<boolean> {
  const done = isId(id) && await deleteScene(db(), await currentWorld(), id, back === true);
  if (done) revalidatePath("/narrative");
  return done;
}

/** A scene begun from someone's or something's own board. Answers its id, or nothing when it could not be made. */
export async function beginSceneAction(raw: { objectId: string; title: string } & NewSceneSpot): Promise<string | null> {
  const title = typeof raw?.title === "string" ? raw.title.trim().slice(0, 180) : "";
  if (!title || !isId(raw.objectId)) return null;
  const spot = { ...(isId(raw.thread) ? { thread: raw.thread } : {}), ...(typeof raw.newThread === "string" ? { newThread: raw.newThread } : {}), ...(isId(raw.after) ? { after: raw.after } : {}) };
  const made = await beginSceneWith(db(), await currentWorld(), raw.objectId, title, spot);
  if (made) revalidatePath("/narrative");
  return made;
}

/** Where a scene begun from their board could go in the story. */
export async function readPlacesAction(objectId: string): Promise<ScenePlaces | null> {
  return isId(objectId) ? placesFor(db(), await currentWorld(), objectId) : null;
}
