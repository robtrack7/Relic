import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fireEvent, fn, userEvent, waitFor, within } from "storybook/test";
import { emptyDoc } from "@/lib/story/model";
import { ENTITIES, ironshore, longStory } from "@/lib/story/samples";
import { sketchInto, type SketchPlan, type SketchScene, type Sketched as SketchedStory } from "@/lib/story/sketch";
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
    await expect(root.queryByText("Start with whatever you have")).toBeNull();
    await expect(root.queryByRole("button", { name: "The Bell Taken from the Chapel. Put on the canvas" })).toBeNull();
  }
};
export const PastFolded: Story = {
  play: async ({ canvasElement }) => {
    const root = within(canvasElement);
    fireEvent.contextMenu(root.getByRole("button", { name: /^Now/ }));
    await userEvent.click(await within(document.body).findByText("Fold the past into sessions"));
    await waitFor(() => expect(canvasElement.querySelectorAll("[data-fold]")).toHaveLength(3)); await expect(root.getByRole("button", { name: "Now, after Session 11" })).toBeVisible();
    await userEvent.click(root.getByRole("button", { name: "Unfold the past" }));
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
    const more = async () => { fireEvent.contextMenu(root.getByRole("button", { name: "Mara Veyra. Been here before" })); return page.findByRole("menuitem", { name: "Follow through the story" }); };
    await more();
    await new Promise(resolve => setTimeout(resolve, 600));
    await expect(orbit()).toHaveAttribute("data-phase", "open");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(page.queryByRole("menu")).toBeNull());
    await expect(orbit()).toHaveAttribute("data-phase", "open");
    await userEvent.click(await more());
    await waitFor(() => expect(orbit()).toBeNull(), { timeout: 2000 });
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
    await within(canvasElement).findByText("Into “2 scenes”");
    fireEvent.pointerUp(idea, { ...to, pointerId: 1, isPrimary: true });
    await waitFor(() => expect(canvasElement.querySelector("[data-fold] strong")).toHaveTextContent("3 scenes"));
    expect(Math.abs(canvasElement.querySelector("[data-fold]")!.getBoundingClientRect().x - stood)).toBeLessThan(3);
  }
};
/** A thread put away keeps its line, and its scenes keep their places on it. */
export const ThreadPutAway: Story = {
  play: async ({ canvasElement }) => {
    const root = within(canvasElement), before = canvasElement.querySelectorAll("[data-scene]").length;
    const now = () => Math.round(root.getByRole("button", { name: /^Now/ }).getBoundingClientRect().x), stood = now();
    const middle = (id: string) => { const r = canvasElement.querySelector(`[data-scene="${id}"]`)!.getBoundingClientRect(); return r.x + r.width / 2; };
    const places = ["rings", "blank", "door", "down"].map(middle);
    fireEvent.contextMenu(root.getByRole("button", { name: "Who rang the bell?" }));
    await userEvent.click(await within(document.body).findByText("Put the thread away"));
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
    await userEvent.click(await body.findByText("Start a saga with this…"));
    await userEvent.type(await body.findByRole("textbox", { name: "Name of the saga" }), "The Norfell Coast{Enter}");
    fireEvent.contextMenu(root.getByRole("button", { name: "Mara’s debt" }));
    await userEvent.click(await body.findByRole("menuitemradio", { name: "The Norfell Coast" }));
    for (let i = 0; i < 8 && !root.queryByRole("button", { name: /a saga of 2 threads/ }); i++) { await userEvent.click(root.getByRole("button", { name: "Zoom out" })); await new Promise(done => setTimeout(done, 460)); }
    await waitFor(() => expect(root.getByRole("button", { name: "The Norfell Coast, a saga of 2 threads. Rename it" })).toBeVisible());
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
    await expect(root.getByText("The Librarian suggests 3 scenes.")).toBeVisible();
    await expect(root.queryByRole("button", { name: /^Something happens on the way down/ })).toBeNull();
    await userEvent.click(root.getByRole("button", { name: "Build it" }));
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
    await expect(root.getByText("Changed the story in pencil.")).toBeVisible();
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
    await userEvent.click(await root.findByRole("button", { name: "Throw away" }));
    await waitFor(() => expect(root.queryByRole("button", { name: /^The bell is sold/ })).toBeNull());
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
    await userEvent.click(await within(canvasElement).findByRole("button", { name: "Link someone or something" }));
    const page = within(document.body);
    // Making someone is offered before a word is typed.
    await userEvent.click(await page.findByRole("button", { name: "New person" }));
    await userEvent.type(page.getByLabelText("Name"), "Oren Pell{Enter}");
    await userEvent.type(page.getByLabelText(/^In one line/), "Keeps the key.{Enter}");
    await expect(args.world?.create).toHaveBeenCalledWith(expect.any(String), "Oren Pell", "person", "Keeps the key.");
    const next = within(await page.findByRole("dialog", { name: "Oren Pell is in the Library" }));
    await expect(next.getByRole("checkbox", { name: "Put on the Desk" })).toBeChecked();
    await userEvent.click(next.getByRole("button", { name: "Put on the Desk" }));
    await waitFor(() => expect(settle).toHaveBeenCalledWith(expect.objectContaining({ desk: true, ties: [expect.objectContaining({ kind: "location" })] })));
    await waitFor(() => expect(page.queryByRole("dialog", { name: "Oren Pell is in the Library" })).toBeNull());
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
    await userEvent.type(page.getByLabelText("What you want from it"), "They find out who is paying.");
    await userEvent.click(page.getByRole("button", { name: "Prepare it" }));
    await waitFor(() => expect(args.onPrepareSession).toHaveBeenCalledWith(12));
    const name = await root.findByRole("button", { name: /^Session 12 Below the light/ });
    const grip = root.getByRole("button", { name: /^End of Session 12/ }), before = grip.getBoundingClientRect().x;
    grip.focus();
    await userEvent.keyboard("{Shift>}{ArrowRight}{/Shift}");
    await waitFor(() => expect(grip.getBoundingClientRect().x).toBeGreaterThan(before));
    await userEvent.click(name);
    await userEvent.click(await page.findByRole("button", { name: "Write it with the Librarian" }));
    await expect(args.onAsk).toHaveBeenCalledWith("Write Session 12 from what I’ve planned for it. ");
  }
};
/** One key puts the story in order, and one Undo puts it back. */
export const TidyUp: Story = {
  play: async ({ canvasElement }) => {
    const door = () => canvasElement.querySelector('[data-scene="door"]')!.getBoundingClientRect();
    const was = door();
    canvasElement.querySelector<HTMLElement>('[data-scene="door"]')!.focus();
    await userEvent.keyboard("{Shift>}t{/Shift}");
    await within(canvasElement).findByText("Tidied. Ctrl+Z puts it back.");
    await userEvent.keyboard("{Control>}z{/Control}");
    await waitFor(() => { expect(door().x).toBeCloseTo(was.x, 0); expect(door().y).toBeCloseTo(was.y, 0); });
  }
};
