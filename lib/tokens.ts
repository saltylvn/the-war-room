// Design tokens: the Factory look (warm off-white, ink and hairlines, Factory orange for the two gates,
// plus one fill per agent).
// Source of truth for the contrast test; app/globals.css must declare the same values
// (lib/tokens.test.ts fails on any drift).

const light = {
  canvas: "#f9f8f6",
  surface: "#ffffff",
  "surface-2": "#f3f1ec",
  line: "#e9e5dd",
  "line-strong": "#d8d2c6",
  ink: "#2f2c25",
  "ink-2": "#5c574d",
  "ink-3": "#6b655b",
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
  /** Factory orange: the two Commander gates and anything waiting on you. Fill only. */
  orange: "#ff8a2a",
  /** Orange for text (gate labels, the headline accent): AA on light surfaces. */
  "orange-ink": "#b4470b",
  /** A gate's surface: the pale orange of the Factory boards. */
  "orange-tint": "#fff1e5",
} as const;

export type Token = keyof typeof light;

/** Dark: the same agent fills on a warm charcoal range (#12110e to #46413a). */
const dark: Record<Token, string> = {
  canvas: "#12110e",
  surface: "#1b1915",
  "surface-2": "#24211c",
  line: "#33302a",
  "line-strong": "#46413a",
  ink: "#f1eee8",
  "ink-2": "#bdb6aa",
  "ink-3": "#a39c90",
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
  orange: "#ff8a2a",
  "orange-ink": "#ffa766",
  "orange-tint": "#2b1d11",
};

export const THEMES: Record<"light" | "dark", Record<Token, string>> = { light, dark };
export type Theme = keyof typeof THEMES;

/** The agent fills. Each carries on-color text and is never text itself on light. */
export const FILLS = ["yellow", "blue", "red", "green", "purple", "pink", "blue-tint", "red-tint", "orange"] as const satisfies readonly Token[];

/** Every [text, background] pair the UI uses for text. Each must meet WCAG AA in both themes. */
export const TEXT_PAIRS: ReadonlyArray<readonly [Token, Token]> = [
  ...(["ink", "ink-2", "ink-3", "red-ink", "orange-ink"] as const).flatMap((text) =>
    (["canvas", "surface", "surface-2", "orange-tint"] as const).map((bg) => [text, bg] as const),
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
