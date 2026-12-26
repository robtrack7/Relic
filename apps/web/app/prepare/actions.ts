"use server";

import { revalidatePath } from "next/cache";
import { addPlayer, rewordSheet } from "@/lib/prep/store";
import { openPreparing } from "@/lib/prep/open";
import { rememberPlayed } from "@/lib/prep/where";
import { UUID } from "@/lib/story/canvas";
import { keepInStory, prepareNew, prepareScene, Problem, type Prepared, type Spot } from "@/lib/story/prepare";
import { StoryRefused } from "@/lib/story/store";
import { db } from "@/lib/world/db";
import { asCompositionId, asSceneId, asSessionId, type Prep } from "@/lib/world/model";
import { currentWorld, deskRepository } from "@/lib/world/store";

const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const line = (v: unknown, most: number) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, most) : "";

/** What the GM remembers of a session nobody took notes in. Kept with that session. Answers whether it was saved. */
export async function rememberAction(sessionId: string, said: string): Promise<boolean> {
  if (!isId(sessionId) || typeof said !== "string" || !said.trim() || said.length > 12_000) return false;
  const kept = await rememberPlayed(db(), await currentWorld(), sessionId, said);
  if (kept) revalidatePath("/session/[sessionId]", "page");
  return kept;
}

/** The session as it is now, and the scene that was just put in it. */
export type Brought = { prep: Prep; scene?: string } | { problem: string };
export type SceneSpot = Omit<Spot, "session">;

/** Brings a scene of the story into the session with its beats, or moves it when it is there already. */
export async function bringSceneAction(sessionId: string, storyScene: string, spot: SceneSpot = {}): Promise<Brought> {
  return isId(storyScene) ? putIn(sessionId, spot, (world, at) => prepareScene(db(), world, storyScene, at)) : { problem: "Couldn’t add that scene." };
}
/** A scene thought of while preparing. It joins the story too, in pencil. */
export async function newSceneAction(sessionId: string, title: string, spot: SceneSpot = {}): Promise<Brought> {
  const name = line(title, 180);
  return name ? putIn(sessionId, spot, (world, at) => prepareNew(db(), world, name, at)) : { problem: "Give the scene a name." };
}
/** A scene only the session has joins the story, with its beats. */
export async function keepSceneAction(sessionId: string, scene: string): Promise<Brought> {
  return isId(scene) ? putIn(sessionId, {}, async world => {
    try { await db().begin(tx => keepInStory(tx, world, sessionId, scene)); return { sessionId: asSessionId(sessionId), started: false, scene: asSceneId(scene) }; }
    catch (error) { if (error instanceof Problem || error instanceof StoryRefused) return { problem: error.message }; throw error; }
  }) : { problem: "Couldn’t add that scene." };
}
/** Reads the session again, with whatever has changed in the story since. */
export async function readPrepAction(sessionId: string): Promise<Brought> {
  return isId(sessionId) ? again(await currentWorld(), sessionId) : { problem: "That session is gone." };
}
async function putIn(sessionId: string, spot: SceneSpot, put: (world: Awaited<ReturnType<typeof currentWorld>>, at: Spot) => Promise<Prepared>): Promise<Brought> {
  if (!isId(sessionId) || !spot || typeof spot !== "object" || spot.before != null && !isId(spot.before)) return { problem: "Couldn’t add that scene." };
  const world = await currentWorld(), done = await put(world, { session: sessionId, ...(spot.first === true ? { first: true } : spot.before !== undefined ? { before: spot.before } : {}) });
  if ("problem" in done) return done;
  revalidatePath("/session/[sessionId]", "page");
  const now = await again(world, sessionId);
  return "prep" in now ? { ...now, scene: done.scene } : now;
}
async function again(world: Awaited<ReturnType<typeof currentWorld>>, sessionId: string): Promise<Brought> {
  const [row] = await db()<{ composition: string; number: number }[]>`select composition_id as composition,number from sessions where id=${sessionId} and world_id=${world}`;
  const open = row && await openPreparing(db(), deskRepository(), world, { sessionId, compositionId: asCompositionId(row.composition), number: row.number });
  return open ? { prep: open.prep } : { problem: "That session is gone." };
}

/** Says who plays whom. Answers what went wrong, or nothing. */
export async function addPlayerAction(name: string, player: string): Promise<string | null> {
  const character = line(name, 120), who = line(player, 80);
  if (!character || !who) return "Give the character and who plays them.";
  const problem = await addPlayer(db(), deskRepository(), await currentWorld(), character, who);
  if (!problem) revalidatePath("/session/[sessionId]", "page");
  return problem;
}

/** The GM's own wording on the run sheet. Answers whether it was saved. */
export async function rewordSheetAction(sessionId: string, part: "recap" | "opening", text: string): Promise<boolean> {
  if (!isId(sessionId) || part !== "recap" && part !== "opening" || typeof text !== "string" || text.length > 2000) return false;
  return !!await rewordSheet(db(), await currentWorld(), sessionId, { [part]: text });
}
