import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { IRONSHORE_BEFORE_SESSION_11, SESSION_11_CHANGES } from "@/lib/narrative/fixtures/ironshore-session-11";
import { applySettlement, settlementDiff } from "@/lib/narrative/settlement";
import { OBJECT_WORKSPACE } from "@/components/world-objects/object-fixtures";
import { SettlementPreview } from "./settlement-preview";
import { SettlementSurface } from "./settlement-surface";
import "../../app/globals.css";

const meta = {
  title: "Settlement/Session Settlement",
  component: SettlementSurface,
  parameters: { layout: "fullscreen", nextjs: { appDirectory: true }, a11y: { test: "error" } },
  args: { before: IRONSHORE_BEFORE_SESSION_11, changes: SESSION_11_CHANGES, workspace: { ...OBJECT_WORKSPACE, name: "Ironshore" }, sample: true }
} satisfies Meta<typeof SettlementSurface>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 14 Settlement · Session 11 (Figma 210:2530). */
export const SessionEleven: Story = {
  play: async ({ canvasElement }) => {
    const scene = within(canvasElement);
    await expect(scene.getByRole("button", { name: "Sessions" })).toHaveAttribute("aria-current", "page");
    await expect(scene.getByRole("button", { name: "Current Context: Session 11 · Settlement" })).toBeDefined();
    await expect(scene.getByText(/9 of 14 reviewed/)).toBeDefined();
    await expect(scene.getByText("5 beats set aside, 2 to revise")).toBeDefined();
  }
};

/** Keeping the Midsummer plans takes their ghosts out of the preview; Undo puts the choice back. */
export const ReviewChangesThePreview: Story = {
  play: async ({ canvasElement }) => {
    const scene = within(canvasElement);
    await userEvent.click(scene.getByRole("button", { name: "Keep" }));
    await expect(scene.getByText("3 beats set aside, 2 to revise")).toBeDefined();
    await expect(scene.getByText(/11 of 14 reviewed/)).toBeDefined();
    await userEvent.click(scene.getByRole("button", { name: /^Undo: “Aldren rings/ }));
    await expect(scene.getByText("5 beats set aside, 2 to revise")).toBeDefined();
    await userEvent.click(scene.getByRole("button", { name: "Revise…" }));
    await expect(scene.getByText("5 beats set aside")).toBeDefined();
  }
};

/** Settling confirms where Now stands and offers the Weave. */
export const Settled: Story = {
  play: async ({ canvasElement }) => {
    const scene = within(canvasElement);
    await userEvent.click(scene.getByRole("button", { name: "Settle Session 11" }));
    await expect(scene.getByText(/Session 11 is settled/)).toBeDefined();
    await expect(scene.getByRole("button", { name: "Open the Weave" })).toBeDefined();
    await expect(scene.getByRole("button", { name: "Accept" })).toBeDisabled();
  }
};

const after = applySettlement(IRONSHORE_BEFORE_SESSION_11, SESSION_11_CHANGES);

/** D31: the preview alone, at the Figma panel width. */
export const PreviewOnly: StoryObj<typeof SettlementPreview> = {
  render: () => <div style={{ width: 352, padding: 0 }}>
    <SettlementPreview after={after} diff={settlementDiff(IRONSHORE_BEFORE_SESSION_11, after, SESSION_11_CHANGES)}
      note="Session 12 has no prep yet. After settling, the Weave opens on what lies ahead." />
  </div>,
  parameters: { layout: "centered" }
};
