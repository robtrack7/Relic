"use client";

import { createContext } from "react";
import type { Link } from "@/lib/world/model";

/**
 * What a relationship list in Focus knows about the Board behind it (REL-006).
 * Absent where there is no Board, as in the Library.
 */
export type BoardTies = Readonly<{
  /** Where the story stands, offered when a relationship ends: "Session 11". */
  position: string | null;
  /** Both ends are here, but this Board does not draw the tie at rest. */
  canShow: (link: Link) => boolean;
  show: (link: Link) => void;
}>;

export const BoardTiesContext = createContext<BoardTies | null>(null);
