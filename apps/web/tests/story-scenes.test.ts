import { describe, expect, it } from "vitest";
import { gatherThreads } from "@/lib/story/top";
import { setAside } from "@/lib/story/aside";
import { addPiece } from "@/lib/story/actions";
import { ironshore } from "@/lib/story/samples";
import { amongRecords, beatFound, libraryScenes, narrowScenes, orderScenes, sceneStanding, type LibraryScene, type SceneNarrowing } from "@/lib/story/scenes";

const ANY: SceneNarrowing = { query: "", maturity: "", thread: "", scope: "active" };
const titles = (scenes: readonly LibraryScene[]) => scenes.map(s => s.title);

describe("scenes in the Library", () => {
  it("lists what the story holds, with beats, threads and people inside", () => {
    const open = ironshore(doc => gatherThreads(doc, ["who"], { id: "norfell", name: "The Norfell Coast" })), scenes = libraryScenes(open);
    const quay = scenes.find(s => s.id === "quay")!, from = open.doc.story.scenes.find(s => s.id === "quay")!;
    expect(quay.beats.map(b => b.title)).toEqual(from.beats.map(b => b.title));
    expect(quay.with.map(e => e.id)).toEqual(expect.arrayContaining(from.entities.map(e => e.entityId)));
    expect(sceneStanding(quay)).toBe("Played in Session 11");
    expect(scenes.flatMap(s => s.threads).find(t => t.id === "who")?.saga).toBe("The Norfell Coast");
    expect(titles(orderScenes(scenes, "story"))).toEqual(titles(scenes));
  });

  it("leaves out loose ideas and events the Library already has, and keeps what is set aside with the archived", () => {
    const open = ironshore(doc => setAside(addPiece(doc, { id: "note", title: "A loose thought", kind: "idea" }, { x: 0, y: 0 }), ["door"])), scenes = libraryScenes(open);
    expect(scenes.some(s => s.id === "note")).toBe(false);
    expect(narrowScenes(scenes, ANY).some(s => s.id === "door")).toBe(false);
    const [door] = narrowScenes(scenes, { ...ANY, scope: "archived" });
    expect(door).toMatchObject({ id: "door", aside: true });
    expect(sceneStanding(door!)).toBe("Set aside");
    const event = { ...open, doc: { ...open.doc, story: { ...open.doc.story, scenes: open.doc.story.scenes.map(s => s.id === "quay" ? { ...s, record: "object" as const } : s) } } };
    expect(libraryScenes(event).some(s => s.id === "quay")).toBe(false);
  });

  it("finds a scene by a beat inside it, and by who is there", () => {
    const scenes = libraryScenes(ironshore()), scene = scenes.find(s => s.beats.length && s.with.length)!, beat = scene.beats.at(-1)!;
    const found = narrowScenes(scenes, { ...ANY, query: beat.title });
    expect(found.map(s => s.id)).toContain(scene.id);
    expect(beatFound(scene, beat.title)?.id).toBe(beat.id);
    expect(beatFound(scene, scene.title)).toBeUndefined();
    expect(narrowScenes(scenes, { ...ANY, query: scene.with[0]!.name }).map(s => s.id)).toContain(scene.id);
  });

  it("narrows by thread, session and what has happened", () => {
    const scenes = libraryScenes(ironshore());
    expect(narrowScenes(scenes, { ...ANY, thread: "owed" }).every(s => s.threads.some(t => t.id === "owed"))).toBe(true);
    expect(narrowScenes(scenes, { ...ANY, session: 11 }).map(s => s.id)).toContain("quay");
    expect(narrowScenes(scenes, { ...ANY, maturity: "ink" }).every(s => s.state === "happened")).toBe(true);
    expect(narrowScenes(scenes, { ...ANY, maturity: "pencil" }).some(s => s.state === "happened")).toBe(false);
  });

  it("sets scenes among the world's records in one order, and holds back what belongs on a later page", () => {
    const at = (day: number) => `2026-01-0${day}T00:00:00.000Z`, base = libraryScenes(ironshore())[0]!;
    const records = [{ ref: { label: "Mara" }, updatedAt: at(8) }, { ref: { label: "The Spire" }, updatedAt: at(4) }];
    const scenes = [{ ...base, id: "a", title: "An ambush", updatedAt: at(6) }, { ...base, id: "b", title: "Zealots", updatedAt: at(2) }];
    const names = (by: "recent" | "name", more: boolean) => amongRecords(records, scenes, by, more).map(x => "ref" in x ? x.ref.label : x.title);
    expect(names("recent", false)).toEqual(["Mara", "An ambush", "The Spire", "Zealots"]);
    expect(names("recent", true)).toEqual(["Mara", "An ambush", "The Spire"]);
    expect(names("name", false)).toEqual(["An ambush", "Mara", "The Spire", "Zealots"]);
  });
});
