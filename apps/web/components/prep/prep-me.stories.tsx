import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, mocked, userEvent, waitFor, within } from "storybook/test";
import { addPlayerAction, bringSceneAction, keepSceneAction, newSceneAction, rememberAction, rewordSheetAction } from "@/app/prepare/actions";
import { PrepareCarriage } from "@/components/desk/prepare-carriage";
import { FIVE_E_PC } from "@/components/entities/mechanics-stat-block.stories";
import type { Where } from "@/lib/prep/where";
import type { Ahead } from "@/lib/story/start";
import { asBeatId, asCompositionId, asSceneId, asSessionId, asWorldId, asWorldObjectId, EMPTY_STAGE, type Prep } from "@/lib/world/model";
import { RunSheet } from "./run-sheet";
import "../../app/globals.css";

const id = asSessionId("s3"), gate = asSceneId("gate"), ford = asSceneId("ford");
const ilse = { objectId: asWorldObjectId("ilse"), label: "Ilse Varn", kind: "character" as const }, crossing = { objectId: asWorldObjectId("crossing"), label: "The ford", kind: "place" as const };
const WHERE: Where = {
  played: [{ sessionId: "s2", number: 2, title: "The mill", recap: "They crossed the ford and lost the cart.", draft: true, events: [], notes: ["Cart gone. Rope cut?", "For next session: a hook out of town."], settled: false, empty: false }],
  ahead: [{ number: 2, body: "For next session: a hook out of town." }], party: [{ objectId: "mara", name: "Mara", player: "Jess" }]
};
const PREP: Prep = {
  session: { id, worldId: asWorldId("w"), compositionId: asCompositionId("c"), number: 3, title: "The toll", intent: "Will they pay the toll?", state: "planned", readyAt: null, startedAt: null, endedAt: null, version: 1, createdAt: "2026-12-01T00:00:00Z" } as Prep["session"],
  scenes: [{ id: gate, sessionId: id, title: "A price at the gate", purpose: "The keepers want a hostage.", place: crossing, position: 1, version: 1 }, { id: ford, sessionId: id, title: "The far bank", purpose: null, place: null, position: 2, version: 1 }],
  beats: [{ id: asBeatId("b1"), sessionId: id, sceneId: gate, body: "Ilse Varn names a price and will not say who set it.", position: 1, refs: [ilse], author: "librarian", version: 1 }, { id: asBeatId("b2"), sessionId: id, sceneId: ford, body: "The rope is still wet.", position: 1, refs: [], author: "gm", version: 1 }],
  context: [], checklist: [], stage: EMPTY_STAGE, where: WHERE
};
const SHEET = { recap: "You crossed the ford at dusk and lost the cart to the current.", opening: "The gate drops behind you. Someone on the wall is counting heads aloud.", clues: [{ clue: "The rope was cut from this side.", at: "The ford" }, { clue: "The toll was never written down.", at: "The miller" }], pages: [{ title: "Holding the ford", text: "Each night, spend a store or lose a wall.\nWith no stores left, someone leaves." }] };

const ask = fn();
const Panel = ({ prep }: { prep: Prep }) => <div style={{ width: 336, height: 760, display: "flex" }}><PrepareCarriage initial={prep} selected={[]} controls={{ current: null }} onReveal={() => {}} onCollapse={() => {}} onAsk={ask} /></div>;
const meta = { title: "Prepare/Prep me", component: Panel, args: { prep: PREP }, parameters: { nextjs: { appDirectory: true } } } satisfies Meta<typeof Panel>;
export default meta;
type Story = StoryObj<typeof meta>;

