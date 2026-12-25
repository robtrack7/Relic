/** Where the table is in the story, and the ways on from there. Plain data, so the board and the Stage carriage always agree. */
import type { Beat as SessionBeat, Prep } from "@/lib/world/model";
import { beatLines, reaches } from "./beats";
import type { Beat, Link, LinkStanding, Scene, StoryDoc } from "./model";
import { planRoom } from "./room";

/** As much of the story as playing needs. */
export type Route = Readonly<{
  scenes: readonly Readonly<Pick<Scene, "id" | "title" | "state" | "beats" | "ways">>[];
  links: readonly Link[];
  /** How far down its scene's board each beat stands, so ways on are listed as they are seen there. */
  down?: Readonly<Record<string, number>>;
}>;
/** The scene being played, and its beat. No beat means the scene has only just begun. */
export type Here = Readonly<{ scene: string; beat?: string }>;
export type WayOn = Readonly<{ scene: string; beat?: string; title: string; condition?: string; standing?: LinkStanding }>;

export const routeOf = ({ story: { scenes, links }, layout }: Pick<StoryDoc, "story" | "layout">): Route => ({
  scenes: scenes.filter(s => !s.sheet).map(({ id, title, state, beats, ways }) => ({ id, title, state, beats: beats.map(({ id, title, from, after }): Beat => ({ id, title, ...(from ? { from } : {}), ...(after ? { after } : {}) })), ...(ways ? { ways } : {}) })),
  links,
  down: Object.fromEntries(scenes.filter(s => !s.sheet && s.beats.length > 1).flatMap(s => [...planRoom(s.beats, [], layout.rooms?.[s.id]).beats].map(([id, at]) => [id, at.y])))
});

/** The story's scene a session beat was prepared from. */
export const sceneBehind = (beat: Pick<SessionBeat, "storySource"> | undefined) => beat?.storySource?.split("/").at(-1);

export function hereIn(prep: Pick<Prep, "beats" | "stage">): Here | null {
  const at = prep.stage.sceneId, scene = at ? prep.beats.flatMap(b => b.sceneId === at ? sceneBehind(b) ?? [] : [])[0] : undefined;
  if (!scene) return null;
  const beat = prep.beats.find(b => b.id === prep.stage.beatId && b.sceneId === at)?.storyBeat;
  return { scene, ...(beat ? { beat } : {}) };
}

/** Every beat of the story the table has got to in this session, and every scene. */
export function reachedIn(prep: Pick<Prep, "beats">): ReadonlySet<string> {
  return new Set(prep.beats.flatMap(b => b.reachedAt ? b.storyBeat ?? sceneBehind(b) ?? [] : []));
}

/** What could come next. Beats that follow, or the first ones; and the scenes this one leads to, once nothing in it follows or its beat is the one that leaves. */
export function waysOn(route: Route, here: Here): WayOn[] {
  const scene = route.scenes.find(s => s.id === here.scene);
  if (!scene) return [];
  const lines = beatLines(scene.beats), at = scene.beats.some(b => b.id === here.beat) ? here.beat : undefined;
  const beat = (id: string, line?: { condition?: string; standing?: LinkStanding }): WayOn[] => { const b = scene.beats.find(b => b.id === id); return b ? [{ scene: scene.id, beat: id, title: b.title, ...(line?.condition ? { condition: line.condition } : {}), ...(line?.standing ? { standing: line.standing } : {}) }] : []; };
  const next = at ? lines.filter(l => l.from === at).flatMap(l => beat(l.to, l)) : scene.beats.filter(b => !lines.some(l => l.to === b.id)).flatMap(b => beat(b.id));
  const down = (w: WayOn) => route.down?.[w.beat!] ?? 0;
  next.sort((a, b) => down(a) - down(b));
  // The same rule the board draws by: a way out leaves by its own beats, or else from wherever the scene ends.
  const out = route.links.filter(l => l.from === scene.id && route.scenes.some(s => s.id === l.to && s.state !== "happened"));
  const by = (l: Link) => (l.beats ?? []).filter(id => scene.beats.some(b => b.id === id));
  const ends = scene.beats.filter(b => !lines.some(l => l.from === b.id)).map(b => b.id), claimed = new Set(out.flatMap(by)), open = ends.filter(id => !claimed.has(id)), loose = open.length ? open : ends;
  const leaves = out.filter(l => at ? (by(l).length ? by(l) : loose).includes(at) : !scene.beats.length).map((l): WayOn => {
    const condition = scene.ways?.find(w => w.id === l.way)?.title ?? l.condition;
    return { scene: l.to, title: route.scenes.find(s => s.id === l.to)!.title || "Untitled", ...(condition ? { condition } : {}), ...(l.standing ? { standing: l.standing } : {}) };
  });
  return [...next, ...leaves];
}

/** The beats play went past: they follow from somewhere the table has been, and no longer from where it is. */
export function passedBy(beats: readonly Beat[], at: string | undefined, reached: ReadonlySet<string>): ReadonlySet<string> {
  if (!at) return new Set();
  const lines = beatLines(beats), been = beats.filter(b => reached.has(b.id));
  return new Set(beats.filter(b => b.id !== at && !reached.has(b.id) && !reaches(lines, at, b.id) && been.some(r => reaches(lines, r.id, b.id))).map(b => b.id));
}

/** The beat to go back to: the one that led here, if the table came through it. */
export function wayBack(route: Route, here: Here, reached: ReadonlySet<string>): Here | null {
  const scene = route.scenes.find(s => s.id === here.scene);
  if (!scene || !here.beat) return null;
  const from = beatLines(scene.beats).filter(l => l.to === here.beat).map(l => l.from), beat = from.find(id => reached.has(id)) ?? from[0];
  return { scene: scene.id, ...(beat ? { beat } : {}) };
}
