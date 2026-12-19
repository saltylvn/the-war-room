// The only place raw colour classes live (palette.test.ts enforces it). Every colour names an
// agent (Factory decision 2026-12-07-agent-colors); components reach colour through these exports.
import type { AgentColor } from "@/src/domain/stage-color";

/** Badge tones: Sentinel red (CI fail, review round 3, failing PRs), Factory orange (waits on the
 * Commander: the two gates, as on the Factory boards); everything else is neutral, CI pass included.
 * Fills carry on-color text. The Commander's own agent dot stays green (stage-color.ts). */
export type Tone = "sentinel" | "commander" | "neutral";

export const TONE: Record<Tone, string> = {
  sentinel: "border-red bg-red text-on-color",
  commander: "border-orange bg-orange text-on-color",
  neutral: "border-line-strong bg-surface text-ink-2",
};

/** Factory-orange outline: a card waiting on the Commander. */
export const COMMANDER_OUTLINE = "border-2 border-orange";
/** A gate (Approve, Merge): orange outline on the pale orange surface, as on the Factory boards. */
export const GATE_CARD = "border-2 border-orange bg-orange-tint";
/** Orange as text (gate labels, section numbers, the headline accent): orange-ink keeps AA. */
export const GATE_TEXT = "text-orange-ink";
/** A project's name, in Factory orange so each project is easy to spot (Tyler, 2026-12-19). */
export const PROJECT_TEXT = "text-orange-ink";
/** Sentinel red as text (red CI counts): red-ink keeps AA contrast; fills are never text. */
export const SENTINEL_TEXT = "text-red-ink";
/** The header's "needs attention" dot: Factory orange, it waits on you. */
export const ATTENTION_DOT = "bg-orange";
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
