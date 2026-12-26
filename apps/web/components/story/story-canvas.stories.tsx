import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fireEvent, fn, userEvent, waitFor, within } from "storybook/test";
import { emptyDoc } from "@/lib/story/model";
import { ENTITIES, ironshore, longStory } from "@/lib/story/samples";
import { sketchInto, type SketchPlan, type SketchScene, type Sketched as SketchedStory } from "@/lib/story/sketch";
import { waysOn, type Here } from "@/lib/story/route";
import { canPrepare } from "@/lib/story/start";
import { useState } from "react";
import { StoryCanvas } from "./story-canvas";

const meta = {
  title: "Story canvas/Canvas",
  component: StoryCanvas,
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
  decorators: [Story => <div data-left-mode="story" style={{ position: "relative", height: "100dvh", overflow: "hidden", "--workspace-edge": "20px", "--workspace-top": "76px" } as React.CSSProperties}><Story /></div>],
  args: { open: ironshore(), onPrepare: fn(async () => null), onOpenEntity: fn(), onCorrect: fn(), onAsk: fn() }
} satisfies Meta<typeof StoryCanvas>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Ironshore: Story = {};
export const Blank: Story = { args: { open: { doc: emptyDoc("A new story"), entities: ENTITIES, sessions: [], revisions: {}, canvasRevision: 0 } } };
/** A world that had events before it had a story: they wait on the shelf. */
const held = ["The Bell Taken from the Chapel", "The Harbour Closed", "The Letters Burned at Valemark", "Mara’s Debt Cleared"].map((title, i) => ({ id: `event-${i}`, kind: "scene" as const, title, text: "", state: "happened" as const, beats: [], entities: [{ entityId: "mara" }], record: "object" as const }));
const unplaced = (() => { const doc = emptyDoc("Ironshore"); return { doc: { story: { ...doc.story, scenes: held }, layout: { ...doc.layout, shelf: held.map(s => s.id) } }, entities: ENTITIES, sessions: [], revisions: {}, canvasRevision: 0 }; })();
export const EventsWaiting: Story = {
  args: { open: unplaced },
  play: async ({ canvasElement }) => {
    const root = within(canvasElement);
    await userEvent.click(root.getByRole("button", { name: "Use the 4 events already in this world" }));
    const bell = await root.findByRole("button", { name: /^The Bell Taken/ });
    bell.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(canvasElement.querySelector('[data-scene="event-0"]')).not.toBeNull());
    await expect(root.queryByText("Start writing")).toBeNull();
    await expect(root.queryByRole("button", { name: "The Bell Taken from the Chapel. Add to Story" })).toBeNull();
  }
};
export const PastFolded: Story = {
  play: async ({ canvasElement }) => {
    const root = within(canvasElement);
    fireEvent.contextMenu(root.getByRole("button", { name: /^Present/ }));
    await userEvent.click(await within(document.body).findByText("Fold past sessions"));
    await waitFor(() => expect(canvasElement.querySelectorAll("[data-fold]")).toHaveLength(3)); await expect(root.getByRole("button", { name: "Present · Session 11" })).toBeVisible();
    await userEvent.click(root.getByRole("button", { name: "Unfold past sessions" }));
    await waitFor(() => expect(canvasElement.querySelectorAll("[data-fold]")).toHaveLength(0));
  }
};
/** Threads that belong together, gathered under one name that shows from further out. */
/** A scene's menu begins the conversation about it. */
export const AskAboutAScene: Story = {
  play: async ({ canvasElement, args }) => {
    fireEvent.contextMenu(canvasElement.querySelector('[data-scene="door"]')!);
    await userEvent.click(await within(document.body).findByText("Ask the Librarian…"));
    expect(args.onAsk).toHaveBeenCalledWith("About “The lower door”: ");
  }
};
/** The orbit stays out while the menu of someone in it is open. Escape leaves it there, and choosing something puts it away. */
export const TheOrbitWaitsForItsMenu: Story = {
  play: async ({ canvasElement }) => {
    const root = within(canvasElement), page = within(document.body), orbit = () => canvasElement.querySelector('[data-orbit][data-arrangement="orbit"]');
    const card = await waitFor(() => { const e = canvasElement.querySelector<HTMLElement>('[data-scene="door"]:not([data-level="titles"] *)'); expect(e).not.toBeNull(); return e!; });
    card.focus();
    await userEvent.keyboard("e");
    await waitFor(() => expect(orbit()).toHaveAttribute("data-phase", "open"), { timeout: 2000 });
    const more = async () => { fireEvent.contextMenu(root.getByRole("button", { name: "Mara Veyra. Been here before" })); return page.findByRole("menuitem", { name: "Show scenes" }); };
    await more();
    await new Promise(resolve => setTimeout(resolve, 600));
    await expect(orbit()).toHaveAttribute("data-phase", "open");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(page.queryByRole("menu")).toBeNull());
    // Focus goes back a frame after the menu does. Asking again before then would lose the new one to it.
    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
    await expect(orbit()).toHaveAttribute("data-phase", "open");
    await userEvent.click(await more());
    await waitFor(() => expect(orbit()).toBeNull(), { timeout: 2000 });
    // Following someone fades the scenes they aren't in. That is meant to be faint, so contrast is judged once it stops.
    await waitFor(() => expect(canvasElement.querySelector("[data-scene][data-faded], [data-faded] [data-scene]")).not.toBeNull());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(canvasElement.querySelector("[data-faded]")).toBeNull());
    await waitFor(() => expect(canvasElement.getAnimations({ subtree: true }).filter(each => each.playState === "running")).toHaveLength(0), { timeout: 3000 });
  }
};
/** Dropping a scene on a stack puts it in, and the stack does not move. */
export const IntoAStack: Story = {
  play: async ({ canvasElement }) => {
    const card = (id: string) => canvasElement.querySelector(`[data-scene="${id}"]`)!, middle = (e: Element) => { const r = e.getBoundingClientRect(); return { clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }; };
    const press = (e: Element) => { fireEvent.pointerDown(e, { ...middle(e), button: 0, pointerId: 1, isPrimary: true, shiftKey: e === card("free") }); fireEvent.pointerUp(e, { ...middle(e), button: 0, pointerId: 1, isPrimary: true, shiftKey: e === card("free") }); };
    press(card("marr-rings")); press(card("free"));
    await userEvent.click(await within(canvasElement).findByRole("button", { name: "Fold" }));
    const stack = await waitFor(() => { const e = canvasElement.querySelector("[data-fold]"); expect(e).not.toBeNull(); return e!; }), stood = stack.getBoundingClientRect().x;
    // A made-up pointer cannot be captured.
    (canvasElement.querySelector('[aria-label^="Story canvas"]') as HTMLElement).setPointerCapture = () => {};
    const idea = card("oske"), to = middle(stack);
    fireEvent.pointerDown(idea, { ...middle(idea), button: 0, pointerId: 1, isPrimary: true });
    fireEvent.pointerMove(idea, { clientX: to.clientX - 30, clientY: to.clientY, pointerId: 1, isPrimary: true });
    fireEvent.pointerMove(idea, { ...to, pointerId: 1, isPrimary: true });
    await within(canvasElement).findByText("Add to “2 scenes”");
    fireEvent.pointerUp(idea, { ...to, pointerId: 1, isPrimary: true });
    await waitFor(() => expect(canvasElement.querySelector("[data-fold] strong")).toHaveTextContent("3 scenes"));
    expect(Math.abs(canvasElement.querySelector("[data-fold]")!.getBoundingClientRect().x - stood)).toBeLessThan(3);
  }
};
/** A thread put away keeps its line, and its scenes keep their places on it. */
export const ThreadPutAway: Story = {
  play: async ({ canvasElement }) => {
    const root = within(canvasElement), before = canvasElement.querySelectorAll("[data-scene]").length;
    const now = () => Math.round(root.getByRole("button", { name: /^Present/ }).getBoundingClientRect().x), stood = now();
    const middle = (id: string) => { const r = canvasElement.querySelector(`[data-scene="${id}"]`)!.getBoundingClientRect(); return r.x + r.width / 2; };
    const places = ["rings", "blank", "door", "down"].map(middle);
    fireEvent.contextMenu(root.getByRole("button", { name: "Who rang the bell?" }));
    await userEvent.click(await within(document.body).findByText("Fold thread"));
    await waitFor(() => expect(canvasElement.querySelectorAll("[data-point]")).toHaveLength(4));
    ["rings", "blank", "door", "down"].forEach((id, i) => expect(Math.abs(canvasElement.querySelector(`[data-point="${id}"]`)!.getBoundingClientRect().x - places[i]!)).toBeLessThan(3));
    expect(Math.abs(now() - stood)).toBeLessThan(3);
    await userEvent.click(root.getByRole("button", { name: /4 scenes put away/ }));
    await waitFor(() => expect(canvasElement.querySelectorAll("[data-scene]")).toHaveLength(before));
  }
};
export const GatherASaga: Story = {
  play: async ({ canvasElement }) => {
    const root = within(canvasElement), body = within(document.body);
    fireEvent.contextMenu(root.getByRole("button", { name: "Who rang the bell?" }));
    await userEvent.click(await body.findByText("New saga with this…"));
    await userEvent.type(await body.findByRole("textbox", { name: "Saga name" }), "The Norfell Coast{Enter}");
    fireEvent.contextMenu(root.getByRole("button", { name: "Mara’s debt" }));
    await userEvent.click(await body.findByRole("menuitemradio", { name: "The Norfell Coast" }));
    for (let i = 0; i < 8 && !root.queryByRole("button", { name: /a saga of 2 threads/ }); i++) { await userEvent.click(root.getByRole("button", { name: "Zoom out" })); await new Promise(done => setTimeout(done, 460)); }
    await waitFor(() => expect(root.getByRole("button", { name: "The Norfell Coast, a saga of 2 threads" })).toBeVisible());
  }
};
const withOpenThread = () => ({
  ...ironshore(doc => ({ ...doc, story: { ...doc.story, threads: [...doc.story.threads, { id: "missing", name: "The missing harbourmaster", colour: "teal" }] } })),
  ties: { missing: ["greyhaven", "marr"], owed: ["archive"] }
});
/** A thread with no scenes waits beside the story, and opens on the people and places it is linked to. */
export const AnOpenThread: Story = {
  args: { open: withOpenThread() },
  play: async ({ canvasElement }) => {
    const root = within(canvasElement), scenes = () => canvasElement.querySelectorAll("[data-scene]").length, before = scenes();
    const list = within(await root.findByRole("region", { name: "Open threads" }));
    await expect(list.getByText("Greyhaven")).toBeVisible();
    list.getByRole("button", { name: /^The missing harbourmaster/ }).focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(scenes()).toBe(0));
    await expect(root.getByRole("textbox", { name: "Thread name" })).toHaveValue("The missing harbourmaster");
    await expect(root.getByRole("button", { name: "Greyhaven, not in a scene yet" })).toBeVisible();
    await expect(root.getByRole("button", { name: "Captain Marr, not in a scene yet" })).toBeVisible();
    await userEvent.click(root.getByRole("button", { name: /Add a scene/ }));
    await userEvent.keyboard("Nobody lit the lamps{Control>}{Enter}{/Control}");
    await waitFor(() => expect(scenes()).toBe(1));
    await userEvent.click(root.getByRole("button", { name: "Full story" }));
    await waitFor(() => expect(scenes()).toBe(before + 1));
    await expect(root.getByRole("button", { name: "The missing harbourmaster" })).toBeInTheDocument();
    await expect(root.queryByRole("region", { name: "Open threads" })).toBeNull();
  }
};
/** One thread, with its cast around it. Zooming out goes back to the rest. */
export const AThreadOnItsOwn: Story = {
  args: { open: withOpenThread(), thread: "who" },
  play: async ({ canvasElement }) => {
    const root = within(canvasElement), ids = () => [...canvasElement.querySelectorAll("[data-scene]")].map(n => n.getAttribute("data-scene")).sort();
    // The quay is on no thread of its own, and this one passes through it.
    await waitFor(() => expect(ids()).toEqual(["blank", "door", "down", "quay", "rings"]));
    await expect(root.getByRole("button", { name: "Kael Durin, in 3 scenes" })).toBeVisible();
    const surface = canvasElement.querySelector("[data-level]")!;
    for (let i = 0; i < 30 && ids().length < 6; i++) { fireEvent.wheel(surface, { deltaY: 120, ctrlKey: true, clientX: 600, clientY: 400 }); await new Promise(done => setTimeout(done, 90)); }
    await waitFor(() => expect(root.getByRole("textbox", { name: "Story name" })).toBeVisible());
  }
};
/** A scene goes onto a thread that is already there, from its menu. */
export const OntoAThread: Story = {
  args: { open: withOpenThread() },
  play: async ({ canvasElement }) => {
    const root = within(canvasElement), body = within(document.body);
    fireEvent.contextMenu(canvasElement.querySelector('[data-scene="silent"]')!);
    await userEvent.click(await body.findByRole("menuitem", { name: "Thread…" }));
    await userEvent.click(await body.findByRole("menuitemcheckbox", { name: "The missing harbourmaster" }));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(root.queryByRole("region", { name: "Open threads" })).toBeNull());
    await expect(root.getByRole("button", { name: "The missing harbourmaster" })).toBeInTheDocument();
  }
};
/** The whole of a long campaign: ten threads, 340 scenes. */
export const Campaign: Story = { args: { open: longStory() } };
export const AfterASession: Story = { args: { open: { ...ironshore(), sessions: [{ id: "s11", number: 11, title: "The Quay", state: "played", scenes: ["quay"] }, { id: "s12", number: 12, title: "The Spire", state: "played", scenes: ["door", "keeper"] }] } } };

