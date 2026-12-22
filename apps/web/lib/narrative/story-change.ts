/**
 * What a played session changed, as the GM decides it (REV-004). One change is
 * an account of something that happened together with everything it alters, so
 * it is accepted, declined or reverted whole. Pure, and shared with the browser.
 */
import { relationshipPhrase } from "@/lib/world/relationship-types";

export type Named = Readonly<{ id: string; name: string }>;
export const NEW_KINDS = ["character", "place", "faction", "artifact"] as const;
export type NewKind = (typeof NEW_KINDS)[number];
export type Mutation =
  /** The account becomes an event in the story. */
  | Readonly<{ do: "event"; about?: Named; thread?: Named }>
  /** Someone or something the world did not have. Every change that names it carries this, so any of them can be accepted first. */
  | Readonly<{ do: "new"; object: string; kind: NewKind; name: string; summary: string }>
  | Readonly<{ do: "tie"; from: Named; kind: string; to: Named }>
  | Readonly<{ do: "end"; claim: string; from: string; kind: string; to: string }>
  | Readonly<{ do: "fact"; of: Named; name: string; value: string; was?: string }>
  /** A scene that was planned is what happened, and the account is what play made of it. */
  | Readonly<{ do: "scene"; scene: string; title: string; instead?: string; about?: Named; thread?: Named }>
  | Readonly<{ do: "pressure"; pressure: string; name: string; by: number }>
  /** The campaign's plan follows what was played. Only the GM sees it, and nothing enters the story. */
  | Readonly<{ do: "plan"; campaign: string; step: PlanStep }>;
export type PlanStep =
  | Readonly<{ kind: "move"; power: string; move: string }>
  /** What a power does from here instead. */
  | Readonly<{ kind: "moves"; power: string; moves: readonly string[] }>
  /** A power that has what it wanted, or has lost it for good. */
  | Readonly<{ kind: "finished"; power: string; how: string }>
  | Readonly<{ kind: "clue"; secret: string; clue: string }>
  | Readonly<{ kind: "over"; chapter: string }>
  | Readonly<{ kind: "reshape"; chapter: string; question: string; change: string; ways: readonly string[] }>;

export type ChangeStatus = "pending" | "settled" | "attention" | "declined" | "reverted";
export type StoryChange = Readonly<{
  id: string; version: number; status: ChangeStatus;
  /** What happened, in one sentence. This is what enters the story. */
  title: string;
  /** Anything the GM should weigh first: a guess, or evidence that disagrees with the record. */
  detail: string;
  reason?: string;
  evidence: readonly string[];
  mutations: readonly Mutation[];
  /** Entries in the session's review that this accounts for: its own event, and the notes it was written from. */
  wrote?: readonly string[];
}>;
export type Path = Readonly<{
  id: string; title: string; text: string; because: string; with: readonly Named[];
  /** The change it follows from. */
  thread?: string;
  taken?: "story" | "session" | "dismissed"; session?: Named;
}>;
export type BeatMatch = Readonly<{ beat: string; outcome: "completed" | "changed" | "unused" | "uncertain"; evidence: readonly string[]; reason: string }>;
export type Quote = Readonly<{ who: string; text: string; at?: string }>;
export type AfterPlay = Readonly<{
  state: "none" | "reading" | "ready" | "failed";
  run?: string;
  parts: Readonly<{ total: number; done: number; failed: number }>;
  message?: string;
  recap: string;
  beats: readonly BeatMatch[];
  changes: readonly StoryChange[];
  paths: readonly Path[];
  quotes: Readonly<Record<string, Quote>>;
  transcripts: readonly Readonly<{ id: string; name: string; passages: number }>[];
  /** People, places and things this session brought into the world that the Desk doesn't show. */
  offDesk?: readonly Named[];
  /** Notes and passages that no reading has seen yet. */
  unread: number;
  /** False when no model is set up. */
  able: boolean;
}>;

/** A change to the plan alone, which adds nothing to the story. */
export const isPlan = (c: Pick<StoryChange, "mutations">) => c.mutations.some(m => m.do === "plan");
export const isOpen = (c: StoryChange) => c.status === "pending" || c.status === "attention";

