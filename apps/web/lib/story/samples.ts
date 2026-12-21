/** The Ironshore story drawn on Figma page 13, for Storybook and tests. */
import type { OpenStory } from "./store";
import { linkId, type Entity, type Link, type Scene, type SceneState, type StoryDoc } from "./model";

export const ENTITIES: readonly Entity[] = [
  { id: "kael", name: "Kael Durin", kind: "person", image: "/world/kael-durin.png" },
  { id: "mara", name: "Mara Veyra", kind: "person", image: "/world/mara-veyra.png" },
  { id: "marr", name: "Captain Marr", kind: "person" },
  { id: "aldren", name: "Aldren", kind: "person" },
  { id: "spire", name: "Watcher’s Spire", kind: "place", image: "/world/watchers-spire.png" },
  { id: "quay-place", name: "The quay", kind: "place", image: "/desk/blackwater-harbour.webp" },
  { id: "archive", name: "The archive", kind: "place" },
  { id: "greyhaven", name: "Greyhaven", kind: "place" },
  { id: "valemark", name: "Valemark", kind: "place" },
  { id: "fleet", name: "The Sable Fleet", kind: "faction" },
  { id: "bell", name: "The tide bell", kind: "thing", image: "/world/tide-bell.png" },
  { id: "ledger", name: "Archivist’s ledger", kind: "thing", image: "/world/archivists-ledger.png" },
  { id: "writ", name: "The Fleet’s writ", kind: "thing" },
  { id: "chalk", name: "Oske’s chalk mark", kind: "clue" }
];

type Extra = Partial<Scene>;
const scene = (id: string, state: SceneState, title: string, text: string, beats: readonly string[], entities: Record<string, string>, extra: Extra = {}): Scene => ({
  id, kind: "scene", state, title, text,
  beats: beats.map((beat, i) => beat.startsWith("~") ? { id: `${id}-${i}`, title: beat.slice(1), from: `${id}-${i - 2}` } : { id: `${id}-${i}`, title: beat }),
  entities: Object.entries(entities).map(([entityId, part]) => ({ entityId, part })), ...extra
});

const SCENES: readonly Scene[] = [
  scene("rings", "happened", "The bell rings at low tide", "No ship was lost. Someone was still called.", ["The bell sounds", "Nobody is at the rope", "A name is spoken"], { kael: "Hears it first", bell: "Rings by itself", greyhaven: "Where it happens" }, { thread: "who", session: 9 }),
  scene("blank", "happened", "A blank line in the archive", "The page for that night was never written.", ["Aldren opens the ledger", "The missing night", "A second hand", "~The ink is fresh"], { aldren: "Keeps the records", ledger: "Holds the gap", archive: "Where it happens", kael: "Asks the question" }, { thread: "who", session: 10 }),
  scene("debt", "happened", "Mara’s debt is named", "The Fleet reads her name aloud.", ["The writ is read", "Mara answers"], { mara: "Owes the debt", fleet: "Calls it in", writ: "Says how much", valemark: "Where it happens" }, { thread: "owed", session: 10 }),
  scene("quay", "happened", "Night at the Quay", "The Fleet comes ashore to collect.", ["Lanterns on the water", "Marr steps down", "An offer", "~Someone runs", "The tide turns"], { mara: "The one they came for", kael: "Stands with her", marr: "Leads the Fleet", aldren: "Watches from the steps", fleet: "Comes to collect", "quay-place": "Where it happens", bell: "Silent all night", writ: "In Marr’s coat", spire: "Its lamp is lit" }, { thread: "owed", session: 11, image: "/desk/blackwater-harbour.webp" }),
  { ...scene("door", "planned", "The lower door", "It should be sealed. It is standing open, and the stone around it is wet to the height of a man.", ["Find the tide stair", "The door is open", "Something hums"], { spire: "Where it happens", mara: "Been here before", fleet: "Wants what is below", bell: "Heard through the door", chalk: "Found on the frame", ledger: "Names the door", kael: "Swore to keep it shut" }, { thread: "who", image: "/world/watchers-spire.png" }),
    beats: [
      { id: "door-0", title: "Find the tide stair", text: "Only passable for an hour." },
      { id: "door-1", title: "The door is open", text: "No forced lock. Chalk marks.", entities: [{ entityId: "mara", part: "Finds the mark" }, { entityId: "chalk", part: "Discovered here" }, { entityId: "spire", part: "Where it happens" }] },
      { id: "door-2", title: "Follow the wet prints", text: "Bare feet. Going in, not out.", from: "door-1" },
      { id: "door-3", title: "Wait for low water", text: "Costs a turn of the Fleet.", from: "door-1" },
      { id: "door-4", title: "Something hums", text: "It matches the bell exactly." }
    ] },
  { ...scene("down", "possible", "Something happens on the way down", "", [], {}, { thread: "who" }), kind: "gap" },
  { ...scene("silent", "planned", "The Spire falls silent", "", [], {}), kind: "anchor" },
  { ...scene("keeps", "planned", "Who keeps the bell?", "", [], {}, { thread: "owed" }), kind: "choice", ways: [{ id: "way-marr", title: "Captain Marr" }, { id: "way-mara", title: "Mara buys it back" }] },
  scene("marr-rings", "possible", "Marr rings the bell", "Something far below rings back.", [], { marr: "Pulls the rope", bell: "Rings for him", "quay-place": "Where it happens" }, { thread: "owed" }),
  scene("free", "possible", "Mara walks free", "The Fleet keeps its word, for once.", [], { mara: "Owes nothing", fleet: "Keeps its word", valemark: "Where it happens" }, { thread: "owed" }),
  { ...scene("oske", "possible", "What if Oske never left Greyhaven?", "", [], {}), kind: "idea" },
  { ...scene("harbour", "possible", "The harbour at dusk", "", [], {}, { image: "/desk/blackwater-harbour.webp" }), kind: "idea" }
];

