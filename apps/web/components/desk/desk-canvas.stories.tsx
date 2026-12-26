import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fireEvent, userEvent, within, waitFor } from "storybook/test";

import {asCardId,asWorldObjectId,asRepresentationId,type DeskView} from "@/lib/world/model";
import { DeskSurface } from "./desk-surface";
import { OBJECT_DESK, OBJECT_WORKSPACE } from "@/components/world-objects/object-fixtures";
import { mockWorldOperations } from "@/components/world-objects/object-workspace.stories";
import "../../app/globals.css";

const collected = {
  ...OBJECT_DESK,
  spatial: {
    version: 1,
    collections: [{
      id: "research-desk",
      title: "Research collection",
      cardIds: OBJECT_DESK.cards.slice(0, 3).map(card => card.cardId),
      collapsed: false
    }]
  }
};

const stacked = {
  ...collected,
  spatial: {
    ...collected.spatial,
    collections: [{ ...collected.spatial.collections[0]!, collapsed: true }]
  }
};

const meta = {
  title: "Desk/Interactive Desk",
  component: DeskSurface,
  parameters: {
    layout: "fullscreen",
    a11y: { test: "error" },
    nextjs: { appDirectory: true }
  },
  args: { initial: OBJECT_DESK, workspace: OBJECT_WORKSPACE },
  beforeEach: ({ args }) => mockWorldOperations(args.initial)
} satisfies Meta<typeof DeskSurface>;

export default meta;
type Story = StoryObj<typeof meta>;

export const InteractiveDesk: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const mara = canvas.getByRole("article", { name: "character: Mara Veyra" });
    await userEvent.click(mara);
    await expect(mara).toHaveAttribute("data-selected", "true");
    // Every single selected card wears the one tray (D39): Compact on the Desk…
    const compact = canvas.getByRole("toolbar", { name: "Selection actions" });
    await expect(compact).toHaveAttribute("data-placement", "tray");
    await expect(compact).toHaveAttribute("data-size", "compact");
    await userEvent.click(within(compact).getByRole("button", { name: "Expand card" }));
    await expect(mara).toHaveAttribute("data-disclosure", "expanded");
    // The expanded tray needs 320 screen pixels. The opening fit depends on the viewport.
    for (let step = 0; step < 10 && mara.getBoundingClientRect().width < 320; step++) {
      await userEvent.click(canvas.getByRole("button", { name: "Zoom in" }));
    }
    const tray = canvas.getByRole("toolbar", { name: "Selection actions" });
    await expect(tray).toHaveAttribute("data-size", "regular");
    await userEvent.click(within(tray).getByRole("button", { name: "Collapse card" }));
    await expect(mara).toHaveAttribute("data-disclosure", "card");
  }
};

export const CollectedDesk: Story = {
  args: { initial: collected },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const collection = canvas.getByRole("region", { name: "Collection: Research collection" });
    const original = [...collected.cards.slice(0, 3)].map(card => `translate(${card.layout.x}px, ${card.layout.y}px) rotate(0deg)`);
    await userEvent.click(canvas.getByRole("button", { name: "Stack Research collection" }));
    await expect(collection).toHaveAttribute("data-collapsed", "true");
    await userEvent.click(canvas.getByRole("button", { name: "Expand Research collection" }));
    await expect(collection).not.toHaveAttribute("data-collapsed");
    const positions = [...canvasElement.querySelectorAll<HTMLElement>("[data-card-id]")]
      .filter(card => collected.spatial.collections[0]!.cardIds.includes(card.dataset.cardId as typeof collected.cards[number]["cardId"]))
      .map(card => `${card.style.transform.includes("translate") ? card.style.transform : ""}`);
    expect(positions).toEqual(original);
  }
};

export const RapidTransitions: Story = {
  args: { initial: stacked },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const collection = canvas.getByRole("region", { name: "Collection: Research collection" });
    const toggle = canvas.getByRole("button", { name: "Expand Research collection" });
    await userEvent.click(toggle);
    await userEvent.click(canvas.getByRole("button", { name: "Stack Research collection" }));
    await userEvent.click(canvas.getByRole("button", { name: "Expand Research collection" }));
    await expect(collection).not.toHaveAttribute("data-collapsed");
  }
};