/** One line of a change, in the GM's words. */
export function sayMutation(m: Mutation): { label: string; text: string } {
  switch (m.do) {
    case "event": return { label: "Story", text: m.thread ? `Becomes an event on ${m.thread.name}` : "Becomes an event" };
    case "new": return { label: { character: "New person", place: "New place", faction: "New faction", artifact: "New thing" }[m.kind], text: m.summary ? `${m.name}. ${m.summary}` : m.name };
    case "tie": return { label: "Begins", text: `${m.from.name} ${sayKind(m.kind)} ${m.to.name}` };
    case "end": return { label: "Ends", text: `${m.from} ${sayKind(m.kind)} ${m.to}` };
    case "fact": return { label: "Now", text: `${m.of.name}, ${m.name}: ${m.value}${m.was ? ` (was ${m.was})` : ""}` };
    case "scene": return { label: "Scene", text: m.instead ? `“${m.title}” went another way: ${m.instead}` : `“${m.title}” happened` };
    case "pressure": return { label: "Pressure", text: `${m.name} ${m.by > 0 ? "builds" : "eases"} by ${Math.abs(m.by)}` };
    case "plan": switch (m.step.kind) {
      case "move": return { label: "Moves", text: `${m.step.power}: ${m.step.move}` };
      case "finished": return { label: "Finished", text: `${m.step.power} has nothing left to do in this story.` };
      case "moves": return { label: "Now plans", text: m.step.moves[0]?.startsWith(m.step.power) ? m.step.moves.join(" ") : `${m.step.power}: ${m.step.moves.join(" ")}` };
      case "clue": return { label: "Clue found", text: `${m.step.clue} (${m.step.secret})` };
      case "over": return { label: "Chapter", text: `“${m.step.chapter}” is finished` };
      case "reshape": return { label: "Chapter ahead", text: `“${m.step.chapter}” becomes: ${m.step.question} ${m.step.ways.map(w => `Perhaps: ${w}`).join(" ")}` };
    }
  }
}
const sayKind = (kind: string) => { const phrase = relationshipPhrase(kind, "out"); return phrase === "location" ? "is at" : phrase === "allegiance" ? "is loyal to" : phrase; };

const words = (v: unknown, max: number) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
export const ACCOUNT = 1200;

export type ChangeEdit = Readonly<{ title?: string; /** By position. False leaves that part out. */ keep?: readonly boolean[]; /** By position: a fact's value, a new thing's name, or how a scene went. */ text?: Readonly<Record<number, string>>; /** By position: what is written about something new. */ about?: Readonly<Record<number, string>> }>;

/** The GM's own wording, and the parts they kept. Nothing new can arrive this way. Null when what is left says nothing. */
export function editChange(change: Pick<StoryChange, "title" | "mutations">, input: unknown): { title: string; mutations: Mutation[] } | null {
  const edit = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const keep = Array.isArray(edit.keep) ? edit.keep : [], text = (edit.text ?? {}) as Record<string, unknown>, about = (edit.about ?? {}) as Record<string, unknown>;
  const title = edit.title === undefined ? change.title : words(edit.title, ACCOUNT);
  if (!title) return null;
  const mutations = change.mutations.flatMap((m, i): Mutation[] => {
    if (keep[i] === false) return [];
    const said = text[i] === undefined ? undefined : words(text[i], 1000);
    if (m.do === "fact") return [said ? { ...m, value: said.slice(0, 300) } : m];
    if (m.do === "new") return [{ ...m, name: said ? said.slice(0, 120) : m.name, summary: about[i] === undefined ? m.summary : words(about[i], 1000) }];
    if (m.do === "scene") { const { instead: _, ...plain } = m; return [said === undefined ? m : said ? { ...m, instead: said } : plain]; }
    return [m];
  });
  // A tie to someone new can't be kept without them.
  const made = new Set(mutations.flatMap(m => m.do === "new" ? [m.object] : [])), gone = new Set(change.mutations.flatMap(m => m.do === "new" && !made.has(m.object) ? [m.object] : []));
  const left = mutations.filter(m => m.do === "tie" ? !gone.has(m.from.id) && !gone.has(m.to.id) : m.do === "fact" ? !gone.has(m.of.id) : true).map(m => m.do === "event" && m.about && gone.has(m.about.id) ? { ...m, about: undefined } : m);
  return left.length ? { title, mutations: left } : null;
}