const canvas = (root: HTMLElement) => within(root).getByRole("group", { name: /^Story canvas/ });

/** From nothing: type, keep typing, and the scenes join up as they go. */
export const TypeAStory: Story = {
  args: Blank.args,
  play: async ({ canvasElement }) => {
    canvas(canvasElement).focus();
    await userEvent.keyboard("The bell rings{Tab}");
    await waitFor(() => expect(within(canvasElement).getByRole("textbox", { name: "Scene title" })).toHaveValue(""));
    await userEvent.keyboard("Someone answers{Enter}");
    await waitFor(() => expect(within(canvasElement).getByRole("button", { name: "Someone answers. Planned" })).toHaveFocus());
    await expect(canvasElement.querySelectorAll("[data-link]")).toHaveLength(1);
    await userEvent.keyboard("{Control>}z{/Control}");
    await waitFor(() => expect(canvasElement.querySelectorAll("[data-link]")).toHaveLength(0));
  }
};
export const GoInsideAndBack: Story = {
  play: async ({ canvasElement }) => {
    const door = within(canvasElement).getByRole("button", { name: /^The lower door/ });
    fireEvent.doubleClick(door);
    await waitFor(() => expect(within(canvasElement).getByRole("group", { name: "Inside The lower door" })).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(within(canvasElement).queryByRole("group", { name: /^Inside/ })).toBeNull());
  }
};

