import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, fireEvent, fn, userEvent, waitFor, within } from "storybook/test";
import { gatherThreads } from "@/lib/story/top";
import { ironshore, longStory } from "@/lib/story/samples";
import type { StoryDoc } from "@/lib/story/model";
import type { OpenStory } from "@/lib/story/store";
import { StoryCanvas, type StoryCanvasProps } from "./story-canvas";

/** The canvas with the Story button that leads back to the top of it. */
function WithHome(props: StoryCanvasProps) {
  const [home, setHome] = useState(0);
  return <><StoryCanvas {...props} home={home} /><button type="button" style={{ position: "absolute", zIndex: 20, left: 20, top: 20 }} onClick={() => setHome(n => n + 1)}>Story</button></>;
}
const campaign = (): OpenStory => { const open = longStory(9, 14); return { ...open, doc: gatherThreads(gatherThreads(open.doc, ["thread-0", "thread-2", "thread-4"], { id: "norfell", name: "The Norfell Coast" }), ["thread-3", "thread-7", "thread-8", "thread-1"], { id: "deep", name: "What the deep remembers" }) }; };
const gathered = (doc: StoryDoc) => gatherThreads(doc, ["who"], { id: "norfell", name: "The Norfell Coast" });

const meta = {
  title: "Story canvas/Top of the story",
  component: WithHome,
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
  decorators: [Story => <div data-left-mode="story" style={{ position: "relative", height: "100dvh", overflow: "hidden", "--workspace-edge": "20px", "--workspace-top": "76px" } as React.CSSProperties}><Story /></div>],
  args: { open: ironshore(gathered), onPrepare: fn(async () => null), onOpenEntity: fn(), onCorrect: fn(), onAsk: fn() }
} satisfies Meta<typeof WithHome>;
export default meta;
type Story = StoryObj<typeof meta>;

const top = (root: HTMLElement) => root.querySelector<HTMLElement>("[data-story-top]");
const card = (root: HTMLElement, id: string) => root.querySelector<HTMLElement>(`[data-story-top] [data-item="${id}"]`)!;
const settled = async (root: HTMLElement) => { await waitFor(() => expect(top(root)).toBeVisible()); await new Promise(done => setTimeout(done, 500)); };
function drag(on: Element, from: { x: number; y: number }, to: { x: number; y: number }) {
  const at = (x: number, y: number) => ({ clientX: x, clientY: y, pointerId: 1, button: 0, buttons: 1, bubbles: true });
  fireEvent.pointerDown(on, at(from.x, from.y));
  for (let i = 1; i <= 6; i++) fireEvent.pointerMove(on, at(from.x + (to.x - from.x) * i / 6, from.y + (to.y - from.y) * i / 6));
  fireEvent.pointerUp(on, { ...at(to.x, to.y), buttons: 0 });
}

export const Campaign: Story = { args: { open: campaign() }, play: async ({ canvasElement }) => settled(canvasElement) };