export const WhereYouAre: Story = { play: async ({ canvasElement }) => {
  ask.mockClear();
  const view = within(canvasElement);
  await expect(view.getByText("Session 2 · recap not checked yet")).toBeVisible();
  await expect(view.getByText("No place, nobody in it")).toBeVisible();
  await userEvent.click(view.getByRole("button", { name: "Prep me" }));
  await userEvent.click(view.getByRole("button", { name: "Fill in “The far bank”" }));
  await expect(ask.mock.calls.flat()).toEqual(["Prep me for Session 3.", "Fill in “The far bank”: no place, nobody in it."]);
} };
export const NothingWrittenDown: Story = { args: { prep: { ...PREP, scenes: [], beats: [], where: { played: [{ ...WHERE.played[0]!, recap: "", notes: [], empty: true }], ahead: [], party: [] } } }, play: async ({ canvasElement }) => {
  const view = within(canvasElement), field = view.getByLabelText("Session 2 has no notes. What happened?");
  mocked(rememberAction).mockResolvedValueOnce(false);
  await userEvent.type(field, "They paid.");
  await userEvent.click(view.getByRole("button", { name: "Save note" }));
  await expect(await view.findByRole("alert")).toHaveTextContent("Couldn’t save that");
  await expect(field).toHaveValue("They paid.");
  await userEvent.click(view.getByRole("button", { name: "Add character" }));
  await userEvent.type(view.getByLabelText("Character"), "Mara");
  await userEvent.type(view.getByLabelText("Played by"), "Jess");
  await userEvent.click(view.getByRole("button", { name: "Add" }));
  await waitFor(() => expect(addPlayerAction).toHaveBeenCalledWith("Mara", "Jess"));
} };
/* The story this session is prepared from: two ways on from the last scene played, both leading to the gate. */
const offer = (id: string, title: string, after: readonly string[] = [], state: "planned" | "possible" = "planned") => ({ id, title, state, beats: 4, place: "The ford", thread: "The toll", colour: "#a2543a", after });
const AHEAD: Ahead = { last: { id: "mill", title: "The mill burns", session: 2 }, next: ["count", "ledger"], scenes: [offer("count", "The Raft Count"), offer("ledger", "The Wagon Ledger"), offer("gate-plan", "Keepers at the gate", ["count", "ledger"]), offer("north", "North by night", ["gate-plan"]), offer("rival", "A rival claim", [], "possible")] };
const EMPTY: Prep = { ...PREP, scenes: [], beats: [], story: AHEAD, planned: { scenes: ["count", "ledger", "gate-plan"] } };
/** What the server answers once scenes of the story are in the session. */
const holding = (...scenes: readonly (readonly [id: string, title: string])[]): Prep => ({ ...EMPTY,
  scenes: scenes.map(([from, title], i) => ({ id: asSceneId(`s-${from}`), sessionId: id, title, purpose: null, place: crossing, position: i + 1, version: 1 })),
  beats: scenes.map(([from, title]) => ({ id: asBeatId(`b-${from}`), sessionId: id, sceneId: asSceneId(`s-${from}`), body: title, position: 1, refs: [ilse], author: "gm" as const, version: 1, storySource: from, storyRevision: 1, sourceTitle: title })) });

