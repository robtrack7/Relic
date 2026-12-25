import { describe, expect, it } from "vitest";
import { addPiece, connect, nameThread, setThread, threadOf, toShelf } from "@/lib/story/actions";
import { emptyDoc, type StoryDoc } from "@/lib/story/model";
import { ENTITIES, ironshoreDoc } from "@/lib/story/samples";
import { castOf, castSeats, joinThread, openThreads, startSpot, threadAlone, tiedTo } from "@/lib/story/threads";

const entities = new Map(ENTITIES.map(e => [e.id, e]));
const missing = { id: "missing", name: "The missing harbourmaster", colour: "teal" };
const withMissing = nameThread(ironshoreDoc(), missing);

describe("open threads", () => {
  it("lists a named thread until a scene on the canvas carries it", () => {
    expect(openThreads(ironshoreDoc())).toEqual([]);
    expect(openThreads(withMissing)).toEqual([missing]);
    expect(openThreads(setThread(withMissing, ["silent"], missing))).toEqual([]);
    expect(openThreads(nameThread(ironshoreDoc(), { ...missing, name: "" }))).toEqual([]);
  });
  it("still lists one whose only scene is on the shelf", () => {
    expect(openThreads(toShelf(setThread(withMissing, ["silent"], missing), new Set(["silent"])))).toEqual([missing]);
  });
  it("says where it comes from, places first", () => {
    expect(tiedTo("missing", entities, { missing: ["marr", "greyhaven"] })).toBe("Greyhaven");
    expect(tiedTo("missing", entities, { missing: ["marr", "kael", "mara", "gone"] })).toBe("Captain Marr, Kael Durin and 1 more");
    expect(tiedTo("missing", entities)).toBe("");
  });
});

describe("a thread on its own", () => {
  it("keeps its scenes and those its line passes through", () => {
    const { on, through } = threadAlone(ironshoreDoc(), "who");
    expect([...on].sort()).toEqual(["blank", "door", "down", "rings"]);
    expect([...through]).toEqual(["quay"]);
  });
  it("adds what the GM writes there to the thread, and leaves the rest alone", () => {
    const wrote = (doc: StoryDoc) => addPiece(doc, { id: "new", title: "Nobody lit the lamps" }, { x: 0, y: 900 });
    const joined = joinThread(withMissing, wrote(withMissing), "missing") as StoryDoc;
    expect(joined.story.scenes.filter(s => s.thread === "missing").map(s => s.id)).toEqual(["new"]);
    // Taking one off the thread is not undone by the same rule.
    const off = setThread(joined, ["new"], undefined);
    expect(joinThread(joined, off, "missing")).toBe(off);
    const refused = connect(withMissing, "rings", "rings");
    expect(joinThread(withMissing, refused, "missing")).toBe(refused);
  });
  it("gathers its cast from its scenes, then from what it is linked to", () => {
    const cast = castOf(ironshoreDoc(), "owed", entities, { owed: ["archive", "mara"] });
    expect(cast.find(m => m.entity.id === "mara")?.scenes.length).toBeGreaterThan(0);
    expect(cast.at(-1)).toMatchObject({ entity: { id: "archive" }, scenes: [] });
    expect(new Set(cast.map(m => m.entity.id)).size).toBe(cast.length);
  });
  it("seats people above and below without two in one place", () => {
    const middle = { x: 100, y: 200, width: 178, height: 108 };
    for (const side of ["above", "below"] as const) {
      const seats = castSeats(9, middle, side);
      expect(new Set(seats.map(p => `${p.x},${p.y}`)).size).toBe(9);
      expect(seats.every(p => side === "above" ? p.y < middle.y - 28 : p.y > middle.y + middle.height + 28)).toBe(true);
    }
  });
});

describe("where a first scene goes", () => {
  it("is just after Now and on top of nothing", () => {
    const doc = ironshoreDoc(), at = startSpot(doc, 660), put = addPiece(doc, { id: "new", title: "New" }, at);
    expect(at.x).toBe(720);
    expect(startSpot(put, 660).y).toBeGreaterThan(at.y);
    expect(startSpot(emptyDoc("New"), undefined)).toEqual({ x: 0, y: 0 });
    expect(threadOf(doc, "who")).toBeDefined();
  });
});
