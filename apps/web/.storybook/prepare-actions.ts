import { fn } from "storybook/test";

export const rememberAction = fn(async (_session: string, _said: string): Promise<boolean> => true);
export const addPlayerAction = fn(async (_name: string, _player: string): Promise<string | null> => null);
export const rewordSheetAction = fn(async (_session: string, _part: "recap" | "opening", _text: string): Promise<boolean> => true);

type Brought = import("../app/prepare/actions").Brought;
/** Storybook has no server, so a story says what comes back. */
const nothing: Brought = { problem: "Nothing is connected here." };
export const bringSceneAction = fn(async (_session: string, _scene: string, _spot?: object): Promise<Brought> => nothing);
export const newSceneAction = fn(async (_session: string, _title: string, _spot?: object): Promise<Brought> => nothing);
export const keepSceneAction = fn(async (_session: string, _scene: string): Promise<Brought> => nothing);
export const readPrepAction = fn(async (_session: string): Promise<Brought> => nothing);
