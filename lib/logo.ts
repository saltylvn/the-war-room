// War Room logo ("Loop"): the loop's agents as a ring of four arcs, with the Commander as the
// green dot in the middle (Factory decision 2026-12-07-agent-colors). One source for every icon: app/icon.svg must equal logoSvg("icon")
// (lib/logo.test.ts fails on drift), lib/home-icon.tsx renders logoSvg("apple") for every home-screen icon (app/apple-icon.tsx, app/home-icon/[size], the manifest) and the header's
// Logo component draws logoShape("icon") inline.

import { THEMES, type Token } from "./tokens";

const { light, dark } = THEMES;

/** Planner, Breacher, Sentinel, Overwatch, clockwise from 12 o'clock. */
export const RING: readonly Token[] = ["yellow", "blue", "red", "ink"];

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

/** The mark's shapes, shared by the SVG icons and the header's inline Logo component. */
export function logoShape(variant: Variant) {
  const g = GEOMETRY[variant];
  return { stroke: g.stroke, centre: C, dot: g.dot, arcs: RING.map((token, i) => ({ token, d: arc(i, g) })) };
}

export function logoSvg(variant: Variant): string {
  const g = GEOMETRY[variant];
  // Overwatch's ink arc carries class "ow" so it can turn light ink on a dark browser tab.
  const segments = logoShape(variant)
    .arcs.map(({ token, d }) => `<path${token === "ink" ? ' class="ow"' : ""} d="${d}" stroke="${light[token]}"/>`)
    .join("");
  const style =
    variant === "icon"
      ? `<style>@media (prefers-color-scheme:dark){.ow{stroke:${dark.ink}}}</style>`
      : "";
  const bg = g.background ? `<rect width="64" height="64" fill="${g.background}"/>` : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${style}${bg}` +
    `<g fill="none" stroke-width="${g.stroke}">${segments}</g>` +
    `<circle cx="${C}" cy="${C}" r="${g.dot}" fill="${light.green}"/></svg>`
  );
}