const insideDoor = { open: ironshore(), inside: "door" };
const beatsIn = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>("[data-room-beat]")];
const settled = (el: HTMLElement) => waitFor(() => expect(beatsIn(el)[0]!.getBoundingClientRect().width).toBeGreaterThan(20));
const drag = (on: Element, from: { x: number; y: number }, by: { x: number; y: number }) => {
  const board = on.closest("[data-scene-room]")!, at = (x: number, y: number) => ({ clientX: x, clientY: y, button: 0, pointerId: 1, bubbles: true });
  board.setPointerCapture = () => {};
  fireEvent.pointerDown(on, at(from.x, from.y));
  fireEvent.pointerMove(board, at(from.x + by.x / 2, from.y + by.y / 2));
  fireEvent.pointerMove(board, at(from.x + by.x, from.y + by.y));
  fireEvent.pointerUp(board, at(from.x + by.x, from.y + by.y));
};
const centre = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };

/** A beat can go more than one way, and the way it already went stays where it was. */
export const BeatsBranch: Story = {
  args: insideDoor,
  play: async ({ canvasElement }) => {
    await settled(canvasElement);
    const before = beatsIn(canvasElement).length, first = beatsIn(canvasElement)[0]!, title = within(first).getByRole<HTMLTextAreaElement>("textbox", { name: "Beat" }).value;
    within(first).getByRole("button", { name: `Add beat after ${title}` }).focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.type(await within(canvasElement).findByRole("textbox", { name: /^(What happens\?|Or this happens)$/ }), "They turn back{Enter}");
    await waitFor(() => expect(beatsIn(canvasElement)).toHaveLength(before + 1));
    const id = first.dataset.roomBeat!;
    await expect(canvasElement.querySelectorAll(`[data-beat-line^="${id}>"]`).length).toBeGreaterThan(1);
  }
};
/** A session played from the scene's own board: where the table is, the ways on, and what it went past. */
function Played({ start }: { start: string }) {
  const [here, setHere] = useState<Here>({ scene: start }), [reached, setReached] = useState<ReadonlySet<string>>(new Set([start]));
  return <StoryCanvas open={ironshore()} inside={start} onPrepare={async () => null} live={{ session: 13, here, reached,
    onPlay: to => { setHere(to); setReached(was => new Set([...was, to.beat ?? to.scene])); },
    onUnplay: ({ beat }) => setReached(was => new Set([...was].filter(id => id !== beat))) }} />;
}
export const PlayedFromTheScene: Story = {
  render: () => <Played start="door" />,
  play: async ({ canvasElement }) => {
    await settled(canvasElement);
    const root = within(canvasElement), { scenes, links } = ironshore().doc.story, on = (beat?: string) => waysOn({ scenes, links }, { scene: "door", ...(beat ? { beat } : {}) });
    const card = (id: string) => canvasElement.querySelector<HTMLElement>(`[data-room-beat="${id}"]`)!;
    const first = on()[0]!, second = on(first.beat)[0]!;
    await expect(card(first.beat!)).toHaveAttribute("data-next");
    await userEvent.click(root.getByRole("button", { name: `Play ${first.title}` }));
    await expect(within(card(first.beat!)).getByText("Now")).toBeVisible();
    await userEvent.click(root.getByRole("button", { name: `Play ${second.title}` }));
    await expect(within(card(second.beat!)).getByText("Now")).toBeVisible();
    await expect(card(first.beat!)).toHaveAttribute("data-reached");
    // The next scene opens on its own board, still in play.
    let at = second; for (let i = 0; i < 12 && at.beat; i++) { at = on(at.beat)[0]!; await userEvent.click(root.getByRole("button", { name: `Play ${at.title}` })); }
    await waitFor(() => expect(root.getByRole("group", { name: `Inside ${at.title}` })).toBeVisible());
    await expect(root.getByText("Playing · Session 13")).toBeVisible();
  }
};
/** Session 11 went from the quay to the choice, straight past the lower door, and left two of the quay's beats out. */
const skipped = (() => { const open = ironshore(doc => ({ ...doc, story: { ...doc.story, scenes: doc.story.scenes.map(s => s.id === "quay" ? { ...s, state: "planned" as const, session: undefined } : s) } })); return { ...open, sessions: [{ ...open.sessions[0]!, scenes: ["quay", "door", "keeps"], reached: ["quay", "quay-0", "quay-2", "keeps"] }, open.sessions[1]!] }; })();
/** What the table never got to is listed after the session. It stays planned unless the GM sets it aside, and it can come back. */
export const PlansNotPlayed: Story = {
  args: { open: skipped },
  play: async ({ canvasElement }) => {
    const root = within(canvasElement), page = within(document.body), on = (id: string) => canvasElement.querySelector(`[data-scene="${id}"]`);
    // The cards ask nothing until the GM starts the review.
    await expect(root.queryByRole("radiogroup", { name: /^How .+ went$/ })).toBeNull();
    await userEvent.click(await root.findByRole("button", { name: "Review" }));
    const panel = within(root.getByRole("region", { name: "After Session 11" }));
    const what = (title: string) => within(panel.getByRole("radiogroup", { name: `What to do with ${title}` }));
    await expect(what("The lower door").getByRole("radio", { name: "Keep planned" })).toBeChecked();
    await expect(what("Marr steps down").getByRole("radio", { name: "Keep planned" })).toBeChecked();
    await userEvent.click(what("The lower door").getByRole("radio", { name: "Set aside" }));
    await userEvent.click(what("Marr steps down").getByRole("radio", { name: "Set aside" }));
    await userEvent.click(panel.getByRole("button", { name: "The rest as planned" }));
    await userEvent.click(panel.getByRole("button", { name: "Settle session" }));
    await waitFor(() => expect(on("door")).toBeNull());
    await expect(on("quay")).not.toBeNull();
    const group = within(root.getByRole("region", { name: "Set aside" }));
    await userEvent.click(group.getByRole("button", { name: "Set aside 1" }));
    await userEvent.click(group.getByRole("button", { name: /^The lower door/ }));
    await expect(group.getByText("Follow the wet prints")).toBeVisible();
    // A copy goes to the other thread while the first waits.
    await userEvent.click(group.getByRole("button", { name: "Reuse…" }));
    await userEvent.click(await page.findByRole("menuitem", { name: "Mara’s debt" }));
    await waitFor(() => expect(root.getByText("Copied to “Mara’s debt”.")).toBeVisible());
    await userEvent.click(group.getByRole("button", { name: "Restore plan" }));
    await waitFor(() => expect(on("door")).not.toBeNull());
    await expect(root.queryByRole("region", { name: "Set aside" })).toBeNull();
    // The beat waits inside its own scene.
    fireEvent.contextMenu(on("quay")!);
    await userEvent.click(await page.findByText("Open board"));
    const room = within(await root.findByRole("group", { name: "Inside Night at the Quay" }));
    await expect(room.queryByDisplayValue("Marr steps down")).toBeNull();
    await userEvent.click(room.getByRole("button", { name: "Set aside 1" }));
    await userEvent.click(room.getByRole("button", { name: /^Marr steps down/ }));
    await userEvent.click(room.getByRole("button", { name: "Restore plan" }));
    await expect(await room.findByDisplayValue("Marr steps down")).toBeVisible();
    await expect(room.getAllByText("Not played").length).toBeGreaterThan(0);
  }
};
/** Deleting asks first, and what is deleted waits to be restored. */
export const DeleteAScene: Story = {
  play: async ({ canvasElement }) => {
    const root = within(canvasElement), page = within(document.body), on = () => canvasElement.querySelector<HTMLElement>('[data-scene="door"]');
    on()!.focus();
    await userEvent.keyboard("{Delete}");
    await userEvent.click(within(await page.findByRole("dialog", { name: "Delete “The lower door”?" })).getByRole("button", { name: "Cancel" }));
    await expect(on()).not.toBeNull();
    on()!.focus();
    await userEvent.keyboard("{Delete}");
    await userEvent.click(within(await page.findByRole("dialog", { name: "Delete “The lower door”?" })).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(on()).toBeNull());
    const group = within(await root.findByRole("region", { name: "Deleted" }));
    await userEvent.click(group.getByRole("button", { name: "Deleted 1" }));
    await userEvent.click(group.getByRole("button", { name: /^The lower door/ }));
    await userEvent.click(group.getByRole("button", { name: "Restore" }));
    await waitFor(() => expect(on()).not.toBeNull());
  }
};
/** If they fail, go somewhere else: a beat leads to another scene, made on the spot. */
export const ABeatLeadsElsewhere: Story = {
  args: insideDoor,
  play: async ({ canvasElement }) => {
    await settled(canvasElement);
    const screen = within(document.body);
    fireEvent.contextMenu(beatsIn(canvasElement)[0]!, centre(beatsIn(canvasElement)[0]!));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Another scene…" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "New scene…" }));
    await userEvent.type(await screen.findByRole("textbox", { name: "New scene" }), "Swept out to sea{Enter}");
    await waitFor(() => expect(canvasElement.querySelector("[data-scene-room] [data-door]")).not.toBeNull());
    await expect(within(canvasElement.querySelector<HTMLElement>("[data-scene-room]")!).getByRole("button", { name: "Open Swept out to sea" })).toBeVisible();
  }
};
/** A line between beats says how sure the step is, and what it depends on. */
export const ALineBetweenBeats: Story = {
  args: insideDoor,
  play: async ({ canvasElement }) => {
    await settled(canvasElement);
    const screen = within(document.body), line = () => canvasElement.querySelector<SVGPathElement>("[data-beat-line]")!;
    fireEvent.click(line(), { clientX: 300, clientY: 300 });
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "Possible" }));
    await waitFor(() => expect(line().nextElementSibling).toHaveAttribute("data-state", "possible"));
    fireEvent.click(line(), { clientX: 300, clientY: 300 });
    await userEvent.click(await screen.findByRole("menuitem", { name: "Only if…" }));
    await userEvent.type(await within(canvasElement).findByRole("textbox", { name: "Only if…" }), "They brought a lantern{Enter}");
    await expect(await within(canvasElement).findByRole("button", { name: "They brought a lantern" })).toBeVisible();
  }
};
/** Things stay where the GM puts them, and tidying up puts them back. */
export const MoveABeat: Story = {
  args: insideDoor,
  play: async ({ canvasElement }) => {
    await settled(canvasElement);
    const last = beatsIn(canvasElement).at(-1)!, was = last.style.transform;
    drag(last, centre(last), { x: 30, y: 90 });
    await waitFor(() => expect(beatsIn(canvasElement).at(-1)!.style.transform).not.toBe(was));
    fireEvent.contextMenu(canvasElement.querySelector("[data-scene-room]")!, { clientX: 300, clientY: 140 });
    await userEvent.click(await within(document.body).findByRole("menuitem", { name: "Tidy up" }));
    await waitFor(() => expect(beatsIn(canvasElement).at(-1)!.style.transform).toBe(was));
  }
};
/** Clicking a beat's words writes in them, even though dragging them moves the beat. */
export const WriteInABeat: Story = {
  args: insideDoor,
  play: async ({ canvasElement }) => {
    await settled(canvasElement);
    const words = within(beatsIn(canvasElement)[0]!).getByRole("textbox", { name: "Beat" });
    drag(words, centre(words), { x: 0, y: 0 });
    await expect(words).toHaveFocus();
  }
};
/** Dragging across the board chooses what is inside, and what is chosen moves together. One Undo puts it all back. */
export const SelectAndMoveSeveral: Story = {
  args: insideDoor,
  play: async ({ canvasElement }) => {
    await settled(canvasElement);
    const board = canvasElement.querySelector("[data-scene-room]")!, chosen = () => beatsIn(canvasElement).filter(b => b.dataset.selected), at = () => beatsIn(canvasElement).map(b => b.style.transform);
    const boxes = beatsIn(canvasElement).slice(0, 2).map(b => b.getBoundingClientRect()), left = Math.min(...boxes.map(b => b.left)) - 12, top = Math.min(...boxes.map(b => b.top)) - 12;
    drag(board, { x: left, y: top }, { x: Math.max(...boxes.map(b => b.right)) + 12 - left, y: Math.max(...boxes.map(b => b.bottom)) + 12 - top });
    await waitFor(() => expect(chosen()).toHaveLength(2));
    await expect(within(canvasElement).getByRole("toolbar", { name: "2 chosen" })).toBeVisible();
    const was = at(), one = beatsIn(canvasElement)[0]!, edge = one.getBoundingClientRect();
    drag(one, { x: edge.x + 5, y: edge.y + 5 }, { x: 20, y: 110 });
    await waitFor(() => expect(at().filter((t, i) => t !== was[i])).toHaveLength(2));
    await userEvent.keyboard("{Control>}z{/Control}");
    await waitFor(() => expect(at()).toEqual(was));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(chosen()).toHaveLength(0));
  }
};
/** The scenes on either side stand wherever the GM puts them, and are chosen like anything else. */
export const MoveTheSceneNextDoor: Story = {
  args: insideDoor,
  play: async ({ canvasElement }) => {
    await settled(canvasElement);
    const next = () => canvasElement.querySelector<HTMLElement>("[data-scene-room] [data-door]")!, was = next().style.transform;
    drag(next(), centre(next()), { x: -30, y: 80 });
    await waitFor(() => expect(next().style.transform).not.toBe(was));
    await expect(next()).toHaveAttribute("data-selected");
    await expect(within(canvasElement).getByRole("group", { name: "Inside The lower door" })).toBeVisible();
  }
};
/** Zooming out past the whole scene leaves it, the same as any board. */
export const ZoomOutOfAScene: Story = {
  args: insideDoor,
  play: async ({ canvasElement }) => {
    await settled(canvasElement);
    const board = canvasElement.querySelector("[data-scene-room]")!;
    await new Promise(done => setTimeout(done, 500));
    for (let i = 0; i < 24 && board.isConnected; i++) { fireEvent.wheel(board, { deltaY: 100, clientX: 400, clientY: 300 }); await new Promise(done => setTimeout(done, 90)); }
    await waitFor(() => expect(within(canvasElement).queryByRole("group", { name: /^Inside/ })).toBeNull());
  }
};

