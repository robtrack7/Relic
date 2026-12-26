"use server";

import { revalidatePath } from "next/cache";
import { correctHistory, historicalImpact } from "@/lib/narrative/history";
import { savePlanIn, wholePlan } from "@/lib/librarian/campaign/store";
import { readPatch, UUID } from "@/lib/story/canvas";
import type { EntityKind } from "@/lib/story/model";
import { makeNewcomer, settleNewcomer, type Settling } from "@/lib/story/newcomer";
import { fitSession, prepareScene, prepareStretch } from "@/lib/story/prepare";
import { readStory, saveStory, WORLD_KIND, type OpenStory, type Saved } from "@/lib/story/store";
import { db } from "@/lib/world/db";
import { relationshipTypeFor } from "@/lib/world/relationship-types";
import { currentWorld } from "@/lib/world/store";
import { worldForStory } from "./read";

/** Everything the GM changed on the canvas since the last save. The canvas already shows it, so nothing is re-rendered. */
export async function saveStoryPatch(raw: unknown): Promise<Saved> {
  const patch = readPatch(raw);
  return patch ? saveStory(db(), await currentWorld(), patch) : { refused: "Couldn’t save that change." };
}

/** The GM's own changes to the plan behind the campaign. */
export async function saveCampaignPlan(id: string, revision: number, raw: unknown): Promise<{ revision: number } | { refused: string }> {
  const plan = wholePlan(raw);
  if (typeof id !== "string" || !UUID.test(id) || !Number.isInteger(revision) || !plan?.title || !plan.truth) return { refused: "Couldn’t save that change." };
  const world = await currentWorld();
  return db().begin(tx => savePlanIn(tx, world, id, revision, plan));
}

/** The story as the world holds it now, for a canvas that has fallen behind. */
export async function openStory(): Promise<OpenStory> {
  const world = await currentWorld(), { workspace, events } = await worldForStory(world);
  return readStory(db(), world, workspace.name ?? "Untitled story", events);
}

/** Someone or something named on the canvas joins the Library in pencil. */
export async function createStoryEntity(id: string, name: string, kind: EntityKind, line?: string): Promise<boolean> {
  if (typeof id !== "string" || !UUID.test(id) || typeof name !== "string" || !name.trim() || name.length > 120 || !Object.hasOwn(WORLD_KIND, kind) || (line !== undefined && (typeof line !== "string" || line.length > 300))) return false;
  return makeNewcomer(db(), await currentWorld(), { id, name: name.trim(), kind, line: line?.trim() || undefined });
}

/** Ties someone just made to the scene's cast and brings them to the Desk, as the GM ticked it. */
export async function settleStoryEntity(raw: Settling): Promise<string | null> {
  const ok = (id: unknown) => typeof id === "string" && UUID.test(id);
  if (!raw || !ok(raw.id) || !Array.isArray(raw.ties) || raw.ties.length > 8 || !raw.ties.every(t => t && ok(t.from) && ok(t.to) && t.from !== t.to && [t.from, t.to].includes(raw.id) && typeof t.kind === "string" && relationshipTypeFor(t.kind))) return "Couldn’t connect those.";
  const told = await settleNewcomer(db(), await currentWorld(), { id: raw.id, desk: raw.desk === true, ties: raw.ties });
  revalidatePath("/", "layout");
  return told;
}

/** Puts a scene in the next session. Says what went wrong, or nothing when it worked. */
export async function prepareStoryScene(sceneId: string, spot?: { first?: boolean }): Promise<string | null> {
  if (typeof sceneId !== "string" || !UUID.test(sceneId)) return "That scene can’t be prepared.";
  const result = await prepareScene(db(), await currentWorld(), sceneId, spot?.first === true ? { first: true } : {});
  if ("problem" in result) return result.problem;
  revalidatePath("/session/[sessionId]", "page");
  if (result.started) revalidatePath("/", "layout");
  return null;
}

/** Brings a session into line after the GM moves where it ends. */
export async function fitStorySession(session: number, add: readonly string[], out: readonly string[]): Promise<string | null> {
  if (!Number.isSafeInteger(session) || session < 1 || ![add, out].every(ids => Array.isArray(ids) && ids.length <= 200 && ids.every(id => typeof id === "string" && UUID.test(id)))) return "That session can’t be changed.";
  const result = await fitSession(db(), await currentWorld(), session, add, out);
  if ("problem" in result) return result.problem;
  revalidatePath("/session/[sessionId]", "page");
  return null;
}

/** Puts everything the GM planned for the next session into it, in order. */
export async function prepareStorySession(session: number): Promise<string | null> {
  if (!Number.isSafeInteger(session) || session < 1) return "That session can’t be prepared.";
  const result = await prepareStretch(db(), await currentWorld(), session);
  if ("problem" in result) return result.problem;
  revalidatePath("/session/[sessionId]", "page");
  if (result.started) revalidatePath("/", "layout");
  return null;
}

export async function inspectEvent(id: string, order: number) {
  return historicalImpact(db(), await currentWorld(), id, order);
}

export async function reviseEvent(id: string, revision: number, title: string, order: number, withdraw: boolean, fingerprint: string) {
  if (typeof withdraw !== "boolean") return { error: "Invalid decision." };
  const result = await correctHistory(db(), await currentWorld(), id, revision, title, order, withdraw, fingerprint);
  if ("revision" in result) {
    revalidatePath("/narrative");
    revalidatePath("/settlement");
    revalidatePath("/session/[sessionId]", "page");
  }
  return result;
}
