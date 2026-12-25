"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { beginSceneAction } from "@/app/narrative/shelf";
import { sceneHref } from "@/lib/desk/board-path";
import type { SceneHere } from "@/lib/story/here";
import { paint, stateWord } from "@/lib/story/model";
import styles from "./board-scenes.module.css";

const SHUT = "relic.board.scenes.shut";
/** The scenes a place, person or thing is in, beside its own board. Each opens from the inside, and a new one starts with them in it. */
export function BoardScenes({ about, scenes }: { about: Readonly<{ id: string; name: string; place: boolean }>; scenes: readonly SceneHere[] }) {
  const router = useRouter(), [open, setOpen] = useState(true), [title, setTitle] = useState(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null);
  useEffect(() => { try { setOpen(localStorage.getItem(SHUT) !== "1"); } catch { /* a private window remembers nothing */ } }, []);
  const toggle = () => { setOpen(!open); try { localStorage.setItem(SHUT, open ? "1" : "0"); } catch { /* the same */ } };
  const begin = async () => {
    if (!title.trim() || busy) return;
    setBusy(true); setProblem(null);
    try {
      const made = await beginSceneAction({ objectId: about.id, title: title.trim() });
      if (!made) throw new Error();
      router.push(sceneHref(made));
    } catch { setBusy(false); setProblem("Couldn’t add that scene. Try again."); }
  };
  const label = about.place ? "Scenes here" : `Scenes with ${about.name}`;
  return <section className={styles.scenes} data-shut={!open || undefined} aria-label={label}>
    <button type="button" className={styles.head} aria-expanded={open} onClick={toggle}><span>{about.place ? label : "Scenes"}</span><em>{scenes.length}</em><svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 5.5L7 9l3.5-3.5" /></svg></button>
    {open ? <>
      {scenes.length ? <ul>{scenes.map(scene => <li key={scene.id}>
        <button type="button" onClick={() => router.push(sceneHref(scene.id))}>
          <i aria-hidden="true" data-state={scene.state} style={{ color: scene.thread ? paint(scene.thread.colour) : "var(--ink-quiet)" }} />
          <span><strong>{scene.title}</strong><small>{[scene.session ? `Played · Session ${scene.session}` : stateWord(scene), scene.thread?.name].filter(Boolean).join(" · ")}</small></span>
        </button>
      </li>)}</ul> : null}
      <form className={styles.new} onSubmit={event => { event.preventDefault(); void begin(); }}>
        <input value={title} maxLength={180} disabled={busy} aria-label={about.place ? "Add a scene here" : `Add a scene with ${about.name}`} placeholder={about.place ? "What happens here?" : "What happens to them?"} onChange={event => setTitle(event.target.value)} />
        {problem ? <p className={styles.problem} role="alert">{problem}</p> : null}
      </form>
    </> : null}
  </section>;
}
