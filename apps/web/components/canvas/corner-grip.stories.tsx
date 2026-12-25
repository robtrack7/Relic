import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { CSSProperties } from "react";
import { expect } from "storybook/test";
import { CornerGrip } from "./corner-grip";

const meta = { title: "Canvas/Corner grip", component: CornerGrip, args: { radius: 14 } } satisfies Meta<typeof CornerGrip>;
export default meta;
type Story = StoryObj<typeof meta>;

const SCALES = [.45, 1, 2, 4];

/** The same card at four zooms. The arc follows the card's own corner; its line stays the same weight on screen. */
export const AtEveryZoom: Story = {
  parameters: { layout: "fullscreen" },
  render: args => <main style={{ display: "flex", alignItems: "flex-end", gap: 28, padding: 28 }}>{SCALES.map(scale => <div key={scale} style={{ width: 90 * scale, height: 60 * scale, flex: "none" }}>
    <div data-grip-host data-selected data-zoom={scale} style={{ "--canvas-scale": scale, position: "relative", width: 90, height: 60, border: "1px solid var(--rule-strong)", boxSizing: "border-box", borderRadius: 14, background: "var(--card)", transform: `scale(${scale})`, transformOrigin: "0 0" } as CSSProperties}><CornerGrip {...args} selected/></div>
  </div>)}</main>,
  play: async ({ canvasElement }) => {
    for (const scale of SCALES) {
      const card = canvasElement.querySelector(`[data-zoom="${scale}"]`)!, box = card.getBoundingClientRect(), grip = card.querySelector("[data-resize-handle]")!.getBoundingClientRect();
      await expect(Math.abs(box.right - grip.right)).toBeLessThanOrEqual(scale + .5);
      await expect(Math.abs(box.bottom - grip.bottom)).toBeLessThanOrEqual(scale + .5);
      await expect(Math.abs(grip.width - Math.max(14, 14 * scale))).toBeLessThan(1);
    }
  }
};
