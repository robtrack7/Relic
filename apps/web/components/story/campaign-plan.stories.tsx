import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { amendPlan, EMPTY, tidy } from "@/lib/librarian/campaign/plan";
import { WAY, WORLD } from "@/lib/librarian/campaign/samples";
import { CampaignPlan, type SavePlan } from "./campaign-plan";

const plan = tidy(amendPlan(amendPlan(EMPTY, WORLD), WAY));
const meta = {
  title: "Story canvas/Campaign plan",
  component: CampaignPlan,
  parameters: { a11y: { test: "error" } },
  decorators: [Story => <div style={{ width: 380, padding: 20, background: "var(--chrome-surface)" }}><Story /></div>],
  args: { open: { id: "plan", revision: 3, plan }, save: fn<SavePlan>(async (_id, revision) => ({ revision: revision + 1 })), onSaved: fn() }
} satisfies Meta<typeof CampaignPlan>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Each change is saved on its own, one after another, on top of the last. */
export const Changing: Story = {
  play: async ({ canvasElement, args }) => {
    const root = within(canvasElement);
    await userEvent.click(root.getByRole("checkbox", { name: "Done: They hold the winter stores." }));
    expect(root.getByRole("checkbox", { name: "Done: They close the east bridge." })).toBeChecked();
    await userEvent.click(root.getByRole("checkbox", { name: "Found: A receipt from a court three towns away" }));
    const truth = root.getByRole("textbox", { name: "What is really going on" });
    await userEvent.clear(truth); await userEvent.type(truth, "The steward won."); await userEvent.tab();
    await waitFor(() => expect(args.save).toHaveBeenCalledTimes(3));
    expect((args.save as ReturnType<typeof fn>).mock.calls.map(c => c[1])).toEqual([3, 4, 5]);
    expect(args.save).toHaveBeenLastCalledWith("plan", 5, expect.objectContaining({ truth: "The steward won.", powers: [expect.objectContaining({ done: 2 })] }));
    await root.findByText("Saved");
    await userEvent.click(root.getByRole("button", { name: "Add a secret" }));
    await userEvent.keyboard("Who took the page{Enter}");
    await expect(root.getByRole("heading", { name: "Who took the page" })).toBeVisible();
  }
};
/** A change that couldn't be saved is put back, and says why. */
export const Refused: Story = {
  args: { save: fn<SavePlan>(async () => ({ refused: "The plan changed in the meantime. Open it again to see the latest." })) },
  play: async ({ canvasElement }) => {
    const root = within(canvasElement), box = root.getByRole("checkbox", { name: "Done: They close the east bridge." });
    await userEvent.click(box);
    await root.findByText(/changed in the meantime/);
    await waitFor(() => expect(box).not.toBeChecked());
  }
};
