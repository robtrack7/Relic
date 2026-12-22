import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { OBJECT_WORKSPACE } from "@/components/world-objects/object-fixtures";
import { asBeatId, asSessionId, asCaptureId, asCompositionId, type Capture } from "@/lib/world/model";
import { reviewEntries } from "@/lib/narrative/session-review";
import { SessionReview } from "./session-review";
import type { AfterPlay, StoryChange } from "@/lib/narrative/story-change";
import type { AfterPlayPort } from "./use-after-play";
import "../../app/globals.css";

const sessionId = asSessionId("low-tide");
const captures: Capture[] = ["The ferryman took the silver.", "Mara opened the floodgate."].map((body, i) => ({
  id: asCaptureId(String(i)), sessionId, body, kind: "fragment", capturedAt: "", elapsedMs: 120000 - i * 60000,
  object: null, sceneId: null, recordingOffsetMs: null
}));
const meta = {
  title: "Settlement/Played Session", component: SessionReview,
  parameters: { layout: "fullscreen", nextjs: { appDirectory: true } },
  args: {
    subjects: [{id: "mara", name: "Mara · character"}], workspace: OBJECT_WORKSPACE, revision: 0, captures, initial: reviewEntries(captures, [], 0),
    session: { sessionId, number: 1, state: "played", compositionId: asCompositionId("prep"), title: "Low Tide", beatCount: 0 },
    save: async () => ({ revision: 1 })
  }
} satisfies Meta<typeof SessionReview>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Review: Story = {
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement);
    await userEvent.selectOptions(ui.getAllByRole("combobox", { name: "Affected object" })[0]!, "mara");
    await userEvent.click(ui.getAllByRole("button", { name: "Accept" })[0]!);
    await expect(within(ui.getByText("How it will read").closest("aside")!).getByText("Mara opened the floodgate.")).toBeVisible();
    await userEvent.click(ui.getByRole("button", { name: "Save & settle" }));
    await expect(await ui.findByText("Saved · revision 1")).toBeVisible();
  }
};
const destination={sessionId:asSessionId("next"),number:2,title:"Return to the harbour",state:"planned" as const,beatCount:0,compositionId:asCompositionId("return")};
export const ChangedSource: Story = {
  args:{
    workspace:{...OBJECT_WORKSPACE,sessions:[destination]},
    beats:[{id:asBeatId("passage"),sessionId,body:"Explore the passage",version:1,author:"gm",position:1,sceneId:null,refs:[],
      storySource:"source",storyRevision:1,sourceTitle:"Explore the passage",sourceChange:{revision:2,title:"Use the floodgate"}}],
    reviewBeat:async input=>{
      if(input.sourceChoice!=="follow"||input.observedSource!==2||input.target!==destination.sessionId)return null;
      return {beat:input.beat,revision:1,disposition:input.disposition,evidence:[],successor:crypto.randomUUID(),
        destination:{sessionId:destination.sessionId,title:destination.title,active:true}};
    }
  },
  play:async({canvasElement})=>{
    const ui=within(canvasElement);
    await userEvent.click(ui.getByText(/Unreviewed · Explore/));
    await userEvent.selectOptions(ui.getByLabelText("Outcome"),"rescheduled");
    await userEvent.selectOptions(ui.getByLabelText("Move forward to"),"next");
    const save=ui.getByRole("button",{name:"Save beat decision"});
    await expect(save).toBeDisabled();
    await userEvent.click(ui.getByRole("radio",{name:/Follow version 2/}));
    await userEvent.click(save);
    await expect(await ui.findByRole("link",{name:"Open Return to the harbour"})).toHaveAttribute("href","/session/next");
    await expect(ui.queryByLabelText("Move forward to")).toBeNull();
    await expect(ui.getByText("rescheduled · Explore the passage")).toBeVisible();
  }
};
export const Empty: Story = { args: { captures: [], initial: [] } };

