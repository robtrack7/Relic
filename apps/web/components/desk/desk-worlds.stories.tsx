import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {moveSessionAction} from "@/app/__mocks__/actions";
import {readPrepAction} from "@/app/prepare/actions";
import { expect, fireEvent, userEvent, waitFor, within, type fn } from "storybook/test";

import { contextObjects, readiness, readinessLine } from "@/lib/world/session";

import type { StoryWorld } from "../../.storybook/worlds";
import { getRouter } from "@storybook/nextjs-vite/navigation.mock";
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

/** Figma Tie 448:1441, Showed and Ended: a tie the Board leaves out, and one that stopped being true. */
export const EndedAndShowedTies: Story = {
  render: renderDesk,
  parameters: { world: "ironshore" },
  play: async ({ canvasElement }) => {
    const scene = within(canvasElement), drawn = (tier: string) => canvasElement.querySelectorAll(`[data-tie][data-tier="${tier}"]`);
    await fireEvent.doubleClick(await scene.findByRole("article", { name: /The Tide Bell/ }));
    const focus = within(canvasElement.querySelector<HTMLElement>("[data-focus-panel-region]")!);
    await userEvent.click(await focus.findByRole("tab", { name: "Relationships" }));
    await waitFor(() => expect(drawn("revealed").length).toBeGreaterThan(0));
    const before = drawn("revealed").length;
    const offer = (await focus.findAllByRole("button", { name: /^Show on board/ }))[0]!;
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
    await userEvent.click(within(focus).getByRole("button", { name: "Keep open" }));
    await press(/The Tide Bell/);
    await expect(await within(focus).findByText("Following paused")).toBeVisible();
    await waitFor(() => expect(within(focus).getByDisplayValue("The Bell Rang at Low Tide")).toBeVisible());
    await userEvent.click(within(focus).getByRole("button", { name: "Keep open" }));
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
    const heading = await scene.findByRole("heading", { name: "A blank Desk" });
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
    for (const title of ["Harbour reopens", "The Archivist’s door", "Night at the Spire"]) await expect(carriage.getByRole("button", { name: new RegExp("^" + title) })).toBeVisible();
    await expect(carriage.getByText("Ironshore research")).toBeVisible();
    await expect(carriage.getByText(readinessLine(readiness(prep!)))).toBeVisible();
    await expect(carriage.getByRole("button", { name: "Start session" })).toBeEnabled();
    // The Prep lens over the Desk: tonight's nine in front, the Bell event softened.
    await expect(await scene.findByTitle("9 cards in Session 12")).toBeVisible();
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
    await expect(ui.getByText("Changed in Story")).toBeVisible();
    await expect(ui.getByRole("link",{name:/The hidden guard/})).toHaveAttribute("href","/narrative?source=guard");
    await expect(ui.getByText("The bell cage is warm")).toBeVisible();
    await userEvent.selectOptions(ui.getByRole("combobox",{name:"Stage layout"}),"running-order");
    const order=within(ui.getByRole("list",{name:"Running order"}));
    await expect(order.getByRole("button",{name:/Harbour reopens.*No beats/})).toBeVisible();
    await expect(order.getAllByRole("button",{name:/Other beat/}).length).toBeGreaterThan(0);
    await expect(order.getByRole("button",{name:"No scene"})).toBeEnabled();
    const {prep}=world(loaded);
    (readPrepAction as unknown as ReturnType<typeof fn>).mockResolvedValueOnce({prep:{...prep!,beats:prep!.beats.map(b=>b.id===prep!.stage.beatId?{...b,storySource:"guard",storyRevision:3,sourceChange:null}:b)}});
    window.dispatchEvent(new Event("focus"));
    await expect(await ui.findByText(/Removed from Story/)).toBeVisible();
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
    await expect(carriage.getByText("3 of 3")).toBeVisible();
    await expect(carriage.getByRole("button", { name: /Night at the Spire/ })).toBeVisible();
    await expect(carriage.getByText(/^Beat 2 of /)).toBeVisible();
    await expect(carriage.getByText("The bell cage is warm")).toBeVisible();
    await expect(carriage.getByRole("button",{name:"Next scene"})).toBeDisabled();
    await userEvent.selectOptions(carriage.getByRole("combobox",{name:"Stage layout"}),"running-order");
    await expect(carriage.getByRole("list",{name:"Running order"})).toBeVisible();
    await userEvent.selectOptions(carriage.getByRole("combobox",{name:"Stage layout"}),"focused");
    await expect(carriage.getByText("round 2")).toBeVisible();
    const acting = carriage.getByText("Acting").closest("li")!;
    await expect(within(acting).getByText("Kael Durin")).toBeVisible();
    await expect(carriage.getByRole("button", { name: /32 \/ 45 hit points, Drowned Bellringer/ })).toBeVisible();
    await expect(carriage.getByText("Bellringer (b) · instance")).toBeVisible();
    await expect(carriage.getByText("Kael lied about the ledger")).toBeVisible();
    await expect(carriage.getByText("the bell rang twice")).toBeVisible();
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

/** A session started too soon goes back to Prepare, from beside End. */
export const BackOutOfASession: Story = {
  render: (_args, { loaded }) => {
    const { prep, desk, workspace } = world(loaded);
    if (!prep) throw Error("Stage fixture missing");
    return <DeskSurface workspace={workspace} initial={desk} prep={{ ...prep, stage: { ...prep.stage, recording: null } }} />;
  },
  parameters: { world: "ironshore", moment: "stage" },
  play: async ({ canvasElement, userEvent }) => {
    const stage = within(await within(canvasElement).findByRole("complementary", { name: "Stage" }));
    await userEvent.click(within(stage.getByRole("group", { name: "Live actions" })).getByRole("button", { name: "End" }));
    const panel = within(stage.getByRole("dialog", { name: "End the session" }));
    await expect(panel.getByRole("button", { name: "End session" })).toBeVisible();
    const before = moveSessionAction.mock.calls.length;
    await userEvent.click(panel.getByRole("button", { name: "Back to Prepare" }));
    await waitFor(() => expect(moveSessionAction.mock.calls.length).toBe(before + 1));
    await expect(moveSessionAction.mock.calls.at(-1)![0]).toMatchObject({ move: "unstart" });
    await expect((await moveSessionAction.mock.results.at(-1)!.value) as unknown).toMatchObject({ state: "ok", data: { state: "ready" } });
  }
};

/** A board that is the inside of a place: what else is linked to it is offered, and its picture takes pins that lead further in. */
/** Zooming in on a place that has its own board goes inside it. Everything else on the board only gets closer. */
export const ZoomIntoAPlace: Story = {
  render: (_args, { loaded }) => {
    const { desk, workspace } = world(loaded), spire = desk.cards.find(card => card.representation?.label === "Watcher’s Spire")!;
    const inside = { compositionId: "00000000-0000-4000-8000-00000000b0a7", kind: "board" as const, name: null, focus: { objectId: spire.objectId, kind: "place" as const } };
    return <DeskSurface key={desk.compositionId} workspace={{ ...workspace, compositions: [...workspace.compositions, { ...workspace.compositions[0]!, ...inside } as unknown as (typeof workspace.compositions)[number]] }} initial={desk} />;
  },
  parameters: { world: "ironshore" },
  play: async ({ canvasElement, loaded }) => {
    const scene = within(canvasElement), push = getRouter().push as unknown as { mock: { calls: unknown[][] } }, before = push.mock.calls.length;
    const spire = await scene.findByRole("article", { name: /Watcher’s Spire/ });
    const turn = async () => { const box = spire.getBoundingClientRect(); await fireEvent.wheel(spire, { deltaY: -100, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 }); await new Promise(done => setTimeout(done, 40)); };
    await turn();
    await expect(canvasElement.querySelector("[data-crossing-cue]")).toBeNull();
    let said = false;
    for (let i = 0; i < 30 && push.mock.calls.length === before; i++) { await turn(); said ||= /^Into Watcher’s Spire$/.test(canvasElement.querySelector("[data-crossing-cue]")?.textContent ?? ""); }
    await expect(said).toBe(true);
    await waitFor(() => expect(push).toHaveBeenLastCalledWith(`/c/00000000-0000-4000-8000-00000000b0a7?via=${world(loaded).desk.compositionId}`));
  }
};

export const PlaceBoardAndPins: Story = {
  render: (_args, { loaded }) => {
    const { desk, workspace } = world(loaded), spire = desk.cards.find(card => card.representation?.label === "Watcher’s Spire")!;
    const initial = { ...desk, cards: desk.cards.map(card => card === spire ? { ...card, representation: { ...card.representation!, fields: { ...card.representation!.fields, composition: "full-art" } } } : card) };
    const inside = { ...workspace, compositions: workspace.compositions.map(board => board.compositionId === desk.compositionId ? { ...board, focus: { objectId: spire.objectId, kind: "place" as const } } : board) };
    return <DeskSurface key={desk.compositionId} workspace={inside} initial={initial} />;
  },
  parameters: { world: "ironshore" },
  play: async ({ canvasElement, loaded }) => {
    const scene = within(canvasElement), page = within(canvasElement.ownerDocument.body), before = world(loaded).desk.cards.length;
    const offer = await scene.findByRole("group", { name: "Also linked to Watcher’s Spire" });
    await userEvent.click(within(offer).getByRole("button", { name: /more linked to Watcher’s Spire/ }));
    const linked = within(await page.findByRole("dialog", { name: "Also linked to Watcher’s Spire" }));
    await userEvent.click(linked.getAllByRole("button").find(button => /Spire Stair/.test(button.textContent ?? ""))!);
    await waitFor(() => expect(scene.getAllByRole("article")).toHaveLength(before + 1));
    await userEvent.keyboard("{Escape}");

    await fireEvent.contextMenu(scene.getByRole("article", { name: /Watcher’s Spire/ }));
    await expect(page.queryByRole("menuitem", { name: /Open board|Open board/ })).toBeNull();
    await userEvent.click(await page.findByRole("menuitem", { name: /Add pin/ }));
    const spot = await scene.findByRole("button", { name: /Arrow keys move the pin/ });
    await waitFor(() => expect(spot).toHaveFocus());
    await userEvent.keyboard("{ArrowRight}{Enter}");
    await userEvent.type(await page.findByRole("textbox", { name: "Pin a place" }), "Norandell");
    await userEvent.click(await page.findByRole("button", { name: "Create place “Norandell”" }));
    const pin = await scene.findByRole("button", { name: "Norandell, Place" });
    await userEvent.click(pin);
    const preview = within(await page.findByRole("dialog", { name: "Norandell" }));
    await userEvent.click(await preview.findByRole("button", { name: "Add “Norandell is in Watcher’s Spire”" }));
    await expect(await preview.findByText("Added")).toBeVisible();
    await userEvent.click(preview.getByRole("button", { name: "Open board" }));
    await waitFor(() => expect(getRouter().push).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`^/c/.+\\?via=${world(loaded).desk.compositionId}$`))));
  }
};
