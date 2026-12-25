import { cookies } from "next/headers";
import { db } from "@/lib/world/db";
import { OWNER_COOKIE, pinnedWorld } from "@/lib/world/store";
import { linkedBrowsers, ownedWorlds, ownerDigest } from "@/lib/world/world-access";
import { JoinBrowser, LinkBrowser } from "./link-browser";
import { RecoveryKey } from "./recovery";
import { chooseWorld, restoreWorlds } from "./actions";
import styles from "./worlds.module.css";

export default async function Worlds({ searchParams }: { searchParams: Promise<{ error?: string; recovered?: string; linked?: string }> }) {
  const { error, recovered, linked } = await searchParams;
  const jar = await cookies();
  const token = jar.get(OWNER_COOKIE)?.value, worlds = await ownedWorlds(db(), token);
  // A linked browser opens the worlds. Only the one they belong to hands out access.
  const owns = (await db()`select 1 from world_access where owner_digest = ${ownerDigest(token) ?? ""} limit 1`).length > 0;
  return <main className={styles.library}>
    <header>Relic <small>V2</small></header>
    <h1>{worlds.length ? "Your worlds" : "Create your first world"}</h1>
    {pinnedWorld() ? <p>One world only. <a href="/">Open Desk</a></p> : <>
      {error && <p role="alert">{error === "recovery" ? "Wrong or used key." : error === "code" ? "Wrong or expired code. Make a new one in the other browser." : error === "name" ? "Enter a world name of up to 120 characters." : "That world isn’t here."}</p>}
      {worlds.length > 0 && <form action={chooseWorld} aria-label="Open a world">
        {worlds.map(w => <button key={w.id} name="world" value={w.id}>{w.name} <span>Open Desk →</span></button>)}
      </form>}
      <form action={chooseWorld}>
        <label htmlFor="title">{worlds.length ? "New world" : "World name"}</label>
        <div><input required id="title" name="name" maxLength={120} placeholder="The Salt Coast" autoComplete="off" />
          <button type="submit">Create world</button></div>
        {owns || !worlds.length ? <p>Worlds belong to this browser. Save a recovery key before clearing cookies.</p> : null}
      </form>
      {recovered && <p role="status">Worlds restored. Save a new recovery key.</p>}
      {linked && <p role="status">Worlds added</p>}
      {owns ? <LinkBrowser browsers={await linkedBrowsers(db(), token)} /> : null}
      <JoinBrowser />
      {owns ? <RecoveryKey /> : worlds.length ? null : <details>
        <summary>Recover your worlds</summary>
        <p>This signs out every other browser.</p>
        <form action={restoreWorlds}><label>One-time recovery key
          <input name="key" required type="password" autoComplete="off" maxLength={64} />
        </label><button type="submit">Recover worlds</button></form>
      </details>}
      {process.env.NODE_ENV !== "production" && <form action={chooseWorld}><button name="world" value="ironshore">Open Ironshore <span>Development world</span></button></form>}
    </>}
  </main>;
}
