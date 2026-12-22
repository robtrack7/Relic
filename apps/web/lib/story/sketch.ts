/**
 * What the Librarian offers to add. It stands on the canvas as dotted places
 * until the GM says yes. Pure, so the browser shows exactly what the world will hold.
 */
import { downstream, GAP_X, moveScenes } from "./actions";
import { arrange } from "./arrange";
import { loops, readBeats, readEntityLinks, readWays, UUID, type Incoming } from "./canvas";
import { CARD_WIDTH, linkId, type Link, type Scene, type StoryDoc } from "./model";

export type SketchScene = Readonly<{ scene: Scene; into: readonly Incoming[]; /** Scenes already in the story that this leads on to. */ onto: readonly string[] }>;
export type SketchPlan = Readonly<{ title: string; scenes: readonly SketchScene[]; /** The storyline they all belong to, by name. Made when the story has none called that. */ thread?: string }>;
export const MAX_SKETCH = 8;
const STEP = CARD_WIDTH + GAP_X;

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => v && typeof v === "object" && !Array.isArray(v) ? v as Raw : {};
const words = (v: unknown, max: number) => typeof v === "string" ? v.trim().slice(0, max) : "";
const isRef = (v: unknown): v is string => typeof v === "string" && /^[0-9a-z][0-9a-z-]{0,79}$/i.test(v);

/** A kept plan, read back. The scenes are always the Librarian's and never ink. */
export function readSketch(v: unknown): SketchPlan | null {
  const plan = obj(v);
  if (!Array.isArray(plan.scenes) || !plan.scenes.length || plan.scenes.length > MAX_SKETCH) return null;
  const scenes = plan.scenes.map((raw): SketchScene | null => {
    const s = obj(obj(raw).scene), title = words(s.title, 180), kind = s.kind === "choice" || s.kind === "anchor" ? s.kind : "scene";
    if (typeof s.id !== "string" || !UUID.test(s.id) || !title) return null;
    const into = Array.isArray(obj(raw).into) ? (obj(raw).into as unknown[]).map(obj) : [], onto = obj(raw).onto;
    return {
      scene: {
        id: s.id, kind, title, text: words(s.text, 12000), state: s.state === "possible" ? "possible" : "planned", maker: "librarian", beats: readBeats(s.beats), entities: readEntityLinks(s.entities),
        ...(typeof s.thread === "string" && UUID.test(s.thread) ? { thread: s.thread } : {}), ...(kind === "choice" ? { ways: readWays(s.ways) } : {})
      },
      into: into.flatMap(l => isRef(l.from) ? [{ from: l.from, ...(isRef(l.way) ? { way: l.way } : {}), ...(words(l.condition, 200) ? { condition: words(l.condition, 200) } : {}) }] : []),
      onto: Array.isArray(onto) ? onto.filter(isRef) : []
    };
  });
  return scenes.every(s => s !== null) ? { title: words(plan.title, 120), scenes, ...(words(plan.thread, 80) ? { thread: words(plan.thread, 80) } : {}) } : null;
}

export type Sketched = Readonly<{ doc: StoryDoc; added: readonly string[]; /** Open gaps these scenes fill. */ closed: readonly string[]; /** Direct lines these scenes now run between. */ cut: readonly Link[] }>;

