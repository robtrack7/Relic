"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/world/db";
import { currentWorld } from "@/lib/world/store";
import { saveReview } from "@/lib/narrative/review-store";

export async function settleEvents(sessionId: string, revision: number, entries: unknown) {
  try {
    const result = await saveReview(db(), await currentWorld(), sessionId, revision, entries);
    if ("revision" in result) revalidatePath("/narrative");
    return result;
  } catch {
    return { error: "Couldn’t confirm the save. Your edits are still here. Try again." };
  }
}

