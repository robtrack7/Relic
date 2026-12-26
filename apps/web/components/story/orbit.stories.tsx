import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fireEvent, fn, userEvent, waitFor, within } from "storybook/test";
import { useState } from "react";
import { ENTITIES, ironshoreDoc } from "@/lib/story/samples";
import type { Hands } from "./hands";
import { Orbit, ORBIT_TUNING } from "./orbit";
import { SceneCard } from "./scene-card";
import { useDwell } from "./use-dwell";

const { story } = ironshoreDoc();
const scene = (id: string) => story.scenes.find(s => s.id === id) as (typeof story.scenes)[number];

const entities = new Map(ENTITIES.map(e => [e.id, e]));
const hands: Hands = { done: fn(), focus: fn(), measure: fn(), pick: fn(), more: fn(), link: fn(), beat: fn(), retitle: fn(), beatMenu: fn(), growing: fn() };

type Args = { scene: string; wait: number; stagger: number; travel: number; distance: number; bounce: number };

const Stage = ({ scene: id, ...tuning }: Args) => (
  <div style={{ position: "relative", height: "100dvh", background: "var(--paper)" }}>
    <div style={{ position: "absolute", left: "calc(50% - 89px)", top: "calc(50% - 54px)" }}>
      <SceneCard key={id} scene={scene(id)} x={0} y={0} entities={entities} hands={hands} tuning={tuning} openOnClick />
    </div>
  </div>
);

const meta = {
  title: "Story canvas/Orbit",
  render: args => <Stage {...args} />,
  parameters: { layout: "fullscreen" },
  args: { scene: "door", ...ORBIT_TUNING },
  argTypes: {
    scene: { name: "Scene", control: "select", options: story.scenes.map(s => s.id), labels: Object.fromEntries(story.scenes.map(s => [s.id, s.title])) },
    wait: { name: "Wait before opening (ms)", control: { type: "range", min: 300, max: 3000, step: 100 } },
    stagger: { name: "Gap between entities (ms)", control: { type: "range", min: 0, max: 120, step: 5 } },
    travel: { name: "Time each takes (ms)", control: { type: "range", min: 150, max: 1000, step: 25 } },
    distance: { name: "Distance from the card", control: { type: "range", min: 34, max: 100, step: 2 } },
    bounce: { name: "Spring", control: { type: "range", min: 0, max: 0.7, step: 0.05 } }
  }
} satisfies Meta<Args>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Rest on the card, or click it to skip the wait. Use the Controls panel to tune it. */
export const Tune: Story = {};
export const Crowded: Story = { args: { scene: "quay" } };

/** A beat fans its own entities out beneath it. */
export const FromABeat: Story = {
  render: function Beat(args) {
    const dwell = useDwell({ wait: args.wait });
    return (
      <div style={{ position: "relative", height: "100dvh", background: "var(--paper)" }}>
        <div style={{ position: "absolute", left: "50%", top: "40%" }}>
          <Orbit label="In this beat" arrangement="fan" card={{ width: 20, height: 20 }} phase={dwell.phase} tuning={args} onEnter={dwell.enter} onLeave={dwell.leave} onClose={dwell.close}
            entities={[{ id: "mara", name: "Mara Veyra", kind: "person", image: "/world/mara-veyra.png", part: "Finds the mark" }, { id: "chalk", name: "Oske’s chalk mark", kind: "clue", part: "Discovered here" }, { id: "spire", name: "Watcher’s Spire", kind: "place", image: "/world/watchers-spire.png", part: "Where it happens" }]} />
          <button type="button" aria-label="The door is open" onPointerEnter={dwell.enter} onPointerLeave={dwell.leave} onClick={dwell.open}
            style={{ position: "absolute", left: -8, top: -8, zIndex: 1, width: 16, height: 16, minHeight: 0, padding: 0, border: "1.2px solid var(--ink-quiet)", borderRadius: "50%", background: "var(--canvas-surface)" }} />
        </div>
      </div>
    );
  }
};

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const orbit = (root: HTMLElement) => within(root).queryByRole("group", { name: "In The lower door" });

export const StaysShutOnAQuickPass: Story = {
  args: { wait: 500 },
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByRole("button", { name: /The lower door/ });
    await userEvent.hover(card);
    await pause(200);
    await userEvent.unhover(card);
    await pause(600);
    await expect(orbit(canvasElement)).toBeNull();
  }
};

