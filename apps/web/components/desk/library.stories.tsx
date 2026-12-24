import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { KNOWLEDGE_FIXTURES } from "@/components/world-objects/knowledge.fixtures";
import { ENTITY_FIXTURES, ENTITY_STORY_WORLD } from "@/components/entities/entity-fixtures";
import { configureEntityStoryActions } from "@/components/entities/entity-story-harness";
import type { LibraryEntry, LibraryQuery } from "@/lib/world/library";
import { cardRef, cardTitle, type CardId, type KindFilter, type ObjectRef } from "@/lib/world/model";

import type { DeskStore } from "./use-desk";
import type { SurfaceControlsRef } from "./surface-controls";
import { Library } from "./library";

const entries: readonly LibraryEntry[] = KNOWLEDGE_FIXTURES.map((card, index) => ({
  ref: cardRef(card), kinds: card.representation ? [card.representation.kind] : [], maturity: card.maturity, lifecycle: "active",
  snippet: card.body, updatedAt: new Date(Date.now() - (index + 1) * 2 * 86_400_000).toISOString(), cardHere: index === 1 ? "card-here" as CardId : null, card,
  threads: index % 3
}));
const kindOf = (entry: LibraryEntry): KindFilter => entry.ref.kind ?? "unclassified";

const controls: SurfaceControlsRef = { current: { landing: () => ({ x: 120, y: 120 }), reveal: () => undefined, show: () => undefined } };

const makeStore = (browse: (query: LibraryQuery) => Promise<readonly LibraryEntry[]>): DeskStore => ({
  browse,
  countWorld: async () => ({ all: entries.length, kinds: entries.reduce<Partial<Record<KindFilter, number>>>((total, entry) => ({ ...total, [kindOf(entry)]: (total[kindOf(entry)] ?? 0) + 1 }), {}) }),
  pullIn: async (refs: readonly ObjectRef[]) => refs.map(ref => `${ref.objectId}-card` as never)
} as unknown as DeskStore);

const browse = async ({ query, kinds, maturity }: LibraryQuery) => entries.filter(entry =>
  (!query || `${entry.ref.label} ${entry.snippet}`.toLowerCase().includes(query.toLowerCase())) && (!kinds?.length || kinds.includes(kindOf(entry))) && (!maturity || entry.maturity === maturity));

/** The Library where the workspace puts it: its navigator in the left carriage's place, Focus on the right. */
const meta = {
  title: "Desk/Library",
  component: Library,
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
  beforeEach: () => { configureEntityStoryActions(ENTITY_FIXTURES); },
  render: args => <Placed {...args} />,
  args: {
    store: makeStore(browse), worldId: String(ENTITY_STORY_WORLD), controls, compositionName: "Ironshore Coast",
    onCreateEntity: fn(), onArrive: fn(), onClose: fn()
  }
} satisfies Meta<typeof Library>;
export default meta;
type Story = StoryObj<typeof meta>;

function Placed(args: React.ComponentProps<typeof Library>) {
  const [navigator, setNavigator] = useState<HTMLElement | null>(null);
  return <main style={{ position: "relative", height: "100dvh", background: "var(--paper)", "--workspace-left-inset": "280px", "--workspace-edge": "20px" } as React.CSSProperties}>
    <aside aria-label="Library navigator" style={{ position: "absolute", inset: "20px auto 20px 20px", width: 260, overflow: "auto", border: "1px solid var(--chrome-rule)", borderRadius: 24, background: "var(--chrome-surface)" }} ref={setNavigator} />
    <Library {...args} navigator={navigator} />
  </main>;
}

const title = cardTitle(KNOWLEDGE_FIXTURES[0]!);
const row = async (canvasElement: HTMLElement) => (await within(canvasElement).findByRole("button", { name: new RegExp(`^${title}`) })).closest("li")!;

export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement), shelf = within(await canvas.findByRole("navigation", { name: "In this world" }));
    await row(canvasElement);
    await userEvent.click(shelf.getByRole("button", { name: /^Characters/ }));
    await expect(await canvas.findByRole("heading", { name: "Characters" })).toBeVisible();
    await waitFor(() => expect(canvas.getAllByRole("listitem").filter(item => item.querySelector("[data-open]"))).toHaveLength(entries.filter(entry => kindOf(entry) === "character").length));
    await userEvent.click(shelf.getByRole("button", { name: /^All/ }));
    // Each narrowing reads back as a chip that takes it off again.
    await userEvent.selectOptions(canvas.getByRole("combobox", { name: "Pencil or Ink" }), "pencil");
    await userEvent.click(await canvas.findByRole("button", { name: "Remove: Pencil only" }));
    await expect(canvas.queryByRole("button", { name: /Pencil only/ })).toBeNull();
  }
};

export const Wiki: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await row(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Wiki" }));
    await expect(canvas.getByRole("button", { name: "Wiki" })).toHaveAttribute("aria-pressed", "true");
    await expect(canvasElement.querySelector("article h3")).toBeTruthy();
  }
};

/** The family's own card, not a second design for it. */
export const AsCards: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await row(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Cards" }));
    await expect(canvasElement.querySelector('[data-recognition="small"]')).toBeTruthy();
  }
};

/** With no carriage to stand in, the navigator folds into the index. */
export const Compact: Story = {
  render: args => <main style={{ position: "relative", height: "100dvh", background: "var(--paper)" }}><Library {...args} /></main>,
  play: async ({ canvasElement }) => {
    await row(canvasElement);
    await userEvent.selectOptions(within(canvasElement).getByRole("combobox", { name: "Kind" }), "character");
    await expect(await within(canvasElement).findByRole("heading", { name: "Characters" })).toBeVisible();
  }
};

export const OpensFocus: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const item = await row(canvasElement);
    await userEvent.click(within(item).getByRole("button", { name: new RegExp(`^${title}`) }));
    await expect(canvas.findByRole("complementary", { name: "Character Focus" })).resolves.toBeTruthy();
    await userEvent.click(within(item).getByRole("button", { name: "Open in Builder" }));
    const builder = await canvas.findByRole("region", { name: /Character Builder/i });
    // The Builder fades in; judge its contrast once it has arrived.
    await waitFor(() => expect(builder.ownerDocument.getAnimations().filter(item => item.playState === "running")).toHaveLength(0));
  }
};

export const BringSeveralIn: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await row(canvasElement);
    for (const box of canvas.getAllByRole("button", { name: /^Choose / }).slice(0, 2)) await userEvent.click(box);
    await userEvent.click(canvas.getByRole("button", { name: "Bring in all 2" }));
    await waitFor(() => expect(args.onArrive).toHaveBeenCalled());
  }
};

export const CreateEntity: Story = {
  play: async ({ args, canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByRole("button", { name: "New card" }));
    await expect(args.onCreateEntity).toHaveBeenCalled();
  }
};

export const Nothing: Story = { args: { store: { ...makeStore(async () => []), countWorld: async () => ({ all: 0, kinds: {} }) } as unknown as DeskStore } };
export const LoadFailure: Story = { args: { store: makeStore(async () => { throw new Error("offline"); }) } };
