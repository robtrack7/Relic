import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fireEvent, userEvent, within, waitFor } from "storybook/test";

import { IRONSHORE } from "@/lib/narrative/fixtures/ironshore";
import { OBJECT_WORKSPACE } from "@/components/world-objects/object-fixtures";
import { NarrativeSurface } from "./narrative-surface";
import { TemporalViewSwitcher } from "./narrative-chrome";
import "../../app/globals.css";

const meta = {
  title: "Narrative/Narrative Surface",
  component: NarrativeSurface,
  parameters: { layout: "fullscreen", nextjs: { appDirectory: true }, a11y: { test: "error" } },
  args: { saga: IRONSHORE, workspace: { ...OBJECT_WORKSPACE, name: "Ironshore" } }
} satisfies Meta<typeof NarrativeSurface>;
export default meta;
type Story = StoryObj<typeof meta>;

export const BlankAuthoring:Story={
  args:{saga:{...IRONSHORE,source:"world",beats:[],threads:[],pressures:[],possibilities:[]},
    planning:{items:[],events:[],threads:[],create:async()=>true,save:async()=>true,saveStory:async()=>null}},
  play:async({canvasElement})=>{
    const scene=within(canvasElement),page=within(canvasElement.ownerDocument.body);
    // Creation starts on the page itself, not in the side panel.
    await userEvent.click(scene.getByRole("button",{name:"New story beat"}));
    await userEvent.type(await page.findByRole("textbox",{name:"Title"}),"The Missing King");
    await userEvent.click(page.getByRole("button",{name:"Create"}));
    await waitFor(()=>expect(page.getByRole("alert")).toBeVisible());
    await expect(page.getByRole("textbox",{name:"Title"})).toHaveValue("The Missing King");
    await userEvent.keyboard("{Escape}");
    await waitFor(()=>expect(page.queryByRole("dialog",{name:"New story beat"})).toBeNull());
    await userEvent.click(scene.getByRole("button",{name:"Threads"}));
    // The Story panel slides in; wait for it to settle.
    await waitFor(async()=>expect(await scene.findByRole("region",{name:"Story threads"})).toBeVisible());
  }
};

/** Right-click offers creation where the GM is looking. */
export const ContextMenuCreates:Story={
  args:BlankAuthoring.args,
  play:async({canvasElement})=>{
    const scene=within(canvasElement),page=within(canvasElement.ownerDocument.body);
    fireEvent.contextMenu(scene.getByRole("heading",{name:"Nothing has happened yet"}),{clientX:300,clientY:300});
    await userEvent.click(await page.findByRole("menuitem",{name:"New thread"}));
    await expect(await page.findByRole("textbox",{name:"Name"})).toHaveFocus();
    await userEvent.keyboard("{Escape}");
  }
};

/** F1 · Story order: the whole record. */
export const Chronicle: Story = {
  args: { initialView: "chronicle" },
  play: async ({ canvasElement }) => {
    const scene = within(canvasElement);
    await expect(scene.getByRole("button", { name: "Narrative" })).toHaveAttribute("aria-current", "page");
    await expect(scene.getByRole("button", { name: "Current Context: Ironshore · Narrative" })).toBeDefined();
    await userEvent.click(scene.getByRole("button", { name: /^Night at the Quay/ }));
    await expect(scene.getByRole("region", { name: "Story Beat: Night at the Quay" })).toBeDefined();
    await userEvent.keyboard("{Escape}");
  }
};

export const OverlappingArcs: Story = {
  args: {
    initialView: "chronicle",
    saga: {
      ...IRONSHORE,
      beats: IRONSHORE.beats.map((beat, index) => ({
        ...beat, arcId: IRONSHORE.arcs[1 + index % 2]!.id
      }))
    }
  },
  play: async ({ canvasElement }) => {
    const strip = within(canvasElement).getByRole("group", { name: "Story arcs" });
    await waitFor(() => {
      const labels = Array.from(strip.children, element => element.getBoundingClientRect());
      expect(labels.length).toBeGreaterThan(1);
      expect(labels[0]!.width).toBeGreaterThan(0);
      for (let i = 1; i < labels.length; i++) {
        expect(labels[i]!.left).toBeGreaterThan(labels[i - 1]!.right);
      }
    });
  }
};

/** G · As played: Sessions in rows, beats told late marked. */
export const ChronicleAsPlayed: Story = {
  args: { initialView: "chronicle" },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "As played" }));
    await expect(canvasElement.querySelector("[data-told-late]")).not.toBeNull();
  }
};

/** A1 · Weave overview. */
export const Weave: Story = { args: { initialView: "weave" } };

/** J1 · Ripples at Now; refocus leaves a wake back to Now. */
export const Ripples: Story = { args: { initialView: "ripples" } };

export const RipplesRefocused: Story = {
  args: { initialView: "ripples" },
  play: async ({ canvasElement }) => {
    const scene = within(canvasElement);
    await userEvent.click(scene.getByRole("button", { name: /^Marr rings the Tide Bell/ }));
    await expect(scene.getByRole("button", { name: /Step back to Now/ })).toBeDefined();
  }
};

/** Carrying a possibility lands it in the Weave as a planned Beat. */
export const CarryIntoWeave: Story = {
  args: { initialView: "ripples" },
  play: async ({ canvasElement }) => {
    const scene = within(canvasElement);
    await userEvent.click(scene.getByRole("button", { name: /^The Crown answers Seradine/ }));
    await userEvent.click(scene.getByRole("button", { name: "Carry into the Weave" }));
    await expect(scene.getByRole("button", { name: "Weave" })).toHaveAttribute("aria-pressed", "true");
    await expect(scene.getByRole("button", { name: /The Crown answers Seradine/ })).toBeDefined();
  }
};

export const Switcher: StoryObj = {
  render: () => <div style={{ position: "relative", height: 120, background: "var(--paper)" }}><TemporalViewSwitcher view="weave" onViewChange={() => {}} onFilter={() => {}} /></div>
};