/** The story with the plan drawn into it: lines joined, gaps it fills closed, and room made for what comes after. */
export function sketchInto(doc: StoryDoc, plan: SketchPlan): Sketched | { refused: string } {
  const there = new Set(doc.story.scenes.map(s => s.id)), fresh = plan.scenes.filter(s => !there.has(s.scene.id));
  if (!fresh.length) return { doc, added: [], closed: [], cut: [] };
  const ids = new Set(fresh.map(s => s.scene.id)), all = new Set([...there, ...ids]);
  const line = (from: string, to: string, extra: object = {}): Link => ({ id: linkId(from, to), from, to, ...extra });
  const made = new Map(fresh.flatMap(s => [...s.into.map(({ from, ...extra }) => line(from, s.scene.id, extra)), ...s.onto.map(to => line(s.scene.id, to))])
    .filter(l => l.from !== l.to && all.has(l.from) && all.has(l.to)).map(l => [l.id, l]));

  const sources = new Set([...made.values()].filter(l => !ids.has(l.from)).map(l => l.from)), targets = new Set([...made.values()].filter(l => !ids.has(l.to)).map(l => l.to));
  const closed = doc.story.scenes.filter(s => {
    if (s.kind !== "gap" || s.record || sources.has(s.id) || targets.has(s.id)) return false;
    const before = doc.story.links.filter(l => l.to === s.id), after = doc.story.links.filter(l => l.from === s.id);
    return !!before.length && !!after.length && before.every(l => sources.has(l.from)) && after.every(l => targets.has(l.to));
  }).map(s => s.id);
  const gone = new Set(closed), cut = doc.story.links.filter(l => sources.has(l.from) && targets.has(l.to));
  const links = [...doc.story.links.filter(l => !gone.has(l.from) && !gone.has(l.to) && !cut.includes(l)), ...made.values()];
  if (loops(links)) return { refused: "That would make the story loop back on itself." };

  // A scene carries on the thread it follows unless it was given one.
  const threads = new Map(doc.story.scenes.map(s => [s.id, s.thread]));
  const added = fresh.map(({ scene, into }) => {
    const thread = scene.thread && doc.story.threads.some(t => t.id === scene.thread) ? scene.thread : into.map(l => threads.get(l.from)).find(Boolean);
    threads.set(scene.id, thread);
    const { thread: _, ...rest } = scene;
    return thread ? { ...rest, thread } : rest;
  });
  const at = Object.fromEntries(Object.entries(doc.layout.at).filter(([id]) => !gone.has(id)));
  const base: StoryDoc = { story: { ...doc.story, scenes: [...doc.story.scenes.filter(s => !gone.has(s.id)), ...added], links }, layout: { ...doc.layout, at, shelf: doc.layout.shelf.filter(id => !gone.has(id)) } };

  // What comes after steps aside first, so the new scenes can stand in line with it.
  const column = (id: string): number => at[id]?.x ?? Math.max(...links.filter(l => l.to === id).map(l => column(l.from) + STEP), 0);
  const onward = [...made.values()].filter(l => !ids.has(l.to));
  const makeRoom = (now: StoryDoc, x: (id: string) => number | undefined) => onward.reduce((was, l) => {
    const from = x(l.from), to = was.layout.at[l.to], short = from !== undefined && to ? from + STEP - to.x : 0;
    return short > 0 ? moveScenes(was, downstream(was.story.links, l.to), short, 0) : was;
  }, now);
  const drawn = arrange(makeRoom(base, column), new Map(added.map((s, i) => [s.id, i])));
  const roomy = makeRoom(drawn, id => drawn.layout.at[id]?.x);
  return { doc: roomy, added: added.map(s => s.id), closed, cut };
}

const plain = (word: string) => word.replace(/[’']s?$/u, "");
/** Who and what a passage names: by full name, or by one word of it that nothing else here shares. Capitals count, so “the ford” isn’t Ash Ford. */
export function namedIn(text: string, known: readonly Readonly<{ id: string; name: string }>[]): string[] {
  const words = (s: string) => s.match(/[\p{L}\p{M}\d]+(?:[-’'][\p{L}\p{M}\d]+)*[’']?/gu)?.map(plain) ?? [];
  const said = words(text), run = ` ${said.join(" ")} `, own = known.map(k => ({ id: k.id, words: words(k.name.replace(/^(the|an?)\s+/iu, "")) })), shared = new Map<string, number>();
  for (const k of own) for (const w of new Set(k.words)) shared.set(w, (shared.get(w) ?? 0) + 1);
  return own.filter(k => k.words.length && (run.includes(` ${k.words.join(" ")} `) && /\p{Lu}/u.test(k.words.join("")) || k.words.length > 1 && k.words.some(w => w.length > 3 && /^\p{Lu}/u.test(w) && shared.get(w) === 1 && !TITLES.has(w) && said.includes(w)))).map(k => k.id);
}
const TITLES = new Set(["Lord", "Lady", "Sister", "Brother", "Captain", "King", "Queen", "Prince", "Princess", "Father", "Mother", "Master", "Mistress", "Baron", "Baroness", "Duke", "Duchess", "Saint", "Crown", "Company", "House", "Order", "Guild", "Road", "River", "Bridge", "Hall", "North", "South", "East", "West"]);

/** Scenes in the plan, said briefly: "Someone who knows, a cost to waiting and a way down". */
export const sayScenes = (plan: SketchPlan) => {
  const names = plan.scenes.map(s => `“${s.scene.title}”`);
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
};