const offer = (id: string, title: string, text: string, into: string[], onto: string[] = []): SketchScene => ({ scene: { id, kind: "scene", title, text, state: "planned", maker: "librarian", beats: [], entities: [] }, into: into.map(from => ({ from })), onto });
const plan: SketchPlan = { title: "The way down", scenes: [
  offer("offer-knows", "Someone who knows", "The old keeper drew this stair once, then burned the drawing.", ["door"]),
  offer("offer-cost", "A cost to waiting", "The tide is early, and it does not stop at the line.", ["door"]),
  offer("offer-way", "A way down", "Steps under the steps. They are warm.", ["offer-knows", "offer-cost"], ["silent"])
] };
const sketch = { id: "sketch", plan, onBuild: fn(), onChange: fn(), onDrop: fn() };

/** The Librarian's scenes stand where they would go, with the gap they fill already closed. */
export const Sketched: Story = {
  args: { sketch },
  play: async ({ canvasElement, args }) => {
    const root = within(canvasElement);
    await expect(root.getByText("3 scenes suggested")).toBeVisible();
    await expect(root.queryByRole("button", { name: /^Something happens on the way down/ })).toBeNull();
    await userEvent.click(root.getByRole("button", { name: "Add to story" }));
    await expect(args.sketch!.onBuild).toHaveBeenCalledOnce();
  }
};
export const JustAdded: Story = {
  args: { open: { ...ironshore(), doc: (sketchInto(ironshore().doc, plan) as SketchedStory).doc }, built: { ids: plan.scenes.map(s => s.scene.id), onUndo: fn(), onAgain: fn(), onKeep: fn() } },
  play: async ({ canvasElement }) => { await expect(within(canvasElement).getByRole("button", { name: "Undo all 3" })).toBeVisible(); }
};
export const JustChanged: Story = {
  args: { built: { ids: [ironshore().doc.story.scenes[0]!.id], changed: true, onUndo: fn(), onKeep: fn() } },
  play: async ({ canvasElement }) => {
    const root = within(canvasElement);
    await expect(root.getByText("Changed the story.")).toBeVisible();
    await expect(root.getByRole("button", { name: "Undo" })).toBeVisible();
  }
};
/** A separate sheet over the story, kept or thrown away whole. */
export const WhatIf: Story = {
  play: async ({ canvasElement }) => {
    const root = within(canvasElement), page = within(canvasElement.ownerDocument.body);
    fireEvent.contextMenu(root.getByRole("button", { name: /^Night at the Quay/ }), { clientX: 600, clientY: 400 });
    await userEvent.click(await page.findByRole("menuitem", { name: "What if…" }));
    await userEvent.keyboard("The bell is sold{Enter}");
    await userEvent.click(await root.findByRole("button", { name: "Delete" }));
    await waitFor(() => expect(root.queryByRole("button", { name: /^The bell is sold/ })).toBeNull());
  }
};

