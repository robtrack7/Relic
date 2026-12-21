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

/** The faces a GM can choose for a card (Figma 49:69 §10): the same objects, three presentations. */
export const ChosenFaces: Story = {
  render: (_args, { loaded }) => {
    const { desk } = loaded.world as StoryWorld;
    const wearing = (card: (typeof desk.cards)[number], composition: string) => ({ ...card, representation: card.representation && { ...card.representation, fields: { ...card.representation.fields, composition } } });
    return <div style={{ display: "grid", gap: 24, padding: 24, background: "var(--paper)" }}>
      {(["full-art", "written", "compact"] as const).map(face => <section key={face} aria-label={face} style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", gap: 20 }}>
        {desk.cards.filter(card => card.representation).map(card => <div key={card.cardId} style={{ width: 230, display: "flex" }}><WorldObjectCard card={wearing(card, face)} /></div>)}
      </section>)}
    </div>;
  },
  play: async ({ canvasElement }) => {
    for (const face of ["full-art", "written", "compact"]) {
      const row = within(within(canvasElement).getByRole("region", { name: face }));
      await expect(row.getByText("Mara Veyra")).toBeVisible();
      await expect(row.getByText("The Tide Bell")).toBeVisible();
    }
  }
};

/** Every family opened to its expanded rung (Figma 28:921). */
export const EveryFamilyExpanded: Story = {
  parameters: { layout: "fullscreen" },
  render: (_args, { loaded }) => {
    const { desk } = loaded.world as StoryWorld;
    return <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", gap: 24, padding: 24, background: "var(--paper)" }}>
      {desk.cards.map(card => <div key={card.cardId} style={{ width: 460, display: "flex" }}><WorldObjectCard card={card} disclosure="expanded" /></div>)}
    </div>;
  },
  play: async ({ canvasElement }) => {
    const scene = within(canvasElement);
    await expect(scene.getAllByText("Mara Veyra").length).toBeGreaterThan(0);
    await expect(scene.getAllByText(/^What happened the night the bell rang/).length).toBeGreaterThan(0);
  }
};
