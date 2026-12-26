"use server";

import { randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/world/db";
import { OWNER_COOKIE, WORLD_COOKIE, pinnedWorld } from "@/lib/world/store";
import { browserName, createWorld, linkBrowser, makeLinkCode, ownedWorlds, unlinkBrowser, ownerDigest, replaceRecoveryKey, recoverWorkspace } from "@/lib/world/world-access";
import { worldNameRefusal } from "@/lib/world/repository";

const options = { sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 31536000 } as const;

export async function chooseWorld(form: FormData) {
  if (pinnedWorld()) redirect("/");
  const jar = await cookies();
  const current = jar.get(OWNER_COOKIE)?.value;
  const token = current && ownerDigest(current) ? current : randomBytes(32).toString("hex");
  const selection = form.get("world");
  let id: string;
  if (process.env.NODE_ENV !== "production" && selection === "ironshore") {
    id = "ironshore";
  } else if (selection === null) {
    const title = String(form.get("name") ?? "").trim();
    if (worldNameRefusal(title)) redirect("/worlds?error=name");
    id = await createWorld(db(), token, title);
    jar.set(OWNER_COOKIE, token, { ...options, httpOnly: true });
  } else {
    const match = (await ownedWorlds(db(), token)).find(w => w.id === selection);
    if (!match) redirect("/worlds?error=missing");
    id = match.id;
  }
  jar.set(WORLD_COOKIE, id, options);
  redirect("/");
}


export async function makeRecoveryKey() {
  if (pinnedWorld()) return null;
  const key = randomBytes(32).toString("hex");
  const token = (await cookies()).get(OWNER_COOKIE)?.value;
  return await replaceRecoveryKey(db(), token, key) ? key : null;
}

export async function restoreWorlds(form: FormData) {
  const jar = await cookies();
  if (pinnedWorld() || (await ownedWorlds(db(), jar.get(OWNER_COOKIE)?.value)).length) redirect("/worlds");
  const token = randomBytes(32).toString("hex");
  const key = String(form.get("key") ?? "").trim();
  if (!await recoverWorkspace(db(), key, token)) redirect("/worlds?error=recovery");
  jar.set(OWNER_COOKIE, token, { ...options, httpOnly: true });
  redirect("/worlds?recovered=1");
}

export async function makeBrowserCode() {
  if (pinnedWorld()) return null;
  return makeLinkCode(db(), (await cookies()).get(OWNER_COOKIE)?.value);
}

/** This browser keeps any worlds it already has, and gains the ones behind the code. */
export async function joinBrowser(form: FormData) {
  if (pinnedWorld()) redirect("/worlds");
  const jar = await cookies(), current = jar.get(OWNER_COOKIE)?.value;
  const token = current && ownerDigest(current) ? current : randomBytes(32).toString("hex");
  if (!await linkBrowser(db(), String(form.get("code") ?? ""), token, browserName((await headers()).get("user-agent")))) redirect("/worlds?error=code");
  jar.set(OWNER_COOKIE, token, { ...options, httpOnly: true });
  redirect("/worlds?linked=1");
}

export async function removeBrowser(form: FormData) {
  if (pinnedWorld()) return;
  await unlinkBrowser(db(), (await cookies()).get(OWNER_COOKIE)?.value, String(form.get("browser") ?? ""));
  revalidatePath("/worlds");
}