/** Reproduces the manual test's detached anchor after moving/regrouping members. */
export const RegroupedCollection: Story = {
  args: { initial: {
    ...collected, cards: collected.cards.slice(0, 3),
    spatial: { version: 40, collections: [{ ...collected.spatial.collections[0]!, anchor: { x: -1800, y: -750 } }] }
  } },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const surface = canvas.getByRole("application", { name: "Desk canvas" });
    const world = [...surface.querySelectorAll<HTMLElement>("[style]")].find(element => element.style.transform.includes("scale("))!;
    // ResizeObserver centres the negative-coordinate fixture after mounting.
    // Record the baseline only once the expanded collection fits on the Desk.
    await waitFor(() => {
      const frame = surface.getBoundingClientRect();
      const rect = canvas.getByRole("region", { name: "Collection: Research collection" }).getBoundingClientRect();
      expect(rect.width).toBeGreaterThan(0);
      expect(rect.left).toBeGreaterThanOrEqual(frame.left);
      expect(rect.top).toBeGreaterThanOrEqual(frame.top);
      expect(rect.right).toBeLessThanOrEqual(frame.right);
      expect(rect.bottom).toBeLessThanOrEqual(frame.bottom);
    });
    const camera = world.style.transform;
    const authored = args.initial.cards.map(card => `translate(${card.layout.x}px, ${card.layout.y}px) rotate(0deg)`);
    for (let cycle = 0; cycle < 3; cycle++) {
      await userEvent.click(canvas.getByRole("button", { name: "Stack Research collection" }));
      await waitFor(() => {
        const collection = canvas.getByRole("region", { name: "Collection: Research collection" });
        expect(Number.parseFloat(collection.style.left)).toBe(Math.min(...args.initial.cards.map(card => card.layout.x)) - 26);
        const rect = collection.getBoundingClientRect();
        expect(rect.left).toBeGreaterThanOrEqual(0);
        expect(rect.top).toBeGreaterThanOrEqual(0);
      });
      expect(world.style.transform).toBe(camera);
      await userEvent.click(canvas.getByRole("button", { name: "Expand Research collection" }));
      expect([...surface.querySelectorAll<HTMLElement>("[data-card-id]")].map(card => card.style.transform)).toEqual(authored);
      expect(world.style.transform).toBe(camera);
    }
  }
};

const dense:DeskView={...OBJECT_DESK,cards:Array.from({length:144},(_,index)=>{
  const base=OBJECT_DESK.cards[index%4]!;
  const objectId=asWorldObjectId("dense-object-"+index);
  return {...base,cardId:asCardId("dense-card-"+index),objectId,z:index,links:[],claims:[],
    layout:{...base.layout,x:(index%16-8)*420,y:(Math.floor(index/16)-4)*420},
    representation:{...base.representation!,objectId,id:asRepresentationId("dense-rep-"+index),label:base.representation!.label+" "+index}};
})};

export const DenseOverview:Story={
  args:{initial:dense},
  play:async({canvasElement})=>{
    const ui=within(canvasElement);
    const desk=ui.getByRole("application",{name:"Desk canvas"});
    const readout=()=>canvasElement.querySelector('[aria-label*="current zoom"]')?.textContent;
    const placements=()=>Array.from(desk.querySelectorAll<HTMLElement>("[data-card-id]"),node=>[node.dataset.cardId,node.style.transform]);
    await waitFor(()=>expect(readout()).toMatch(/^\d{1,2}%$/));
    desk.focus();
    await userEvent.keyboard("1");
    await waitFor(()=>expect(readout()).toBe("100%"));
    const before=placements();
    expect(before).toHaveLength(144);
    await userEvent.keyboard("{->15/}");
    await waitFor(()=>expect(readout()).toBe("8%"));
    const cluster=await ui.findAllByRole("button",{name:/^Fit [0-9]+ cards$/});
    const boxes=cluster.map(button=>button.getBoundingClientRect());
    for(const [index,box] of boxes.entries()){
      expect(boxes.slice(index+1).some(other=>other.left<box.right && other.right>box.left && other.top<box.bottom && other.bottom>box.top)).toBe(false);
    }
    cluster[0]!.focus();
    await userEvent.tab();
    const selected=desk.ownerDocument.activeElement!;
    expect(selected.closest('[aria-label="In this group"]')).not.toBeNull();
    const label=selected.textContent!;
    await userEvent.keyboard("{Enter}");
    await waitFor(()=>expect(desk.querySelector('[data-selected="true"]')?.textContent).toContain(label));
    desk.focus();
    await userEvent.keyboard("1");
    await waitFor(()=>expect(readout()).toBe("100%"));
    expect(placements()).toEqual(before);
  }
};

