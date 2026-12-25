import { readPlayPreference } from "@/components/desk/play-preferences";

/** One notch of a mouse wheel is about 100, so this is roughly an eighth closer or further. */
const PER_UNIT = .0012;
export const ZOOM_SPEEDS = { min: .4, max: 2, step: .2 } as const;
export function zoomSpeed(): number {
  const kept = Number.parseFloat(readPlayPreference("relic.canvas.zoomSpeed") ?? "");
  return Number.isFinite(kept) ? Math.min(ZOOM_SPEEDS.max, Math.max(ZOOM_SPEEDS.min, kept)) : 1;
}
/** How much closer one turn of the wheel or one pinch goes, and whether it came in a jump that should be eased. */
export function wheelZoom(event: Pick<WheelEvent, "deltaY" | "deltaMode">, page: number): { factor: number; notch: boolean } {
  const by = event.deltaY * (event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? page : 1);
  return { factor: Math.exp(-by * PER_UNIT * zoomSpeed()), notch: Math.abs(by) >= 40 };
}