const AT: Record<string, [number, number]> = { rings: [0, 170], blank: [228, 68], debt: [228, 336], quay: [456, 180], door: [692, 60], down: [922, 76], silent: [1156, 120], keeps: [692, 396], "marr-rings": [922, 280], free: [922, 476], oske: [0, 504], harbour: [220, 530] };
const LINKS: readonly (readonly [string, string, Partial<Link>?])[] = [["rings", "blank"], ["rings", "debt"], ["blank", "quay"], ["debt", "quay"], ["quay", "door"], ["quay", "keeps"], ["door", "down", { condition: "Only if Kael kept his oath" }], ["down", "silent"], ["keeps", "marr-rings", { way: "way-marr" }], ["keeps", "free", { way: "way-mara" }], ["marr-rings", "silent"]];

export const ironshoreDoc = (): StoryDoc => ({
  story: {
    name: "The Bell at Low Tide", scenes: SCENES, links: LINKS.map(([from, to, extra]) => ({ id: linkId(from, to), from, to, ...extra })),
    threads: [{ id: "who", name: "Who rang the bell?", colour: "blue" }, { id: "owed", name: "Mara’s debt", colour: "purple" }],
    pressures: [{ id: "p-fleet", name: "The Sable Fleet", next: "Sails for the Spire if nobody stops it", filled: 3, steps: 5 }, { id: "p-below", name: "What sings below", next: "Wakes a little more each tide", filled: 2, steps: 6 }]
  },
  layout: { at: Object.fromEntries(Object.entries(AT).map(([id, [x, y]]) => [id, { x, y }])), shelf: [], folds: [], cards: "mixed" }
});

export const ironshore = (change: (doc: StoryDoc) => StoryDoc = doc => doc): OpenStory => ({
  doc: change(ironshoreDoc()), entities: ENTITIES, revisions: {}, canvasRevision: 0,
  sessions: [{ id: "s11", number: 11, title: "The Quay", state: "played", scenes: ["quay"] }, { id: "s12", number: 12, title: "Session 12", state: "planned", scenes: [] }]
});

/** Forty sessions of it, for seeing the campaign whole and for measuring speed. */
export function longStory(threads = 10, each = 34): OpenStory {
  const names = ["Who rang the bell?", "The silent harbourmaster", "Mara’s debt", "The Sable Fleet", "Kael’s oath", "The drowned road", "Aldren’s ledger", "A king under salt", "The last ship", "What sings below"];
  const colours = ["blue", "ochre", "purple", "teal", "green", "red", "slate", "ink"];
  const scenes: Scene[] = [], links: Link[] = [], at: Record<string, { x: number; y: number }> = {};
  const id = (t: number, i: number) => `t${t}-${i}`, past = Math.round(each * 0.72);
  for (let t = 0; t < threads; t++) for (let i = 0; i < each; i++) {
    const state: SceneState = i < past ? "happened" : i < each - 4 ? "planned" : "possible", from = SCENES[(t + i) % 4]!;
    scenes.push({ ...from, id: id(t, i), kind: i === each - 1 ? "anchor" : "scene", title: i % 5 ? from.title : `${names[t % names.length]} ${i + 1}`, state, thread: `thread-${t}`, image: i % 6 ? undefined : from.image, beats: from.beats.map(b => ({ ...b, id: `${t}-${i}-${b.id}`, ...(b.from ? { from: `${t}-${i}-${b.from}` } : {}) })), session: state === "happened" ? Math.floor(i * 1.6) + 1 : undefined });
    at[id(t, i)] = { x: i * 270 + (t % 3) * 60, y: t * 250 + (i % 4 === 2 ? 60 : 0) };
    if (i) links.push({ id: linkId(id(t, i - 1), id(t, i)), from: id(t, i - 1), to: id(t, i) });
    if (t && i % 9 === 5) links.push({ id: linkId(id(t - 1, i - 1), id(t, i)), from: id(t - 1, i - 1), to: id(t, i) });
  }
  return { ...ironshore(), doc: { story: { name: "Ironshore", scenes, links, threads: Array.from({ length: threads }, (_, t) => ({ id: `thread-${t}`, name: names[t % names.length]!, colour: colours[t % 8]! })), pressures: ironshoreDoc().story.pressures }, layout: { at, shelf: [], folds: [], cards: "mixed" } } };
}
