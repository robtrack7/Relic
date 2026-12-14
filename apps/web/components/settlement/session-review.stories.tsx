import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { OBJECT_WORKSPACE } from "@/components/world-objects/object-fixtures";
import { asSessionId, asCaptureId, asCompositionId, type Capture } from "@/lib/world/model";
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
export const Empty: Story = { args: { captures: [], initial: [] } };
