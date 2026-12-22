import type { WorldFixture } from "../types";
import { CANON_ENTITIES, CANON_FRAGMENTS } from "./canon";
import { CHARACTERS } from "./characters";
import { PLACES } from "./places";
import { FACTIONS } from "./factions";
import { ARTIFACTS } from "./artifacts";
import { EVENTS } from "./events";
import { THREADS } from "./threads";
import { SOURCES } from "./sources";
import { FRAGMENTS } from "./fragments";
import { RELATIONSHIPS } from "./relationships";
import { IRONSHORE_DESK } from "./desk";
import { IRONSHORE_SESSIONS } from "./sessions";

/** Ironshore: a world eleven sessions deep, the one every Figma screen shows. */
export const IRONSHORE_WORLD: WorldFixture = {
  key: "ironshore",
  name: "Ironshore",
  subtitle: "A Saga of the Norfell Coast",
  entities: [...CANON_ENTITIES, ...CHARACTERS, ...PLACES, ...FACTIONS, ...ARTIFACTS, ...EVENTS, ...THREADS, ...SOURCES],
  fragments: [...CANON_FRAGMENTS, ...FRAGMENTS],
  relationships: [
    // The ties the Desk draws (Figma 27:2).
    { from: "kael-durin", predicate: "sworn to", to: "house-seradine" },
    { from: "archivists-ledger", predicate: "records", to: "tide-bell" },
    ...RELATIONSHIPS
  ],
  desk: IRONSHORE_DESK,
  sessions: IRONSHORE_SESSIONS
};
