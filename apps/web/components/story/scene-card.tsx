"use client";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { paint, stateWord, CARD_HEIGHT, CARD_WIDTH, textAfter, type CardFace, type CardSize, type Entity, type PieceKind, type Scene, type Thread } from "@/lib/story/model";
import { gather } from "@/lib/story/orbit";
import { beatDots, beatStep, TITLE_WIDTH, type Level } from "@/lib/story/view";
import { CornerGrip } from "@/components/canvas/corner-grip";
import { Beats } from "./beats";
import { isTyping, type After, type Growing, type Hands, type Words } from "./hands";
import { Orbit, ORBIT_TUNING, type OrbitTuning } from "./orbit";
import { Picture } from "./picture";
import styles from "./story.module.css";
import { HOLD_MS, NEVER_MS, useDwell } from "./use-dwell";

const ASK: Record<PieceKind, string> = { scene: "What happens?", anchor: "Where is it heading?", choice: "What do they decide?", gap: "What belongs here?", idea: "What if…" };

export const FlagGlyph = () => <svg width="18" height="20" viewBox="0 0 18 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d="M3 18.5V2.5h12l-3 4.5 3 4.5H3" /></svg>;

/** Everyone linked to a scene, with why they are there. */
export const linkedTo = (scene: Pick<Scene, "entities">, entities: ReadonlyMap<string, Entity>) => scene.entities.flatMap(link => {
  const entity = entities.get(link.entityId);
  return entity ? [{ ...entity, part: link.part }] : [];
});

export function Faces({ people, max = 3 }: { people: readonly Entity[]; max?: number }) {
  return (
    <span className={styles.faces} aria-hidden="true">
      {people.slice(0, max).map(p => <span key={p.id} title={p.name}>{p.image ? <Picture src={p.image} width={44} /> : p.name.split(" ").at(-1)?.[0]}</span>)}
      {people.length > max ? <span>+{people.length - max}</span> : null}
    </span>
  );
}

export function Editor({ kind, initial, ask = ASK[kind], onDone }: { kind: PieceKind; initial: Words; ask?: string; onDone: (words: Words | null, after: After) => void }) {
  const [words, setWords] = useState({ title: initial.title, text: initial.text });
  const [ways, setWays] = useState(() => kind === "choice" ? [...(initial.ways ?? []), ...Array.from({ length: Math.max(1, 2 - (initial.ways?.length ?? 0)) }, () => ({ id: crypto.randomUUID() as string, title: "" }))] : []);
  const box = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLTextAreaElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  const finish = (keep: boolean, after: After) => {
    if (done.current) return;
    done.current = true;
    onDone(keep ? { title: words.title.trim(), text: words.text.trim(), ...(kind === "choice" ? { ways: ways.flatMap(w => w.title.trim() ? [{ id: w.id, title: w.title.trim() }] : []) } : {}) } : null, after);
  };
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    // Typing anywhere began this, so carry on after the first letter rather than replacing it.
    const { length } = title.current?.value ?? "";
    title.current?.setSelectionRange(length === 1 ? 1 : 0, length);
  }, []);
  useLayoutEffect(() => {
    for (const area of [title.current, text.current]) if (area) { area.style.height = "0"; area.style.height = `${area.scrollHeight}px`; }
  }, [words]);
  const step = (by: number) => {
    const all = [...(box.current?.querySelectorAll<HTMLElement>("textarea, input") ?? [])];
    const to = all[all.indexOf(document.activeElement as HTMLElement) + by];
    to?.focus({ preventScroll: true });
    return !!to;
  };
  return (
    <div ref={box} data-editing className={styles.editor}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) finish(true, "away"); }}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.nativeEvent.isComposing) return;
        const field = event.target as HTMLTextAreaElement | HTMLInputElement, said = words.title.trim() || words.text.trim();
        if (event.key === "Escape") { event.preventDefault(); finish(false, "stay"); }
        else if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); if (kind !== "choice" || !said || field.dataset.last !== undefined || !step(1)) finish(true, "stay"); }
        else if (event.key === "Tab" && !event.shiftKey && kind !== "choice" && said) { event.preventDefault(); finish(true, "next"); }
        else if (event.key === "ArrowDown" && field.selectionStart === field.value.length) { if (step(1)) event.preventDefault(); }
        else if (event.key === "ArrowUp" && field.selectionStart === 0) { if (step(-1)) event.preventDefault(); }
      }}>
      <textarea ref={title} className={styles.title} rows={1} maxLength={180} value={words.title} placeholder={ask} aria-label={kind === "scene" ? "Scene title" : `${kind[0]?.toUpperCase()}${kind.slice(1)}`} onChange={event => setWords({ ...words, title: event.target.value.replace(/\n/g, " ") })} />
      {kind === "anchor" || kind === "choice" ? null
        : <textarea ref={text} className={styles.text} rows={1} maxLength={12000} value={words.text} placeholder="Anything more" aria-label="Scene description" onChange={event => setWords({ ...words, text: event.target.value })} />}
      {ways.map((way, i) => (
        <input key={way.id} className={styles.way} value={way.title} maxLength={120} placeholder={i === 0 ? "One way" : "Another way"} aria-label={`Way ${i + 1}`} data-last={i === ways.length - 1 && !way.title ? "" : undefined}
          onChange={event => {
            const next = ways.map(w => w.id === way.id ? { ...w, title: event.target.value } : w);
            setWays(event.target.value && i === ways.length - 1 && ways.length < 8 ? [...next, { id: crypto.randomUUID(), title: "" }] : next);
          }} />
      ))}
    </div>
  );
}

