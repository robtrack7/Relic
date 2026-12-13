import { expect, it } from "vitest";
import { asCaptureId, asWorldId, asSessionId, type Capture } from "@/lib/world/model";
import { draftSession } from "@/lib/librarian/session-draft";
import { ScriptedLibrarian } from "@/lib/librarian/scripted";
import { sessionLine } from "@/lib/world/session";

const note: Capture = { id: asCaptureId("note"), sessionId: asSessionId("game"), body: "Mara escaped.", kind: "fragment",
  capturedAt: "", elapsedMs: 0, object: null, sceneId: null, recordingOffsetMs: null };
const draft = (say: string) => draftSession(new ScriptedLibrarian([{say}]), asWorldId("world"), [note]);

it("returns suggestions anchored to the original note with no truth decisions", async () => {
  expect(await draft('{"recap":"Escape","events":[{"source":1,"title":"Mara escaped.","decision":"accepted"}]}'))
    .toEqual({recap:"Escape", suggestions:[{id:"note", title:"Mara escaped."}]});
  expect(await draft('{"recap":"Escape","events":[{"source":2,"title":"Foreign"}]}')).toBeNull();
  expect(await draft("malformed")).toBeNull();
  expect((await draft('{"recap":"Escape","events":[{"source":1,"title":"Mara fled"},{"source":1,"title":"The gate closed"}]}'))?.suggestions).toHaveLength(2);
});

it("matches prepared beats only to supplied evidence and keeps ambiguity explicit",async()=>{
  const suggest=(sources:number[],outcome="changed")=>draftSession(new ScriptedLibrarian([{say:JSON.stringify({
    recap:"Mara fled",events:[],matches:[{beat:1,sources,outcome,reason:"Compare the note"}]
  })}]),asWorldId("world"),[note],undefined,[{id:"escape",body:"Mara surrenders"}]);
  expect((await suggest([1]))?.matches?.[0]).toMatchObject({beat:"escape",evidence:["note"]});
  expect(await suggest([2])).toBeNull();
  expect(await suggest([])).toBeNull();
  expect((await suggest([],"uncertain"))?.matches?.[0]?.outcome).toBe("uncertain");
});

it("keeps the session number once in a manually named heading", () => {
  expect(sessionLine({number:2,title:"Session 2 · The Lower Tide",state:"planned"})).toBe("Session 2 · The Lower Tide · Planned");
});
