/** Where linked entities sit around a card, and how they move there. Pure geometry. */
import type { Point } from "@/lib/desk/viewport";
import type { Entity, EntityKind } from "./model";

export type Side = "top" | "right" | "bottom" | "left";
/** Offsets are from the centre of the card. */
export type Seat = Readonly<{ x: number; y: number; side: Side; /** Out of sight behind the card, where each one starts and ends. */ hidden: Point }>;
/** `members` is set when several of one kind share a seat. */
export type Orbiter = Readonly<{ id: string; name: string; kind: EntityKind; image?: string; part?: string; members?: readonly string[]; /** Letters or a count, where there is no picture. */ mark?: string; glyph?: "event" | "thread" | "source" | "fragment" }>;

export const MAX_SINGLE = 7;

/**
 * Even seats along a rounded rectangle held at one distance from the card.
 * Seats start half a step round, so an even number is symmetrical both ways.
 */
export function orbitSeats(count: number, card: { width: number; height: number }, distance = 50): Seat[] {
  const r = distance + 8;
  const a = card.width / 2 + distance - r;
  const b = card.height / 2 + distance - r;
  const arc = (Math.PI / 2) * r;
  const legs: readonly [number, (t: number, q: number) => Point][] = [
    [a, t => ({ x: t * a, y: -b - r })],
    [arc, (_, q) => ({ x: a + r * Math.sin(q), y: -b - r * Math.cos(q) })],
    [2 * b, t => ({ x: a + r, y: -b + t * 2 * b })],
    [arc, (_, q) => ({ x: a + r * Math.cos(q), y: b + r * Math.sin(q) })],
    [2 * a, t => ({ x: a - t * 2 * a, y: b + r })],
    [arc, (_, q) => ({ x: -a - r * Math.sin(q), y: b + r * Math.cos(q) })],
    [2 * b, t => ({ x: -a - r, y: b - t * 2 * b })],
    [arc, (_, q) => ({ x: -a - r * Math.cos(q), y: -b - r * Math.sin(q) })],
    [a, t => ({ x: -a + t * a, y: -b - r })]
  ];
  const round = legs.reduce((sum, [length]) => sum + length, 0);
  const at = (distanceAlong: number): Point => {
    let d = distanceAlong % round;
    for (const [length, point] of legs) {
      if (d <= length) return point(length ? d / length : 0, length ? (d / length) * (Math.PI / 2) : 0);
      d -= length;
    }
    return { x: 0, y: -b - r };
  };
  return Array.from({ length: count }, (_, i) => {
    const { x, y } = at(round / (2 * count) + (round * i) / count);
    const beside = Math.abs(x) > card.width / 2 + distance * 0.7;
    return {
      x, y,
      side: beside ? (x > 0 ? "right" : "left") : y < 0 ? "top" : "bottom",
      hidden: { x: x * 0.42, y: y * 0.16 }
    };
  });
}

/** A fan beneath a beat, leaving the card and the other beats readable. */
export function fanSeats(count: number, distance = 86): Seat[] {
  const spread = Math.min(Math.PI * 0.72, Math.max(0, count - 1) * 0.95);
  return Array.from({ length: count }, (_, i) => {
    const angle = count === 1 ? 0 : spread / 2 - (spread * i) / (count - 1);
    const x = -Math.sin(angle) * distance, y = Math.cos(angle) * distance;
    return { x, y, side: Math.abs(x) < 14 ? "bottom" : x > 0 ? "right" : "left", hidden: { x: 0, y: 0 } };
  });
}

const PLURAL: Record<EntityKind, string> = { person: "more people", place: "places", faction: "factions", thing: "things", clue: "clues" };

/** Past seven, people stay and the rest gather by kind. People themselves gather only when there are too many to show. */
export function gather(linked: readonly (Entity & { part?: string })[], max = MAX_SINGLE): Orbiter[] {
  if (linked.length <= max) return linked.map(({ id, name, kind, image, part }) => ({ id, name, kind, image, part }));
  const people = linked.filter(e => e.kind === "person");
  const groups: Orbiter[] = [];
  const group = (kind: EntityKind, members: readonly Entity[]) => {
    const [only] = members;
    if (only && members.length === 1) groups.push(only);
    else if (members.length) groups.push({ id: `group-${kind}`, kind, name: `${members.length} ${PLURAL[kind]}`, members: members.map(m => m.id), part: members.map(m => m.name).join(", ") });
  };
  for (const kind of ["place", "faction", "thing", "clue"] as const) group(kind, linked.filter(e => e.kind === kind));
  const room = max - groups.length;
  const shown = people.length <= room ? people : people.slice(0, room - 1);
  group("person", people.slice(shown.length));
  return [...shown, ...groups];
}

/**
 * A damped spring as a CSS `linear()` easing: no animation library, and it runs
 * off the main thread. It leaves from rest, so nothing jumps as it sets out, and
 * it is sampled finely enough that no step shows on a 144 Hz screen.
 */
export function springEasing(bounce: number): string {
  const damping = Math.min(0.999, Math.max(0.2, 1 - bounce));
  const speed = 6.2 / damping;
  const swing = speed * Math.sqrt(1 - damping * damping);
  const steps = 64;
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    if (i === steps) return 1;
    const t = i / steps;
    return 1 - Math.exp(-damping * speed * t) * (Math.cos(swing * t) + ((damping * speed) / swing) * Math.sin(swing * t));
  });
  return `linear(${points.map(p => +p.toFixed(4)).join(", ")})`;
}
