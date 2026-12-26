"use client";

import { useCallback, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/control";
import { Glyph } from "@/components/ui/glyph";
import { leadingTo, sameTitle, sourcesOf, type Ahead, type Offer } from "@/lib/story/start";
import type { Prep, Scene, SceneId } from "@/lib/world/model";
import type { SceneSpot } from "@/app/prepare/actions";
import type { PrepStore } from "../desk/use-prep";
import shared from "../desk/prepare.module.css";
import styles from "./session-scenes.module.css";

/**
 * How scenes get into a session: from the story, by name, from a list, by dragging, or by picking them on the canvas.
 * A session starts at the first scene in its running order, so choosing a start is putting a scene first.
 */

/** A plan made on a thread is known by the thread and the scene together. */

/** What is being dragged. The browser hides it until it is dropped, so it is kept here. */
export type Carried = { story: Offer } | { scene: SceneId };
/** What dropping a scene here would mean: starting there, standing in front of another or last, or just being in the session. Null is outside it. */
export function spotAt(point: { clientX: number; clientY: number }): SceneSpot | null {
  const at = document.elementFromPoint?.(point.clientX, point.clientY), row = at?.closest<HTMLElement>("[data-session-scene]");
  if (at?.closest("[data-session-start]")) return { first: true };
  if (!row) return at?.closest("[data-takes-scenes]") ? {} : null;
  const box = row.getBoundingClientRect();
  if (point.clientY < box.top + box.height / 2) return { before: row.dataset.sessionScene! };
  const next = row.nextElementSibling as HTMLElement | null;
  return { before: next?.dataset.sessionScene ?? null };
}

const about = (o: Offer) => [o.state === "possible" ? "Possible" : "", o.place ?? "", o.beats ? `${o.beats} ${o.beats === 1 ? "beat" : "beats"}` : ""].filter(Boolean).join(" · ");
const Dot = ({ colour }: { colour?: string }) => <i className={styles.dot} style={colour ? { background: colour } : undefined} aria-hidden="true" />;

export type Finding = "start" | "add";
type Choice = { key: string; title: string; note?: string; colour?: string; choose: () => void };

/** Type a name and it finds the scene, or pick one from the list. A name the story doesn't have makes a new scene. */
export function SceneFinder({ kind, prep, story, sessionNumber, pickHref, picking, onScene, onStory, onNew, onClose }: {
  kind: Finding; prep: Prep; story: Ahead; sessionNumber: number;
  /** Where a scene can be picked by eye, when the story isn't on screen. */
  pickHref?: string;
  /** The story is beside this, and a click on a scene there chooses it too. */
  picking?: boolean;
  onScene: (id: SceneId) => void; onStory: (offer: Offer) => void; onNew: (title: string) => void; onClose: () => void;
}) {
  const [query, setQuery] = useState(""), [at, setAt] = useState(0), id = useId(), said = query.replace(/\s+/g, " ").trim();
  const found = useMemo((): Choice[] => {
    const words = said.toLowerCase(), rank = (title: string) => { const n = title.toLowerCase(); return !words ? 0 : sameTitle(title, said) ? 0 : n.startsWith(words) ? 1 : n.split(/\s+/).some(w => w.startsWith(words)) ? 2 : n.includes(words) ? 3 : 9; };
    const sources = sourcesOf(prep), held = new Map([...sources].map(([scene, from]) => [from, scene])), next = new Set(story.next);
    const mine = prep.scenes.map((s, i) => ({ s, i })).filter(({ i }) => (kind === "start" ? i > 0 : !!said));
    const offers = story.scenes.filter(o => !held.has(o.id) && (said || o.state === "planned" || next.has(o.id)));
    return [
      ...offers.filter(o => next.has(o.id)).map(o => ({ o, first: 0 })), ...mine.map(({ s }) => ({ s, first: 1 })), ...offers.filter(o => !next.has(o.id)).map(o => ({ o, first: 2 }))
    ].map((x): { r: number; choice: Choice } => "o" in x
      ? { r: rank(x.o.title), choice: { key: x.o.id, title: x.o.title, note: [x.first === 0 && !said ? "Next in the story" : "", about(x.o)].filter(Boolean).join(" · "), colour: x.o.colour, choose: () => onStory(x.o) } }
      : { r: rank(x.s.title), choice: { key: x.s.id, title: x.s.title, note: "In this session", choose: () => onScene(x.s.id) } })
      .filter(x => x.r < 9).sort((a, b) => a.r - b.r).slice(0, 60).map(x => x.choice);
  }, [kind, onScene, onStory, prep, said, story]);
  const fresh = said && !found.some(c => sameTitle(c.title, said)) && !(kind === "start" && prep.scenes[0] && sameTitle(prep.scenes[0].title, said));
  const choices: Choice[] = fresh ? [...found, { key: "new", title: `New scene “${said}”`, choose: () => onNew(said) }] : found, now = Math.min(at, Math.max(0, choices.length - 1));
  // Opened near the bottom of Prepare, it moves up so its list and what follows can be seen.
  const shown = useCallback((box: HTMLDivElement | null) => { if (box) requestAnimationFrame(() => box.scrollIntoView?.({ block: "nearest" })); }, []);
  const name = kind === "start" ? `Where Session ${sessionNumber} starts` : "Add a scene";
  return <div className={styles.finder} ref={shown} role="group" aria-label={name} onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); } }}>
    <div className={styles.find}>
      <input className={shared.input} autoFocus role="combobox" aria-expanded aria-controls={id} aria-activedescendant={choices.length ? `${id}-${now}` : undefined} aria-label={name} placeholder="Find or name a scene" value={query} maxLength={180} autoComplete="off"
        onChange={event => { setQuery(event.target.value); setAt(0); }}
        onKeyDown={event => {
          if ((event.key === "ArrowDown" || event.key === "ArrowUp") && choices.length) {
            event.preventDefault();
            const to = (now + (event.key === "ArrowDown" ? 1 : -1) + choices.length) % choices.length;
            setAt(to);
            document.getElementById(`${id}-${to}`)?.scrollIntoView?.({ block: "nearest" });
          } else if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); choices[now]?.choose(); }
        }} />
      <button type="button" className={styles.link} onClick={onClose}>Cancel</button>
    </div>
    <div id={id} role="listbox" aria-label="Scenes" className={styles.found}>
      {choices.map((c, i) => <button key={c.key} id={`${id}-${i}`} type="button" role="option" aria-selected={i === now} tabIndex={-1} onPointerEnter={() => setAt(i)} onClick={c.choose}>
        {c.key === "new" ? <Glyph name="plus" size={12} /> : <Dot colour={c.colour} />}<span>{c.title}{c.note ? <small>{c.note}</small> : null}</span>
      </button>)}
      {choices.length ? null : <p className={shared.empty}>{story.scenes.length ? "Every planned scene is already here." : "No scenes planned yet. Type a name to make one."}</p>}
    </div>
    {picking ? <p className={shared.meta}>Or click a scene on the canvas.</p> : pickHref && story.scenes.length ? <a className={styles.link} href={pickHref}>Pick it on the Story</a> : null}
  </div>;
}