export type SceneCardProps = {
  scene: Scene;
  /** Every thread that runs through it, once there is more than one. */
  threads?: readonly Thread[];
  x: number;
  y: number;
  entities: ReadonlyMap<string, Entity>;
  hands: Hands;
  face?: CardFace;
  level?: Level;
  /** Keeps titles readable when the whole canvas is small. */
  /** What to ask while the card is still blank. */
  ask?: string;
  /** What an anchor is: a beginning, a turning point, an ending. */
  role?: string;
  selected?: boolean;
  editing?: boolean;
  dragging?: boolean;
  faded?: boolean;
  /** A line, or someone, is being held over this card. */
  target?: boolean;
  /** Something else is happening, so the orbit stays shut. */
  busy?: boolean;
  /** A menu opened from this scene's orbit ("scene"), or from the fan of the beat with this id, is still up. */
  held?: string;
  wiredIn?: boolean;
  wiredOut?: boolean;
  beatsAbove?: boolean;
  growing?: Growing | null;
  tuning?: OrbitTuning;
  /** Linked people and things wait to be asked for. */
  calm?: boolean;
  /** The tuning story also opens on a click. On the canvas a click selects. */
  openOnClick?: boolean;
  /** Shown under the card, in step with it. */
  children?: ReactNode;
  /** A deliberate canvas size, shown with the same corner affordance as Desk cards. */
  size?: CardSize;
  onResizeBy?: (dx: number, dy: number) => void;
  onResizeStart?: (event: React.PointerEvent<HTMLButtonElement>) => void;
};

/** What a card is called when it is read aloud. */
function sayScene({ title, kind, state, session }: Scene, role?: string) {
  const name = title || "Untitled scene";
  return `${name.replace(/[.\s]+$/, "")}${/[?!…]$/.test(name.trim()) ? "" : "."} ${stateWord({ state, session })}${kind === "scene" ? "" : `, ${kind === "anchor" ? role?.toLowerCase() : kind}`}`;
}