/* After play: a transcript in, changes to decide, and paths onward. */
const tarn = { id: "tarn", name: "Warden Osric Tarn" }, wren = { id: "wren", name: "Wren Sedge" }, knives = { id: "knives", name: "The River-Knife Bandits" };
const CHANGES: StoryChange[] = [
  { id: "a", version: 1, status: "pending", title: "Jorek Vane left the River-Knives and swore to guard the mill with the party.", detail: "Your prep says Jorek would never leave the Knives. At the table you agreed that he did.", evidence: ["voice:1:0:1", "voice:1:1:1", "0"],
    mutations: [{ do: "scene", scene: "s", title: "Ambush at the sluice", instead: "They talked, and nobody fought." }, { do: "end", claim: "c", from: "Jorek Vane", kind: "allegiance", to: "The River-Knife Bandits" }, { do: "tie", from: { id: "jorek", name: "Jorek Vane" }, kind: "allied-with", to: tarn }, { do: "pressure", pressure: "p", name: "The river rises", by: 1 }] },
  { id: "b", version: 1, status: "pending", title: "A girl named Wren came out of the reeds and asked for shelter.", detail: "", evidence: ["voice:1:2:1"],
    mutations: [{ do: "event", about: wren, thread: { id: "t", name: "The road east" } }, { do: "new", object: "wren", kind: "character", name: "Wren Sedge", summary: "A girl of about twelve who knows the reeds, and will not say who sent her." }, { do: "tie", from: wren, kind: "location", to: { id: "mill", name: "The Drowned Watermill" } }] },
  { id: "c", version: 3, status: "settled", title: "The eel took two of Osric’s fingers.", detail: "", evidence: ["voice:1:3:1"], wrote: ["gm-1", "1"],
    mutations: [{ do: "event", about: tarn }, { do: "fact", of: tarn, name: "condition", value: "two fingers lost on the left hand", was: "hale" }] }
];
const READ: AfterPlay = {
  state: "ready", offDesk: [{ id: "eel", name: "The Siltback Eel" }], run: "r", parts: { total: 3, done: 2, failed: 1 }, recap: "The party spared Jorek Vane, and he stayed. The eel is still under the wheel. Nobody has asked who sent Wren.", beats: [], unread: 0, able: true,
  transcripts: [{ id: "t1", name: "session-1.vtt", passages: 214 }], changes: CHANGES,
  quotes: { "voice:1:0:1": { who: "Ana", text: "I lower the bow. We never wanted your mill, Jorek.", at: "01:12:09" }, "voice:1:1:1": { who: "GM", text: "He nods. Fine. He’s done with the Knives.", at: "01:12:31" }, "0": { who: "Your note", text: "The ferryman took the silver." }, "voice:1:2:1": { who: "GM", text: "A girl steps out of the reeds. She says her name is Wren.", at: "01:31:40" }, "voice:1:3:1": { who: "GM", text: "Osric screams. Two fingers, gone.", at: "00:58:02" } },
  paths: [{ id: "p1", title: "The Knives come for Jorek", text: "Three riders reach the mill at dusk. They want him back, or his hands.", because: "He left them, and he knows where the boats are.", with: [knives] }, { id: "p2", title: "What the reeds hide", text: "Wren leads the party to a drowned shrine her brother never came back from.", because: "They let her stay, and nobody asked why she was running.", with: [wren], taken: "story" }]
};
const NOTHING: AfterPlay = { state: "none", parts: { total: 0, done: 0, failed: 0 }, recap: "", beats: [], changes: [], paths: [], quotes: {}, transcripts: [], unread: 0, able: true };
/** Relic, played by a script: each action moves the view on the way the server would. */
function scripted(start: AfterPlay): AfterPlayPort {
  let view = start, revision = 0;
  const change = (id: unknown, to: (c: StoryChange) => StoryChange) => { view = { ...view, changes: view.changes.map(c => c.id === id ? { ...to(c), version: c.version + 1 } : c) }; };
  const seen = () => ({ view, review: { sessionId, number: 1, revision, entries: reviewEntries(captures, [], 0), recap: "" } });
  return {
    look: async () => { if (view.state === "reading") view = { ...READ, transcripts: view.transcripts }; return seen(); },
    act: async action => {
      if (action.do === "add") view = { ...view, unread: 3, transcripts: [{ id: "t1", name: "Pasted transcript", passages: 3 }] };
      if (action.do === "read") view = { ...view, state: "reading", unread: 0, parts: { total: 2, done: 1, failed: 0 } };
      if (action.do === "accept") { if (action.id === "a") { change("a", c => ({ ...c, status: "attention", reason: "“Ambush at the sluice” has already happened. Edit this change to leave that part out." })); return { ...seen(), problem: "One part couldn’t be saved." }; } revision++; change(action.id, c => ({ ...c, status: "settled" })); }
      if (action.do === "revert") change(action.id, c => ({ ...c, status: "reverted", wrote: undefined }));
      if (action.do === "desk") view = { ...view, offDesk: [] };
      if (action.do === "decline") change(action.id, c => ({ ...c, status: "declined" }));
      if (action.do === "reword") change(action.id, c => ({ ...c, status: "pending", title: (action.edit as { title: string }).title }));
      return seen();
    }
  };
}