/** Into a saga, into one of its threads, and straight back to the top from there. */
export const DownAndStraightBack: Story = {
  play: async ({ canvasElement }) => {
    const root = within(canvasElement);
    await settled(canvasElement);
    fireEvent.doubleClick(card(canvasElement, "norfell"));
    await waitFor(() => expect(root.getByRole("textbox", { name: "Saga name" })).toHaveValue("The Norfell Coast"));
    await expect(top(canvasElement)).toBeNull();
    await expect(root.queryByRole("article", { name: /Mara walks free/ })).toBeNull();
    await userEvent.click(root.getByRole("button", { name: "The Bell at Low Tide" }));
    await settled(canvasElement);
    await userEvent.dblClick(within(top(canvasElement)!).getByRole("button", { name: /Who rang the bell/ }));
    await waitFor(() => expect(root.getByRole("textbox", { name: "Thread name" })).toHaveValue("Who rang the bell?"));
    await userEvent.click(root.getByRole("button", { name: "The Norfell Coast" }));
    await waitFor(() => expect(root.getByRole("textbox", { name: "Saga name" })).toBeVisible());
    await userEvent.click(root.getByRole("button", { name: "Story" }));
    await settled(canvasElement);
  }
};
/** Every scene is one step from the top, and so is the way back. */
export const EveryScene: Story = {
  play: async ({ canvasElement }) => {
    const root = within(canvasElement);
    await settled(canvasElement);
    await userEvent.click(root.getByRole("button", { name: "Show every scene" }));
    await waitFor(() => expect(top(canvasElement)).toBeNull());
    await userEvent.click(root.getByRole("button", { name: "Sagas" }));
    await settled(canvasElement);
  }
};
/** A thread dropped on a saga is gathered into it, and Ctrl+Z lets it out again. */
export const DropAThreadIntoASaga: Story = {
  play: async ({ canvasElement }) => {
    await settled(canvasElement);
    const loose = card(canvasElement, "owed"), from = loose.getBoundingClientRect(), into = card(canvasElement, "norfell").getBoundingClientRect();
    drag(loose, { x: from.x + 12, y: from.bottom - 10 }, { x: into.x + into.width / 2, y: into.y + into.height / 2 });
    await waitFor(() => expect(within(card(canvasElement, "norfell")).getByText(/^2 threads/)).toBeVisible());
    await expect(card(canvasElement, "owed")).toBeNull();
    await userEvent.keyboard("{Control>}z{/Control}");
    await waitFor(() => expect(card(canvasElement, "owed")).toBeVisible());
  }
};
const asked = (() => { const open = ironshore(doc => { const to = gathered(doc); return { ...to, story: { ...to.story, scenes: to.story.scenes.map(s => s.id === "quay" ? { ...s, state: "planned" as const, session: undefined } : s) } }; }); return { ...open, sessions: [{ ...open.sessions[0]!, scenes: ["quay", "door"], reached: ["quay", "quay-0", "quay-2"] }, open.sessions[1]!] }; })();
/** The question after a session is asked at the top too, and leads to its scenes with the answers in sight. */
export const AskedAtTheTop: Story = {
  args: { open: asked },
  play: async ({ canvasElement }) => {
    await settled(canvasElement);
    const root = within(canvasElement), panel = () => root.getByRole("region", { name: "After Session 11" });
    await userEvent.click(within(panel()).getByRole("button", { name: "Review" }));
    const answers = await root.findByRole("radiogroup", { name: "How Night at the Quay went" });
    await expect(within(panel()).getByText("Not played")).toBeVisible();
    await waitFor(() => expect(answers.getBoundingClientRect().bottom).toBeLessThanOrEqual(panel().getBoundingClientRect().top));
  }
};
/** With nothing gathered the story opens straight onto its threads. Sagas appear once there is one. */
export const StraightToThreads: Story = {
  args: { open: ironshore() },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelectorAll("[data-scene]").length).toBeGreaterThan(3));
    await expect(top(canvasElement)).toBeNull();
  }
};
/** Another thread runs through a scene that already has one. */
export const OneSceneOnTwoThreads: Story = {
  args: { open: ironshore() },
  play: async ({ canvasElement }) => {
    const body = within(document.body), quay = () => canvasElement.querySelector<HTMLElement>('[data-scene="quay"]')!;
    await waitFor(() => expect(quay()).toBeVisible());
    const dots = () => [...quay().parentElement!.querySelectorAll<HTMLElement>("i[title]")].map(i => i.title).sort(), names = ["Mara’s debt", "Who rang the bell?"];
    const item = (name: string) => body.findByRole("menuitemcheckbox", { name });
    await expect(dots()).toEqual([]);
    fireEvent.contextMenu(quay());
    await userEvent.click(await body.findByRole("menuitem", { name: "Thread…" }));
    // The menu stays, so several can be ticked in one go.
    for (const name of names) if ((await item(name)).getAttribute("aria-checked") === "false") { await userEvent.click(await item(name)); await waitFor(async () => expect(await item(name)).toHaveAttribute("aria-checked", "true")); }
    await waitFor(() => expect(dots()).toEqual(names));
    await userEvent.click(await item("Mara’s debt"));
    await waitFor(() => expect(dots()).toEqual([]));
  }
};