/** Pressing someone opens them beside the story. Pressing twice goes into the board they already have. */
export const TwiceOpensTheirBoard: Story = {
  args: { onOpenEntity: fn(), onEnterEntity: fn(), boards: new Set(["mara"]) },
  play: async ({ canvasElement, args }) => {
    within(canvasElement).getByRole("button", { name: /^The lower door/ }).focus();
    await userEvent.keyboard("e");
    const who = (name: RegExp) => within(canvasElement).findByRole("button", { name });
    await userEvent.dblClick(await who(/^Kael Durin\./));
    await waitFor(() => expect(args.onOpenEntity).toHaveBeenCalledWith("kael"));
    await expect(args.onEnterEntity).not.toHaveBeenCalled();
    await userEvent.dblClick(await who(/^Mara Veyra\./));
    await waitFor(() => expect(args.onEnterEntity).toHaveBeenCalledWith("mara", expect.any(String)));
    // Close the ring, so what it dimmed comes back.
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(canvasElement.querySelector("[data-orbit][data-phase=open]")).toBeNull());
  }
};
/** One more beat after one that already leads somewhere is another way on, and the kinds narrow the search for a card. */
export const LinkACard: Story = {
  play: async ({ canvasElement }) => {
    within(canvasElement).getByRole("button", { name: /^The lower door/ }).focus();
    await userEvent.keyboard("e");
    await userEvent.click(await within(canvasElement).findByRole("button", { name: "Link a card" }));
    const page = within(document.body), find = await page.findByRole("combobox"), found = () => page.queryAllByRole("option").map(o => o.textContent);
    await userEvent.click(page.getByRole("button", { name: "Place" }));
    await expect(page.getByRole("button", { name: "Place" })).toHaveAttribute("aria-pressed", "true");
    await expect(found()).not.toContain("Captain Marr");
    await userEvent.type(find, "marr");
    await expect(found()).toEqual([]);
    await userEvent.click(page.getByRole("button", { name: "Place" }));
    await expect(found()).toContain("Captain Marr");
    // What was typed goes with the GM into making something new.
    await userEvent.type(find, "igold");
    await userEvent.click(page.getByRole("button", { name: /^New card/ }));
    await expect(page.getByLabelText("Name")).toHaveValue("marrigold");
  }
};