export const ChoosingAStart: Story = { args: { prep: EMPTY }, play: async ({ canvasElement }) => {
  const view = within(canvasElement), start = within(view.getByRole("region", { name: "Where it starts" }));
  await expect(start.getByText("Last played: The mill burns")).toBeVisible();
  await expect(start.getByRole("button", { name: /The Wagon Ledger/ })).toBeVisible();
  mocked(bringSceneAction).mockResolvedValueOnce({ prep: holding(["count", "The Raft Count"]), scene: "s-count" });
  await userEvent.click(start.getByRole("button", { name: /The Raft Count/ }));
  await expect(bringSceneAction).toHaveBeenLastCalledWith("s3", "count", { first: true });
  await expect(await start.findByText("Starts at")).toBeVisible();
  // Starting somewhere else is typing its name. What the story puts before it can go in one press.
  mocked(bringSceneAction).mockResolvedValueOnce({ prep: holding(["gate-plan", "Keepers at the gate"], ["count", "The Raft Count"]), scene: "s-gate-plan" });
  await userEvent.click(start.getByRole("button", { name: "Change" }));
  await userEvent.type(start.getByRole("combobox"), "keep{Enter}");
  await expect(bringSceneAction).toHaveBeenLastCalledWith("s3", "gate-plan", { first: true });
  await expect(await start.findByText("“The Raft Count” comes before this in the story.")).toBeVisible();
  await userEvent.click(start.getByRole("button", { name: "Keep" }));
  await expect(start.queryByText(/comes before this/)).toBeNull();
} };
export const FindingAScene: Story = { args: { prep: EMPTY }, play: async ({ canvasElement }) => {
  const view = within(canvasElement), scenes = within(view.getByRole("region", { name: "Scenes and beats" }));
  await userEvent.click(scenes.getByRole("button", { name: "Add a scene" }));
  await expect(scenes.getAllByRole("option").map(o => o.textContent)).toHaveLength(4);
  await userEvent.type(scenes.getByRole("combobox"), "rival");
  await expect(scenes.getByRole("option", { name: /A rival claim.*Possible/ })).toHaveAttribute("aria-selected", "true");
  await userEvent.clear(scenes.getByRole("combobox"));
  // The same name, however it is typed, is the scene the story has. Only a new one offers to make a scene.
  await userEvent.type(scenes.getByRole("combobox"), "the raft count");
  await expect(scenes.queryByRole("option", { name: /New scene/ })).toBeNull();
  await userEvent.clear(scenes.getByRole("combobox"));
  mocked(newSceneAction).mockResolvedValueOnce({ prep: holding(["camp", "The bandit camp"]), scene: "s-camp" });
  await userEvent.type(scenes.getByRole("combobox"), "The bandit camp{Enter}");
  await expect(newSceneAction).toHaveBeenLastCalledWith("s3", "The bandit camp", {});
  await expect(await scenes.findByRole("button", { name: /The bandit camp/, expanded: true })).toBeVisible();
} };
export const FromTheStory: Story = { args: { prep: { ...holding(["count", "The Raft Count"]), scenes: [...holding(["count", "The Raft Count"]).scenes, { id: asSceneId("typed"), sessionId: id, title: "the wagon ledger", purpose: null, place: null, position: 2, version: 1 }] } }, play: async ({ canvasElement }) => {
  const view = within(canvasElement), story = within(view.getByRole("region", { name: "From the story" }));
  // Both lists start put away.
  await expect(story.getByText("Keepers at the gate")).not.toBeVisible();
  await userEvent.click(story.getByText("Elsewhere in the story (1)"));
  await expect(story.getByText("North by night")).toBeVisible();
  await userEvent.click(story.getByText("Planned for this session (2)"));
  mocked(bringSceneAction).mockResolvedValueOnce({ prep: holding(["count", "The Raft Count"], ["gate-plan", "Keepers at the gate"]), scene: "s-gate-plan" });
  await userEvent.click(story.getByRole("button", { name: "Add “Keepers at the gate” to Session 3" }));
  await expect(bringSceneAction).toHaveBeenLastCalledWith("s3", "gate-plan", {});
  await expect(await view.findByRole("button", { name: /Keepers at the gate/, expanded: true })).toBeVisible();
} };
/** One typed by hand can become the story's own, and one the story dropped says so. */
export const OutOfStep: Story = { args: { prep: { ...holding(["gone", "The old bridge"]), scenes: [...holding(["gone", "The old bridge"]).scenes, { id: asSceneId("typed"), sessionId: id, title: "the raft count", purpose: null, place: crossing, position: 2, version: 1 }] } }, play: async ({ canvasElement }) => {
  const view = within(canvasElement);
  await expect(view.getByRole("button", { name: "Take out “The old bridge”" })).toBeVisible();
  mocked(keepSceneAction).mockResolvedValueOnce({ prep: holding(["count", "The Raft Count"]), scene: "s-count" });
  await userEvent.click(view.getByRole("button", { name: "Use the story’s “The Raft Count”" }));
  await expect(keepSceneAction).toHaveBeenLastCalledWith("s3", "typed");
  await waitFor(() => expect(view.queryByText("Also planned in the story")).toBeNull());
} };
export const Sheet: Story = { parameters: { layout: "fullscreen" }, render: () => <RunSheet prep={PREP} sheet={SHEET} party={WHERE.party} names={[{ id: "ilse", name: "Ilse Varn", kind: "character" }, { id: "crossing", name: "The ford", kind: "place" }]} people={[{ id: "ilse", name: "Ilse Varn", role: "Toll keeper", about: "She keeps the toll, and owes more than she takes.", mechanics: FIVE_E_PC }]} />, play: async ({ canvasElement }) => {
  const view = within(canvasElement);
  await expect(within(view.getByRole("region", { name: "A price at the gate" })).getByText("The rope was cut from this side.")).toBeVisible();
  await expect(within(view.getByRole("region", { name: "Clues" })).getByText(/never written down/)).toBeVisible();
  mocked(rewordSheetAction).mockResolvedValueOnce(false);
  await userEvent.click(view.getByRole("button", { name: "Edit “How it opens”" }));
  const opening = view.getByLabelText("How it opens");
  await userEvent.clear(opening); await userEvent.type(opening, "Rain."); await userEvent.tab();
  await expect(await view.findByRole("alert")).toBeVisible();
  await expect(view.getByText(SHEET.opening)).toBeVisible();
  // Whoever it names opens beside it.
  await expect(within(view.getByRole("region", { name: "Read aloud" })).getByRole("button", { name: "the ford" })).toBeVisible();
  await userEvent.click(within(view.getByRole("region", { name: "A price at the gate" })).getAllByRole("button", { name: "Ilse Varn" })[1]!);
  await waitFor(() => expect(canvasElement.querySelector("[data-focus-panel-region]")).toBeVisible());
} };
