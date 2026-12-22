"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/world/db";
import { currentWorld } from "@/lib/world/store";
import {resolveBeat,type Resolution} from "@/lib/narrative/reconcile";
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
    return { error: "That may not have been saved. Your edits are still here; try again." };
  }
}


export async function reviewBeat(input:Resolution){
  const saved=await resolveBeat(db(),await currentWorld(),input);
  if(saved){revalidatePath("/settlement");revalidatePath("/session/[sessionId]","page")}
  return saved;
}
