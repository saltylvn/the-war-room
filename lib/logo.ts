// War Room logo ("Loop"): the five loop stages as a ring, with the Commander as the dot
// in the middle. One source for every icon: app/icon.svg must equal logoSvg("icon")
// (lib/logo.test.ts fails on drift) and app/apple-icon.tsx renders logoSvg("apple").

import { THEMES, type Token } from "./tokens";

const { light, dark } = THEMES;

/** Plan → Build → Review → Decide → Done, clockwise from 12 o'clock. Review stays neutral. */
export const RING: readonly Token[] = ["yellow", "blue", "line-strong", "red", "green"];

type Variant = "icon" | "apple";

interface Geometry {
  /** Ring radius and stroke width, in a 64-unit box. */
  r: number;
  stroke: number;
  /** Gap between segments, in degrees. */
  gap: number;
  dot: number;
  /** Tile behind the ring (apple icons can't be transparent). */
  background?: string;
}

// The browser-tab icon is drawn thick so it still reads at 16px.
const GEOMETRY: Record<Variant, Geometry> = {
  icon: { r: 22, stroke: 12, gap: 8, dot: 8 },
  apple: { r: 18, stroke: 9, gap: 7, dot: 6, background: light.canvas },
};

const C = 32;
const round = (n: number) => Number(n.toFixed(2));

function point(r: number, deg: number): string {
  const rad = (deg * Math.PI) / 180;
  return `${round(C + r * Math.cos(rad))} ${round(C + r * Math.sin(rad))}`;
}

function arc(i: number, { r, gap }: Geometry): string {
  const step = 360 / RING.length;
  const start = -90 + i * step + gap / 2;
  const end = start + step - gap;
  return `M${point(r, start)}A${r} ${r} 0 0 1 ${point(r, end)}`;
}

export function logoSvg(variant: Variant): string {
  const g = GEOMETRY[variant];
  const segments = RING.map(
    (token, i) => `<path d="${arc(i, g)}" stroke="${light[token]}"/>`,
  ).join("");
  // On a dark browser tab the Commander dot flips to light ink so it stays visible.
  const style =
    variant === "icon"
      ? `<style>@media (prefers-color-scheme:dark){.dot{fill:${dark.ink}}}</style>`
      : "";
  const bg = g.background ? `<rect width="64" height="64" fill="${g.background}"/>` : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${style}${bg}` +
    `<g fill="none" stroke-width="${g.stroke}">${segments}</g>` +
    `<circle class="dot" cx="${C}" cy="${C}" r="${g.dot}" fill="${light.ink}"/></svg>`
  );
}