const settle = fn(async () => null);
/** Naming someone new from a scene: the Library, the scene, then the Desk and their connections. */
export const SomeoneNewFromAScene: Story = {
  args: { world: { save: fn(async () => ({ refused: "" })), read: fn(async () => ironshore()), create: fn(async () => true), settle } },
  play: async ({ canvasElement, args }) => {
    const card = within(canvasElement).getByRole("button", { name: /^The lower door/ });
    card.focus();
    await userEvent.keyboard("e");
    await userEvent.click(await within(canvasElement).findByRole("button", { name: "Link a card" }));
    const page = within(document.body);
    // The kinds narrow what is found. Making someone new is its own choice.
    await userEvent.click(await page.findByRole("button", { name: "Person" }));
    await expect(page.getByRole("combobox")).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "New person" }));
    await userEvent.type(page.getByLabelText("Name"), "Oren Pell{Enter}");
    await userEvent.type(page.getByLabelText(/^One line/), "Keeps the key.{Enter}");
    await expect(args.world?.create).toHaveBeenCalledWith(expect.any(String), "Oren Pell", "person", "Keeps the key.");
    const next = within(await page.findByRole("dialog", { name: "Oren Pell is in the Library" }));
    await expect(next.getByRole("checkbox", { name: "Add to Desk" })).toBeChecked();
    await userEvent.click(next.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(settle).toHaveBeenCalledWith(expect.objectContaining({ desk: true, ties: [expect.objectContaining({ kind: "location" })] })));
    await waitFor(() => expect(page.queryByRole("dialog", { name: "Oren Pell is in the Library" })).toBeNull());
  }
};
/** Any scene still ahead can be where the next session begins, from the scene itself. */
export const StartingASession: Story = {
  args: { onPrepare: fn(async () => null) },
  play: async ({ canvasElement, args }) => {
    const root = within(canvasElement), page = within(document.body), later = ironshore().doc.story.scenes.filter(s => canPrepare(ironshore().doc, s)).at(-1)!;
    fireEvent.contextMenu(canvasElement.querySelector(`[data-scene="${later.id}"]`)!);
    await userEvent.click(await page.findByRole("menuitem", { name: "Start Session 12 here" }));
    await waitFor(() => expect(args.onPrepare).toHaveBeenCalledWith(later.id, { first: true }));
    await waitFor(() => expect(root.getByText(`Session 12 starts at “${later.title}”.`)).toBeVisible());
  }
};
/** Prepare can ask for a scene. The next one clicked answers, and one already played says why it can't. */
const pick = fn(), cancel = fn();
export const PickingAScene: Story = {
  args: { picking: { says: "Click a scene to add it to Session 12. Esc to cancel.", pick, cancel } },
  play: async ({ canvasElement }) => {
    const root = within(canvasElement), { doc } = ironshore(), ahead = doc.story.scenes.find(s => canPrepare(doc, s))!, played = doc.story.scenes.find(s => s.state === "happened" && doc.layout.at[s.id])!;
    const click = (id: string) => userEvent.click(canvasElement.querySelector(`[data-scene="${id}"]`)!);
    pick.mockClear(); cancel.mockClear();
    await click(played.id);
    await expect(await root.findByText("Already played. Choose a scene still ahead.")).toBeVisible();
    await expect(pick).not.toHaveBeenCalled();
    await click(ahead.id);
    await expect(pick).toHaveBeenCalledWith({ id: ahead.id, title: ahead.title });
    await userEvent.keyboard("{Escape}");
    await expect(cancel).toHaveBeenCalled();
  }
};
/** Sessions pencilled in after Now. Each has a name and a purpose, and the next one can be prepared from here. */
export const PlannedSessions: Story = {
  args: { onPrepareSession: fn(async () => null) },
  play: async ({ canvasElement, args }) => {
    const root = within(canvasElement), page = within(document.body);
    await userEvent.click(await root.findByRole("button", { name: "Plan Session 12" }));
    await userEvent.click(await root.findByRole("button", { name: /^Session 12 \d+ scenes?$/ }));
    await userEvent.type(await page.findByLabelText("Session 12", { selector: "input" }), "Below the light");
    await userEvent.type(page.getByLabelText("Aim"), "They find out who is paying.");
    await userEvent.click(page.getByRole("button", { name: "Prepare" }));
    await waitFor(() => expect(args.onPrepareSession).toHaveBeenCalledWith(12));
    const name = await root.findByRole("button", { name: /^Session 12 Below the light/ });
    const grip = root.getByRole("button", { name: /^End of Session 12/ }), before = grip.getBoundingClientRect().x;
    grip.focus();
    await userEvent.keyboard("{Shift>}{ArrowRight}{/Shift}");
    await waitFor(() => expect(grip.getBoundingClientRect().x).toBeGreaterThan(before));
    await userEvent.click(name);
    await userEvent.click(await page.findByRole("button", { name: "Draft with the Librarian" }));
    await expect(args.onAsk).toHaveBeenCalledWith("Write Session 12 from what I’ve planned for it. ");
  }
};
/** Moving where a session ends asks once what should come with it. */
export const MoveASessionsEnd: Story = {
  args: { onFitSession: fn(async () => null), open: ironshore(doc => ({ ...doc, layout: { ...doc.layout, arcs: [{ session: 12, x: doc.layout.at.door!.x - 40 }] } })) },
  play: async ({ canvasElement, args }) => {
    const root = within(canvasElement), grip = await root.findByRole("button", { name: /^End of Session 12/ });
    grip.focus();
    for (let i = 0; i < 4; i++) await userEvent.keyboard("{Shift>}{ArrowRight}{/Shift}");
    const ask = within(await root.findByRole("group", { name: "Update Session 12" }));
    await expect(ask.getByRole("status")).toHaveTextContent(/^Add .*to Session 12\?$/);
    await userEvent.click(ask.getByRole("button", { name: "Update session" }));
    await waitFor(() => expect(args.onFitSession).toHaveBeenCalledWith(12, expect.arrayContaining(["door"]), []));
    await waitFor(() => expect(root.queryByRole("group", { name: "Update Session 12" })).toBeNull());
  }
};
/** One key puts the story in order, and one Undo puts it back. */
export const TidyUp: Story = {
  play: async ({ canvasElement }) => {
    const door = () => canvasElement.querySelector('[data-scene="door"]')!.getBoundingClientRect();
    const was = door();
    canvasElement.querySelector<HTMLElement>('[data-scene="door"]')!.focus();
    await userEvent.keyboard("{Shift>}t{/Shift}");
    await within(canvasElement).findByText("Tidied. Ctrl+Z to undo.");
    await userEvent.keyboard("{Control>}z{/Control}");
    await waitFor(() => { expect(door().x).toBeCloseTo(was.x, 0); expect(door().y).toBeCloseTo(was.y, 0); });
  }
};
