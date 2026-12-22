import { describe, expect, it } from "vitest";
import { readTranscript, type Transcript } from "@/lib/narrative/transcript";

const read = (text: string) => { const out = readTranscript(text); if ("problem" in out) throw Error(out.problem); return out; };
const said = (t: Transcript) => t.passages.map(p => `${p.speaker}: ${p.text}`);

describe("reading a written transcript", () => {
  it("reads names, and keeps a paragraph with whoever was speaking", () => {
    const t = read("# Session one\n\nGM: The mill door hangs open.\nWater drips somewhere below.\n\n**Tamsin:** I look inside: quietly.\n- Rob (Brannoc): Me too.\n");
    expect(said(t)).toEqual(["GM: The mill door hangs open. Water drips somewhere below.", "Tamsin: I look inside: quietly.", "Rob (Brannoc): Me too."]);
    expect(t).toMatchObject({ timed: false, speakers: ["GM", "Tamsin", "Rob (Brannoc)"] });
  });

  it("does not take a sentence with a colon for a name", () => {
    expect(said(read("They found three things: a key, a coin and a letter.\nSee https://example.com for the map."))).toEqual(["Unknown: They found three things: a key, a coin and a letter. See https://example.com for the map."]);
  });

  it("takes a lower-case name once it keeps coming back", () => {
    expect(read("rob: hi\nana: hello\nrob: ready\nana: yes\nrob: go\nana: ok").speakers).toEqual(["rob", "ana"]);
  });

  it("reads times before a name, and on a line of their own", () => {
    const t = read("[00:12:05] GM: Roll for it.\n[00:12:09] Ana: Seventeen.");
    expect(t.timed).toBe(true);
    expect(t.passages.map(p => p.start)).toEqual([725, 729]);
    const otter = read("Ana Reyes  0:03\nI open the chest.\n\nGM  1:02:10\nIt is empty.");
    expect(said(otter)).toEqual(["Ana Reyes: I open the chest.", "GM: It is empty."]);
    expect(otter.passages.map(p => p.start)).toEqual([3, 3730]);
  });

  it("reads WebVTT voices and joins a sentence cut across cues", () => {
    const t = read("WEBVTT\n\nNOTE made up\n\n1\n00:00:01.000 --> 00:00:03.000\n<v GM>The eel &amp; the wheel\n\n2\n00:00:03.200 --> 00:00:05.000\n<v GM>turn together.\n\n00:10.000 --> 00:12.000 align:start\n<v Ana>I cut the <i>rope</i>.");
    expect(said(t)).toEqual(["GM: The eel & the wheel turn together.", "Ana: I cut the rope."]);
    expect(t.passages[0]).toMatchObject({ start: 1, end: 5 });
    expect(t.passages[1]!.start).toBe(10);
  });

  it("reads SubRip with names in the words", () => {
    const t = read("1\r\n00:00:01,500 --> 00:00:03,000\r\nGM: Who goes first?\r\n\r\n2\r\n00:00:04,000 --> 00:00:05,000\r\nAna: Me.\r\n");
    expect(said(t)).toEqual(["GM: Who goes first?", "Ana: Me."]);
    expect(t.passages[0]!.start).toBe(1.5);
  });

  it("splits a very long speech and keeps time moving forward", () => {
    const t = read(`GM: ${"The road goes on for a while. ".repeat(200)}\nAna: Stop.`);
    expect(t.passages.length).toBeGreaterThan(3);
    expect(t.passages.every(p => p.text.length <= 1500)).toBe(true);
    expect(t.passages.every((p, i) => i === 0 || p.start >= t.passages[i - 1]!.start)).toBe(true);
    expect(t.passages.map(p => p.text).join(" ").replace(/\s+/g, " ").split("goes on").length).toBe(201);
  });

  it("says plainly when there is nothing to read", () => {
    expect(readTranscript("  \n\n")).toEqual({ problem: "No words were found in that transcript." });
    expect(readTranscript("x".repeat(1_000_001))).toHaveProperty("problem");
  });
});