/** Where the evening begins, and an easy way to say it begins somewhere else. */
export function SessionStart({ prep, story, finding, carried, children, onFind, onStory }: {
  prep: PrepStore; story: Ahead; finding: boolean; carried: React.RefObject<Carried | null>; /** The finder, while it is open here. */ children?: ReactNode; onFind: () => void; onStory: (offer: Offer) => void;
}) {
  const [first] = prep.scenes, number = prep.session.number, [kept, setKept] = useState<string | null>(null), [over, setOver] = useState(false);
  const sources = useMemo(() => sourcesOf(prep.prep), [prep.prep]), from = first && sources.get(first.id);
  // Scenes the story puts before the one it starts at. The GM is skipping them, or wants them later.
  const before = useMemo(() => {
    if (!from) return [];
    const back = leadingTo(new Map(story.scenes.map(s => [s.id, s.after])), from);
    return prep.scenes.slice(1).filter(s => back.has(sources.get(s.id) ?? ""));
  }, [from, prep.scenes, sources, story.scenes]);
  if (!first && !story.scenes.length && !story.last) return null;
  const next = story.next.flatMap(id => story.scenes.find(s => s.id === id) ?? []);
  return <section className={`${shared.section} ${styles.begins}`} aria-label="Where it starts" data-session-start data-over={over || undefined} onDragOver={() => setOver(!!carried.current)} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false); }} onDrop={() => setOver(false)}>
    <div className={shared.head}><h3>{first ? "Starts at" : `Where does Session ${number} start?`}</h3><span className={shared.fill} />{first && !finding ? <button type="button" className={styles.link} onClick={onFind}>Change</button> : null}</div>
    {story.last ? <p className={styles.last}>Last played: {story.last.title}</p> : null}
    {first ? <div className={styles.start}><Glyph name="stage" size={16} /><span><strong>{first.title}</strong>{first.place ? <small>{first.place.label}</small> : null}</span></div> : null}
    {!first && !finding ? <div className={styles.openings}>
      {next.slice(0, 4).map(o => <button key={o.id} type="button" onClick={() => onStory(o)}><Dot colour={o.colour} /><span>{o.title}{about(o) ? <small>{about(o)}</small> : null}</span></button>)}
      <button type="button" className={styles.link} onClick={onFind}>{next.length ? "Another scene" : "Choose a scene"}</button>
    </div> : null}
    {children}
    {first && !finding && before.length && kept !== first.id ? <div className={styles.skipped} role="status">
      <p>{before.length === 1 ? `“${before[0]!.title}” comes before this in the story.` : `${before.length} scenes here come before this in the story.`}</p>
      <div className={shared.sceneActions}><button type="button" onClick={() => before.forEach(s => prep.removeScene(s.id))}>{before.length === 1 ? "Take it out" : `Take out ${before.length}`}</button><button type="button" onClick={() => setKept(first.id)}>Keep</button></div>
    </div> : null}
  </section>;
}