/** A card far enough away to be only its name. It keeps its size on screen through `--unzoom`, so zooming never redraws it. */
/** The same connected dots as on the card, small enough to read at a title's size. */
const TitleBeats = memo(function TitleBeats({ beats, width }: { beats: Scene["beats"]; width: number }) {
  const dots = beatDots(beats, { x: beatStep(beats, width - 40, 13), y: 8 }, { x: 3, y: 3 }), main = dots.filter(d => d.main), r = 2.3;
  const ring = (d: { x: number; y: number }) => `M${d.x - r} ${d.y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
  return (
    <svg className={styles.titleBeats} width="1" height="1" aria-hidden="true">
      <path d={[...main.slice(1).map((d, i) => `M${main[i]!.x} ${d.y}H${d.x}`), ...dots.flatMap(d => d.from ? [`M${d.from.x} ${d.from.y}L${d.x} ${d.y}`] : []), ...dots.slice(1).map(ring)].join("")} />
      <path className={styles.firstBeat} d={ring(dots[0]!)} />
    </svg>
  );
});

export const TitleCard = memo(function TitleCard({ scene, x, mid, width, hands, role, selected, dragging, faded, target }: { scene: Scene; x: number; mid: number; width: number; hands: Hands } & Pick<SceneCardProps, "role" | "selected" | "dragging" | "faded" | "target">) {
  const { id, kind, state } = scene;
  return (
    <div className={styles.slot} data-dragging={dragging || undefined} data-faded={faded || undefined} data-sheet={scene.sheet || undefined} data-level="titles" style={{ transform: `translate(${x}px, ${mid}px) translateY(-50%)`, width }}>
      <div className={styles.card} data-scene={id} data-kind={kind} data-state={state} data-selected={selected || undefined} data-target={target || undefined} role="button" tabIndex={0} aria-pressed={!!selected}
        onFocus={event => { if (event.target.matches(":focus-visible")) hands.focus(id); }}>
        <span className={styles.unseen}>{sayScene(scene, role)}</span>
        <span className={styles.title} aria-hidden="true">{scene.title || "Untitled scene"}</span>
      </div>
      {scene.beats.length ? <TitleBeats beats={scene.beats} width={width} /> : null}
    </div>
  );
});

export const SceneCard = memo(function SceneCard({ scene, threads, x, y, entities, hands, face = "mixed", level = "cards", ask, role, selected, editing, dragging, faded, target, busy, held, wiredIn, wiredOut, beatsAbove, growing, tuning = ORBIT_TUNING, calm, openOnClick, children, size, onResizeBy, onResizeStart }: SceneCardProps) {
  const card = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(CARD_HEIGHT);
  const [byKey, setByKey] = useState(false);
  /** Closed on purpose: stay shut until the pointer leaves and comes back. */
  const dismissed = useRef(false);
  const { id, kind, state } = scene;

  const linked = useMemo(() => linkedTo(scene, entities), [entities, scene]);
  const orbiters = useMemo(() => gather(linked), [linked]);
  const people = linked.filter(e => e.kind === "person"), place = linked.find(e => e.kind === "place");
  const editable = !scene.record;

  const { phase, enter, leave, open, close } = useDwell({ wait: calm ? NEVER_MS : tuning.wait, held: held === "scene", disabled: (busy && held !== "scene") || editing || level !== "cards" || (!orbiters.length && !editable) });
  const opened = phase === "pressed" || phase === "open";
  const lifted = opened || phase === "closing";

  useLayoutEffect(() => {
    const node = card.current;
    if (!node || level !== "cards") return;
    const measure = () => { const now = node.offsetHeight || CARD_HEIGHT; setHeight(now); hands.measure(id, now); };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(measure);
    watch.observe(node);
    return () => watch.disconnect();
  }, [hands, id, level]);
  const orbitSize = useMemo(() => ({ width: size?.width ?? CARD_WIDTH, height: size?.height ?? height }), [height, size]);

  /* E skips the wait for whichever card the pointer is resting on. */
  useEffect(() => {
    if (phase !== "waiting") return;
    const key = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "e" || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented || isTyping(event.target)) return;
      event.preventDefault();
      open();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, phase]);

  /* Escape shuts an orbit opened by the pointer, when focus is somewhere else entirely. */
  useEffect(() => {
    if (!opened || held) return;
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || card.current?.parentElement?.contains(document.activeElement)) return;
      event.preventDefault();
      event.stopPropagation();
      dismissed.current = true;
      close();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [close, held, opened]);

  /* A finger has no way to rest above a card, so holding it there asks. It stays open until something else is touched. */
  const touch = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const letGo = () => { clearTimeout(touch.current?.timer); touch.current = null; };
  useEffect(() => letGo, []);
  useEffect(() => {
    if (!opened) return;
    const elsewhere = (event: PointerEvent) => { if (event.pointerType === "touch" && !(event.target as Element).closest?.("[data-entity], [data-orbit]")) close(); };
    window.addEventListener("pointerdown", elsewhere, true);
    return () => window.removeEventListener("pointerdown", elsewhere, true);
  }, [close, opened]);

  const rest = () => { if (!dismissed.current) { setByKey(false); enter(); } };
  const picture = kind === "anchor" || kind === "choice" ? undefined : face === "prose" ? undefined : scene.image ?? (face === "picture" ? place?.image ?? people[0]?.image : undefined);
  const loosePicture = kind === "idea" && !!scene.image;
  const titles = level === "titles";
  const name = scene.title || "Untitled scene";
  /* The name says which scene this is. What is written on it follows as a description, so moving between cards stays quick. */
  const drafted = !!(scene.drafted || scene.maker);
  const about = editing || titles ? undefined : [kind === "choice" ? scene.ways?.map(w => w.title).join(" or ") : scene.text, kind === "scene" && linked.map(e => e.name).join(", "), threads && `On ${threads.map(t => t.name || "a thread with no name").join(" and ")}`, drafted && "Drafted by the Librarian"].filter(Boolean).join(". ") || undefined;

  const spoken = sayScene(scene, role);

  const body = editing ? <Editor kind={kind} initial={scene} ask={ask} onDone={(words, after) => hands.done(id, words, after)} />
    : titles ? <span className={styles.title} aria-hidden="true">{name}</span>
    : loosePicture ? <><Picture src={scene.image!} width={300} height={176} className={styles.loose} /></>
    : kind === "anchor" ? <><FlagGlyph /><span><span className={styles.title} aria-hidden="true">{name}</span><span className={styles.role} aria-hidden="true">{role}</span></span></>
    : kind === "choice" ? <>
      <span className={styles.title} aria-hidden="true">{name}</span>
      {scene.ways?.map(way => <span key={way.id} className={styles.way} title={way.title} aria-hidden="true"><span>{way.title}</span><span className={styles.wayPort} data-port="after" data-way={way.id} aria-hidden="true" /></span>)}
    </>
    : <>
      {picture ? <Picture src={picture} width={356} height={186} className={styles.picture} /> : null}
      <span className={styles.title} aria-hidden="true">{name}</span>
      {scene.text && face !== "picture" && !(picture && scene.image) ? <span className={styles.text} aria-hidden="true">{textAfter(scene)}</span> : null}
      {place || people.length ? <span className={styles.foot} aria-hidden="true"><span>{place?.name}</span><Faces people={people} /></span> : null}
    </>;

  return (
    <div className={styles.slot} data-lifted={lifted || undefined} data-dragging={dragging || undefined} data-faded={faded || undefined} data-sheet={scene.sheet || undefined} data-level={level} data-grip-host data-selected={selected || undefined}
      style={{ transform: `translate(${x}px, ${y}px)`, width: titles ? TITLE_WIDTH : size?.width ?? CARD_WIDTH }}>
      <Orbit label={`In ${name}`} entities={orbiters} card={orbitSize} phase={phase} tuning={tuning} takeFocus={byKey} held={held === "scene"} onEnter={enter} onLeave={leave}
        onPick={(entity, at) => hands.pick(id, undefined, entity, at)} onMore={(entity, at) => hands.more(id, undefined, entity, at)} onAdd={editable ? at => hands.link(id, undefined, at) : undefined}
        onClose={restore => { dismissed.current = true; close(); if (restore) card.current?.focus({ preventScroll: true }); }} />
      {threads && level === "cards" ? <span className={styles.runs} aria-hidden="true">{threads.map(t => <i key={t.id} title={t.name} style={{ backgroundColor: paint(t.colour) }} />)}</span> : null}
      <div ref={card} className={styles.card} data-scene={id} data-kind={kind} data-state={state} data-loose={loosePicture || undefined} data-sized={size ? true : undefined}
        style={size && !editing ? { width: size.width, height: size.height, minHeight: 0 } : undefined}
        data-selected={selected || undefined} data-target={target || undefined} data-pressed={phase === "pressed" || undefined} data-edit={editing || undefined}
        role={editing ? "group" : "button"} tabIndex={editing ? -1 : 0} aria-pressed={editing ? undefined : !!selected}
        aria-label={editing ? `Edit ${kind}` : undefined}
        aria-description={about}
        onPointerEnter={event => { if (event.pointerType !== "touch") rest(); }}
        onPointerMove={event => {
          if (event.pointerType !== "touch") { if (phase === "rest") rest(); }
          else if (touch.current && Math.hypot(event.clientX - touch.current.x, event.clientY - touch.current.y) > 8) letGo();
        }}
        onPointerLeave={event => { letGo(); if (event.pointerType !== "touch") { dismissed.current = false; leave(); } }}
        onPointerUp={letGo} onPointerCancel={letGo}
        onPointerDown={event => {
          if (event.pointerType === "touch") { letGo(); if (!opened && !editing && level === "cards" && (orbiters.length || editable)) touch.current = { x: event.clientX, y: event.clientY, timer: setTimeout(open, HOLD_MS) }; return; }
          if (!openOnClick) { dismissed.current = opened; close(); }
        }}
        onClick={() => { if (openOnClick) open(); }}
        onFocus={event => { if (event.target === card.current && card.current.matches(":focus-visible")) hands.focus(id); }}
        onKeyDown={event => {
          if (event.target !== card.current) return;
          if (event.key.toLowerCase() === "e" && !event.ctrlKey && !event.metaKey && !event.altKey && (orbiters.length || editable)) { event.preventDefault(); setByKey(true); open(); }
          else if (event.key === "Escape" && opened) { event.preventDefault(); event.stopPropagation(); dismissed.current = true; close(); }
        }}>
        {editing ? null : <span className={styles.unseen}>{spoken}</span>}
        {size && !editing && !loosePicture && kind !== "anchor" ? <div className={styles.sizedBody}>{body}</div> : body}
        {drafted && !editing && !titles ? <span className={styles.maker} title="Drafted by the Librarian" aria-hidden="true" /> : null}
        {editing || openOnClick || level !== "cards" || loosePicture ? null : <>
          <span className={styles.port} data-port="before" data-wired={wiredIn || undefined} title="Drag to link before" aria-hidden="true" />
          {kind === "choice" && scene.ways?.length ? null : <span className={styles.port} data-port="after" data-wired={wiredOut || undefined} title="Drag to link after, click for ideas" aria-hidden="true" />}
        </>}
      </div>
      {!editing && level === "cards" && !openOnClick && onResizeStart ? <CornerGrip radius={12} selected={selected} onStart={onResizeStart} onStep={onResizeBy} /> : null}
      {editing || level !== "cards" || (kind !== "scene" && !scene.beats.length) ? null
        : <Beats sceneId={id} beats={scene.beats} entities={entities} hands={hands} growing={growing} above={beatsAbove} width={size?.width ?? CARD_WIDTH} calm={calm} held={held === "scene" ? undefined : held} quiet={(busy && !growing && (!held || held === "scene")) || lifted} locked={!editable} />}
      {children}
    </div>
  );
});
