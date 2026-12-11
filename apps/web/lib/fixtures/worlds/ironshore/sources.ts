import type { FixtureEntity } from "../types";

/** Documents the party has read, copied or been shown. */
export const SOURCES: readonly FixtureEntity[] = [
  {
    key: "seradine-letter-copy", kind: "source", name: "Seradine Letter, Chancery Copy", maturity: "ink",
    source: { pages: 2, confidence: "medium" },
    body: "A copy-book leaf from the House Seradine chancery, two pages in a clerk’s hand, with the seal’s impression drawn in ink beside the closing. The copy is older than the letter it copies, which is the first thing the Crown audit noticed.",
    fields: {
      role: "Crown correspondence · Valemark", citation: "House Seradine chancery copy-book, leaf 14", page: "1 / 2"
    }
  },
  {
    key: "ranger-patrol-log", kind: "source", name: "Norfell Rangers Patrol Log", maturity: "pencil",
    source: { pages: 14, confidence: "medium" },
    body: "The Greyhaven lodge’s patrol log for the winter of 1543, fourteen pages of tides, boat sightings and the names of the rangers on watch. Page three carries a line in a different ink about a boat moored at the North Strand, and the line has been crossed out.",
    fields: {
      role: "Ranger lodge · Patrol log", citation: "Norfell Rangers, patrol log, Greyhaven lodge, 1543 AE", page: "3 / 14"
    }
  },
  {
    key: "chapel-tide-almanac", kind: "source", name: "The Chapel Tide-Almanac", maturity: "ink",
    source: { pages: 40, confidence: "high" },
    body: "A tide-almanac kept by the Harbour Chapel from 1538 to 1544, forty pages of high water, moon and weather in the brothers’ own hands. Every year is complete except the one the bell rang, where the high water of Midsummer has been noted and then struck through.",
    fields: {
      role: "Harbour Chapel · Almanac", citation: "Harbour Chapel tide-almanac, 1538–1544", page: "12 / 40"
    }
  }
];