export const OpensAfterResting: Story = {
  args: { wait: 400 },
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByRole("button", { name: /The lower door/ });
    await userEvent.hover(card);
    await waitFor(() => expect(orbit(canvasElement)).toHaveAttribute("data-phase", "open"), { timeout: 1500 });
    const mara = within(canvasElement).getByRole("button", { name: "Mara Veyra. Been here before" });
    // Crossing from the card to an entity must not close it.
    await userEvent.hover(mara);
    await pause(400);
    await expect(orbit(canvasElement)).toHaveAttribute("data-phase", "open");
    await expect(mara.closest("[data-side]")).toHaveAttribute("data-on");
    await waitFor(() => expect(within(mara).getByText("Been here before")).toBeVisible());
    fireEvent.pointerLeave(orbit(canvasElement) as HTMLElement);
    await userEvent.unhover(mara);
    await waitFor(() => expect(orbit(canvasElement)).toBeNull(), { timeout: 1500 });
  }
};

export const WorksFromTheKeyboard: Story = {
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByRole("button", { name: /The lower door/ });
    card.focus();
    await userEvent.keyboard("e");
    const stars = () => within(orbit(canvasElement) as HTMLElement).getAllByRole("button").filter(b => !/^More about/.test(b.getAttribute("aria-label") ?? ""));
    await waitFor(() => expect(stars()[0]).toHaveFocus(), { timeout: 1500 });
    await userEvent.keyboard("{ArrowRight}");
    await expect(stars()[1]).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect(card).toHaveFocus();
    await waitFor(() => expect(orbit(canvasElement)).toBeNull(), { timeout: 1500 });
  }
};

/** The picture and the name are one target, and "More" keeps everything else that can be done. */
export const TheNameOpensThemToo: Story = {
  args: { wait: 300 },
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByRole("button", { name: /The lower door/ });
    await userEvent.click(card);
    await waitFor(() => expect(orbit(canvasElement)).toHaveAttribute("data-phase", "open"), { timeout: 1500 });
    const inside = within(orbit(canvasElement) as HTMLElement);
    await pause(700);
    (hands.pick as ReturnType<typeof fn>).mockClear();
    await userEvent.click(inside.getByText("Mara Veyra"));
    await expect(hands.pick).toHaveBeenCalledWith("door", undefined, expect.objectContaining({ id: "mara" }), expect.anything());
    await expect(orbit(canvasElement)).toHaveAttribute("data-phase", "open");
    await userEvent.click(await inside.findByRole("button", { name: "More about Mara Veyra" }));
    await expect(hands.more).toHaveBeenCalledWith("door", undefined, expect.objectContaining({ id: "mara" }), expect.anything());
  }
};

/** While the menu of one of them is open, the orbit stays out. Put away without a choice, it is still there. */
export const StaysOutUnderItsMenu: Story = {
  render: function Held(args) {
    const [held, setHeld] = useState(false);
    return (
      <div style={{ position: "relative", height: "100dvh", background: "var(--paper)" }}>
        <div style={{ position: "absolute", left: "calc(50% - 89px)", top: "calc(50% - 54px)" }}>
          <SceneCard scene={scene("door")} x={0} y={0} entities={entities} hands={hands} tuning={args} openOnClick busy={held} held={held ? "scene" : undefined} />
        </div>
        <button type="button" onClick={() => setHeld(now => !now)}>Menu</button>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: /The lower door/ }));
    await waitFor(() => expect(orbit(canvasElement)).toHaveAttribute("data-phase", "open"), { timeout: 1500 });
    const menu = within(canvasElement).getByRole("button", { name: "Menu" });
    await fireEvent.click(menu);
    await userEvent.unhover(within(canvasElement).getByRole("button", { name: /The lower door/ }));
    await pause(700);
    await expect(orbit(canvasElement)).toHaveAttribute("data-phase", "open");
    await fireEvent.click(menu);
    await pause(500);
    await expect(orbit(canvasElement)).toHaveAttribute("data-phase", "open");
    await waitFor(() => expect(orbit(canvasElement)).toBeNull(), { timeout: 2500 });
  }
};