/** Five Sections far apart: [name, x, y, how many cards]. Ties run between cards; the overview gathers them. */
const PLACES = [["Greyhaven", 0, 0, 4], ["House Seradine", 3200, -1300, 3], ["The Spire", 3300, 1200, 4], ["The Sable Fleet", 7200, 1500, 2], ["Valemark Court", 6800, -900, 1]] as const;
const TIED = [["0-0", "2-0"], ["0-1", "2-1"], ["0-2", "2-0"], ["0-0", "1-0"], ["1-1", "4-0"], ["2-1", "3-0"], ["2-2", "3-1"], ["0-0", "0-1"]] as const;
const farDesk: DeskView = (() => {
  const cards = PLACES.flatMap(([name, x, y, many], place) => Array.from({ length: many }, (_, index) => {
    const base = OBJECT_DESK.cards[(place + index) % 4]!, id = `${place}-${index}`, objectId = asWorldObjectId(`far-${id}`);
    const links = TIED.flatMap(([from, to], n) => from !== id && to !== id ? [] : [{
      other: { objectId: asWorldObjectId(`far-${from === id ? to : from}`), label: `Card ${from === id ? to : from}`, kind: "place" }, relationshipId: `far-tie-${n}`, claimKind: "located_in",
      direction: from === id ? "out" : "in", truthState: "ink", provenance: { kind: "gm" }
    }]) as unknown as typeof base.links;
    return { ...base, cardId: asCardId(`far-card-${id}`), objectId, z: index, claims: [], links, presentation: { tint: null, ...base.presentation, semanticEdges: links.map(link => link.relationshipId!) },
      layout: { ...base.layout, x: x + (index % 2) * 420, y: y + Math.floor(index / 2) * 300 },
      representation: { ...base.representation!, objectId, id: asRepresentationId(`far-rep-${id}`), label: `${name} ${index + 1}` } };
  }));
  return { ...OBJECT_DESK, cards, spatial: { version: 1, collections: PLACES.map(([title, , , many], place) => ({ id: `far-${place}`, title, collapsed: false, cardIds: Array.from({ length: many }, (_, index) => asCardId(`far-card-${place}-${index}`)) })) } };
})();

/** Below 15% each Section is one small stack, and each pair of Sections shares one line (Figma 425:7121). */
export const SectionsFromFarOut: Story = {
  args: { initial: farDesk },
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement), desk = ui.getByRole("application", { name: "Desk canvas" });
    const tokens = () => [...desk.querySelectorAll<HTMLElement>("[data-section-token]")], threads = () => [...desk.querySelectorAll<SVGGElement>('[data-tier="aggregated"]')];
    desk.focus();
    await userEvent.keyboard("{0}{->3/}");
    await waitFor(() => expect(tokens()).toHaveLength(5));
    expect(desk.querySelectorAll("[data-card-id]")).toHaveLength(0);
    const boxes = tokens().map(token => token.getBoundingClientRect());
    for (const [index, box] of boxes.entries()) expect(boxes.slice(index + 1).some(other => other.left < box.right && other.right > box.left && other.top < box.bottom && other.bottom > box.top)).toBe(false);
    // Eight ties, one of them inside a Section, between four pairs.
    expect(threads().map(thread => thread.getAttribute("aria-label")).sort()).toEqual(["Greyhaven and House Seradine · 1 relationship", "Greyhaven and The Spire · 3 relationships", "House Seradine and Valemark Court · 1 relationship", "The Spire and The Sable Fleet · 2 relationships"]);
    const spire = ui.getByRole("button", { name: /^The Spire 4 cards/ });
    spire.focus();
    await waitFor(() => expect(threads().filter(thread => thread.dataset.lit).map(thread => thread.querySelector("text")!.textContent).sort()).toEqual(["2", "3"]));
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(tokens()).toHaveLength(0));
    await waitFor(() => expect(desk.querySelector('[data-card-id="far-card-2-0"]')).toBeVisible());
  }
};

