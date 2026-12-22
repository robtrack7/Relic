/** Hue, strength and brightness, for mixing a thread's own colour. */
export type Hsv = Readonly<{ h: number; s: number; v: number }>;

export function hsvToHex({ h, s, v }: Hsv): string {
  const S = s / 100, V = v / 100;
  const part = (n: number) => { const k = (n + h / 60) % 6; return V - V * S * Math.max(0, Math.min(k, 4 - k, 1)); };
  return `#${[part(5), part(3), part(1)].map(c => Math.round(c * 255).toString(16).padStart(2, "0")).join("")}`;
}

export function hexToHsv(hex: string): Hsv | null {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) return null;
  const [r, g, b] = [m[1], m[2], m[3]].map(c => parseInt(c!, 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  const h = !d ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: max ? (d / max) * 100 : 0, v: max * 100 };
}
