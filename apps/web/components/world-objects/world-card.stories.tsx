import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import type { StoryWorld } from "../../.storybook/worlds";
import { WorldObjectCard } from "./world-object-card";

/**
 * The World Card (Figma 45:584) for every family on Ironshore's Desk, each at
 * the width its Desk placement gives it. Every value comes from the seeded
 * world through `worldCardView`.
 */
const meta = {
  title: "Worlds/World Card",
  parameters: { layout: "padded", world: "ironshore" }
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const EveryFamily: Story = {
  render: (_args, { loaded }) => {
    const { desk } = loaded.world as StoryWorld;
    return <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", gap: 24, padding: 24, background: "var(--paper)" }}>
      {desk.cards.map(card => <div key={card.cardId} style={{ width: card.layout.width, display: "flex" }} role="article" aria-label={card.representation?.label ?? card.body}>
        <WorldObjectCard card={card} />
      </div>)}
    </div>;
  },
  play: async ({ canvasElement }) => {
    const scene = within(canvasElement);
    for (const cue of ["Character", "Faction", "Artifact", "Source", "Event", "Place", "Thread", "Fragment"]) {
      await expect(scene.getAllByText(cue).length).toBeGreaterThan(0);
    }
    await expect(scene.getByText("played by Sam · level 4")).toBeVisible();
    await expect(scene.getByText("Held by Captain Ysolde Marr")).toBeVisible();
    await expect(scene.getByText("cited by 2 threads")).toBeVisible();
    await expect(scene.getByText("moved in Session 11")).toBeVisible();
    await expect(scene.getByLabelText("5 of 8 beats established")).toBeVisible();
  }
};
