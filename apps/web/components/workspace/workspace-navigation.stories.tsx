import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
import "../../app/globals.css";
import { WORKSPACE_DESTINATIONS, WorkspaceNavigation, type WorkspaceDestination } from "./workspace-navigation";

const meta = { title: "Workspace/Navigation", component: WorkspaceNavigation,
  parameters: { layout: "fullscreen", a11y: { test: "error" } } } satisfies Meta<typeof WorkspaceNavigation>;
export default meta;
type Story = StoryObj;

function NavigationStudy() {
  const [active, setActive] = useState<WorkspaceDestination>("desk");
  return <div style={{ display: "flex", alignItems: "center", gap: 40, padding: 40, minHeight: "100dvh", background: "var(--paper)" }}>
    <WorkspaceNavigation active={active} onNavigate={setActive} />
    <p role="status">{active.charAt(0).toUpperCase() + active.slice(1)} selected</p>
  </div>;
}

/** Keyboard travel along the rail; Current follows the chosen place. */
export const WorkingContexts: Story = { render: () => <NavigationStudy />, play: async ({ canvasElement }) => {
  const scene = within(canvasElement);
  await expect(scene.queryByRole("button", { name: "Prepare" })).toBeNull();
  const desk = scene.getByRole("button", { name: "Desk" });
  await expect(desk).toHaveAttribute("aria-current", "page");
  desk.focus();
  await userEvent.keyboard("{ArrowDown}{Enter}");
  await expect(scene.getByRole("button", { name: "Boards" })).toHaveAttribute("aria-current", "page");
  await userEvent.keyboard("{End}{Enter}");
  await expect(scene.getByRole("button", { name: "Sessions" })).toHaveAttribute("aria-current", "page");
  await userEvent.keyboard("{Home}{Enter}");
  await expect(scene.getByRole("button", { name: "Narrative" })).toHaveAttribute("aria-current", "page");
} };

/** Every `Current` value of the Figma set (364:3279), None included. */
export const EveryCurrent: Story = { render: () => <div style={{ display: "flex", gap: 32, padding: 40, minHeight: "100dvh", background: "var(--paper)" }}>
  {[...WORKSPACE_DESTINATIONS.map(d => d.id), undefined].map(current => <figure key={current ?? "none"} style={{ margin: 0, display: "grid", gap: 12, justifyItems: "center" }}>
    <WorkspaceNavigation active={current} onNavigate={() => {}} label={`Rail, Current ${current ?? "none"}`} />
    <figcaption style={{ font: "var(--type-label)", color: "var(--ink-quiet)" }}>{current ? current.charAt(0).toUpperCase() + current.slice(1) : "None"}</figcaption>
  </figure>)}
</div> };
