import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {stageSourcesAction} from "@/app/__mocks__/actions";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";

import { contextObjects, readiness, readinessLine } from "@/lib/world/session";

import type { StoryWorld } from "../../.storybook/worlds";
import { DeskSurface } from "./desk-surface";

/**
 * The Desk in the two reference worlds (Figma page 02). Each story seeds a
 * fresh copy of its world into the in-memory store, and every action runs the
 * app's real server action against it.
 *
 * `Desk` and `Prepare` follow the World toolbar switch; the pinned stories keep
 * both worlds under test whatever the toolbar says.
 */
const meta = {
  title: "Worlds/Desk",
  parameters: { layout: "fullscreen", nextjs: { appDirectory: true }, world: true }
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const world = (loaded: Record<string, unknown>) => loaded.world as StoryWorld;

const renderDesk: Story["render"] = (_args, { loaded }) => {
  const { desk, workspace } = world(loaded);
  return <DeskSurface key={desk.compositionId} workspace={workspace} initial={desk} />;
};

const renderPrepare: Story["render"] = (_args, { loaded }) => {
  const { prep, desk, workspace } = world(loaded);
  return <DeskSurface key={prep ? `session-${prep.session.id}` : desk.compositionId} workspace={workspace} initial={desk} prep={prep} />;
};

/** The Desk at rest in the world chosen in the toolbar. */
export const Desk: Story = { render: renderDesk };

/** Session 12 being prepared on the Desk (Ironshore); Blank has no Session yet and shows its Desk. */
export const Prepare: Story = { render: renderPrepare };

/** Figma 27:2: nine cards, the Ironshore research Section, two labelled ties. */
export const IronshoreDesk: Story = {
  render: renderDesk,
  parameters: { world: "ironshore" },
  play: async ({ canvasElement, loaded }) => {
    const scene = within(canvasElement);
    await expect(world(loaded).desk.cards).toHaveLength(9);
    await expect(await scene.findByRole("article", { name: /Kael Durin/ })).toBeVisible();
    await expect(scene.getByRole("article", { name: /House Seradine/ })).toBeVisible();
    const canvas = within(canvasElement.querySelector<HTMLElement>('[data-view="canvas"]')!);
    await expect(canvas.getByText("played by Sam · level 4")).toBeVisible();
    await expect(scene.getByRole("region", { name: "Collection: Ironshore research" })).toBeVisible();
  }
};

/** Figma 49:69 §10: the Board sets a face for its cards, and a card's own choice wins. */
export const BoardCardFace: Story = {
  render: renderDesk,
  parameters: { world: "ironshore" },
  play: async ({ canvasElement }) => {
    const scene = within(canvasElement), page = within(canvasElement.ownerDocument.body);
    const mara = await scene.findByRole("article", { name: /Mara Veyra/ });
    await expect(mara.querySelector("[data-composition]")).toHaveAttribute("data-composition", "editorial");
    await waitFor(() => expect(canvasElement.querySelector("[data-view-controls-wrap] button[aria-haspopup]")).toBeVisible());
    await userEvent.click([...canvasElement.querySelectorAll<HTMLElement>("[data-view-controls-wrap] button[aria-haspopup]")].at(-1)!);
    await userEvent.click(await page.findByRole("menuitemradio", { name: "Compact" }));
    await waitFor(() => expect(mara.querySelector("[data-composition]")).toHaveAttribute("data-composition", "compact"));
  }
};

/** Figma Tie 448:1441, Revealed and Ended: a tie the Board leaves out, and one that stopped being true. */
export const EndedAndRevealedTies: Story = {
  render: renderDesk,
  parameters: { world: "ironshore" },
  play: async ({ canvasElement }) => {
    const scene = within(canvasElement), drawn = (tier: string) => canvasElement.querySelectorAll(`[data-tie][data-tier="${tier}"]`);
    await fireEvent.doubleClick(await scene.findByRole("article", { name: /The Tide Bell/ }));
    const focus = within(canvasElement.querySelector<HTMLElement>("[data-focus-panel-region]")!);
    await userEvent.click(await focus.findByRole("tab", { name: "Relationships" }));
    await waitFor(() => expect(drawn("revealed").length).toBeGreaterThan(0));
    const before = drawn("revealed").length;
    const offer = (await focus.findAllByRole("button", { name: /^Show on Board/ }))[0]!;
    const row = within(offer.closest<HTMLElement>("[data-relationship-id]")!);
    await userEvent.click(offer);
    await waitFor(() => expect(drawn("revealed").length).toBe(before - 1));
    // End one: it leaves the list and the canvas, and history keeps it.
    await userEvent.click(row.getByRole("button", { name: /^End relationship to/ }));
    await expect(focus.getByRole("textbox", { name: "When did it end?" })).toHaveValue("Session 11");
    await userEvent.click(focus.getByRole("button", { name: "End relationship" }));
    await expect(await focus.findByRole("heading", { name: "Ended" })).toBeVisible();
    await expect(drawn("ended").length).toBe(0);
    await userEvent.click(focus.getByRole("tab", { name: "History" }));
    await waitFor(() => expect(drawn("ended").length).toBe(1));
    await userEvent.click(focus.getByRole("tab", { name: "Relationships" }));
    await userEvent.click(await focus.findByRole("button", { name: /^Still true/ }));
    await waitFor(() => expect(focus.queryByRole("heading", { name: "Ended" })).toBeNull());
  }
};

/** Figma 49:69 §8: with "Open in Focus" on, Focus follows the selection until it is pinned. */
export const FocusFollowsAndPins: Story = {
  render: renderDesk,
  parameters: { world: "ironshore" },
  beforeEach: () => { localStorage.setItem("relic.canvas.select", "focus"); return () => localStorage.removeItem("relic.canvas.select"); },
  play: async ({ canvasElement }) => {
    const scene = within(canvasElement);
    const press = async (name: RegExp) => {
      const card = await scene.findByRole("article", { name }), box = card.getBoundingClientRect();
      const at = { clientX: box.x + 30, clientY: box.bottom - 10, button: 0, pointerId: 1, isPrimary: true };
      await fireEvent.pointerDown(card, at); await fireEvent.pointerUp(card, at);
      card.focus({ preventScroll: true });
    };
    await press(/The Tide Bell/);
    const focus = canvasElement.querySelector<HTMLElement>("[data-focus-panel-region]")!;
    await within(focus).findByDisplayValue("The Tide Bell");
    await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
    await within(focus).findByDisplayValue("The Bell Rang at Low Tide");
    await userEvent.click(within(focus).getByRole("button", { name: "Pin Focus" }));
    await press(/The Tide Bell/);
    await expect(await within(focus).findByText("Following paused")).toBeVisible();
    await waitFor(() => expect(within(focus).getByDisplayValue("The Bell Rang at Low Tide")).toBeVisible());
    await userEvent.click(within(focus).getByRole("button", { name: "Pin Focus" }));
    await within(focus).findByDisplayValue("The Tide Bell");
  }
};

/** A first evening (SGA-003): an empty world, and the Desk offers the starting actions. */
export const BlankDesk: Story = {
  render: renderDesk,
  parameters: { world: "blank" },
  play: async ({ canvasElement, loaded }) => {
    const scene = within(canvasElement);
    await expect(world(loaded).desk.cards).toHaveLength(0);
    await expect(scene.queryAllByRole("article")).toHaveLength(0);
    const heading = await scene.findByRole("heading", { name: "Your Saga begins here." });
    await expect(heading).toBeVisible();
    const prompt = within(heading.closest<HTMLElement>("[data-first-desk]")!);
    for (const action of ["Create", "Open Librarian", "Prepare Session 1"]) await expect(prompt.getByRole("button", { name: action })).toBeVisible();
  }
};

/**
 * Session 12 prepared on Ironshore's Desk (Figma 64:69): the Prepare carriage
 * with three scenes, the research Section plus five things in context and a
 * half-done checklist, and the Prep lens over the Canvas. Sessions 1–11 are
 * behind it, played.
 */
export const IronshorePrepare: Story = {
  render: renderPrepare,
  parameters: { world: "ironshore" },
  play: async ({ canvasElement, loaded }) => {
    const { prep, workspace } = world(loaded);
    await expect(prep?.session).toMatchObject({ number: 12, title: "The Bell at Low Tide", state: "planned" });
    await expect(prep?.beats).toHaveLength(9);
    await expect(prep && contextObjects(prep)).toHaveLength(9);
    await expect(workspace.sessions.filter(session => session.state === "played")).toHaveLength(11);

    const scene = within(canvasElement);
    const carriage = within(await scene.findByRole("complementary", { name: "Prepare" }));
    await expect(carriage.getByText("Session 12 · The Bell at Low Tide · Planned")).toBeVisible();
    for (const title of ["Harbour reopens", "The Archivist’s door", "Night at the Spire"]) await expect(carriage.getByRole("button", { name: new RegExp(title) })).toBeVisible();
    await expect(carriage.getByText("Ironshore research · whole section")).toBeVisible();
    await expect(carriage.getByText(`Readiness · ${readinessLine(readiness(prep!))}`)).toBeVisible();
    await expect(carriage.getByRole("button", { name: "Enter Stage" })).toBeEnabled();
    // The Prep lens over the Desk: tonight's nine in front, the Bell event softened.
    await expect(await scene.findByText("Prep lens · 9 in Session 12 context")).toBeVisible();
    await expect(canvasElement.querySelectorAll('[data-view="canvas"] [data-receded]').length).toBeGreaterThan(0);
  }
};

export const StageSourceChanges:Story={
  parameters:{world:"ironshore",moment:"stage"},
  render:(_args,{loaded})=>{
    const {prep,desk,workspace}=world(loaded);
    if(!prep)throw Error("Stage fixture missing");
    const beats=prep.beats.map(beat=>beat.id===prep.stage.beatId
      ?{...beat,storySource:"guard",storyRevision:3,sourceChange:{revision:4,title:"The hidden guard"}}
      :beat.sceneId===prep.scenes[0]?.id?{...beat,sceneId:null}:beat);
    return <DeskSurface workspace={workspace} initial={desk} prep={{...prep,beats}}/>;
  },
  play:async({canvasElement,userEvent,loaded})=>{
    const ui=within(await within(canvasElement).findByRole("complementary",{name:"Stage"}));
    await expect(ui.getByText("Playing saved version 3")).toBeVisible();
    await expect(ui.getByRole("link",{name:/Story version 4/})).toHaveAttribute("href","/narrative?source=guard");
    await expect(ui.getByText("The bell cage is warm")).toBeVisible();
    await userEvent.selectOptions(ui.getByRole("combobox",{name:"Stage layout"}),"running-order");
    const order=within(ui.getByRole("list",{name:"Running order"}));
    await expect(order.getByRole("button",{name:/Harbour reopens.*No prepared beats/})).toBeVisible();
    await expect(order.getAllByRole("button",{name:/Loose beat/}).length).toBeGreaterThan(0);
    await expect(order.getByRole("button",{name:"Unscripted play"})).toBeEnabled();
    stageSourcesAction.mockResolvedValueOnce([{id:world(loaded).prep!.stage.beatId!,storyRevision:3,sourceChange:null}]);
    window.dispatchEvent(new Event("focus"));
    await expect(await ui.findByText(/This source is no longer planned/)).toBeVisible();
    await expect(ui.getByText("The bell cage is warm",{selector:"p"})).toBeVisible();
    await userEvent.selectOptions(ui.getByRole("combobox",{name:"Stage layout"}),"focused");
  }
};

/**
 * Figma 65:509: Session 12 live on Ironshore's Desk. The table is at Night at
 * the Spire, beat 2; round 2 opens on Kael; the Bellringer and its second
 * instance are tracked; recording is on; a mark and a capture are behind it.
 * Next turn moves the flow on.
 */
export const IronshoreStage: Story = {
  render: renderPrepare,
  parameters: { world: "ironshore", moment: "stage" },
  play: async ({ canvasElement, userEvent }) => {
    const scene = within(canvasElement);
    const carriage = within(await scene.findByRole("complementary", { name: "Stage" }));
    await expect(carriage.getByText("Live")).toBeVisible();
    await expect(carriage.getByText("scene 3 of 3")).toBeVisible();
    await expect(carriage.getByRole("button", { name: /Night at the Spire/ })).toBeVisible();
    await expect(carriage.getByText(/^Beat 2 of /)).toBeVisible();
    await expect(carriage.getByText("The bell cage is warm")).toBeVisible();
    await expect(carriage.getByRole("button",{name:"Next scene"})).toBeDisabled();
    await userEvent.selectOptions(carriage.getByRole("combobox",{name:"Stage layout"}),"running-order");
    await expect(carriage.getByRole("list",{name:"Running order"})).toBeVisible();
    await userEvent.selectOptions(carriage.getByRole("combobox",{name:"Stage layout"}),"focused");
    await expect(carriage.getByText("round 2 · ranked")).toBeVisible();
    const acting = carriage.getByText("Acting").closest("li")!;
    await expect(within(acting).getByText("Kael Durin")).toBeVisible();
    await expect(carriage.getByRole("button", { name: /32 \/ 45 hit points, Drowned Bellringer/ })).toBeVisible();
    await expect(carriage.getByText("Bellringer (b) · instance")).toBeVisible();
    await expect(carriage.getByText("Kael lied about the ledger")).toBeVisible();
    await expect(carriage.getByText("Marked: the bell rang twice")).toBeVisible();
    await expect(carriage.getByRole("button", { name: /stop recording/ })).toBeVisible();

    await userEvent.click(carriage.getByRole("button", { name: "Next turn" }));
    const next = carriage.getByText("Acting").closest("li")!;
    await expect(within(next).getByText("Drowned Bellringer")).toBeVisible();

    // Focus, centred in Stage (65:742): the Encounter Reference with live hit points.
    await userEvent.dblClick(within(next).getByRole("button", { name: /^Drowned Bellringer/ }));
    const reference = within(await scene.findByRole("region", { name: "Drowned Bellringer, encounter reference" }));
    await expect(await reference.findByText("CR 3")).toBeVisible();
    await expect(reference.getByText("30 / swim 30")).toBeVisible();
    await expect(reference.getByRole("button", { name: "32 / 45 hit points: edit" })).toBeVisible();
    await expect(reference.getByText("On its turn")).toBeVisible();
    await expect(reference.getByRole("button", { name: "Roll 1d6 + 3" })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect(scene.queryByRole("region", { name: "Drowned Bellringer, encounter reference" })).toBeNull();
  }
};
