import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { asBeatId, asChecklistItemId, asCompositionId, asContextEntryId, asSceneId, asSessionId, asWorldId, EMPTY_STAGE, asWorldObjectId, type Prep } from "@/lib/world/model";
import { PrepareCarriage } from "@/components/desk/prepare-carriage";

const editSessionAction = vi.fn();
const setChecklistItemAction = vi.fn();
const moveSessionAction = vi.fn();
vi.mock("@/app/actions", () => ({
  editSessionAction: (input: unknown) => editSessionAction(input),
  setChecklistItemAction: (input: unknown) => setChecklistItemAction(input),
  moveSessionAction: (input: unknown) => moveSessionAction(input),
  setBeatAction: vi.fn(), removeBeatAction: vi.fn(), reorderBeatsAction: vi.fn(),
  setSceneAction: vi.fn(), removeSceneAction: vi.fn(), setContextEntryAction: vi.fn(), removeContextEntryAction: vi.fn(), removeChecklistItemAction: vi.fn()
}));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const SESSION = { id: asSessionId("session-8"), worldId: asWorldId("blackwater"), compositionId: asCompositionId("prep-8"), number: 8, title: "The Drowned Bell", intent: null, state: "planned" as const, readyAt: null, startedAt: null, endedAt: null, version: 1, createdAt: "2026-11-04T18:00:00Z" };
const EMPTY: Prep = { session: SESSION, scenes: [], beats: [], context: [], checklist: [], stage: EMPTY_STAGE };

const HARBOUR = asSceneId("scene-harbour");
const SPIRE = asSceneId("scene-spire");
const FULL: Prep = {
  session: { ...SESSION, intent: "Someone wants the bell silenced." },
  scenes: [
    { id: HARBOUR, sessionId: SESSION.id, title: "Harbour reopens", purpose: null, place: null, position: 1, version: 1 },
    { id: SPIRE, sessionId: SESSION.id, title: "Night at the Spire", purpose: null, place: null, position: 2, version: 1 }
  ],
  beats: [
    { id: asBeatId("b1"), sessionId: SESSION.id, sceneId: HARBOUR, body: "The chain comes down", position: 1, refs: [], author: "gm", version: 1 },
    { id: asBeatId("b2"), sessionId: SESSION.id, sceneId: SPIRE, body: "The bell cage is warm", position: 1, refs: [], author: "gm", version: 1 }
  ],
  context: [
    { id: asContextEntryId("c1"), sessionId: SESSION.id, target: { kind: "section", compositionId: asCompositionId("desk"), sectionId: "research", title: "Ironshore research", members: [{ objectId: asWorldObjectId("mara"), label: "Mara Veyra", kind: "character" }] }, relevance: null, position: 1 },
    { id: asContextEntryId("c2"), sessionId: SESSION.id, target: { kind: "object", object: { objectId: asWorldObjectId("kael"), label: "Kael Durin", kind: "character" } }, relevance: null, position: 2 }
  ],
  checklist: [
    { id: asChecklistItemId("i1"), sessionId: SESSION.id, body: "Map of the Spire stair", done: true, inStage: false, position: 1, version: 1 },
    { id: asChecklistItemId("i2"), sessionId: SESSION.id, body: "Decide who rang the bell", done: false, inStage: false, position: 2, version: 1 }
  ],
  stage: EMPTY_STAGE
};

const carriage = (prep: Prep, extra: Partial<Parameters<typeof PrepareCarriage>[0]> = {}) =>
  render(<PrepareCarriage initial={prep} selected={[]} controls={{ current: null }} onReveal={vi.fn()} onCollapse={vi.fn()} {...extra} />);

