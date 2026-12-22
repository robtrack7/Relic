import type { FixtureDesk } from "../types";

/**
 * The Desk at rest (Figma 27:2, drawn at 66%): positions are the frame's
 * divided by 0.66, so at 66% zoom the Desk lands where Figma has it.
 */
export const IRONSHORE_DESK: FixtureDesk = {
  cards: [
    { entity: "kael-durin", x: 150, y: 400, width: 340, height: 218 },
    { entity: "house-seradine", x: 560, y: 220, width: 280, height: 219 },
    { entity: "tide-bell", x: 640, y: 520, width: 260, height: 315 },
    { entity: "archivists-ledger", x: 210, y: 760, width: 320, height: 191 },
    { entity: "bell-rang-at-low-tide", x: 720, y: 900, width: 280, height: 161 },
    // Ironshore research
    { entity: "mara-veyra", x: 1155, y: 381, width: 340, height: 230 },
    { entity: "watchers-spire", x: 1515, y: 359, width: 280, height: 290 },
    { entity: "ironshore-incident", x: 1269, y: 599, width: 300, height: 182 },
    { entity: "bell-after-low-tide", x: 1587, y: 671, width: 240, height: 124 }
  ],
  sections: [
    { key: "ironshore-research", title: "Ironshore research", members: ["mara-veyra", "watchers-spire", "ironshore-incident", "bell-after-low-tide"], collapsed: false }
  ],
  ties: [
    { from: "kael-durin", predicate: "sworn to", to: "house-seradine" },
    { from: "archivists-ledger", predicate: "records", to: "tide-bell" }
  ]
};
