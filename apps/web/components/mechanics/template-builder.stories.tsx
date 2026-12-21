import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { TemplateBuilder } from "./template-builder";
import "../../app/globals.css";

const meta = { title: "Mechanics/Template builder", component: TemplateBuilder, parameters: { layout: "fullscreen" }, args: { world: "fixture", initial: [] } } satisfies Meta<typeof TemplateBuilder>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Start: Story = {};

export const CustomizeACopy: Story = {
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement);
    await userEvent.click(ui.getByRole("button", { name: "Customize a copy of D&D 5e 2014 · Adversary" }));
    await expect(ui.getByLabelText("Name")).toHaveValue("D&D 5e 2014 · Adversary copy");
    await expect(within(ui.getByRole("region", { name: "Layout" })).getByRole("button", { name: /^Abilities/ })).toBeVisible();
  }
};

export const BuildFromBlank: Story = {
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement);
    await userEvent.click(ui.getByRole("button", { name: "Start from a blank grid" }));
    await userEvent.type(ui.getByLabelText("Name"), "Harbour d20");
    await userEvent.click(ui.getByRole("button", { name: /^Number/ }));
    const settings = () => within(ui.getByRole("group", { name: /settings$/ }));
    await userEvent.clear(settings().getByLabelText("Name"));
    await userEvent.type(settings().getByLabelText("Name"), "Armor class");
    await userEvent.click(settings().getByLabelText(/Show on the card/));
    await userEvent.click(ui.getByRole("button", { name: /^Track/ }));
    await userEvent.clear(settings().getByLabelText("Name"));
    await userEvent.type(settings().getByLabelText("Name"), "Hit points");
    await userEvent.click(settings().getByRole("radio", { name: "Third" }));
    await userEvent.click(ui.getByRole("button", { name: /^Ability row/ }));
    await userEvent.click(ui.getByRole("button", { name: /^Action list/ }));

    // The new track can move ahead of the number, by keyboard as well as by dragging.
    const layout = within(ui.getByRole("region", { name: "Layout" }));
    layout.getByRole("button", { name: /^Hit points/ }).focus();
    await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}");
    await expect(layout.getAllByRole("listitem")[0]).toHaveTextContent("Hit points");

    const preview = within(ui.getByRole("region", { name: "Preview" }));
    await expect(preview.getByText("Strength")).toBeVisible();
    await userEvent.click(preview.getByRole("button", { name: "Encounter" }));
    await expect(preview.getByText("On its turn")).toBeVisible();
    await expect(preview.getByText("AC")).toBeVisible();
    await userEvent.click(preview.getByRole("button", { name: "Card" }));
    await expect(preview.getByText("Armor class")).toBeVisible();
    await userEvent.click(preview.getByRole("button", { name: "Focus" }));

    await userEvent.click(ui.getByRole("button", { name: "Save template" }));
    await expect(await ui.findByText("Template saved.")).toBeVisible();
    await userEvent.click(ui.getByRole("button", { name: "← All templates" }));
    await userEvent.click(ui.getByRole("button", { name: "Edit Harbour d20" }));
  }
};
