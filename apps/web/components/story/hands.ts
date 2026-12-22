"use client";
import { useRef, useState } from "react";
import type { Orbiter } from "@/lib/story/orbit";
import type { Way } from "@/lib/story/model";

export type Words = { title: string; text: string; ways?: readonly Way[] };
/** stay: keep this card chosen. next: go straight on to the following scene. away: the GM has already moved on. */
export type After = "stay" | "next" | "away";

/** What a card can ask of the canvas. One object for every card, and it never changes, so moving one card redraws only that card. */
export type Hands = {
  done: (id: string, words: Words | null, after: After) => void;
  focus: (id: string) => void;
  measure: (id: string, height: number) => void;
  pick: (sceneId: string, beatId: string | undefined, entity: Orbiter, at: HTMLElement) => void;
  more: (sceneId: string, beatId: string | undefined, entity: Orbiter, at: HTMLElement) => void;
  link: (sceneId: string, beatId: string | undefined, at: HTMLElement) => void;
  beat: (sceneId: string, title: string, where: { after?: string; from?: string }, more: boolean) => void;
  retitle: (sceneId: string, beatId: string, title: string) => void;
  beatMenu: (sceneId: string, beatId: string, point: { x: number; y: number }) => void;
  growing: (where: Growing | null) => void;
};
/** A beat being written into a row of beats. */
export type Growing = { sceneId: string; after?: string; from?: string };

export function useHands<T extends Record<string, (...args: never[]) => unknown>>(latest: T): T {
  const now = useRef(latest);
  now.current = latest;
  const [stable] = useState(() => Object.fromEntries(Object.keys(latest).map(key => [key, (...args: never[]) => now.current[key]?.(...args)])) as T);
  return stable;
}

export const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
