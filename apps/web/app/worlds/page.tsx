import { cookies } from "next/headers";
import { db } from "@/lib/world/db";
import { OWNER_COOKIE, pinnedWorld } from "@/lib/world/store";
import { ownedWorlds } from "@/lib/world/world-access";
import { chooseWorld } from "./actions";
import styles from "./worlds.module.css";

export default async function Worlds({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const jar = await cookies();
  const worlds = await ownedWorlds(db(), jar.get(OWNER_COOKIE)?.value);
  return <main className={styles.library}>
    <header>Relic <small>V2</small></header>
    <h1>{worlds.length ? "Your worlds" : "Create your first world"}</h1>
    {pinnedWorld() ? <p>This installation opens a single world. <a href="/">Return to Desk</a></p> : <>
      {error && <p role="alert">{error === "name" ? "Enter a world name of up to 120 characters." : "That world isn’t available here."}</p>}
      {worlds.length > 0 && <form action={chooseWorld} aria-label="Open a world">
        {worlds.map(w => <button key={w.id} name="world" value={w.id}>{w.name} <span>Open Desk →</span></button>)}
      </form>}
      <form action={chooseWorld}>
        <label htmlFor="title">{worlds.length ? "New world" : "World name"}</label>
        <div><input required id="title" name="name" maxLength={120} placeholder="The Salt Coast" autoComplete="off" />
          <button type="submit">Create world</button></div>
        <p>Start with an empty Desk. You can choose mechanics when you build a character.</p>
        <p>Access is tied to this browser. Clearing its cookies will remove access to your worlds.</p>
      </form>
      {process.env.NODE_ENV !== "production" && <form action={chooseWorld}><button name="world" value="ironshore">Open Ironshore <span>Development world</span></button></form>}
    </>}
  </main>;
}

