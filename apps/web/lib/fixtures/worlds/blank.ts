import type { WorldFixture } from "./types";

/** A world on its first evening: nothing captured, no Saga, no Session yet. */
export const BLANK_WORLD: WorldFixture = {
  key: "blank",
  name: "Untitled world",
  subtitle: null,
  entities: [],
  fragments: [],
  relationships: [],
  desk: { cards: [], sections: [], ties: [] },
  sessions: []
};