/** Changes wait for the GM, each with what was said. One is already in the story, and one part couldn't be read. */
export const WorldChanges: Story = {
  args: { afterPlay: READ, port: scripted(READ) },
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement), about = (name: RegExp) => within(ui.getByRole("group", { name }));
    await expect(ui.getByText("2 waiting for you")).toBeVisible();
    await expect(ui.getByText(/1 part of 3 couldn’t be read/)).toBeVisible();
    await userEvent.click(ui.getByRole("button", { name: "Put on the Desk" }));
    await waitFor(() => expect(ui.queryByText("New in your world:")).toBeNull());
    await userEvent.click(about(/^Decide: Jorek/).getByRole("button", { name: "Accept" }));
    await expect(await ui.findByText(/has already happened. Edit this change/)).toBeVisible();
    await userEvent.click(about(/^Decide: A girl/).getByRole("button", { name: "Edit" }));
    await userEvent.type(ui.getByLabelText("What happened"), " They let her stay.");
    await userEvent.click(ui.getByRole("button", { name: "Save wording" }));
    await userEvent.click((await ui.findByRole("group", { name: /They let her stay/ })).querySelector("button")!);
    await expect(await ui.findAllByText("In the story")).not.toHaveLength(0);
    await userEvent.click(about(/^Decide: The eel/).getByRole("button", { name: "Revert" }));
    await expect(await ui.findByText("Reverted. Nothing from this is in the story.")).toBeVisible();
  }
};
const PLANNED: AfterPlay = { ...READ, changes: [{ ...CHANGES[2]!, id: "c" },
  { id: "p1", version: 1, status: "pending", title: "The players found 2 clues.", detail: "", evidence: ["voice:1:0:1"], mutations: [{ do: "plan", campaign: "x", step: { kind: "clue", secret: "Who opened the sluice", clue: "Wet boots by the door of a man who says he slept" } }, { do: "plan", campaign: "x", step: { kind: "clue", secret: "Who opened the sluice", clue: "The key has been filed" } }] },
  { id: "p2", version: 1, status: "pending", title: "Nobody warned the Watch, so they send their second boat.", detail: "", evidence: [], mutations: [{ do: "plan", campaign: "x", step: { kind: "move", power: "The Watch", move: "They close the river to everyone without a pass." } }] },
  { id: "p3", version: 1, status: "pending", title: "The mill has burned, so nobody can hold it any more.", detail: "", evidence: [], mutations: [{ do: "plan", campaign: "x", step: { kind: "reshape", chapter: "Who Holds the Mill", question: "Where do forty families go now?", change: "The valley has a new centre.", ways: ["Rebuild on the hill", "Take the families downriver"] } }] }] };
/** A campaign is being played: its plan follows what happened, apart from the story, and the next session can be written. */
export const CampaignPlanMoves: Story = {
  args: { afterPlay: PLANNED, port: scripted(PLANNED), carryOn: true },
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement), plan = within(ui.getByRole("region", { name: "Your campaign plan" })), about = (name: RegExp) => within(plan.getByRole("group", { name }));
    await expect(plan.getByText("3 waiting for you")).toBeVisible();
    await expect(plan.getAllByText("Clue found")).toHaveLength(2);
    await expect(ui.getByText(/3 changes still wait for you here/)).toBeVisible();
    await userEvent.click(about(/Nobody warned/).getByRole("button", { name: "Accept" }));
    await expect(await plan.findByText("In the plan")).toBeVisible();
    // Only what happened is told in the story.
    await expect(within(ui.getByText("In the story", { selector: "h2" }).closest("aside")!).queryByText(/Nobody warned/)).toBeNull();
    await userEvent.click(about(/Nobody warned/).getByRole("button", { name: "Revert" }));
    await expect(await plan.findByText("Reverted. The plan is as it was.")).toBeVisible();
    await expect(ui.getByRole("button", { name: "Write the next session" })).toBeEnabled();
  }
};
/** Nothing yet: paste, see what was found, and read it in one step. */
export const AddTranscript: Story = {
  args: { afterPlay: NOTHING, port: scripted(NOTHING), captures: [], initial: [] },
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement);
    await expect(ui.getByRole("button", { name: "Add & find what changed" })).toBeDisabled();
    await userEvent.type(ui.getByLabelText("Transcript"), "GM: The mill door hangs open.\nAna: I look inside.");
    await expect(ui.getByText("2 lines from GM and Ana.")).toBeVisible();
    await userEvent.click(ui.getByRole("button", { name: "Add & find what changed" }));
    await expect(await ui.findByText("Reading part 2 of 2")).toBeVisible();
    await waitFor(() => expect(ui.getByText("2 waiting for you")).toBeVisible(), { timeout: 6000 });
  }
};
export const NoModel: Story = { args: { afterPlay: { ...NOTHING, able: false, unread: 2 } } };
