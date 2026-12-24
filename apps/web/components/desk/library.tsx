"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { MechanicsLibrary } from "@/components/entities/shared-mechanics";
import { onEntityCommitted } from "@/components/entities/entity-session";
import { EntityBuilderVisit, EntityFocusVisit } from "@/components/entities/entity-visits";
import { Glyph, type GlyphName } from "@/components/ui/glyph";
import { IconButton } from "@/components/ui/control";
import { ObjectGlyph } from "@/components/world-objects/object-parts";
import { WorldCard } from "@/components/world-objects/world-card";
import { relationshipPhrase } from "@/lib/world/relationship-types";
import { thumbnail } from "@/lib/art/media";
import { libraryLine, sinceShort, type LibraryEntry, type LibraryLine } from "@/lib/world/library";
import type { CardId, KindFilter, Maturity, SessionSummary, CompositionSummary, WorldCounts, WorldEntry, WorldObjectId } from "@/lib/world/model";
import type { FocusPageId } from "@/lib/world/entity-composition";
import { richPlainText, richText } from "@/lib/world/entity-document";

import styles from "./desk.module.css";
import css from "./library.module.css";
import type { SurfaceControlsRef } from "./surface-controls";
import type { DeskStore } from "./use-desk";

/**
 * How an entry names itself.
 *
 * Shared with the Finder on purpose: a thing must read the same way wherever
 * Relic offers it, or the GM has to learn two vocabularies for one world.
 */
export function EntryIdentity({ entry, showName = true, showSnippet = true }: { entry: WorldEntry; showName?: boolean; showSnippet?: boolean }) {
  const kinds = entry.kinds.length > 0 ? entry.kinds : null;

  // An object nobody has named is called by its first line, so a Fragment's
  // prose begins with the name it is already being shown under — and a named
  // thing is often written about starting with its own name. Say the rest of
  // the sentence, or nothing.
  const preview = richPlainText(richText(entry.snippet)).replace(/\s+/g, " ").trim();
  const rest = preview.startsWith(entry.ref.label)
    ? preview.slice(entry.ref.label.length).replace(/^[\s,;:.—–-]+/, "")
    : preview;

  return (
    <span className={styles.entryIdentity}>
      <span className={styles.entryHead}>
        {showName ? <span className={styles.entryName} data-unnamed={entry.ref.label === "Unnamed" || undefined}>
          {entry.ref.label}
        </span> : null}

        {/* Every way it is understood, not only the first — an object that is a
            Place and a Faction is one thing seen twice, and hiding half of that
            here would make the index disagree with the object. */}
        {kinds ? (
          <span className={styles.entryKinds}>
            {kinds.map((kind) => (
              <span key={kind} className={styles.entryKind}>
                {kind}
              </span>
            ))}
          </span>
        ) : (
          <span className={styles.entryKind} data-loose="true">
            fragment
          </span>
        )}

        {/* Maturity reads through a word and a mark, never colour alone. */}
        <span className={styles.entryMaturity} data-maturity={entry.maturity}>
          {entry.maturity === "ink" ? "Ink" : "Pencil"}
        </span>

        {entry.lifecycle === "archived" ? (
          <span className={styles.entryArchived}>archived</span>
        ) : null}
      </span>

      {showSnippet && rest ? <span className={styles.entrySnippet}>{rest}</span> : null}
    </span>
  );
}

/**
 * The Library: the world's systematic index (LIB-001, Figma 67:756).
 *
 * The Desk is where the world is *thought about*; this is where it is *looked
 * up*. The navigator (LIB-002) stands in the left carriage's place and says
 * what is being looked through; the index lists it; a row opens Focus.
 *
 * Two things it must never do. It must never be the only way to reach something
 * (search is), and it must never look like the world's home: the material lives
 * on compositions, and this is an index into them.
 */

const PAGE = 40;

