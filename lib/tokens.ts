// Design tokens: the Atlas look (neutral greys, hairlines) plus the Commander's palette.
// Source of truth for the contrast test; app/globals.css must declare the same values
// (lib/tokens.test.ts fails on any drift).

const light = {
  canvas: "#fcfcfc",
  surface: "#ffffff",
  "surface-2": "#f4f4f4",
  line: "#e6e6e6",
  "line-strong": "#d4d4d4",
  ink: "#171717",
  "ink-2": "#525252",
  "ink-3": "#6b6e7d",
  /** Military green (olive drab): brand text, icons, button fill. */
  green: "#4b5320",
  /** Text on a green fill. */
  "on-green": "#fcfcfc",
  /** Military tan (khaki): fills, borders, badges. Never small text on light. */
  tan: "#c3b091",
  /** Orange accent: focus ring, highlights, fills. Never small text on light. */
  orange: "#f76b15",
  /** Orange for text: dark enough for AA on light surfaces. */
  "orange-ink": "#9a3f07",
  /** Text on an orange-ink fill (e.g. the Commander badge). */
  "on-orange": "#fcfcfc",
} as const;

export type Token = keyof typeof light;

const dark: Record<Token, string> = {
  canvas: "#141414",
  surface: "#1a1a1a",
  "surface-2": "#232323",
  line: "#2a2a2a",
  "line-strong": "#3a3a3a",
  ink: "#ededed",
  "ink-2": "#a1a1a1",
  "ink-3": "#9a9dba",
  green: "#a3b56b",
  "on-green": "#141414",
  tan: "#c3b091",
  orange: "#ff801f",
  "orange-ink": "#ffa057",
  "on-orange": "#141414",
};

export const THEMES: Record<"light" | "dark", Record<Token, string>> = { light, dark };
export type Theme = keyof typeof THEMES;

/** Every [text, background] pair the UI uses for text. Each must meet WCAG AA in both themes. */
export const TEXT_PAIRS: ReadonlyArray<readonly [Token, Token]> = [
  ...(["ink", "ink-2", "ink-3", "green", "orange-ink"] as const).flatMap((text) =>
    (["canvas", "surface", "surface-2"] as const).map((bg) => [text, bg] as const),
  ),
  ["on-green", "green"],
  ["on-orange", "orange-ink"],
];

/** Hues too light for small text on light surfaces: decoration only. */
export const NON_TEXT_ON_LIGHT: readonly Token[] = ["tan", "orange"];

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
