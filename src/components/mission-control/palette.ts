// The only place raw colour classes live (palette.test.ts enforces it). Every colour names an
// agent (Factory decision 2026-12-07-agent-colors); components reach colour through these exports.
import type { AgentColor } from "@/src/domain/stage-color";

/** Badge tones: Sentinel red (CI fail, review round 3, failing PRs), Commander green (waits on
 * the Commander); everything else is neutral, CI pass included. Fills carry on-color text. */
export type Tone = "sentinel" | "commander" | "neutral";

export const TONE: Record<Tone, string> = {
  sentinel: "border-red bg-red text-on-color",
  commander: "border-green bg-green text-on-color",
  neutral: "border-line-strong bg-surface text-ink-2",
};

/** Commander-green outline: a card waiting on the Commander. */
export const COMMANDER_OUTLINE = "border-2 border-green";
/** Sentinel red as text (red CI counts): red-ink keeps AA contrast; fills are never text. */
export const SENTINEL_TEXT = "text-red-ink";
/** A neutral status dot (no agent). */
export const NEUTRAL_DOT = "bg-line-strong";

export const SWATCH: Record<AgentColor, string> = {
  green: "bg-green",
  ink: "bg-ink",
  yellow: "bg-yellow",
  purple: "bg-purple",
  blue: "bg-blue",
  red: "bg-red",
  pink: "bg-pink",
  "blue-tint": "bg-blue-tint",
  "red-tint": "bg-red-tint",
  neutral: "bg-line-strong",
};

/** Payoff bars: Factory work is Breacher's (blue, solid); before is neutral and hollow, so the
 * two differ by shape as well as colour. Legend swatches match. */
export const PAYOFF_BAR = { factory: "fill-blue", before: "fill-surface stroke-ink-3" } as const;
export const PAYOFF_SWATCH = { factory: "bg-blue", before: "border border-ink-3 bg-surface" } as const;
