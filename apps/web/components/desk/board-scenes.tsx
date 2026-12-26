"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { beginSceneAction, deleteSceneAction, readPlacesAction } from "@/app/narrative/shelf";
import { Confirm } from "@/components/ui/confirm";
import { Glyph } from "@/components/ui/glyph";
import { sceneHref } from "@/lib/desk/board-path";
import type { NewSceneSpot, SceneHere, ScenePlaces } from "@/lib/story/here";
import { paint, stateWord } from "@/lib/story/model";
import styles from "./board-scenes.module.css";

/** The story as it stands around a new scene: whose thread it joins, and what comes just before it. */
function Placing({ places, title, spot, busy, onSpot }: { places: ScenePlaces; title: string; spot: NewSceneSpot; busy: boolean; onSpot: (spot: NewSceneSpot) => void }) {
  const fresh = spot.newThread !== undefined, thread = places.threads.find(t => t.id === spot.thread), scenes = thread ? thread.scenes : fresh ? [...places.threads.flatMap(t => t.scenes), ...places.loose].filter((s, i, all) => all.findIndex(o => o.id === s.id) === i) : places.loose;
  const colour = thread ? paint(thread.colour) : "var(--ink-quiet)", before = scenes.find(s => s.id === spot.after);
  const choose = (value: string) => { const to = places.threads.find(t => t.id === value), after = to?.scenes.at(-1)?.id; onSpot(value === "new" ? { newThread: "" } : to ? { thread: to.id, ...(after ? { after } : {}) } : {}); };
  return <div className={styles.placing} role="group" aria-label="Where it goes">
    <label><span>Thread</span><select value={fresh ? "new" : spot.thread ?? ""} disabled={busy} onChange={event => choose(event.target.value)}>
      {places.threads.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}<option value="">No thread</option><option value="new">New thread…</option>
    </select></label>
    {fresh ? <input value={spot.newThread} maxLength={120} disabled={busy} aria-label="New thread name" placeholder="Thread name" onChange={event => onSpot({ ...spot, newThread: event.target.value })} /> : null}
    <label><span>After</span><select value={spot.after ?? ""} disabled={busy} onChange={event => { const { after: _, ...rest } = spot; onSpot(event.target.value ? { ...rest, after: event.target.value } : rest); }}>
      {scenes.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}<option value="">Nothing yet</option>
    </select></label>
    <div className={styles.strip} style={{ color: colour }} aria-hidden="true">{before ? <><span>{before.title}</span><i data-state="planned" /></> : null}<span data-new>{title}</span></div>
    <button type="submit" disabled={busy || fresh && !spot.newThread?.trim()}>{busy ? "Adding…" : "Add scene"}</button>
  </div>;
}

const SHUT = "relic.board.scenes.shut";
/** The scenes a place, person or thing is in, beside its own board. Each opens from the inside, and a new one starts with them in it. */
export function BoardScenes({ about, scenes: all }: { about: Readonly<{ id: string; name: string; place: boolean }>; scenes: readonly SceneHere[] }) {
  const router = useRouter(), [open, setOpen] = useState(true), [title, setTitle] = useState(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null);
  useEffect(() => { try { setOpen(localStorage.getItem(SHUT) !== "1"); } catch { /* a private window remembers nothing */ } }, []);
  const [places, setPlaces] = useState<ScenePlaces | null>(null), [spot, setSpot] = useState<NewSceneSpot>({}), sought = useRef(false);
  /** Read once the GM starts a scene. Without it the scene still goes to the end of the story. */
  const seek = () => { if (sought.current) return; sought.current = true; readPlacesAction(about.id).then(found => { if (found) { setPlaces(found); setSpot(found.start); } }, () => { sought.current = false; }); };
  const [asking, setAsking] = useState<SceneHere | null>(null), asked = useRef<HTMLButtonElement | null>(null), [gone, setGone] = useState<readonly SceneHere[]>([]);
  const scenes = all.filter(s => !gone.some(g => g.id === s.id)), last = gone.at(-1);
  const remove = async (scene: SceneHere, back: boolean) => {
    setAsking(null); setBusy(true); setProblem(null);
    const done = await deleteSceneAction(scene.id, back).catch(() => false);
    if (done) { setGone(was => back ? was.filter(g => g.id !== scene.id) : [...was, scene]); router.refresh(); } else setProblem(back ? "Couldn’t restore that scene. Try again." : "Couldn’t delete that scene. Try again.");
    setBusy(false);
  };
  const toggle = () => { setOpen(!open); try { localStorage.setItem(SHUT, open ? "1" : "0"); } catch { /* the same */ } };
  const begin = async () => {
    if (!title.trim() || busy || spot.newThread !== undefined && !spot.newThread.trim()) return;
    setBusy(true); setProblem(null);
    try {
      const made = await beginSceneAction({ objectId: about.id, title: title.trim(), ...spot });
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
        {scene.state === "happened" ? null : <button type="button" className={styles.bin} aria-label={`Delete “${scene.title}”`} title="Delete" aria-haspopup="dialog" disabled={busy} onClick={event => { asked.current = event.currentTarget; setAsking(scene); }}><Glyph name="delete" size={16} /></button>}
      </li>)}</ul> : null}
      {last ? <p className={styles.undo} role="status"><span>Deleted “{last.title}”</span><button type="button" disabled={busy} onClick={() => void remove(last, true)}>Undo</button></p> : null}
      <form className={styles.new} onSubmit={event => { event.preventDefault(); void begin(); }}>
        <input value={title} maxLength={180} disabled={busy} aria-label={about.place ? "Add a scene here" : `Add a scene with ${about.name}`} placeholder={about.place ? "What happens here?" : "What happens to them?"} onFocus={seek} onChange={event => setTitle(event.target.value)} />
        {title.trim() && places ? <Placing places={places} title={title.trim()} spot={spot} busy={busy} onSpot={setSpot} /> : null}
        {problem ? <p className={styles.problem} role="alert">{problem}</p> : null}
      </form>
    </> : null}
    {asking ? <Confirm triggerRef={asked} title={`Delete “${asking.title}”?`} act="Delete" onClose={() => setAsking(null)} onConfirm={() => void remove(asking, false)}>You can restore it in Story, under Deleted.</Confirm> : null}
  </section>;
}
