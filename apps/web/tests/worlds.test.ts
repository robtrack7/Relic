import { describe, expect, it } from "vitest";

import { BLANK_WORLD } from "@/lib/fixtures/worlds/blank";
import { IRONSHORE_WORLD } from "@/lib/fixtures/worlds/ironshore";
import type { WorldFixture } from "@/lib/fixtures/worlds/types";

/** Everything a fixture names must exist in it; the loaders rely on that. */
function problems(world: WorldFixture): string[] {
  const found: string[] = [];
  const keys = new Set<string>();
  for (const key of [...world.entities.map(e => e.key), ...world.fragments.map(f => f.key)]) {
    if (keys.has(key)) found.push(`duplicate key ${key}`);
    if (!/^[a-z0-9-]+$/.test(key)) found.push(`bad key ${key}`);
    keys.add(key);
  }
  const sections = new Set(world.desk.sections.map(s => s.key));
  const need = (key: string | undefined, where: string) => { if (key && !keys.has(key)) found.push(`${where} names missing ${key}`); };
  for (const r of world.relationships) { need(r.from, "relationship"); need(r.to, "relationship"); if (r.from === r.to) found.push(`self relationship ${r.from}`); }
  for (const f of world.fragments) for (const key of f.about ?? []) need(key, `fragment ${f.key}`);
  for (const c of world.desk.cards) need(c.entity, "desk card");
  for (const s of world.desk.sections) for (const m of s.members) { need(m, `section ${s.key}`); if (!world.desk.cards.some(c => c.entity === m)) found.push(`section member ${m} has no card`); }
  for (const t of world.desk.ties) if (!world.relationships.some(r => r.from === t.from && r.to === t.to && r.predicate === t.predicate)) found.push(`tie ${t.from} ${t.predicate} ${t.to} has no relationship`);
  for (const session of world.sessions) {
    for (const scene of session.scenes) for (const beat of scene.beats) for (const key of beat.about ?? []) need(key, `session ${session.number}`);
    for (const item of session.context) { need(item.entity, `session ${session.number} context`); if (item.section && !sections.has(item.section)) found.push(`missing section ${item.section}`); }
    for (const p of session.encounter?.participants ?? []) need(p.entity, `session ${session.number} encounter`);
  }
  for (const e of world.entities) {
    if (!e.name.trim() || !e.body.trim()) found.push(`${e.key} is empty`);
    if (e.kind === "thread" && !e.thread) found.push(`${e.key} thread has no pressure`);
    if (e.kind === "source" && !e.source) found.push(`${e.key} source has no record`);
  }
  return found;
}

describe("reference worlds", () => {
  it("Blank is empty", () => {
    expect(BLANK_WORLD.entities).toHaveLength(0);
    expect(BLANK_WORLD.sessions).toHaveLength(0);
    expect(problems(BLANK_WORLD)).toEqual([]);
  });

  it("Ironshore is fully built and internally consistent", () => {
    expect(problems(IRONSHORE_WORLD)).toEqual([]);
    expect(IRONSHORE_WORLD.entities.length).toBeGreaterThanOrEqual(75);
    expect(IRONSHORE_WORLD.fragments.length).toBeGreaterThanOrEqual(25);
    const kinds = new Set(IRONSHORE_WORLD.entities.map(e => e.kind));
    for (const kind of ["character", "place", "faction", "artifact", "event", "thread", "source"]) expect(kinds).toContain(kind);
    expect(IRONSHORE_WORLD.entities.filter(e => e.pc).length).toBe(4);
    expect(IRONSHORE_WORLD.sessions.map(s => s.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it("every character and creature carries a sheet", () => {
    const sheetless = IRONSHORE_WORLD.entities.filter(e => e.kind === "character" && !(typeof e.fields?.ac === "number" && typeof e.fields?.hp === "number"));
    expect(sheetless.map(e => e.key)).toEqual([]);
  });
});
