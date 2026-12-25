"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/world/db";
import { currentWorld } from "@/lib/world/store";
import {resolveBeat,type Resolution} from "@/lib/narrative/reconcile";
import { decideUnplayed, type Decided, type UnplayedItem } from "@/lib/story/aside-store";
import { UUID } from "@/lib/story/canvas";
import { saveReview, subjectEvents } from "@/lib/narrative/review-store";

export async function historyEvents(worldId: string, id: string) {
  const world = await currentWorld();
  if (world !== worldId) return [];
  return [...await subjectEvents(db(), world, id)];
}

export async function settleEvents(sessionId: string, revision: number, entries: unknown, recap = "") {
  try {
    const result = await saveReview(db(), await currentWorld(), sessionId, revision, entries, recap);
    if ("revision" in result) { revalidatePath("/narrative"); revalidatePath("/session/[sessionId]", "page"); }
    return result;
  } catch {
    return { error: "It may not have saved. Your edits are still here." };
  }
}


/** Plans the session never reached, set aside or kept. */
export async function setUnplayed(sessionId: string, item: UnplayedItem, aside: boolean): Promise<Decided> {
  const isId = (v: unknown) => typeof v === "string" && UUID.test(v);
  if (!isId(sessionId) || !item || !isId(item.scene) || item.beat !== undefined && (typeof item.beat !== "string" || !item.beat || item.beat.length > 80)) return { problem: "Couldn’t save that." };
  const done = await decideUnplayed(db(), await currentWorld(), sessionId, [{ scene: item.scene, ...(item.beat ? { beat: item.beat } : {}) }], aside === true);
  if ("saved" in done) revalidatePath("/narrative");
  return done;
}

export async function reviewBeat(input:Resolution){
  const saved=await resolveBeat(db(),await currentWorld(),input);
  if(saved){revalidatePath("/settlement");revalidatePath("/session/[sessionId]","page")}
  return saved;
}
