import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { getRouter } from "@storybook/nextjs-vite/navigation.mock";
import { expect, mocked, userEvent, waitFor, within } from "storybook/test";
import { beginSceneAction } from "@/app/narrative/shelf";
import { BoardScenes } from "./board-scenes";

const meta = {
  title: "Desk/Board scenes",
  component: BoardScenes,
  parameters: { layout: "fullscreen", a11y: { test: "error" }, nextjs: { appDirectory: true } },
  decorators: [Story => <div style={{ position: "relative", height: 560, "--workspace-top": "20px" } as React.CSSProperties}><Story /></div>],
  beforeEach: () => { localStorage.removeItem("relic.board.scenes.shut"); mocked(beginSceneAction).mockClear(); },
  args: { about: { id: "norandell", name: "Norandell", place: true }, scenes: [
    { id: "bell", title: "The bell rings at low tide", state: "happened", session: 11, thread: { name: "Who rang the bell?", colour: "copper" } },
    { id: "toll", title: "The toll at the gate, and what the guard remembers of it", state: "planned", thread: { name: "The gate that will not shut", colour: "teal" } },
    { id: "tomas", title: "Tomas talks", state: "possible" }
  ] }
} satisfies Meta<typeof BoardScenes>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Scenes: Story = {
  play: async ({ canvasElement }) => {
    const root = within(canvasElement);
    await userEvent.click(root.getByRole("button", { name: /^The toll at the gate/ }));
    await expect(getRouter().push).toHaveBeenLastCalledWith("/narrative?source=toll&inside=1");
  }
};
/** A scene begun here has this place in it, and opens. */
export const BeginAScene: Story = {
  args: { scenes: [] },
  play: async ({ canvasElement }) => {
    await userEvent.type(within(canvasElement).getByRole("textbox", { name: "Add a scene here" }), "The gate sticks{Enter}");
    await waitFor(() => expect(beginSceneAction).toHaveBeenCalledWith({ objectId: "norandell", title: "The gate sticks" }));
    await waitFor(() => expect(getRouter().push).toHaveBeenLastCalledWith(expect.stringContaining("inside=1")));
  }
};
/** When it can't be added, the name the GM wrote is kept. */
export const CouldNotAdd: Story = {
  args: { scenes: [], about: { id: "mara", name: "Mara Voss", place: false } },
  play: async ({ canvasElement }) => {
    mocked(beginSceneAction).mockResolvedValueOnce(null);
    const field = within(canvasElement).getByRole("textbox", { name: "Add a scene with Mara Voss" });
    await userEvent.type(field, "She pays{Enter}");
    await expect(await within(canvasElement).findByRole("alert")).toBeVisible();
    await expect(field).toHaveValue("She pays");
  }
};