describe("Prepare carriage (PREP-002, Figma 64:69)", () => {
  it("shows the Session, its scenes with the first opened, what is in context, the checklist and readiness", () => {
    carriage(FULL);
    expect(screen.getByText("Session 8 · The Drowned Bell · Planned")).toBeDefined();
    expect(screen.getByText("Someone wants the bell silenced.")).toBeDefined();
    const scenes = within(screen.getByRole("region", { name: "Scenes and beats" }));
    expect(scenes.getByRole("button", { name: /Harbour reopens/ }).getAttribute("aria-expanded")).toBe("true");
    expect(scenes.getByText("· The chain comes down")).toBeDefined();
    expect(scenes.queryByText("· The bell cage is warm")).toBeNull();
    const context = within(screen.getByRole("region", { name: "In context" }));
    expect(context.getByText("2")).toBeDefined();
    expect(context.getByText("Ironshore research · whole section")).toBeDefined();
    expect(screen.getByText("1 open")).toBeDefined();
    expect(screen.getByText("Readiness · 1 open item, nothing blocking")).toBeDefined();
  });

  it("opening another scene shows its beats", async () => {
    const user = userEvent.setup();
    carriage(FULL);
    await user.click(screen.getByRole("button", { name: /Night at the Spire/ }));
    expect(screen.getByText("· The bell cage is warm")).toBeDefined();
  });

  it("tells the lens what is in context", () => {
    const onLens = vi.fn();
    carriage(FULL, { onLens });
    expect(onLens).toHaveBeenCalledWith(expect.objectContaining({ count: 2, sessionNumber: 8 }));
    expect([...onLens.mock.calls.at(-1)![0].objectIds]).toEqual(["mara", "kael"]);
  });

  it("ticks a checklist item", async () => {
    const user = userEvent.setup();
    setChecklistItemAction.mockImplementation(async (input: { done: boolean }) => ({ state: "ok", data: { ...FULL.checklist[1]!, done: input.done } }));
    carriage(FULL);
    await user.click(screen.getByRole("checkbox", { name: "Decide who rang the bell" }));
    expect(setChecklistItemAction).toHaveBeenCalledWith(expect.objectContaining({ itemId: "i2", done: true }));
    await waitFor(() => expect(screen.getByText("Readiness · No active thread in context, nothing blocking")).toBeDefined());
  });

  it("marks ready and enters Stage through the lifecycle", async () => {
    const user = userEvent.setup();
    const onEnterStage = vi.fn();
    moveSessionAction.mockImplementation(async (input: { move: string }) => ({ state: "ok", data: { ...FULL.session, state: input.move === "ready" ? "ready" : "in_play", version: 2 } }));
    carriage(FULL, { onEnterStage });
    await user.click(screen.getByRole("button", { name: "Mark ready" }));
    expect(moveSessionAction).toHaveBeenCalledWith(expect.objectContaining({ move: "ready", observedVersion: 1 }));
    await waitFor(() => expect(screen.getByText("Session 8 · The Drowned Bell · Ready")).toBeDefined());
    await user.click(screen.getByRole("button", { name: "Enter Stage" }));
    await waitFor(() => expect(onEnterStage).toHaveBeenCalled());
  });

  it("a sparse Session still offers Enter Stage (PREP-010)", () => {
    carriage(EMPTY);
    expect(screen.getByText("Readiness · No brief yet, nothing blocking")).toBeDefined();
    expect((screen.getByRole("button", { name: "Enter Stage" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("keeps later field edits while overlapping blur saves use successive confirmed versions", async () => {
    let finishTitle!: (value: unknown) => void;
    editSessionAction.mockImplementationOnce(() => new Promise(resolve => { finishTitle = resolve; }));
    editSessionAction.mockResolvedValueOnce({ state: "ok", data: { ...SESSION, title: "The Western Quay", intent: "Find the missing crews", version: 3 } });
    carriage(EMPTY);
    fireEvent.click(screen.getByRole("button", { name: "Edit the brief" }));
    const title = screen.getByRole("textbox", { name: "Title" });
    const intent = screen.getByRole("textbox", { name: "What tonight is for" });
    fireEvent.change(title, { target: { value: "The Western Quay" } });
    fireEvent.blur(title);
    await waitFor(() => expect(editSessionAction).toHaveBeenCalledTimes(1));
    fireEvent.change(intent, { target: { value: "Find the missing crews" } });
    fireEvent.blur(intent);
    expect(editSessionAction).toHaveBeenCalledTimes(1);
    finishTitle({ state: "ok", data: { ...SESSION, title: "The Western Quay", version: 2 } });
    await waitFor(() => expect(editSessionAction).toHaveBeenCalledTimes(2));
    expect(editSessionAction.mock.calls[1]![0]).toMatchObject({ title: "The Western Quay", intent: "Find the missing crews", observedVersion: 2 });
    await waitFor(() => expect((intent as HTMLTextAreaElement).value).toBe("Find the missing crews"));
    expect((title as HTMLInputElement).value).toBe("The Western Quay");
  });
});