/** What the story has that this session doesn't hold yet, put away until it is wanted. */
export function StoryDrawers({ prep, story, planned, carried, onStory, onAddAll }: {
  prep: PrepStore; story: Ahead; planned?: Prep["planned"]; carried: React.RefObject<Carried | null>;
  onStory: (offer: Offer) => void; onAddAll?: () => Promise<string | null>;
}) {
  const [adding, setAdding] = useState<string | true | null>(null);
  const held = useMemo(() => new Set(sourcesOf(prep.prep).values()), [prep.prep]), mine = new Set(planned?.scenes);
  const waiting = story.scenes.filter(o => o.state === "planned" && !held.has(o.id)), here = waiting.filter(o => mine.has(o.id)), others = waiting.filter(o => !mine.has(o.id));
  const aim = planned?.aim && planned.aim !== prep.session.intent ? planned.aim : null, number = prep.session.number;
  const rows = (list: readonly Offer[]) => <ul className={styles.offers}>{list.map(o => <li key={o.id} draggable onDragStart={event => { carried.current = { story: o }; event.dataTransfer.effectAllowed = "copy"; event.dataTransfer.setData("text/plain", o.title); }} onDragEnd={() => { carried.current = null; }}>
    <Dot colour={o.colour} /><span>{o.title}{about(o) ? <small>{about(o)}</small> : null}</span>
    <Button density="compact" aria-label={`Add “${o.title}” to Session ${number}`} onClick={() => onStory(o)}>Add</Button>
  </li>)}</ul>;
  const addAll = async () => { setAdding(true); setAdding(await onAddAll!().catch(() => "Couldn’t connect. Try again.")); };
  if (!waiting.length && !aim) return null;
  return <section className={`${shared.section} ${styles.drawers}`} aria-label="From the story">
    {here.length || aim ? <details>
      <summary>{planned?.name || "Planned for this session"}{here.length ? ` (${here.length})` : ""}</summary>
      {aim ? <p className={shared.brief}>{aim}</p> : null}
      {typeof adding === "string" ? <p className={shared.problem} role="alert">{adding}</p> : null}
      {here.length > 1 && onAddAll ? <Button density="compact" disabled={adding === true} onClick={() => void addAll()}>{adding === true ? "Adding…" : `Add all ${here.length} scenes`}</Button> : null}
      {rows(here)}
    </details> : null}
    {others.length ? <details><summary>Elsewhere in the story ({others.length})</summary>{rows(others)}</details> : null}
  </section>;
}

/** How one of the session's scenes stands with the story, when there is something to say. */
export function StoryTie({ scene, source, story, prep }: { scene: Scene; source?: string; story: Ahead; prep: PrepStore }) {
  if (source) return story.scenes.some(s => s.id === source) ? null : <p className={shared.missing}><span>No longer planned in the story</span><button type="button" aria-label={`Take out “${scene.title}”`} onClick={() => prep.removeScene(scene.id)}>Take out</button></p>;
  const twin = story.scenes.find(s => sameTitle(s.title, scene.title));
  return twin ? <p className={shared.missing}><span>Also planned in the story</span><button type="button" aria-label={`Use the story’s “${twin.title}”`} onClick={() => void prep.keepScene(scene.id)}>Use that one</button></p> : null;
}