type Scope = "active" | "archived" | "all";
type Narrow = Readonly<{ kind: KindFilter | null; thread: string; maturity: Maturity | ""; session: string; board: string; scope: Scope }>;

const NOTHING: Narrow = { kind: null, thread: "", maturity: "", session: "", board: "", scope: "active" };

const FAMILIES: readonly { kind: KindFilter; label: string; glyph: GlyphName }[] = [
  { kind: "character", label: "Characters", glyph: "character" },
  { kind: "place", label: "Places", glyph: "place" },
  { kind: "faction", label: "Factions", glyph: "faction" },
  { kind: "artifact", label: "Artifacts", glyph: "artifact" },
  { kind: "event", label: "Events", glyph: "event" },
  { kind: "thread", label: "Threads", glyph: "thread" },
  { kind: "unclassified", label: "Fragments", glyph: "fragment" },
  { kind: "note", label: "Notes", glyph: "fragment" },
  { kind: "source", label: "Sources", glyph: "source" }
];

const SCOPES: Record<Scope, string> = { active: "In the world", archived: "Archived", all: "Everything" };
const MATURITY: Record<Maturity, string> = { pencil: "Pencil", ink: "Ink" };

type Option = Readonly<{ value: string; label: string }>;

/**
 * One way to narrow the index: its name over what it is set to. The control is
 * a native select laid over the row, so it keeps the platform's own list,
 * typeahead and keyboard.
 */
