import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { ShelfItem } from "@/lib/story/shelf";
import { Shelf } from "./shelf";

const ITEMS: readonly ShelfItem[] = [
  { id: "a", title: "The scales are honest, the weights are not", is: "idea" },
  { id: "b", title: "Harbour at dusk", is: "idea", image: "/world/archivists-ledger.png" },
  { id: "c", title: "The pass closed", is: "event" },
  { id: "d", title: "Ines Tarrow", is: "card", kind: "person" },
  { id: "e", title: "Low Ferry", is: "card", kind: "place" }
];
const Room = ({ width, items: start = ITEMS, ready, notice, onPlace = () => {}, onMenu = () => {} }: { width: number; items?: readonly ShelfItem[]; ready?: boolean; notice?: string; onPlace?: (id: string) => void; onMenu?: (id: string) => void }) => {
  const [items, setItems] = useState(start), [open, setOpen] = useState(true);
  return <div style={{ position: "relative", width, height: 320, background: "var(--paper)", "--workspace-edge": "20px", containerType: "inline-size" } as React.CSSProperties}>
    <Shelf items={items} open={open} ready={ready} arriving={ready ? ["Jory Fenn"] : undefined} notice={notice} above={<small>23 cards</small>} verb={() => "Put on the board"} onToggle={() => setOpen(!open)} onTake={() => {}} onPlace={onPlace} onMenu={onMenu} onPicture={() => {}}
      onJot={title => setItems(now => [...now, { id: title, title, is: "idea" }])} />
  </div>;
};
const meta = { title: "Workspace/Shelf", component: Room, args: { width: 1280, onPlace: fn(), onMenu: fn() } } satisfies Meta<typeof Room>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = {
  play: async ({ canvasElement, args }) => {
    const root = within(canvasElement), shelf = within(root.getByRole("region", { name: "Shelf" }));
    const pill = root.getByRole("button", { name: /^Shelf/ }).getBoundingClientRect(), strip = root.getByRole("region", { name: "Shelf" }).getBoundingClientRect(), settled = () => root.getByRole("region", { name: "Shelf" }).getBoundingClientRect();
    // The pill keeps its place in the bottom row, and the strip opens above it from edge to edge.
    await expect(pill.height).toBe(52);
    await waitFor(() => expect([settled().width, Math.round(pill.top - settled().bottom)]).toEqual([1240, 12]));
    await userEvent.type(shelf.getByRole("textbox", { name: "Jot an idea" }), "Rain on market day{Enter}");
    const chip = shelf.getByRole("button", { name: "Rain on market day. Put on the board" });
    // What was just jotted scrolls into view, and stays inside the strip.
    await expect(chip.getBoundingClientRect().right).toBeLessThanOrEqual(strip.right);
    chip.focus();
    await userEvent.keyboard("{Enter}");
    await expect(args.onPlace).toHaveBeenCalledWith("Rain on market day");
    await userEvent.click(root.getByRole("button", { name: /^Shelf/ }));
    await expect(root.queryByRole("region", { name: "Shelf" })).toBeNull();
  }
};
export const Empty: Story = { args: { items: [] } };
export const SomethingOverIt: Story = { args: { ready: true } };
export const SaysWhatHappened: Story = { args: { notice: "Jory Fenn is on the shelf, and still in the Library." } };
/** Beside an open panel there is no room next to the tools, so the pill stands above them and the strip begins after it. */
export const Tight: Story = {
  args: { width: 460 },
  play: async ({ canvasElement }) => {
    const root = within(canvasElement), pill = root.getByRole("button", { name: /^Shelf/ }).getBoundingClientRect(), strip = root.getByRole("region", { name: "Shelf" }).getBoundingClientRect();
    const place = canvasElement.querySelector("[data-shelf]")!.getBoundingClientRect();
    await expect(Math.round(place.top - pill.bottom)).toBe(12);
    await expect(strip.left).toBeGreaterThanOrEqual(pill.right);
    await waitFor(() => expect(Math.round(root.getByRole("region", { name: "Shelf" }).getBoundingClientRect().bottom)).toBe(Math.round(pill.bottom)));
  }
};
