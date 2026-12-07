// Design tokens: the Factory look (Atlas greys and hairlines plus one fill per agent).
// Source of truth for the contrast test; app/globals.css must declare the same values
// (lib/tokens.test.ts fails on any drift).

const light = {
  canvas: "#fcfcfc",
  surface: "#ffffff",
  "surface-2": "#f4f4f4",
  line: "#e6e6e6",
  "line-strong": "#d4d4d4",
  ink: "#1d1d1d",
  "ink-2": "#525252",
  "ink-3": "#6b6e7d",
  /** Planner. Fill only. */
  yellow: "#ffac00",
  /** Breacher. Fill only. */
  blue: "#78afd7",
  /** Sentinel; also red CI. Fill only; use red-ink for text. */
  red: "#e94826",
  /** Commander; also CI pass, all clear. Fill only. */
  green: "#629c5b",
  /** Recon. Fill only. */
  purple: "#a98bd9",
  /** Operators. Fill only. */
  pink: "#e58fb5",
  /** Teams led by Breacher. Fill only. */
  "blue-tint": "#cfe3f2",
  /** Teams led by Sentinel. Fill only. */
  "red-tint": "#f8c8bc",
  /** Text on any fill. */
  "on-color": "#0b0b0b",
  /** Red for alert text: dark enough for AA on light surfaces. */
  "red-ink": "#b8361a",
} as const;

export type Token = keyof typeof light;

/** Dark: the same agent fills on the charcoal range (#050807 to #283336). */
const dark: Record<Token, string> = {
  canvas: "#050807",
  surface: "#0e1414",
  "surface-2": "#172022",
  line: "#283336",
  "line-strong": "#38464a",
  ink: "#ededed",
  "ink-2": "#a9b3b5",
  "ink-3": "#8f9a9d",
  yellow: "#ffac00",
  blue: "#78afd7",
  red: "#e94826",
  green: "#629c5b",
  purple: "#a98bd9",
  pink: "#e58fb5",
  "blue-tint": "#cfe3f2",
  "red-tint": "#f8c8bc",
  "on-color": "#0b0b0b",
  "red-ink": "#ff8a70",
};

export const THEMES: Record<"light" | "dark", Record<Token, string>> = { light, dark };
export type Theme = keyof typeof THEMES;

/** The agent fills. Each carries on-color text and is never text itself on light. */
export const FILLS = ["yellow", "blue", "red", "green", "purple", "pink", "blue-tint", "red-tint"] as const satisfies readonly Token[];

/** Every [text, background] pair the UI uses for text. Each must meet WCAG AA in both themes. */
export const TEXT_PAIRS: ReadonlyArray<readonly [Token, Token]> = [
  ...(["ink", "ink-2", "ink-3", "red-ink"] as const).flatMap((text) =>
    (["canvas", "surface", "surface-2"] as const).map((bg) => [text, bg] as const),
  ),
  ...FILLS.map((fill) => ["on-color", fill] as const),
];

/** Hues too light for small text on light surfaces: fills and decoration only. */
export const NON_TEXT_ON_LIGHT: readonly Token[] = [...FILLS];

function luminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m?.[1]) throw new Error(`expected a #rrggbb hex colour, got "${hex}"`);
  const n = parseInt(m[1], 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2 contrast ratio between two #rrggbb colours (1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