export const ReducedMotion: Story = {
  parameters: { viewport: { defaultViewport: "responsive" }, chromatic: { disableSnapshot: true } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = canvas.getByRole("article", { name: "character: Mara Veyra" });
    await userEvent.click(card);
    await userEvent.keyboard("{Escape}");
    await expect(card).not.toHaveAttribute("data-selected", "true");
  }
};

export const ContextualDeskInteractions: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = canvas.getByRole("article", { name: "character: Mara Veyra" });
    await userEvent.pointer([{ target: card, keys: "[MouseRight]" }]);
    await waitFor(() => expect(within(document.body).getByRole("menu", { name: /card actions/i })).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await expect(within(document.body).queryByRole("menu", { name: /card actions/i })).toBeNull();
    await userEvent.click(card);
    await userEvent.keyboard("{Shift>}{F10}{/Shift}");
    await waitFor(() => expect(within(document.body).getByRole("menu", { name: /card actions/i })).toBeVisible());
    await userEvent.keyboard("{Escape}");
  }
};


/**
 * Ties at 100% (Figma page 03 §5 5C). Selecting the Thread makes its own ties
 * Selected (ink, ring ports, outward pills) and the tie between two of its
 * company Neighbour; the fragment it has nothing to do with rests back.
 */
export const TiesAroundASelection: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const thread = canvas.getByRole("article", { name: /^thread:/ });
    await userEvent.click(thread);
    await waitFor(() => expect(canvasElement.querySelectorAll('[data-tie][data-tier="selected"]').length).toBe(3));
    await expect(canvasElement.querySelectorAll('[data-tie][data-tier="neighbour"]').length).toBe(1);
    await expect(canvasElement.querySelector('[data-receded]')).not.toBeNull();
    await userEvent.keyboard("{Escape}");
  }
};

/**
 * Pull-forward (D42, Figma §5 pull-forward specimen). Mara is buried in a
 * collapsed stack; selecting the Thread she belongs to slides her card out
 * toward it, without changing the stack. Deselecting puts her back.
 */
export const PullForwardFromStack: Story = {
  args: {
    initial: {
      ...OBJECT_DESK,
      spatial: { version: 1, collections: [{ id: "coast", title: "The coast", cardIds: [OBJECT_DESK.cards[0]!.cardId, OBJECT_DESK.cards[1]!.cardId], collapsed: true }] }
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const mara = canvas.getByRole("article", { name: "character: Mara Veyra" });
    const before = mara.style.transform;
    await userEvent.click(canvas.getByRole("article", { name: /^thread:/ }));
    await waitFor(() => expect(mara.style.transform).not.toBe(before));
    await expect(canvasElement.querySelectorAll('[data-tie][data-tier="selected"]').length).toBeGreaterThan(0);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(mara.style.transform).toBe(before));
  }
};

/** A picture is held up over the board from its card's menu, and goes back with Escape. */
export const LookAtThePicture: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement), page = within(canvasElement.ownerDocument.body);
    await userEvent.pointer({ keys: "[MouseRight]", target: canvas.getByRole("article", { name: "character: Mara Veyra" }) });
    await userEvent.click(await page.findByRole("menuitem", { name: "View picture" }));
    const viewer = await page.findByRole("dialog", { name: "Mara Veyra" });
    await waitFor(() => expect(within(viewer).getByRole("img")).toBeVisible());
    await userEvent.click(within(viewer).getByRole("button", { name: "Zoom in" }));
    await expect(within(viewer).getByRole("button", { name: "Fit picture" })).toHaveTextContent("125%");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(page.queryByRole("dialog", { name: "Mara Veyra" })).toBeNull());
  }
};

/** Resting on a card's edge brings out a dot to connect from. Passing over it does not. */
export const ConnectFromTheEdge: Story = {
  play: async ({ canvasElement }) => {
    const mara = within(canvasElement).getByRole("article", { name: "character: Mara Veyra" }), box = mara.getBoundingClientRect();
    const over = (x: number) => fireEvent.pointerMove(mara, { clientX: box.left + x, clientY: box.top + box.height / 2, pointerType: "mouse", buttons: 0 });
    const dot = () => mara.parentElement!.parentElement!.querySelector("[data-edge-dot]");
    over(3); await new Promise(resolve => setTimeout(resolve, 60)); over(box.width / 2);
    await new Promise(resolve => setTimeout(resolve, 900));
    await expect(dot()).toBeNull();
    over(3);
    await waitFor(() => expect(dot()).not.toBeNull(), { timeout: 2000 });
  }
};
