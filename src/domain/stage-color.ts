// Stage colors of the Factory look: one meaning per color, the same as in the Factory images.
// Pure: the view maps the name to a token.
import type { LoopStage } from "./loop";

export type StageColor = "yellow" | "blue" | "red" | "green" | "neutral";

const COLOR: Record<LoopStage, StageColor> = {
  plan: "yellow",
  green_light: "yellow",
  build: "blue",
  review: "neutral",
  decide: "red",
  done: "green",
};

export const stageColor = (stage: LoopStage): StageColor => COLOR[stage];

/** Each agent wears the color of the stage it works in: Planner and Recon plan, Breacher builds,
 *  Sentinel reviews and Overwatch dispatches (both neutral). Unknown names are neutral. */
const AGENT: Readonly<Record<string, StageColor>> = { Planner: "yellow", Recon: "yellow", Breacher: "blue" };

export const agentColor = (agent: string): StageColor => (Object.hasOwn(AGENT, agent) ? AGENT[agent]! : "neutral");
