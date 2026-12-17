"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import type { ThreadPlan } from "@/lib/narrative/thread-plan";
import { writePlan } from "@/lib/narrative/thread-store";
import {correctHistory,historicalImpact} from "@/lib/narrative/history";
export async function inspectEvent(id:string,order:number){
  return historicalImpact(db(),await currentWorld(),id,order);
}
export async function reviseEvent(id:string,revision:number,title:string,order:number,withdraw:boolean,fingerprint:string){
  if(typeof withdraw!=="boolean")return {error:"Invalid decision."};
  const result=await correctHistory(db(),await currentWorld(),id,revision,title,order,withdraw,fingerprint);
  if("revision" in result){
    revalidatePath("/narrative");
    revalidatePath("/settlement");
    revalidatePath("/session/[sessionId]","page");
  }
  return result;
}

import { db } from "@/lib/world/db";
import { asWorldObjectId } from "@/lib/world/model";
import { currentWorld, deskRepository } from "@/lib/world/store";

import {authorStory,type Draft} from "@/lib/narrative/author";

export async function saveStory(draft:Draft){
  const result=await authorStory(db(),await currentWorld(),draft);
  if(result)revalidatePath("/narrative");
  return result;
}

export async function newThread(name: string) {
  if (typeof name !== "string" || !name.trim() || name.length > 120) return false;
  const result = await deskRepository().createEntity({
    worldId: await currentWorld(), objectId: asWorldObjectId(randomUUID()), kind: "thread", label: name.trim()
  });
  if (result.state !== "ok") return false;
  revalidatePath("/narrative");
  return true;
}

export async function savePlan(id: string, revision: number, plan: ThreadPlan) {
  const saved = await writePlan(db(), await currentWorld(), id, revision, plan);
  if (saved) revalidatePath("/narrative");
  return saved;
}

/** An NPC made from the story views lands in the Library as a Pencil character. */
export async function newCharacter(name: string) {
  if (typeof name !== "string" || !name.trim() || name.length > 120) return null;
  const objectId = asWorldObjectId(randomUUID());
  const result = await deskRepository().createEntity({ worldId: await currentWorld(), objectId, kind: "character", label: name.trim() });
  if (result.state !== "ok") return null;
  revalidatePath("/narrative");
  return objectId as string;
}
