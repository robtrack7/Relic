"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/world/db";
import { meter } from "@/lib/librarian/budget";
import { draftSession } from "@/lib/librarian/session-draft";
import { librarian } from "@/lib/librarian/store";
import { currentWorld, deskRepository } from "@/lib/world/store";
import {resolveBeat,type Resolution} from "@/lib/narrative/reconcile";
import { passageEvidence,saveReview, subjectEvents } from "@/lib/narrative/review-store";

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
    return { error: "Couldn’t confirm the save. Your edits are still here. Try again." };
  }
}


export async function reviewBeat(input:Resolution){
  const saved=await resolveBeat(db(),await currentWorld(),input);
  if(saved){revalidatePath("/settlement");revalidatePath("/session/[sessionId]","page")}
  return saved;
}

export async function suggestRecap(sessionId: string) {
  const world = await currentWorld();
  const repo = deskRepository();
  const workspace = await repo.openWorld(world);
  const session = workspace.sessions.find(s => s.sessionId === sessionId && s.state === "played");
  if (!session) return null;
  const prep = await repo.openPrep(session.compositionId);
  if (!prep || prep.session.id !== sessionId) return null;
  return draftSession(librarian(), world, prep.stage.captures, meter(db(),world,"recap"),prep.beats,await passageEvidence(db(),world,sessionId));
}