function NarrowBy({ label, value, options, onChange }: { label: string; value: string; options: readonly Option[]; onChange: (value: string) => void }) {
  const set = value !== options[0]!.value;
  return (
    <label className={css.narrow} data-set={set || undefined}>
      <span className={css.narrowLabel}>{label}</span>
      <span className={css.narrowValue} aria-hidden="true">{options.find(option => option.value === value)?.label ?? options[0]!.label}</span>
      <select aria-label={label} value={value} onChange={event => onChange(event.target.value)}>
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}

function Thumb({ line, title }: { line: LibraryLine; title: string }) {
  const [failed, setFailed] = useState(false);
  const src = line.media?.src;
  useEffect(() => setFailed(false), [src]);
  return (
    <span className={css.thumb} data-family={line.family} aria-hidden="true">
      {line.media && !failed
        // Authored media may be external; no image-optimizer allowlist.
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={thumbnail(line.media.src)} alt="" loading="lazy" draggable={false} style={{ objectPosition: line.media.position }} onError={() => setFailed(true)} />
        : line.mark ? <b>{line.mark}</b> : <ObjectGlyph family={line.family} data-title={title} />}
    </span>
  );
}

export function Library({
  store, controls, compositionName, initialQuery, active = true, worldId, sessions = [], boards = [], navigator = null,
  onInspectEntity, onBuildEntity, onCreateEntity, activeEntityId, onCloseInspection, onArrive, onClose
}: {
  store: DeskStore;
  worldId?: string;
  sessions?: readonly SessionSummary[];
  boards?: readonly CompositionSummary[];
  /** Where the navigator stands. Without one it folds into the index as a compact row. */
  navigator?: HTMLElement | null;
  onInspectEntity?: (objectId: string) => void;
  onBuildEntity?: (objectId: string) => void;
  onCreateEntity?: () => void;
  onCloseInspection?: () => void;
  activeEntityId?: string | null;
  controls: SurfaceControlsRef;
  /** What retrieving something will put it on. Named, so the act is not a guess. */
  compositionName: string;
  /** Query carried over from the compact Finder, preserving the GM's trail. */
  initialQuery?: string;
  active?: boolean;
  onArrive: (cardIds: readonly CardId[]) => void;
  onClose: () => void;
}) {
  const { browse, countWorld, pullIn } = store;

  const [query, setQuery] = useState(initialQuery ?? "");
  const [narrow, setNarrow] = useState<Narrow>(NOTHING);
  const [sort, setSort] = useState<"recent" | "name">("recent");
  const [view, setView] = useState<"list" | "cards" | "wiki">("list");

  const [entries, setEntries] = useState<readonly LibraryEntry[]>([]);
  const [counts, setCounts] = useState<WorldCounts | null>(null);
  const [threads, setThreads] = useState<readonly Option[]>([]);
  const [chosen, setChosen] = useState<ReadonlyMap<string, WorldEntry>>(new Map());
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const [inspected, setInspected] = useState<string | null>(null);
  const [visits, setVisits] = useState<readonly string[]>([]);
  const [mode, setMode] = useState<"focus" | "builder">("focus");
  const [page, setPage] = useState<FocusPageId>("overview");
  const trigger = useRef<HTMLElement | null>(null);
  const section = useRef<HTMLElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => { if (onInspectEntity && !activeEntityId) setInspected(null); }, [activeEntityId, onInspectEntity]);

  useEffect(() => {
    if (!active) return;
    // The navigator arrives with its carriage, a frame or two after the index.
    const frame = requestAnimationFrame(() => field.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [active, navigator]);

  // Finder can hand the Library a new query while the surface stays mounted.
  // Keep that hand-off authoritative without resetting ordinary typing.
  useEffect(() => { setQuery(initialQuery ?? ""); }, [initialQuery]);

  // Every request carries a ticket; only the newest may write. Filters change
  // faster than round trips finish, and a stale answer overwriting a fresh one
  // is the classic way a search box starts lying.
  const ticket = useRef(0);
  const held = useRef(0);
  held.current = entries.length;

  const load = useCallback(async (how: "fresh" | "more" | "quiet") => {
    const mine = ++ticket.current;
    const offset = how === "more" ? held.current : 0;
    const limit = how === "quiet" ? Math.min(100, Math.max(PAGE, held.current)) : PAGE;
    if (how === "fresh") { setLoading(true); setError(null); }
    try {
      const found = await browse({
        query, kinds: narrow.kind ? [narrow.kind] : [], maturity: narrow.maturity || null, include: narrow.scope, sort, limit, offset,
        ...(narrow.thread ? { threadId: narrow.thread } : {}), ...(narrow.session ? { sessionPrepId: narrow.session } : {}), ...(narrow.board ? { boardId: narrow.board } : {})
      });
      if (ticket.current !== mine) return;
      setEntries(current => how === "more" ? [...current, ...found] : found);
      setMore(found.length === limit);
      setNow(Date.now());
    } catch {
      if (ticket.current !== mine || how === "quiet") return;
      if (how === "fresh") setEntries([]);
      setMore(false);
      setError("The Library could not load. Try again.");
    } finally {
      if (ticket.current === mine) setLoading(false);
    }
  }, [browse, narrow, query, sort]);

  const survey = useCallback(async () => {
    const [total, found] = await Promise.all([
      countWorld(narrow.scope).catch(() => null),
      browse({ query: "", kinds: ["thread"], sort: "name", limit: 100 }).catch(() => [])
    ]);
    setCounts(total);
    setThreads(found.map(entry => ({ value: entry.ref.objectId, label: entry.ref.label })));
  }, [browse, countWorld, narrow.scope]);

  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => void load("fresh"), query === "" ? 0 : 140);
    return () => clearTimeout(timer);
  }, [active, load, query]);

  useEffect(() => { if (active) void survey(); }, [active, survey]);

  // Something written elsewhere is read again rather than guessed at: a name,
  // a kind or a tie can each move it in or out of what is on screen.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = onEntityCommitted(entity => {
      if (worldId && entity.worldId !== worldId) return;
      clearTimeout(timer);
      timer = setTimeout(() => { if (active) { void load("quiet"); void survey(); } }, 250);
    });
    return () => { clearTimeout(timer); stop(); };
  }, [active, load, survey, worldId]);

  const toggleChosen = (entry: WorldEntry) => setChosen(current => {
    const next = new Map(current);
    if (!next.delete(entry.ref.objectId)) next.set(entry.ref.objectId, entry);
    return next;
  });

  /**
   * Retrieval. One intent, one change set, whether it is one thing or nine.
   *
   * Archived material is restored by this and the button says so: pulling
   * something back onto a composition is the deliberate act that returns it to
   * the world, and the GM should read that before they do it, not afterwards.
   */
  const bringIn = async (refs: readonly WorldEntry[]) => {
    if (refs.length === 0 || working) return;
    setWorking(true);
    setError(null);
    try {
      const landed = await pullIn(refs.map(entry => entry.ref), controls.current?.landing() ?? { x: 0, y: 0 });
      if (!landed.length) throw new Error("Nothing could be placed.");
      setChosen(new Map());
      onArrive(landed);
      onClose();
    } catch {
      setError("Those could not be brought in. Try again.");
    } finally {
      setWorking(false);
    }
  };

  const reveal = (entry: WorldEntry) => {
    if (!entry.cardHere) return;
    onArrive([entry.cardHere]);
    onClose();
  };

  const closeInspection = () => {
    setInspected(null);
    onCloseInspection?.();
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  };
  const inspect = (id: string, depth: "focus" | "builder" = "focus") => {
    if (!inspected) trigger.current = document.activeElement as HTMLElement;
    setInspected(id); setMode(depth); setPage("overview");
    setVisits(current => current.includes(id) ? current : [...current, id]);
    if (depth === "builder") onBuildEntity?.(id); else onInspectEntity?.(id);
  };

  const threadOptions = useMemo(() => [{ value: "", label: "Any thread" }, ...threads], [threads]);
  const sessionOptions = useMemo(() => [{ value: "", label: "Any session" }, ...sessions.map(session => ({ value: session.compositionId as string, label: `Session ${session.number} · ${session.title}` }))], [sessions]);
  const boardOptions = useMemo(() => [{ value: "", label: "Any board" }, ...boards.map(board => ({ value: board.compositionId as string, label: board.name || "Untitled board" }))], [boards]);
  const named = (options: readonly Option[], value: string) => options.find(option => option.value === value)?.label ?? "";
  const change = (patch: Partial<Narrow>) => setNarrow(current => ({ ...current, ...patch }));

  // What narrows the index now, each removable where it is read.
  const chips = [
    query.trim() ? { key: "query", label: `“${query.trim()}”`, clear: () => setQuery("") } : null,
    narrow.thread ? { key: "thread", label: `Thread: ${named(threadOptions, narrow.thread)}`, clear: () => change({ thread: "" }) } : null,
    narrow.maturity ? { key: "maturity", label: `${MATURITY[narrow.maturity]} only`, clear: () => change({ maturity: "" }) } : null,
    narrow.session ? { key: "session", label: named(sessionOptions, narrow.session).split(" · ")[0]!, clear: () => change({ session: "" }) } : null,
    narrow.board ? { key: "board", label: `On ${named(boardOptions, narrow.board)}`, clear: () => change({ board: "" }) } : null,
    narrow.scope !== "active" ? { key: "scope", label: SCOPES[narrow.scope], clear: () => change({ scope: "active" }) } : null
  ].filter(chip => chip !== null);

  const family = FAMILIES.find(item => item.kind === narrow.kind) ?? null;
  const title = narrow.thread ? named(threadOptions, narrow.thread)
    : family ? family.label
      : narrow.board ? named(boardOptions, narrow.board) : narrow.session ? named(sessionOptions, narrow.session) : "Library";
  const whole = chips.length === 0 && counts ? (narrow.kind ? counts.kinds[narrow.kind] ?? 0 : counts.all) : null;
  const total = whole ?? entries.length;
  const tally = `${total}${whole === null && more ? "+" : ""} ${total === 1 ? "object" : "objects"}`;
  const building = Boolean(inspected && mode === "builder" && !onBuildEntity);

  // One stop in the tab order per row, and the arrows walk between them.
  const walk = (event: KeyboardEvent) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const rows = [...(list.current?.querySelectorAll<HTMLElement>("[data-open]") ?? [])];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    const next = at < 0 ? undefined : rows[at + (event.key === "ArrowDown" ? 1 : -1)];
    if (!next) return;
    event.preventDefault();
    next.focus();
  };

  const searchField = (
    <span className={css.field}>
      <ObjectGlyphSearch />
      <input ref={field} value={query} placeholder="Filter the library" aria-label="Filter the library" autoComplete="off"
        onChange={event => setQuery(event.target.value)}
        onKeyDown={event => { if (event.key === "ArrowDown") { event.preventDefault(); list.current?.querySelector<HTMLElement>("[data-open]")?.focus(); } }} />
      {query ? <button type="button" aria-label="Clear the filter" onClick={() => { setQuery(""); field.current?.focus(); }}><Glyph name="close" size={12} /></button> : null}
    </span>
  );

  const narrowing = <>
    <NarrowBy label="Thread" value={narrow.thread} options={threadOptions} onChange={thread => change({ thread })} />
    <NarrowBy label="Pencil or Ink" value={narrow.maturity} options={[{ value: "", label: "Ink · Pencil" }, { value: "ink", label: "Ink" }, { value: "pencil", label: "Pencil" }]} onChange={value => change({ maturity: value as Narrow["maturity"] })} />
    {sessions.length ? <NarrowBy label="Appears in" value={narrow.session} options={sessionOptions} onChange={session => change({ session })} /> : null}
    {boards.length ? <NarrowBy label="On board" value={narrow.board} options={boardOptions} onChange={board => change({ board })} /> : null}
    <NarrowBy label="Show" value={narrow.scope} options={(Object.keys(SCOPES) as Scope[]).map(value => ({ value, label: SCOPES[value] }))} onChange={value => change({ scope: value as Scope })} />
  </>;

  const make = <>
    {onCreateEntity ? <button type="button" className={css.create} onClick={onCreateEntity}><Glyph name="plus" size={14} />New card</button> : null}
    {worldId ? <MechanicsLibrary world={worldId} className={css.quiet!} /> : null}
  </>;

  const rail = (
    <div className={css.navigator}>
      {searchField}
      <nav aria-label="In this world">
        <h3>In this world</h3>
        <ul>
          {[{ kind: null, label: "All", glyph: "canvas" as GlyphName }, ...FAMILIES].map(item => {
            const count = counts ? item.kind ? counts.kinds[item.kind] ?? 0 : counts.all : null;
            // Notes are rare; an empty shelf for them would only be noise.
            if (item.kind === "note" && !count && narrow.kind !== "note") return null;
            return <li key={item.label}><button type="button" className={css.family} aria-current={narrow.kind === item.kind || undefined} onClick={() => change({ kind: item.kind })}>
              <Glyph name={item.glyph} size={16} /><span>{item.label}</span>{count === null ? null : <small>{count}</small>}
            </button></li>;
          })}
        </ul>
      </nav>
      <div role="group" aria-label="Narrow by"><h3 aria-hidden="true">Narrow by</h3>{narrowing}</div>
      <footer className={css.make}>{make}</footer>
    </div>
  );

  return (
    <section ref={section} className={css.library} data-inspecting={inspected ? mode : undefined} aria-label="Library"
      onKeyDown={event => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        if (inspected) closeInspection(); else onClose();
      }}>
      {navigator && active ? createPortal(rail, navigator) : null}

      <div className={css.index} inert={building}>
        <header className={css.head}>
          <h2>{title}</h2>
          <span role="status">{loading && !entries.length ? "Looking…" : tally}</span>
        </header>

        {navigator ? null : <div className={css.compact}>
          {searchField}
          <NarrowBy label="Kind" value={narrow.kind ?? ""} options={[{ value: "", label: "All" }, ...FAMILIES.map(item => ({ value: item.kind as string, label: item.label }))]} onChange={value => change({ kind: (value || null) as Narrow["kind"] })} />
          {narrowing}
          <span className={css.make}>{make}</span>
        </div>}

        <div className={css.bar}>
          {chips.map(chip => <button key={chip.key} type="button" className={css.chip} aria-label={`Remove: ${chip.label}`} onClick={chip.clear}><span>{chip.label}</span><Glyph name="close" size={12} /></button>)}
          {chips.length ? <button type="button" className={css.quiet} onClick={() => { setQuery(""); setNarrow(current => ({ ...NOTHING, kind: current.kind })); }}>Clear</button> : null}
          <span className={css.space} />
          <label className={css.sort}>
            <span aria-hidden="true">{sort === "recent" ? "Recent first" : "By name"}</span><Glyph name="chevron-right" size={14} />
            <select aria-label="Order" value={sort} onChange={event => setSort(event.target.value as typeof sort)}><option value="recent">Recent first</option><option value="name">By name</option></select>
          </label>
          <span className={css.view} role="group" aria-label="Show as">
            <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>List</button>
            <button type="button" aria-pressed={view === "cards"} onClick={() => setView("cards")}>Cards</button>
            <button type="button" aria-pressed={view === "wiki"} onClick={() => setView("wiki")}>Wiki</button>
          </span>
        </div>

        <div className={css.body} aria-busy={loading || undefined}>
          {error ? <p className={css.note} role="alert">{error} <button type="button" className={css.quiet} onClick={() => void load("fresh")}>Try again</button></p> : null}

          {!loading && !error && entries.length === 0 ? <div className={css.empty}>
            <p>{chips.length ? "Nothing here matches that." : family ? `No ${family.label.toLowerCase()} yet.` : "This world is still empty."}</p>
            {chips.length ? <button type="button" className={css.quiet} onClick={() => { setQuery(""); setNarrow(NOTHING); }}>Show everything</button>
              : onCreateEntity ? <button type="button" className={css.quiet} onClick={onCreateEntity}>Make the first one</button> : null}
          </div> : null}

          <ul ref={list} className={view === "cards" ? css.cards : css.rows} onKeyDown={walk}>
            {entries.map(entry => {
              const id = entry.ref.objectId;
              const picked = chosen.has(id);
              const line = libraryLine(entry);
              const pencil = entry.maturity === "pencil";
              const actions: ReactNode = <span className={css.actions}>
                <IconButton density="compact" label="Open in Builder" onClick={() => inspect(id, "builder")}><Glyph name="edit" size={16} /></IconButton>
                {entry.cardHere
                  ? <button type="button" className={css.place} title={`Show it on ${compositionName}`} onClick={() => reveal(entry)}>Reveal</button>
                  : <button type="button" className={css.place} title={`Place it on ${compositionName}`} disabled={working} onClick={() => void bringIn([entry])}>{entry.lifecycle === "archived" ? "Restore" : "Bring in"}</button>}
              </span>;
              const pick = entry.cardHere ? null : <button type="button" className={css.pick} aria-label={`Choose ${entry.ref.label}`} aria-pressed={picked} onClick={() => toggleChosen(entry)}>
                {picked ? <Glyph name="check" size={12} /> : null}
              </button>;
              if (view === "wiki") {
                const body = richPlainText(richText(entry.card?.body || entry.snippet)).trim();
                const links = entry.card?.links.filter(link => link.truthState === "ink") ?? [];
                return <li key={id} className={css.row} data-open-now={inspected === id || undefined} data-chosen={picked || undefined}>
                  <article className={css.article}>
                    <span className={css.line}>{line.kind}{entry.lifecycle === "archived" ? " · archived" : ""}</span>
                    <h3><button type="button" data-open aria-expanded={inspected === id} onClick={() => inspect(id)}>{entry.ref.label}</button></h3>
                    {line.fact && line.fact !== body ? <strong>{line.fact}</strong> : null}
                    {body && body !== entry.ref.label ? <p>{body}</p> : null}
                    {links.length ? <div className={css.related}>{links.map((link, index) =>
                      <span key={link.relationshipId ?? index}>{relationshipPhrase(link.claimKind, link.direction)} <button type="button" onClick={() => inspect(link.other.objectId)}>{link.other.label}</button></span>
                    )}</div> : null}
                  </article>
                  {pick}{actions}
                </li>;
              }
              return (
                <li key={id} className={view === "list" ? css.row : css.tile} data-open-now={inspected === id || undefined} data-chosen={picked || undefined}>
                  <button type="button" data-open className={css.open} aria-expanded={inspected === id} aria-label={view === "cards" ? entry.ref.label : undefined}
                    onClick={() => inspect(id)} onDoubleClick={() => inspect(id, "builder")}>
                    {view === "list" ? <>
                      <Thumb line={line} title={entry.ref.label} />
                      <span className={css.identity}>
                        <span className={css.name}>{entry.ref.label}</span>
                        <span className={css.line}><Glyph name={glyph(line)} size={12} /><span>{line.kind}{entry.lifecycle === "archived" ? " · archived" : ""}</span></span>
                      </span>
                      <span className={css.fact}>{line.fact}</span>
                      <span className={css.threads}>{entry.threads ? <span><Glyph name="thread" size={12} />{entry.threads} {entry.threads === 1 ? "thread" : "threads"}</span> : null}</span>
                      <time className={css.when} dateTime={entry.updatedAt} title={new Date(entry.updatedAt).toLocaleString()}>{sinceShort(entry.updatedAt, now)}</time>
                    </> : null}
                  </button>
                  {view === "cards" && entry.card ? <div className={css.card} aria-hidden="true"><WorldCard card={entry.card} claims={entry.card.claims.filter(claim => claim.truthState === "ink")} links={entry.card.links.filter(link => link.truthState === "ink")} /></div> : null}
                  {pick}
                  {actions}
                </li>
              );
            })}
          </ul>

          {more ? <button type="button" className={css.more} onClick={() => void load("more")}>Show more</button> : null}
        </div>

        {/* Contextual, like every other batch action in Relic: it appears when
            there is something to do and goes away again afterwards. */}
        {chosen.size > 0 ? <footer className={css.foot}>
          <span role="status">{chosen.size} chosen</span>
          <button type="button" className={css.quiet} onClick={() => setChosen(new Map())}>Clear</button>
          <button type="button" className={css.create} disabled={working} onClick={() => void bringIn([...chosen.values()])}>Bring in {chosen.size === 1 ? "it" : `all ${chosen.size}`}</button>
        </footer> : null}
      </div>

      {!onInspectEntity && worldId ? <div className={css.host}>
        {visits.map(objectId => <div key={objectId}>
          <div className={css.localFocus} hidden={!active || inspected !== objectId}><EntityFocusVisit builderEntityId={building ? inspected : null} worldId={worldId} objectId={objectId as WorldObjectId} active={active && inspected === objectId} page={page} onPageChange={setPage} onClose={closeInspection} onBuilder={() => setMode("builder")} onFollow={id => inspect(id)} /></div>
          <EntityBuilderVisit worldId={worldId} objectId={objectId as WorldObjectId} active={active && inspected === objectId && mode === "builder"} onClose={() => setMode("focus")} onFollow={id => inspect(id)} />
        </div>)}
      </div> : null}
    </section>
  );
}

const glyph = (line: LibraryLine): GlyphName => line.family === "note" ? "fragment" : line.family;

function ObjectGlyphSearch() {
  return <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>;
}
