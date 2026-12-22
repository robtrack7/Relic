import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import "../../../app/globals.css";
import ironshore from "../../../../../docs/design/ironshore-saga.json";
import { BraidedCurrent } from "./BraidedCurrent";
import { synth } from "./synth";
import { aggregate } from "./agg";
import type { SagaData } from "./model";

/**
 * Lab · Braided Current (Phase 5 prototype). An interaction and visual-validation experiment,
 * not production code: it validates geometry, semantic zoom, pinning, Relax, follow, presence,
 * lens transitions and the Possibility Stack on Ironshore, and density on seeded synthetic Sagas.
 * Excluded from the test suite ("!test"). Design record: docs/design/phase-5-progress.md.
 */
const data = ironshore as unknown as SagaData;
const small: SagaData = { ...data, beats: data.beats.filter(b => b.arc === "A0" || b.arc === "A1"), forks: [] };
const d300 = synth({ threads: 14, beats: 220, objects: 60, arcs: 6, seed: 11 }) as SagaData;
const d1500 = aggregate(synth({ threads: 30, beats: 1500, objects: 200, arcs: 10, seed: 23 }), 30, 3) as SagaData;

const meta = {
  title: "Lab/Braided Current (prototype)",
  component: BraidedCurrent,
  tags: ["!test", "!autodocs"],
  parameters: { layout: "centered", a11y: { test: "off" } },
  args: { data },
} satisfies Meta<typeof BraidedCurrent>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The whole Saga at the Constellation rung. Wheel or pinch to zoom through the four rungs; drag to pan. */
export const Overview: Story = {};
/** Session 11's turn at 100%: full Story Beats, Threads entering at ports. Drag a card to pin it; Relax and Undo below. */
export const CloseAtTheTurn: Story = { args: { initial: { scale: 1, focus: "b23" } } };
/** The Threads rung (30%): chips at screen size. */
export const ThreadsRung: Story = { args: { initial: { scale: 0.3, focus: "b19" } } };
/** Following Mara’s Debt: the Thread keeps its ink, the rest recede. Click Thread names in the legend to follow others. */
export const FollowAThread: Story = { args: { follow: "T2" } };
/** Kael Durin’s presence: every beat he takes part in lights in the Character wash. Hover the cast chips to compare. */
export const Presence: Story = { args: { presence: "KD" } };
/** Who reaches the Spire first? The Possibility Stack fanned at the Cluster rung. */
export const PossibilityStack: Story = { args: { initial: { scale: 0.62, focus: "b37" }, fanned: true } };
/** Session 11 · what changed: told, set aside and revised beats keep ink. */
export const Session11Consequences: Story = { args: { consequences: true } };
/** The Sequence lens: the same beats travel into Story-order rows. Switch lenses in the bar; Escape returns. */
export const SequenceLens: Story = { args: { lens: "sequence" } };
/** Horizon: the camera moves to Now; futures carry readiness (Next session, Within reach, Further out). */
export const HorizonLens: Story = { args: { lens: "horizon" } };
/** A small Saga: Arc I only. */
export const SmallSaga: Story = { args: { data: small, title: "Ironshore · Arc I" } };
/** About 300 elements, seeded: Spine + recently touched Threads inked, the rest whisper. */
export const Density300: Story = { args: { data: d300, density: { keep: 99 }, title: "Synthetic · 294" } };
/** About 1,500 beats, aggregated along topology into blooms; seven Threads inked. */
export const Density1500: Story = { args: { data: d1500, density: { keep: 7 }, title: "Synthetic · 1,500" } };
/** Narrow desktop, 1024 × 720. */
export const Narrow1024: Story = { args: { width: 1024, height: 720 } };
/** Tablet portrait, 834 × 1112. */
export const Tablet834: Story = { args: { width: 834, height: 1112 } };
