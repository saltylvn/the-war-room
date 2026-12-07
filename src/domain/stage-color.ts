// Agent colours: one colour per agent, so a colour always names who is working
// (design doc "War Room factory floor", agent colour table; decision 2026-12-07-agent-colors).
// Stages are neutral. Pure: the view maps the name to a token.

export type AgentColor = "green" | "ink" | "yellow" | "purple" | "blue" | "red" | "pink" | "blue-tint" | "red-tint" | "neutral";

/** Each agent's own colour. Teams are not listed: they take their lead's tint (agentColor). */
export const AGENT_COLORS: Readonly<Record<string, AgentColor>> = {
  Commander: "green",
  Overwatch: "ink",
  Planner: "yellow",
  Recon: "purple",
  Breacher: "blue",
  Sentinel: "red",
  Operators: "pink",
};

/** Team Alpha and Team Bravo wear a lighter tint of the agent leading them. */
const TEAM_TINT: Readonly<Record<string, AgentColor>> = { Breacher: "blue-tint", Sentinel: "red-tint" };

const pick = (table: Readonly<Record<string, AgentColor>>, key: string | undefined): AgentColor =>
  key !== undefined && Object.hasOwn(table, key) ? table[key]! : "neutral";

/** An agent's colour; `agentColor("Teams", lead)` for a Team. Unknown names are neutral. */
export const agentColor = (agent: string, lead?: string): AgentColor =>
  agent === "Teams" ? pick(TEAM_TINT, lead) : pick(AGENT_COLORS, agent);
