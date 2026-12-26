import { useState } from "react";

import { Linked } from "@/components/entities/linked";
import { Glyph } from "@/components/ui/glyph";
import { thumbnail } from "@/lib/art/media";
import { sceneStanding, type LibraryBeat, type LibraryScene } from "@/lib/story/scenes";
import { sinceShort } from "@/lib/world/library";

import css from "./library.module.css";

/** A scene in the Library's own grammar: the same row, card and article as everything else, with its beats inside. */

const beatCount = (scene: LibraryScene) => scene.beats.length ? `${scene.beats.length} ${scene.beats.length === 1 ? "beat" : "beats"}` : null;
/** A story canvas state is an edge; a line of the Library says it in words. */
const kindLine = (scene: LibraryScene) => ["Scene", sceneStanding(scene), ...scene.threads.map(t => t.name)].join(" · ");

function Picture({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  // Authored media may be external; no image-optimizer allowlist.
  // eslint-disable-next-line @next/next/no-img-element
  return failed ? null : <img src={thumbnail(src)} alt="" loading="lazy" draggable={false} onError={() => setFailed(true)} />;
}

export function SceneRow({ scene, found, now }: { scene: LibraryScene; found?: LibraryBeat; now: number }) {
  return <>
    <span className={css.thumb} data-family="event" aria-hidden="true">{scene.image ? <Picture src={scene.image} /> : <Glyph name="scene" size={20} />}</span>
    <span className={css.identity}>
      <span className={css.name}>{scene.title}</span>
      <span className={css.line}><Glyph name="scene" size={12} /><span>{kindLine(scene)}</span></span>
    </span>
    <span className={css.fact}>{found ? `Beat: ${found.title}` : scene.text}</span>
    <span className={css.threads}>{scene.beats.length ? <span>{beatCount(scene)}</span> : null}</span>
    {scene.updatedAt ? <time className={css.when} dateTime={scene.updatedAt} title={new Date(scene.updatedAt).toLocaleString()}>{sinceShort(scene.updatedAt, now)}</time> : <span className={css.when} />}
  </>;
}

function Beats({ scene, found }: { scene: LibraryScene; found?: LibraryBeat }) {
  return scene.beats.length ? <ol className={css.beats} aria-label="Beats">
    {scene.beats.map(beat => <li key={beat.id} data-found={beat.id === found?.id || undefined}>
      <b><Linked>{beat.title}</Linked></b>{beat.unplayed ? <small>Not played</small> : null}
      {beat.text ? <span><Linked>{beat.text}</Linked></span> : null}
    </li>)}
  </ol> : null;
}

/** A row opened in place, as any other: what happens, its beats in order, and who is there. */
export function ScenePeek({ scene, found, onOpen, onFollow }: { scene: LibraryScene; found?: LibraryBeat; onOpen: () => void; onFollow: (id: string) => void }) {
  return <section className={css.peek} aria-label={scene.title}>
    <div>
      <h3>{scene.title}</h3>
      <p className={css.line}>{kindLine(scene)}</p>
      {scene.text ? <p className={css.words}><Linked>{scene.text}</Linked></p> : null}
      <Beats scene={scene} found={found} />
      <button type="button" className={css.create} onClick={onOpen}>{scene.aside ? "Open Story" : "Open board"}</button>
    </div>
    {scene.with.length ? <div role="group" aria-label="In this scene"><h4>In this scene</h4>
      {scene.with.map(item => <button key={item.id} type="button" onClick={() => onFollow(item.id)}>{item.part ? <span>{item.part}</span> : null} {item.name}</button>)}
    </div> : null}
  </section>;
}

export function SceneCard({ scene }: { scene: LibraryScene }) {
  return <div className={css.scene}>
    {scene.image ? <div className={css.sceneLead}><Picture src={scene.image} /></div> : null}
    <div className={css.sceneBody}>
      <span className={css.cue}><Glyph name="scene" size={14} />Scene</span>
      <h2>{scene.title}</h2>
      <p className={css.standing}>{[sceneStanding(scene), ...scene.threads.map(t => t.name)].join(" · ")}</p>
      {scene.text ? <p className={css.sceneText} data-long={scene.image ? undefined : true}>{scene.text}</p> : null}
    </div>
    {scene.beats.length || scene.with.length ? <footer>{[beatCount(scene), scene.with.map(item => item.name).join(", ")].filter(Boolean).join(" · ")}</footer> : null}
  </div>;
}

export function SceneArticle({ scene, onOpen, onFollow }: { scene: LibraryScene; onOpen: () => void; onFollow: (id: string) => void }) {
  return <article className={css.article}>
    <span className={css.line}>{kindLine(scene)}</span>
    <h3><button type="button" data-open onClick={onOpen}>{scene.title}</button></h3>
    {scene.text ? <p><Linked>{scene.text}</Linked></p> : null}
    <Beats scene={scene} />
    {scene.with.length ? <div className={css.related}>{scene.with.map(item => <span key={item.id}>{item.part ? `${item.part} ` : ""}<button type="button" onClick={() => onFollow(item.id)}>{item.name}</button></span>)}</div> : null}
  </article>;
}
