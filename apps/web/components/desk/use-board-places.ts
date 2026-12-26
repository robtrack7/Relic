"use client";

import { useRouter } from "next/navigation";
import { useCallback, useMemo, useRef, useState } from "react";
import { openBoardForAction, removePinAction, setPinAction } from "@/app/actions";
import { createEntityAction } from "@/app/entity-actions";
import { boardHref, pathTo, sceneHref, threadHref } from "@/lib/desk/board-path";
import { startCrossing } from "@/lib/desk/crossing";
import { asWorldObjectId, type DeskView, type ObjectRef, type PicturePin, type RepresentationKind, type Workspace } from "@/lib/world/model";

/** What a canvas needs to know about boards that are the inside of something, and about pins. */
export type BoardPlaces = Readonly<{
  worldId: string;
  /** Things with a board of their own, and how many cards it holds. */
  inside: ReadonlyMap<string, number>;
  /** What this board is the inside of. */
  here: string | null;
  pins: readonly PicturePin[];
  /** Goes inside, making the board the first time. A thread's inside is its line in the story. False when it could not. */
  enter: (objectId: string, kind?: RepresentationKind | null) => Promise<boolean>;
  /** What is a level up from this board: what the GM went in through, or the Desk. The Desk itself has nothing around it. */
  out: Readonly<{ name: string }> | null;
  leave: () => void;
  setPin: (pictureId: string, target: ObjectRef, spot: { x: number; y: number }) => Promise<boolean>;
  createPlace: (label: string) => Promise<ObjectRef | null>;
  removePin: (pin: PicturePin) => Promise<boolean>;
  problem: string | null;
  dismissProblem: () => void;
}>;

export function useBoardPlaces(workspace: Workspace, view: DeskView, path: readonly string[], scene: Readonly<{ id: string; name: string }> | null = null): BoardPlaces {
  const router = useRouter();
  const [pins, setPins] = useState<readonly PicturePin[]>(view.pins ?? []);
  const [problem, setProblem] = useState<string | null>(null);
  const going = useRef(false);
  const inside = useMemo(() => new Map(workspace.compositions.flatMap(board => board.focus ? [[board.focus.objectId as string, board.cardCount] as const] : [])), [workspace.compositions]);
  const boards = useMemo(() => new Map(workspace.compositions.flatMap(board => board.focus ? [[board.focus.objectId as string, board.compositionId as string] as const] : [])), [workspace.compositions]);
  const here = workspace.compositions.find(board => board.compositionId === view.compositionId)?.focus?.objectId ?? null;
  const worldId = view.worldId, compositionId = view.compositionId;

  const enter = useCallback(async (objectId: string, kind?: RepresentationKind | null) => {
    if (going.current) return false;
    if (kind === "thread") { router.push(threadHref(objectId)); return true; }
    going.current = true; setProblem(null);
    try {
      let board = boards.get(objectId);
      if (!board) {
        const result = await openBoardForAction({ worldId, objectId });
        if (result.state !== "ok") { setProblem(result.state === "refused" ? result.reason : "Couldn’t open that board. Try again."); return false; }
        board = result.data.compositionId;
      }
      startCrossing({ to: board, way: "in", from: here });
      router.push(boardHref(board, pathTo(board, path, compositionId)));
      return true;
    } catch { setProblem("Couldn’t connect. Try again."); return false; }
    finally { going.current = false; }
  }, [boards, compositionId, here, path, router, worldId]);

  const around = useMemo(() => {
    if (scene) return { id: null, name: scene.name };
    if (view.kind === "desk") return null;
    const last = path.at(-1), board = workspace.compositions.find(item => item.compositionId === last) ?? workspace.compositions.find(item => item.kind === "desk");
    return board && board.compositionId !== compositionId ? { id: board.compositionId as string, name: board.name } : null;
  }, [compositionId, path, scene, view.kind, workspace.compositions]);
  const leave = useCallback(() => {
    if (scene) { router.push(sceneHref(scene.id)); return; }
    if (!around?.id) return;
    startCrossing({ to: around.id, way: "out", from: here });
    router.push(boardHref(around.id, pathTo(around.id, path, compositionId)));
  }, [around, compositionId, here, path, router, scene]);

  const setPin = useCallback(async (pictureId: string, target: ObjectRef, spot: { x: number; y: number }) => {
    const same = (pin: PicturePin) => pin.pictureId === pictureId && pin.target.objectId === target.objectId;
    let before: PicturePin | undefined;
    setProblem(null);
    // It stays where it was let go while that is saved.
    setPins(now => { before = now.find(same); return now.map(pin => same(pin) ? { ...pin, ...spot } : pin); });
    try {
      const result = await setPinAction({ worldId, pinId: crypto.randomUUID(), pictureId, targetId: target.objectId, ...spot });
      if (result.state !== "ok") throw new Error();
      setPins(now => [...now.filter(pin => !same(pin)), result.data]);
      return true;
    } catch {
      setPins(now => before ? now.map(pin => same(pin) ? before! : pin) : now);
      setProblem("Couldn’t save that pin. Try again.");
      return false;
    }
  }, [worldId]);

  const createPlace = useCallback(async (label: string): Promise<ObjectRef | null> => {
    setProblem(null);
    try {
      const result = await createEntityAction({ worldId, objectId: crypto.randomUUID(), kind: "place", label });
      if (result.state === "ok") return { objectId: asWorldObjectId(result.data.objectId), label, kind: "place" };
    } catch { /* said below */ }
    setProblem("Couldn’t create that place. Try again.");
    return null;
  }, [worldId]);

  const removePin = useCallback(async (pin: PicturePin) => {
    setProblem(null);
    try {
      const result = await removePinAction({ worldId, pinId: pin.id });
      if (result.state !== "ok" && result.state !== "missing") throw new Error();
      setPins(now => now.filter(item => item.id !== pin.id));
      return true;
    } catch { setProblem("Couldn’t remove that pin. Try again."); return false; }
  }, [worldId]);

  const dismissProblem = useCallback(() => setProblem(null), []);
  return useMemo(() => ({ worldId, inside, here, pins, enter, out: around, leave, setPin, createPlace, removePin, problem, dismissProblem }), [worldId, inside, here, pins, enter, around, leave, setPin, createPlace, removePin, problem, dismissProblem]);
}
