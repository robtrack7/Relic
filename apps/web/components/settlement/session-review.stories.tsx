import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { OBJECT_WORKSPACE } from "@/components/world-objects/object-fixtures";
import { asBeatId, asSessionId, asCaptureId, asCompositionId, type Capture } from "@/lib/world/model";
import { reviewEntries } from "@/lib/narrative/session-review";
import { SessionReview } from "./session-review";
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
    await expect(within(ui.getByText("Chronicle preview").closest("aside")!).getByText("1 · Mara opened the floodgate.")).toBeVisible();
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
